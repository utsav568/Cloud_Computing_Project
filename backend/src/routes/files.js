// File vault routes (ALL protected by Auth + Tenant Membership verification):
// POST   /api/files                              -> REQUIRED: Upload file (or new version, max 3)
// GET    /api/files                              -> REQUIRED: List tenant's files
// GET    /api/files/:id/download                 -> Download current version
// GET    /api/files/:id/versions                 -> View up to 3 versions
// POST   /api/files/:id/versions/:versionId/restore -> Restore a previous version
// POST   /api/files/:id/share                    -> REQUIRED: Generate 10-min expiring share link
// GET    /api/files/:id/shares                   -> View share links for a file
// DELETE /api/files/:id                          -> Delete file & all its versions
const express = require('express');
const crypto = require('crypto');
const { supabaseAdmin } = require('../config/supabase');
const { env } = require('../config/env');
const { requireAuth } = require('../middleware/auth');
const { isValidUuid, requireTenantMember } = require('../middleware/tenant');
const { handleSingleFileUpload } = require('../middleware/upload');
const { sanitizeFilename } = require('../utils/fileValidation');
const { calculateTenantUsage } = require('../utils/usage');
const { logActivity } = require('../utils/activity');
const {
  MAX_FILE_VERSIONS,
  SHARE_LINK_TTL_MINUTES,
  SHARE_LINK_TTL_MS,
  ACTIVITY_ACTIONS,
} = require('../utils/constants');

const router = express.Router();

