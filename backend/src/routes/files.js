// File vault routes (ALL protected by Auth + Tenant Membership verification):
// GET    /api/files                                -> List files (search, filter, sort)
// POST   /api/files                                -> Upload file (SHA-256 dedup, 15 MB quota, max 3 versions, mutex)
// GET    /api/files/:id                            -> Single file details + metadata
// GET    /api/files/:id/download                   -> Download active version
// GET    /api/files/:id/preview                    -> Inline preview (PDF/PNG/JPG)
// GET    /api/files/:id/versions                   -> View version history (up to 3)
// GET    /api/files/:id/versions/:versionId/download -> Download a specific version
// POST   /api/files/:id/restore                    -> Restore version (body: { versionId } or { versionNumber })
// POST   /api/files/:id/versions/:versionId/restore -> Restore version (legacy URL param)
// POST   /api/files/:id/share                      -> Generate 10-min expiring share link
// GET    /api/files/:id/shares                     -> View share links for a file
// POST   /api/files/:id/ai-analyze                 -> Optional AI PDF summary/tags/keywords
// DELETE /api/files/:id                            -> Delete file & unreferenced storage objects
const express = require('express');
const crypto = require('crypto');
const { supabaseAdmin } = require('../config/supabase');
const { env } = require('../config/env');
const { requireAuth } = require('../middleware/auth');
const { isValidUuid, requireTenantMember } = require('../middleware/tenant');
const { handleSingleFileUpload } = require('../middleware/upload');
const { uploadLimiter } = require('../middleware/rateLimit');
const { sanitizeFilename } = require('../utils/fileValidation');
const { calculateTenantUsage } = require('../utils/usage');
const { withTenantLock } = require('../utils/tenantLock');
const { removeUnreferencedStorageObjects } = require('../utils/storageCleanup');
const { logActivity } = require('../utils/activity');
const { analyzePdfBuffer } = require('../services/aiService');
const {
  MAX_FILE_VERSIONS,
  SHARE_LINK_TTL_MINUTES,
  SHARE_LINK_TTL_MS,
  TENANT_ROLES,
  ACTIVITY_ACTIONS,
} = require('../config/systemConfig');

const router = express.Router();

