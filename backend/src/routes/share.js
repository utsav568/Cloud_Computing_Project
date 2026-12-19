// Public expiring share link route: GET /s/:token
// Anyone with a valid, unexpired token can download the file.
// After exactly 10 minutes, this endpoint blocks downloads with HTTP 410 Gone.
const express = require('express');
const { supabaseAdmin } = require('../config/supabase');
const { env } = require('../config/env');
const { sanitizeFilename } = require('../utils/fileValidation');
const { logActivity } = require('../utils/activity');
const { ACTIVITY_ACTIONS } = require('../utils/constants');

const router = express.Router();

function sendShareError(req, res, statusCode, title, message, extra = {}) {
  const acceptsHtml = req.headers.accept && req.headers.accept.includes('text/html');
  if (acceptsHtml) {
    return res
      .status(statusCode)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} - CampusDrive</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f4f6fb; color: #1e293b; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 16px; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 32px; max-width: 440px; width: 100%; text-align: center; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06); }
    .badge { display: inline-block; background: #fee2e2; color: #b91c1c; font-weight: 600; font-size: 12px; padding: 4px 10px; border-radius: 999px; margin-bottom: 12px; }
    h1 { font-size: 20px; margin: 0 0 10px; }
    p { font-size: 14px; color: #475569; line-height: 1.5; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">HTTP ${statusCode}</div>
    <h1>${title}</h1>
    <p>${message}</p>
  </div>
</body>
</html>`);
  }
  return res.status(statusCode).json({ error: message, ...extra });
}

router.get('/:token', async (req, res) => {
  const token = String(req.params.token || '').trim();
  if (!token) {
    return sendShareError(req, res, 400, 'Invalid Link', 'Invalid share link token.');
  }

  try {
    // 1. Find the share link record in PostgreSQL
    const { data: shareLink, error: linkError } = await supabaseAdmin
      .from('share_links')
      .select('id, file_id, tenant_id, expires_at')
      .eq('token', token)
      .maybeSingle();

    if (linkError) {
      return sendShareError(req, res, 500, 'Server Error', 'Failed to verify share link.');
    }

    if (!shareLink) {
      return sendShareError(
        req,
        res,
        404,
        'Link Not Found',
        'Share link not found or the file has been deleted.'
      );
    }

    // 2. Strictly enforce 10-minute expiration
    const nowMs = Date.now();
    const expiresMs = new Date(shareLink.expires_at).getTime();

    if (nowMs >= expiresMs) {
      return sendShareError(
        req,
        res,
        410,
        'Share Link Expired',
        'This share link has expired. CampusDrive links are valid for 10 minutes only.',
        { expiredAt: shareLink.expires_at }
      );
    }

    // 3. Look up the file and its active version
    const { data: file, error: fileError } = await supabaseAdmin
      .from('files')
      .select('id, tenant_id, original_name, mime_type, current_version_id')
      .eq('id', shareLink.file_id)
      .eq('tenant_id', shareLink.tenant_id)
      .maybeSingle();

    if (fileError || !file || !file.current_version_id) {
      return sendShareError(
        req,
        res,
        404,
        'File Unavailable',
        'The shared file is no longer available.'
      );
    }

    const { data: version, error: versionError } = await supabaseAdmin
      .from('file_versions')
      .select('storage_path, version_number, mime_type')
      .eq('id', file.current_version_id)
      .eq('tenant_id', shareLink.tenant_id)
      .single();

    if (versionError || !version) {
      return res.status(404).json({ error: 'File version not found.' });
    }

    // 4. Download file bytes from the private Supabase Storage bucket
    const { data: blob, error: dlError } = await supabaseAdmin.storage
      .from(env.storageBucket)
      .download(version.storage_path);

    if (dlError || !blob) {
      return res.status(500).json({ error: 'Failed to retrieve file from cloud storage.' });
    }

    const buffer = Buffer.from(await blob.arrayBuffer());

    // 5. Log Download activity in the tenant's activity log
    await logActivity({
      tenantId: shareLink.tenant_id,
      userId: null,
      fileId: file.id,
      fileName: file.original_name,
      action: ACTIVITY_ACTIONS.DOWNLOAD,
      details: `Downloaded v${version.version_number} via public expiring share link (anonymous)`,
    });

    res.setHeader('Content-Type', version.mime_type || file.mime_type);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeFilename(file.original_name)}"`
    );
    return res.send(buffer);
  } catch (err) {
    console.error('[ShareDownload] Unexpected error:', err.message);
    return res.status(500).json({ error: 'Failed to process share link.' });
  }
});

module.exports = router;