// Every route here requires a logged-in user who belongs to the active tenant
router.use(requireAuth, requireTenantMember);

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Helper to verify a file belongs to the caller's tenant
async function findTenantFile(fileId, tenantId) {
  if (!isValidUuid(fileId)) return null;
  const { data, error } = await supabaseAdmin
    .from('files')
    .select('*')
    .eq('id', fileId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

// GET /api/files (REQUIRED)
router.get('/', async (req, res) => {
  try {
    const { data: files, error } = await supabaseAdmin
      .from('files')
      .select('*, profiles:uploaded_by ( full_name, email )')
      .eq('tenant_id', req.tenantId)
      .order('updated_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: 'Failed to load files.' });
    }

    // Load version counts and total size across all versions per file
    const { data: versions } = await supabaseAdmin
      .from('file_versions')
      .select('file_id, size_bytes')
      .eq('tenant_id', req.tenantId);

    const versionStats = {};
    for (const v of versions || []) {
      if (!versionStats[v.file_id]) {
        versionStats[v.file_id] = { count: 0, totalBytes: 0 };
      }
      versionStats[v.file_id].count += 1;
      versionStats[v.file_id].totalBytes += Number(v.size_bytes || 0);
    }

    return res.json({
      files: (files || []).map((f) => ({
        id: f.id,
        tenantId: f.tenant_id,
        originalName: f.original_name,
        mimeType: f.mime_type,
        extension: f.extension,
        currentVersionId: f.current_version_id,
        currentVersionNumber: f.current_version_number,
        currentSizeBytes: Number(f.current_size_bytes),
        versionCount: versionStats[f.id]?.count || 0,
        maxVersions: MAX_FILE_VERSIONS,
        totalVersionsBytes: versionStats[f.id]?.totalBytes || Number(f.current_size_bytes),
        uploadedByName: f.profiles?.full_name || 'Member',
        createdAt: f.created_at,
        updatedAt: f.updated_at,
      })),
    });
  } catch (err) {
    console.error('[ListFiles] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load files.' });
  }
});

// POST /api/files (REQUIRED)
router.post('/', handleSingleFileUpload, async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please choose a file to upload (field name: file).' });
  }

  const safeName = sanitizeFilename(req.file.originalname);
  const ext = req.file.validatedExtension;
  const mimeType = req.file.validatedMimeType;
  const newFileSize = req.file.size;
  const requestedFileId = req.body.fileId ? String(req.body.fileId).trim() : null;

  try {
    // 1. Check if this upload is a NEW VERSION of an existing file in this tenant
    let existingFile = null;
    if (requestedFileId) {
      existingFile = await findTenantFile(requestedFileId, req.tenantId);
      if (!existingFile) {
        return res.status(404).json({
          error: 'Target file not found in your organisation.',
        });
      }
    } else {
      // Uploading a file with the same name in the same tenant creates a new version
      const { data: matchByName } = await supabaseAdmin
        .from('files')
        .select('*')
        .eq('tenant_id', req.tenantId)
        .ilike('original_name', safeName)
        .maybeSingle();
      if (matchByName) {
        existingFile = matchByName;
      }
    }

    // 2. Inspect existing versions (if updating an existing file)
    let existingVersions = [];
    if (existingFile) {
      const { data: versionRows, error: vErr } = await supabaseAdmin
        .from('file_versions')
        .select('id, version_number, storage_path, size_bytes')
        .eq('file_id', existingFile.id)
        .eq('tenant_id', req.tenantId)
        .order('version_number', { ascending: true });

      if (vErr) {
        return res.status(500).json({ error: 'Failed to check existing file versions.' });
      }
      existingVersions = versionRows || [];
    }

    // Determine which old versions will be auto-removed to stay at max 3 versions
    const overflowCount = Math.max(
      0,
      existingVersions.length + 1 - MAX_FILE_VERSIONS
    );
    const versionsToEvict = existingVersions.slice(0, overflowCount);
    const reclaimedBytes = versionsToEvict.reduce(
      (sum, v) => sum + Number(v.size_bytes || 0),
      0
    );

    // 3. Enforce the 15 MB tenant storage quota (counting ALL stored versions)
    const usage = await calculateTenantUsage(req.tenantId);
    const projectedUsedBytes = usage.usedBytes - reclaimedBytes + newFileSize;

    if (projectedUsedBytes > usage.maxBytes) {
      const exceededByBytes = projectedUsedBytes - usage.maxBytes;
      const reclaimedNote =
        reclaimedBytes > 0
          ? ` (after auto-removing oldest version: ${formatBytes(reclaimedBytes)} / ${reclaimedBytes} bytes)`
          : '';
      return res.status(413).json({
        error: `Storage quota exceeded! Used: ${formatBytes(usage.usedBytes)} (${usage.usedBytes} bytes), Remaining: ${formatBytes(usage.remainingBytes)} (${usage.remainingBytes} bytes), New file: ${formatBytes(newFileSize)} (${newFileSize} bytes), Projected total: ${formatBytes(projectedUsedBytes)} (${projectedUsedBytes} bytes)${reclaimedNote}, Limit: ${formatBytes(usage.maxBytes)} (${usage.maxBytes} bytes), Exceeded by: ${formatBytes(exceededByBytes)} (${exceededByBytes} bytes).`,
        quota: {
          usedBytes: usage.usedBytes,
          remainingBytes: usage.remainingBytes,
          newFileBytes: newFileSize,
          reclaimedOldVersionBytes: reclaimedBytes,
          projectedUsedBytes,
          maxBytes: usage.maxBytes,
          exceededByBytes,
        },
        usage,
      });
    }

    // 4. Determine file ID and next version number
    let fileRecord = existingFile;
    let nextVersionNumber = 1;

    if (!fileRecord) {
      const { data: createdFile, error: createFileError } = await supabaseAdmin
        .from('files')
        .insert({
          tenant_id: req.tenantId,
          uploaded_by: req.user.id,
          original_name: safeName,
          mime_type: mimeType,
          extension: ext,
          current_version_number: 1,
          current_size_bytes: newFileSize,
        })
        .select('*')
        .single();

      if (createFileError || !createdFile) {
        return res.status(500).json({ error: 'Failed to save file metadata.' });
      }
      fileRecord = createdFile;
    } else {
      const maxExistingVersion = existingVersions.reduce(
        (max, v) => Math.max(max, v.version_number),
        0
      );
      nextVersionNumber = maxExistingVersion + 1;
    }

    // 5. Build private tenant-isolated storage path:
    //    tenants/<tenantId>/files/<fileId>/v<version>-<uuid>.<ext>
    const storagePath = `tenants/${req.tenantId}/files/${fileRecord.id}/v${nextVersionNumber}-${crypto.randomUUID()}.${ext}`;

    // 6. Upload binary file to private Supabase Object Storage
    const { error: uploadError } = await supabaseAdmin.storage
      .from(env.storageBucket)
      .upload(storagePath, req.file.buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) {
      if (!existingFile) {
        await supabaseAdmin.from('files').delete().eq('id', fileRecord.id);
      }
      console.error('[Upload] Storage error:', uploadError.message);
      return res.status(500).json({
        error: `Cloud storage upload failed: ${uploadError.message}`,
      });
    }

    // 7. Insert row into file_versions
    const { data: newVersion, error: versionInsertError } = await supabaseAdmin
      .from('file_versions')
      .insert({
        file_id: fileRecord.id,
        tenant_id: req.tenantId,
        version_number: nextVersionNumber,
        storage_path: storagePath,
        size_bytes: newFileSize,
        mime_type: mimeType,
        uploaded_by: req.user.id,
      })
      .select('*')
      .single();

    if (versionInsertError || !newVersion) {
      // Clean up the orphaned cloud object
      await supabaseAdmin.storage.from(env.storageBucket).remove([storagePath]);
      if (!existingFile) {
        await supabaseAdmin.from('files').delete().eq('id', fileRecord.id);
      }
      return res.status(500).json({ error: 'Failed to save file version metadata.' });
    }

    // 8. Update the parent file record to point to the newly uploaded version
    const { data: updatedFile, error: updateFileError } = await supabaseAdmin
      .from('files')
      .update({
        mime_type: mimeType,
        extension: ext,
        current_version_id: newVersion.id,
        current_version_number: nextVersionNumber,
        current_size_bytes: newFileSize,
        updated_at: new Date().toISOString(),
      })
      .eq('id', fileRecord.id)
      .eq('tenant_id', req.tenantId)
      .select('*')
      .single();

    if (updateFileError) {
      console.error('[Upload] File update error:', updateFileError.message);
    }

    // 9. Automatically remove oldest version(s) if total versions exceed 3
    let removedVersions = [];
    if (versionsToEvict.length > 0) {
      const pathsToRemove = versionsToEvict.map((v) => v.storage_path);
      const idsToRemove = versionsToEvict.map((v) => v.id);

      const { error: storageRemoveErr } = await supabaseAdmin.storage
        .from(env.storageBucket)
        .remove(pathsToRemove);
      if (storageRemoveErr) {
        console.error('[Upload] Failed removing old version from storage:', storageRemoveErr.message);
      }

      const { error: dbRemoveErr } = await supabaseAdmin
        .from('file_versions')
        .delete()
        .in('id', idsToRemove)
        .eq('tenant_id', req.tenantId);
      if (dbRemoveErr) {
        console.error('[Upload] Failed removing old version from DB:', dbRemoveErr.message);
      } else {
        removedVersions = versionsToEvict.map((v) => v.version_number);
      }
    }

    // 10. Record Upload activity log
    const pruneNote =
      removedVersions.length > 0
        ? ` (auto-removed old version v${removedVersions.join(', v')})`
        : '';
    await logActivity({
      tenantId: req.tenantId,
      userId: req.user.id,
      fileId: fileRecord.id,
      fileName: fileRecord.original_name,
      action: ACTIVITY_ACTIONS.UPLOAD,
      details: `Uploaded v${nextVersionNumber} (${formatBytes(newFileSize)})${pruneNote}`,
    });

    const updatedUsage = await calculateTenantUsage(req.tenantId);

    return res.status(existingFile ? 200 : 201).json({
      message: existingFile
        ? `New version v${nextVersionNumber} uploaded!${pruneNote}`
        : 'File uploaded successfully!',
      file: {
        id: (updatedFile || fileRecord).id,
        originalName: (updatedFile || fileRecord).original_name,
        extension: (updatedFile || fileRecord).extension,
        mimeType: (updatedFile || fileRecord).mime_type,
        currentVersionId: newVersion.id,
        currentVersionNumber: nextVersionNumber,
        currentSizeBytes: newFileSize,
        updatedAt: (updatedFile || fileRecord).updated_at,
      },
      removedOldVersions: removedVersions,
      usage: updatedUsage,
    });
  } catch (err) {
    console.error('[Upload] Unexpected error:', err.message);
    return res.status(500).json({ error: 'File upload failed. Please try again.' });
  }
});