router.use(requireAuth, requireTenantMember);

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function findTenantFile(fileId, tenantId) {
  if (!isValidUuid(fileId)) return null;
  const { data, error } = await supabaseAdmin
    .from('files')
    .select('*, profiles:uploaded_by ( full_name, email )')
    .eq('id', fileId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

async function getTenantPolicy(tenantId) {
  const { data } = await supabaseAdmin
    .from('tenants')
    .select('allow_member_share, allow_member_delete')
    .eq('id', tenantId)
    .maybeSingle();
  return {
    allowMemberShare: data?.allow_member_share !== false,
    allowMemberDelete: Boolean(data?.allow_member_delete),
  };
}

// GET /api/files (supports ?search=, ?type=, ?sort=name|date|size, ?order=asc|desc)
router.get('/', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim().toLowerCase();
    const typeFilter = String(req.query.type || '').trim().toLowerCase();
    const sortBy = String(req.query.sort || 'date').toLowerCase();
    const order = String(req.query.order || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';

    const { data: files, error } = await supabaseAdmin
      .from('files')
      .select('*, profiles:uploaded_by ( full_name, email )')
      .eq('tenant_id', req.tenantId)
      .order('updated_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: 'Failed to load files.' });
    }

    const { data: versions } = await supabaseAdmin
      .from('file_versions')
      .select('file_id, size_bytes, is_deduplicated, content_hash')
      .eq('tenant_id', req.tenantId);

    const versionStats = {};
    for (const v of versions || []) {
      if (!versionStats[v.file_id]) {
        versionStats[v.file_id] = { count: 0, totalBytes: 0, hasDedup: false };
      }
      versionStats[v.file_id].count += 1;
      versionStats[v.file_id].totalBytes += Number(v.size_bytes || 0);
      if (v.is_deduplicated) versionStats[v.file_id].hasDedup = true;
    }

    let result = (files || []).map((f) => ({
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
      isDeduplicated: Boolean(versionStats[f.id]?.hasDedup),
      downloadCount: Number(f.download_count || 0),
      aiSummary: f.ai_summary || null,
      aiTags: f.ai_tags || [],
      aiKeywords: f.ai_keywords || [],
      uploadedByName: f.profiles?.full_name || 'Member',
      uploadedByEmail: f.profiles?.email || '',
      createdAt: f.created_at,
      updatedAt: f.updated_at,
    }));

    if (search) {
      result = result.filter(
        (f) =>
          f.originalName.toLowerCase().includes(search) ||
          f.extension.toLowerCase().includes(search) ||
          (f.aiTags || []).some((t) => t.toLowerCase().includes(search))
      );
    }

    if (typeFilter && typeFilter !== 'all') {
      const normalized = typeFilter === 'jpeg' ? 'jpg' : typeFilter;
      result = result.filter((f) => f.extension.toLowerCase() === normalized);
    }

    const dir = order === 'asc' ? 1 : -1;
    result.sort((a, b) => {
      if (sortBy === 'name') {
        return a.originalName.localeCompare(b.originalName) * dir;
      }
      if (sortBy === 'size') {
        return (a.currentSizeBytes - b.currentSizeBytes) * dir;
      }
      return (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * dir;
    });

    return res.json({ files: result });
  } catch (err) {
    console.error('[ListFiles] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load files.' });
  }
});

// POST /api/files (Serialized per tenant via withTenantLock to stop quota race conditions)
router.post('/', uploadLimiter, handleSingleFileUpload, async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please choose a file to upload (field name: file).' });
  }

  const safeName = sanitizeFilename(req.file.originalname);
  const ext = req.file.validatedExtension;
  const mimeType = req.file.validatedMimeType;
  const newFileSize = req.file.size;
  const requestedFileId = req.body.fileId ? String(req.body.fileId).trim() : null;
  const contentHash = crypto
    .createHash('sha256')
    .update(req.file.buffer)
    .digest('hex');

  try {
    const responsePayload = await withTenantLock(req.tenantId, async () => {
      // 1. Check if this upload creates a new version of an existing file
      let existingFile = null;
      if (requestedFileId) {
        existingFile = await findTenantFile(requestedFileId, req.tenantId);
        if (!existingFile) {
          return {
            status: 404,
            body: { error: 'Target file not found in your organisation.' },
          };
        }
      } else {
        const { data: matchByName } = await supabaseAdmin
          .from('files')
          .select('*')
          .eq('tenant_id', req.tenantId)
          .ilike('original_name', safeName)
          .maybeSingle();
        if (matchByName) existingFile = matchByName;
      }

      // 2. Inspect existing versions for this file
      let existingVersions = [];
      if (existingFile) {
        const { data: versionRows, error: vErr } = await supabaseAdmin
          .from('file_versions')
          .select('id, version_number, storage_path, size_bytes, content_hash')
          .eq('file_id', existingFile.id)
          .eq('tenant_id', req.tenantId)
          .order('version_number', { ascending: true });

        if (vErr) {
          return { status: 500, body: { error: 'Failed to check existing file versions.' } };
        }
        existingVersions = versionRows || [];
      }

      // 3. Determine if older version(s) will be evicted (strictly keep max 3 versions)
      const overflowCount = Math.max(0, existingVersions.length + 1 - MAX_FILE_VERSIONS);
      const versionsToEvict = existingVersions.slice(0, overflowCount);
      const evictedIdsSet = new Set(versionsToEvict.map((v) => v.id));

      // 4. Tenant-scoped SHA-256 deduplication check (NEVER cross-tenant!)
      const { data: tenantVersions } = await supabaseAdmin
        .from('file_versions')
        .select('id, storage_path, size_bytes, content_hash')
        .eq('tenant_id', req.tenantId);

      const allTenantVersions = tenantVersions || [];
      const survivingVersions = allTenantVersions.filter((v) => !evictedIdsSet.has(v.id));

      // Find an existing identical object in THIS tenant (prefer surviving ones)
      const dedupMatch =
        survivingVersions.find((v) => v.content_hash === contentHash && v.storage_path) ||
        null;

      const isDeduplicated = Boolean(dedupMatch);

      // Compute exact UNIQUE storage bytes currently used vs after eviction + upload
      const currentUniqueObjects = new Map();
      for (const v of allTenantVersions) {
        if (v.storage_path && !currentUniqueObjects.has(v.storage_path)) {
          currentUniqueObjects.set(v.storage_path, Number(v.size_bytes || 0));
        }
      }
      const survivingUniqueObjects = new Map();
      for (const v of survivingVersions) {
        if (v.storage_path && !survivingUniqueObjects.has(v.storage_path)) {
          survivingUniqueObjects.set(v.storage_path, Number(v.size_bytes || 0));
        }
      }

      const usage = await calculateTenantUsage(req.tenantId);
      const usedAfterEviction = [...survivingUniqueObjects.values()].reduce(
        (sum, s) => sum + s,
        0
      );
      const reclaimedBytes = Math.max(0, usage.usedBytes - usedAfterEviction);
      const addedPhysicalBytes = isDeduplicated ? 0 : newFileSize;
      const projectedUsedBytes = usedAfterEviction + addedPhysicalBytes;

      if (projectedUsedBytes > usage.maxBytes) {
        const exceededByBytes = projectedUsedBytes - usage.maxBytes;
        return {
          status: 413,
          body: {
            error: 'Storage quota exceeded',
            quota: usage.maxBytes,
            used: usage.usedBytes,
            remaining: usage.remainingBytes,
            requested: newFileSize,
            exceededBy: exceededByBytes,
            reclaimedOldVersionBytes: reclaimedBytes,
            projectedUsed: projectedUsedBytes,
            message: `Storage quota exceeded! Used: ${formatBytes(usage.usedBytes)}, Remaining: ${formatBytes(usage.remainingBytes)}, Requested: ${formatBytes(newFileSize)}, Limit: ${formatBytes(usage.maxBytes)}.`,
            usage,
          },
        };
      }

      // 5. Create logical file record if this is a brand new file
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
            download_count: 0,
          })
          .select('*')
          .single();

        if (createFileError || !createdFile) {
          return { status: 500, body: { error: 'Failed to save file metadata.' } };
        }
        fileRecord = createdFile;
      } else {
        const maxExistingVersion = existingVersions.reduce(
          (max, v) => Math.max(max, v.version_number),
          0
        );
        nextVersionNumber = maxExistingVersion + 1;
      }

      // 6. Upload to private Supabase Storage ONLY if not deduplicated
      const storagePath = isDeduplicated
        ? dedupMatch.storage_path
        : `tenants/${req.tenantId}/files/${fileRecord.id}/v${nextVersionNumber}-${crypto.randomUUID()}.${ext}`;

      if (!isDeduplicated) {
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
          return {
            status: 500,
            body: { error: `Cloud storage upload failed: ${uploadError.message}` },
          };
        }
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
          content_hash: contentHash,
          is_deduplicated: isDeduplicated,
          uploaded_by: req.user.id,
        })
        .select('*')
        .single();

      if (versionInsertError || !newVersion) {
        if (!isDeduplicated) {
          await supabaseAdmin.storage.from(env.storageBucket).remove([storagePath]);
        }
        if (!existingFile) {
          await supabaseAdmin.from('files').delete().eq('id', fileRecord.id);
        }
        return { status: 500, body: { error: 'Failed to save file version metadata.' } };
      }

      // 8. Point parent file record to newly created version
      const { data: updatedFile } = await supabaseAdmin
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

      // 9. Evict oldest versions beyond 3 (DB first, then remove unreferenced objects)
      let removedVersions = [];
      if (versionsToEvict.length > 0) {
        const candidatePaths = versionsToEvict.map((v) => v.storage_path);
        const idsToRemove = versionsToEvict.map((v) => v.id);

        const { error: dbRemoveErr } = await supabaseAdmin
          .from('file_versions')
          .delete()
          .in('id', idsToRemove)
          .eq('tenant_id', req.tenantId);

        if (dbRemoveErr) {
          console.error('[Upload] Failed removing old version from DB:', dbRemoveErr.message);
        } else {
          removedVersions = versionsToEvict.map((v) => v.version_number);
          await removeUnreferencedStorageObjects(req.tenantId, candidatePaths);
        }
      }

      // 10. Activity log
      const notes = [];
      if (isDeduplicated) notes.push('deduplicated via SHA-256 (0 extra storage used)');
      if (removedVersions.length > 0) {
        notes.push(`auto-removed old version v${removedVersions.join(', v')}`);
      }
      const suffix = notes.length ? ` (${notes.join('; ')})` : '';

      await logActivity({
        tenantId: req.tenantId,
        userId: req.user.id,
        fileId: fileRecord.id,
        fileName: fileRecord.original_name,
        action: ACTIVITY_ACTIONS.UPLOAD,
        details: `Uploaded v${nextVersionNumber} (${formatBytes(newFileSize)})${suffix}`,
      });

      const updatedUsage = await calculateTenantUsage(req.tenantId);

      return {
        status: existingFile ? 200 : 201,
        headers: {
          'X-Content-Hash': contentHash,
          'X-Deduplicated': isDeduplicated ? 'true' : 'false',
        },
        body: {
          message: existingFile
            ? `New version v${nextVersionNumber} uploaded!${suffix}`
            : isDeduplicated
            ? 'File uploaded (deduplicated via SHA-256 — 0 extra storage used)!'
            : 'File uploaded successfully!',
          file: {
            id: (updatedFile || fileRecord).id,
            originalName: (updatedFile || fileRecord).original_name,
            extension: (updatedFile || fileRecord).extension,
            mimeType: (updatedFile || fileRecord).mime_type,
            currentVersionId: newVersion.id,
            currentVersionNumber: nextVersionNumber,
            currentSizeBytes: newFileSize,
            contentHash,
            isDeduplicated,
            updatedAt: (updatedFile || fileRecord).updated_at,
          },
          deduplicated: isDeduplicated,
          removedOldVersions: removedVersions,
          usage: updatedUsage,
        },
      };
    });

    if (responsePayload.headers) {
      for (const [k, v] of Object.entries(responsePayload.headers)) {
        res.setHeader(k, v);
      }
    }
    return res.status(responsePayload.status).json(responsePayload.body);
  } catch (err) {
    console.error('[Upload] Unexpected error:', err.message);
    return res.status(500).json({ error: 'File upload failed. Please try again.' });
  }
});