// GET /api/files/:id/download
router.get('/:id/download', async (req, res) => {
  try {
    const file = await findTenantFile(req.params.id, req.tenantId);
    if (!file || !file.current_version_id) {
      return res.status(404).json({ error: 'File not found in your organisation.' });
    }

    const { data: version, error: vErr } = await supabaseAdmin
      .from('file_versions')
      .select('storage_path, version_number, mime_type')
      .eq('id', file.current_version_id)
      .eq('tenant_id', req.tenantId)
      .single();

    if (vErr || !version) {
      return res.status(404).json({ error: 'File version not found.' });
    }

    const { data: blob, error: dlErr } = await supabaseAdmin.storage
      .from(env.storageBucket)
      .download(version.storage_path);

    if (dlErr || !blob) {
      console.error('[Download] Storage error:', dlErr?.message);
      return res.status(500).json({ error: 'Failed to download file from cloud storage.' });
    }

    const buffer = Buffer.from(await blob.arrayBuffer());

    await logActivity({
      tenantId: req.tenantId,
      userId: req.user.id,
      fileId: file.id,
      fileName: file.original_name,
      action: ACTIVITY_ACTIONS.DOWNLOAD,
      details: `Downloaded v${version.version_number}`,
    });

    res.setHeader('Content-Type', version.mime_type || file.mime_type);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeFilename(file.original_name)}"`
    );
    return res.send(buffer);
  } catch (err) {
    console.error('[Download] Unexpected error:', err.message);
    return res.status(500).json({ error: 'Failed to download file.' });
  }
});