// GET /api/files/:id — single file details
router.get('/:id', async (req, res) => {
  try {
    const file = await findTenantFile(req.params.id, req.tenantId);
    if (!file) {
      return res.status(404).json({ error: 'File not found in your organisation.' });
    }

    const { data: versions } = await supabaseAdmin
      .from('file_versions')
      .select(
        'id, version_number, size_bytes, mime_type, content_hash, is_deduplicated, created_at, profiles:uploaded_by ( full_name )'
      )
      .eq('file_id', file.id)
      .eq('tenant_id', req.tenantId)
      .order('version_number', { ascending: false });

    const currentVersion = (versions || []).find((v) => v.id === file.current_version_id);

    return res.json({
      file: {
        id: file.id,
        tenantId: file.tenant_id,
        originalName: file.original_name,
        mimeType: file.mime_type,
        extension: file.extension,
        currentVersionId: file.current_version_id,
        currentVersionNumber: file.current_version_number,
        currentSizeBytes: Number(file.current_size_bytes),
        contentHash: currentVersion?.content_hash || null,
        isDeduplicated: Boolean(currentVersion?.is_deduplicated),
        downloadCount: Number(file.download_count || 0),
        versionCount: (versions || []).length,
        maxVersions: MAX_FILE_VERSIONS,
        aiSummary: file.ai_summary || null,
        aiTags: file.ai_tags || [],
        aiKeywords: file.ai_keywords || [],
        aiUpdatedAt: file.ai_updated_at || null,
        uploadedByName: file.profiles?.full_name || 'Member',
        uploadedByEmail: file.profiles?.email || '',
        createdAt: file.created_at,
        updatedAt: file.updated_at,
      },
      versions: (versions || []).map((v) => ({
        id: v.id,
        versionNumber: v.version_number,
        sizeBytes: Number(v.size_bytes),
        mimeType: v.mime_type,
        contentHash: v.content_hash || null,
        isDeduplicated: Boolean(v.is_deduplicated),
        uploadedByName: v.profiles?.full_name || 'Member',
        isCurrent: v.id === file.current_version_id,
        createdAt: v.created_at,
      })),
    });
  } catch (err) {
    console.error('[GetFile] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load file details.' });
  }
});