// GET /api/files/:id/versions
router.get('/:id/versions', async (req, res) => {
  try {
    const file = await findTenantFile(req.params.id, req.tenantId);
    if (!file) {
      return res.status(404).json({ error: 'File not found in your organisation.' });
    }

    const { data: versions, error } = await supabaseAdmin
      .from('file_versions')
      .select(
        'id, version_number, size_bytes, mime_type, created_at, profiles:uploaded_by ( full_name )'
      )
      .eq('file_id', file.id)
      .eq('tenant_id', req.tenantId)
      .order('version_number', { ascending: false });

    if (error) {
      return res.status(500).json({ error: 'Failed to load file versions.' });
    }

    return res.json({
      file: {
        id: file.id,
        originalName: file.original_name,
        currentVersionId: file.current_version_id,
        currentVersionNumber: file.current_version_number,
        maxVersions: MAX_FILE_VERSIONS,
      },
      versions: (versions || []).map((v) => ({
        id: v.id,
        versionNumber: v.version_number,
        sizeBytes: Number(v.size_bytes),
        mimeType: v.mime_type,
        uploadedByName: v.profiles?.full_name || 'Member',
        isCurrent: v.id === file.current_version_id,
        createdAt: v.created_at,
      })),
    });
  } catch (err) {
    console.error('[Versions] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load file versions.' });
  }
});

// POST /api/files/:id/versions/:versionId/restore
router.post('/:id/versions/:versionId/restore', async (req, res) => {
  try {
    const file = await findTenantFile(req.params.id, req.tenantId);
    if (!file) {
      return res.status(404).json({ error: 'File not found in your organisation.' });
    }

    if (!isValidUuid(req.params.versionId)) {
      return res.status(400).json({ error: 'Invalid version ID.' });
    }

    const { data: targetVersion, error: vErr } = await supabaseAdmin
      .from('file_versions')
      .select('id, version_number, size_bytes, mime_type')
      .eq('id', req.params.versionId)
      .eq('file_id', file.id)
      .eq('tenant_id', req.tenantId)
      .maybeSingle();

    if (vErr || !targetVersion) {
      return res.status(404).json({ error: 'File version not found.' });
    }

    if (file.current_version_id === targetVersion.id) {
      return res.json({ message: `v${targetVersion.version_number} is already the active version.` });
    }

    const previousVersionNumber = file.current_version_number;

    const { error: updateErr } = await supabaseAdmin
      .from('files')
      .update({
        current_version_id: targetVersion.id,
        current_version_number: targetVersion.version_number,
        current_size_bytes: targetVersion.size_bytes,
        mime_type: targetVersion.mime_type,
        updated_at: new Date().toISOString(),
      })
      .eq('id', file.id)
      .eq('tenant_id', req.tenantId);

    if (updateErr) {
      return res.status(500).json({ error: 'Failed to restore file version.' });
    }

    await logActivity({
      tenantId: req.tenantId,
      userId: req.user.id,
      fileId: file.id,
      fileName: file.original_name,
      action: ACTIVITY_ACTIONS.RESTORE,
      details: `Restored from v${previousVersionNumber} to v${targetVersion.version_number}`,
    });

    return res.json({
      message: `Restored ${file.original_name} to version v${targetVersion.version_number}.`,
      currentVersionId: targetVersion.id,
      currentVersionNumber: targetVersion.version_number,
    });
  } catch (err) {
    console.error('[Restore] Error:', err.message);
    return res.status(500).json({ error: 'Failed to restore file version.' });
  }
});

// POST /api/files/:id/share (REQUIRED - expires after exactly 10 minutes)
router.post('/:id/share', async (req, res) => {
  try {
    const file = await findTenantFile(req.params.id, req.tenantId);
    if (!file) {
      return res.status(404).json({ error: 'File not found in your organisation.' });
    }

    const token = crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    const expiresAt = new Date(now + SHARE_LINK_TTL_MS).toISOString();

    const { data: shareLink, error } = await supabaseAdmin
      .from('share_links')
      .insert({
        file_id: file.id,
        tenant_id: req.tenantId,
        created_by: req.user.id,
        token,
        expires_at: expiresAt,
      })
      .select('id, token, expires_at, created_at')
      .single();

    if (error || !shareLink) {
      return res.status(500).json({ error: 'Failed to generate share link.' });
    }

    const baseUrl = env.publicBackendUrl || `${req.protocol}://${req.get('host')}`;
    const url = `${baseUrl}/s/${shareLink.token}`;

    await logActivity({
      tenantId: req.tenantId,
      userId: req.user.id,
      fileId: file.id,
      fileName: file.original_name,
      action: ACTIVITY_ACTIONS.SHARE,
      details: `Created share link (expires in ${SHARE_LINK_TTL_MINUTES} minutes)`,
    });

    return res.status(201).json({
      id: shareLink.id,
      fileId: file.id,
      fileName: file.original_name,
      token: shareLink.token,
      url,
      expiresAt: shareLink.expires_at,
      expiresInSeconds: SHARE_LINK_TTL_MINUTES * 60,
      createdAt: shareLink.created_at,
    });
  } catch (err) {
    console.error('[Share] Error:', err.message);
    return res.status(500).json({ error: 'Failed to generate share link.' });
  }
});

// GET /api/files/:id/shares
router.get('/:id/shares', async (req, res) => {
  try {
    const file = await findTenantFile(req.params.id, req.tenantId);
    if (!file) {
      return res.status(404).json({ error: 'File not found in your organisation.' });
    }

    const { data: links, error } = await supabaseAdmin
      .from('share_links')
      .select('id, token, expires_at, created_at')
      .eq('file_id', file.id)
      .eq('tenant_id', req.tenantId)
      .order('created_at', { ascending: false })
      .limit(10);

    if (error) {
      return res.status(500).json({ error: 'Failed to load share links.' });
    }

    const baseUrl = env.publicBackendUrl || `${req.protocol}://${req.get('host')}`;
    const nowMs = Date.now();

    return res.json({
      links: (links || []).map((l) => ({
        id: l.id,
        token: l.token,
        url: `${baseUrl}/s/${l.token}`,
        expiresAt: l.expires_at,
        isExpired: nowMs >= new Date(l.expires_at).getTime(),
        createdAt: l.created_at,
      })),
    });
  } catch (err) {
    console.error('[ListShares] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load share links.' });
  }
});

// DELETE /api/files/:id
router.delete('/:id', async (req, res) => {
  try {
    const file = await findTenantFile(req.params.id, req.tenantId);
    if (!file) {
      return res.status(404).json({ error: 'File not found in your organisation.' });
    }

    // 1. Collect all storage objects for every version of this file
    const { data: versions } = await supabaseAdmin
      .from('file_versions')
      .select('storage_path')
      .eq('file_id', file.id)
      .eq('tenant_id', req.tenantId);

    const paths = (versions || []).map((v) => v.storage_path).filter(Boolean);

    if (paths.length > 0) {
      const { error: storageErr } = await supabaseAdmin.storage
        .from(env.storageBucket)
        .remove(paths);
      if (storageErr) {
        console.error('[Delete] Storage remove error:', storageErr.message);
      }
    }

    // 2. Delete file record (cascades to file_versions and share_links)
    const { error: deleteErr } = await supabaseAdmin
      .from('files')
      .delete()
      .eq('id', file.id)
      .eq('tenant_id', req.tenantId);

    if (deleteErr) {
      return res.status(500).json({ error: 'Failed to delete file.' });
    }

    // 3. Log Delete activity (file_name is stored separately so log stays readable)
    await logActivity({
      tenantId: req.tenantId,
      userId: req.user.id,
      fileId: null,
      fileName: file.original_name,
      action: ACTIVITY_ACTIONS.DELETE,
      details: `Deleted file and ${paths.length} stored version(s)`,
    });

    const updatedUsage = await calculateTenantUsage(req.tenantId);
    return res.json({
      message: `${file.original_name} deleted successfully.`,
      usage: updatedUsage,
    });
  } catch (err) {
    console.error('[Delete] Error:', err.message);
    return res.status(500).json({ error: 'Failed to delete file.' });
  }
});

module.exports = router;