// Shared helper to stream a version from private Supabase Storage
async function sendVersionBytes(req, res, file, version, { inline = false } = {}) {
  const { data: blob, error: dlErr } = await supabaseAdmin.storage
    .from(env.storageBucket)
    .download(version.storage_path);

  if (dlErr || !blob) {
    console.error('[Download] Storage error:', dlErr?.message);
    return res.status(500).json({ error: 'Failed to retrieve file from cloud storage.' });
  }

  const buffer = Buffer.from(await blob.arrayBuffer());

  if (!inline) {
    await Promise.allSettled([
      supabaseAdmin
        .from('files')
        .update({ download_count: Number(file.download_count || 0) + 1 })
        .eq('id', file.id)
        .eq('tenant_id', req.tenantId),
      logActivity({
        tenantId: req.tenantId,
        userId: req.user.id,
        fileId: file.id,
        fileName: file.original_name,
        action: ACTIVITY_ACTIONS.DOWNLOAD,
        details: `Downloaded v${version.version_number}`,
      }),
    ]);
  }

  const disposition = inline ? 'inline' : 'attachment';
  res.setHeader('Content-Type', version.mime_type || file.mime_type);
  res.setHeader(
    'Content-Disposition',
    `${disposition}; filename="${sanitizeFilename(file.original_name)}"`
  );
  res.setHeader('Cache-Control', 'private, max-age=60');
  return res.send(buffer);
}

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

    return sendVersionBytes(req, res, file, version, { inline: false });
  } catch (err) {
    console.error('[Download] Unexpected error:', err.message);
    return res.status(500).json({ error: 'Failed to download file.' });
  }
});

// GET /api/files/:id/preview (authenticated inline stream for PDF/PNG/JPG)
router.get('/:id/preview', async (req, res) => {
  try {
    const file = await findTenantFile(req.params.id, req.tenantId);
    if (!file || !file.current_version_id) {
      return res.status(404).json({ error: 'File not found in your organisation.' });
    }

    if (!['pdf', 'png', 'jpg'].includes(file.extension)) {
      return res.status(415).json({
        error: 'Inline browser preview is supported for PDF, PNG, and JPG files only.',
      });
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

    return sendVersionBytes(req, res, file, version, { inline: true });
  } catch (err) {
    console.error('[Preview] Error:', err.message);
    return res.status(500).json({ error: 'Failed to preview file.' });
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
        'id, version_number, size_bytes, mime_type, content_hash, is_deduplicated, created_at, profiles:uploaded_by ( full_name )'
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
        extension: file.extension,
        currentVersionId: file.current_version_id,
        currentVersionNumber: file.current_version_number,
        maxVersions: MAX_FILE_VERSIONS,
      },
      versions: (versions || []).map((v) => ({
        id: v.id,
        versionNumber: v.version_number,
        sizeBytes: Number(v.size_bytes),
        mimeType: v.mime_type,
        contentHash: v.content_hash || null,
        isDeduplicated: Boolean(v.is_deduplicated),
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

// GET /api/files/:id/versions/:versionId/download
router.get('/:id/versions/:versionId/download', async (req, res) => {
  try {
    const file = await findTenantFile(req.params.id, req.tenantId);
    if (!file) {
      return res.status(404).json({ error: 'File not found in your organisation.' });
    }
    if (!isValidUuid(req.params.versionId)) {
      return res.status(400).json({ error: 'Invalid version ID.' });
    }

    const { data: version, error: vErr } = await supabaseAdmin
      .from('file_versions')
      .select('storage_path, version_number, mime_type')
      .eq('id', req.params.versionId)
      .eq('file_id', file.id)
      .eq('tenant_id', req.tenantId)
      .maybeSingle();

    if (vErr || !version) {
      return res.status(404).json({ error: 'File version not found.' });
    }

    return sendVersionBytes(req, res, file, version, { inline: false });
  } catch (err) {
    console.error('[VersionDownload] Error:', err.message);
    return res.status(500).json({ error: 'Failed to download file version.' });
  }
});

// Shared restore logic (OWNER only)
async function handleRestoreVersion(req, res, { versionId, versionNumber }) {
  if (req.tenantRole !== TENANT_ROLES.OWNER) {
    return res.status(403).json({
      error: 'Only the workspace owner can restore previous file versions.',
    });
  }

  try {
    const file = await findTenantFile(req.params.id, req.tenantId);
    if (!file) {
      return res.status(404).json({ error: 'File not found in your organisation.' });
    }

    let query = supabaseAdmin
      .from('file_versions')
      .select('id, version_number, size_bytes, mime_type')
      .eq('file_id', file.id)
      .eq('tenant_id', req.tenantId);

    if (versionId) {
      if (!isValidUuid(versionId)) {
        return res.status(400).json({ error: 'Invalid version ID.' });
      }
      query = query.eq('id', versionId);
    } else if (versionNumber !== undefined) {
      query = query.eq('version_number', Number(versionNumber));
    } else {
      return res.status(400).json({ error: 'Please specify versionId or versionNumber.' });
    }

    const { data: targetVersion, error: vErr } = await query.maybeSingle();

    if (vErr || !targetVersion) {
      return res.status(404).json({ error: 'File version not found.' });
    }

    if (file.current_version_id === targetVersion.id) {
      return res.json({
        message: `v${targetVersion.version_number} is already the active version.`,
        currentVersionId: targetVersion.id,
        currentVersionNumber: targetVersion.version_number,
      });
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

    const usage = await calculateTenantUsage(req.tenantId);
    return res.json({
      message: `Restored ${file.original_name} to version v${targetVersion.version_number}.`,
      currentVersionId: targetVersion.id,
      currentVersionNumber: targetVersion.version_number,
      usage,
    });
  } catch (err) {
    console.error('[Restore] Error:', err.message);
    return res.status(500).json({ error: 'Failed to restore file version.' });
  }
}

router.post('/:id/restore', (req, res) =>
  handleRestoreVersion(req, res, {
    versionId: req.body?.versionId,
    versionNumber: req.body?.versionNumber,
  })
);

router.post('/:id/versions/:versionId/restore', (req, res) =>
  handleRestoreVersion(req, res, { versionId: req.params.versionId })
);

// POST /api/files/:id/share (expires in EXACTLY 10 minutes)
router.post('/:id/share', async (req, res) => {
  try {
    if (req.tenantRole !== TENANT_ROLES.OWNER) {
      const policy = await getTenantPolicy(req.tenantId);
      if (!policy.allowMemberShare) {
        return res.status(403).json({
          error: 'Share link creation is disabled for members by the workspace owner.',
        });
      }
    }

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
      .select('id, token, expires_at, revoked_at, downloads_count, created_at')
      .eq('file_id', file.id)
      .eq('tenant_id', req.tenantId)
      .order('created_at', { ascending: false })
      .limit(15);

    if (error) {
      return res.status(500).json({ error: 'Failed to load share links.' });
    }

    const baseUrl = env.publicBackendUrl || `${req.protocol}://${req.get('host')}`;
    const nowMs = Date.now();

    return res.json({
      links: (links || []).map((l) => {
        const isExpired = nowMs >= new Date(l.expires_at).getTime();
        const isRevoked = Boolean(l.revoked_at);
        return {
          id: l.id,
          token: l.token,
          url: `${baseUrl}/s/${l.token}`,
          expiresAt: l.expires_at,
          revokedAt: l.revoked_at,
          isExpired,
          isRevoked,
          isActive: !isExpired && !isRevoked,
          downloadsCount: Number(l.downloads_count || 0),
          createdAt: l.created_at,
        };
      }),
    });
  } catch (err) {
    console.error('[ListShares] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load share links.' });
  }
});

// POST /api/files/:id/ai-analyze (Bonus 4: Optional AI PDF summary/tags/keywords)
router.post('/:id/ai-analyze', async (req, res) => {
  try {
    const file = await findTenantFile(req.params.id, req.tenantId);
    if (!file || !file.current_version_id) {
      return res.status(404).json({ error: 'File not found in your organisation.' });
    }

    if (file.extension !== 'pdf') {
      return res.status(400).json({
        error: 'AI analysis is currently available for PDF files only.',
      });
    }

    const { data: version, error: vErr } = await supabaseAdmin
      .from('file_versions')
      .select('storage_path')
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
      return res.status(500).json({ error: 'Failed to read PDF from cloud storage.' });
    }

    const buffer = Buffer.from(await blob.arrayBuffer());
    const analysis = await analyzePdfBuffer(buffer, file.original_name);

    const updatedAt = new Date().toISOString();
    await supabaseAdmin
      .from('files')
      .update({
        ai_summary: analysis.summary,
        ai_tags: analysis.tags,
        ai_keywords: analysis.keywords,
        ai_updated_at: updatedAt,
      })
      .eq('id', file.id)
      .eq('tenant_id', req.tenantId);

    return res.json({
      fileId: file.id,
      ...analysis,
      aiUpdatedAt: updatedAt,
    });
  } catch (err) {
    console.error('[AIAnalyze] Error:', err.message);
    return res.status(500).json({ error: 'AI analysis is currently unavailable.' });
  }
});

// DELETE /api/files/:id (Owner always; Member only if policy allows)
router.delete('/:id', async (req, res) => {
  try {
    if (req.tenantRole !== TENANT_ROLES.OWNER) {
      const policy = await getTenantPolicy(req.tenantId);
      if (!policy.allowMemberDelete) {
        return res.status(403).json({
          error: 'Only the workspace owner can delete files.',
        });
      }
    }

    const outcome = await withTenantLock(req.tenantId, async () => {
      const file = await findTenantFile(req.params.id, req.tenantId);
      if (!file) {
        return { status: 404, body: { error: 'File not found in your organisation.' } };
      }

      const { data: versions } = await supabaseAdmin
        .from('file_versions')
        .select('storage_path')
        .eq('file_id', file.id)
        .eq('tenant_id', req.tenantId);

      const candidatePaths = (versions || []).map((v) => v.storage_path).filter(Boolean);

      // Delete DB record first (cascades to file_versions & share_links)
      const { error: deleteErr } = await supabaseAdmin
        .from('files')
        .delete()
        .eq('id', file.id)
        .eq('tenant_id', req.tenantId);

      if (deleteErr) {
        return { status: 500, body: { error: 'Failed to delete file.' } };
      }

      // Now remove storage objects that are no longer referenced by any other file/version in this tenant
      const { removedPaths, keptPaths } = await removeUnreferencedStorageObjects(
        req.tenantId,
        candidatePaths
      );

      await logActivity({
        tenantId: req.tenantId,
        userId: req.user.id,
        fileId: null,
        fileName: file.original_name,
        action: ACTIVITY_ACTIONS.DELETE,
        details: `Deleted file (${removedPaths.length} cloud object(s) removed${
          keptPaths.length > 0 ? `, ${keptPaths.length} shared dedup object(s) kept` : ''
        })`,
      });

      const updatedUsage = await calculateTenantUsage(req.tenantId);
      return {
        status: 200,
        body: {
          message: `${file.original_name} deleted successfully.`,
          removedObjects: removedPaths.length,
          usage: updatedUsage,
        },
      };
    });

    return res.status(outcome.status).json(outcome.body);
  } catch (err) {
    console.error('[Delete] Error:', err.message);
    return res.status(500).json({ error: 'Failed to delete file.' });
  }
});

module.exports = router;
