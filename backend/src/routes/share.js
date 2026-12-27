// Public expiring share link route: GET /s/:token
// Anyone with a valid, unexpired, unrevoked token can download the file.
// Expired or revoked links return HTTP 410 Gone. Invalid links return HTTP 404.
const express = require('express');
const { supabaseAdmin } = require('../config/supabase');
const { env } = require('../config/env');
const { sanitizeFilename } = require('../utils/fileValidation');
const { logActivity } = require('../utils/activity');
const { ACTIVITY_ACTIONS } = require('../config/systemConfig');
const { shareLimiter } = require('../middleware/rateLimit');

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
    body { font-family: system-ui, -apple-system, sans-serif; background: #f0f5ff; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 16px; }
    .card { background: #fff; border: 1px solid #dbeafe; border-radius: 16px; padding: 36px; max-width: 440px; width: 100%; text-align: center; box-shadow: 0 12px 32px rgba(37, 99, 235, 0.08); }
    .badge { display: inline-block; background: #fee2e2; color: #b91c1c; font-weight: 700; font-size: 12px; padding: 4px 12px; border-radius: 999px; margin-bottom: 14px; }
    h1 { font-size: 22px; margin: 0 0 10px; }
    p { font-size: 14px; color: #475569; line-height: 1.6; margin: 0; }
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

router.get('/:token', shareLimiter, async (req, res) => {
  const token = String(req.params.token || '').trim();
  if (!token || token.length < 16) {
    return sendShareError(req, res, 404, 'Link Not Found', 'Share link not found or invalid.');
  }

  if (!supabaseAdmin) {
    return sendShareError(req, res, 503, 'Service Unavailable', 'Storage service is not configured.');
  }

  try {
    const { data: shareLink, error: linkError } = await supabaseAdmin
      .from('share_links')
      .select('id, file_id, tenant_id, expires_at, revoked_at, downloads_count')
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

    if (shareLink.revoked_at) {
      return sendShareError(
        req,
        res,
        410,
        'Share Link Revoked',
        'This share link has been revoked by the workspace.',
        { revokedAt: shareLink.revoked_at }
      );
    }

    // Strictly enforce 10-minute expiration on backend
    const nowMs = Date.now();
    const expiresMs = new Date(shareLink.expires_at).getTime();

    if (nowMs >= expiresMs) {
      return sendShareError(
        req,
        res,
        410,
        'Share Link Expired',
        'This share link has expired. CampusDrive links are valid for exactly 10 minutes.',
        { expiredAt: shareLink.expires_at }
      );
    }

    const { data: file, error: fileError } = await supabaseAdmin
      .from('files')
      .select('id, tenant_id, original_name, mime_type, current_version_id, download_count')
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
      return sendShareError(req, res, 404, 'Version Unavailable', 'File version not found.');
    }

    const { data: blob, error: dlError } = await supabaseAdmin.storage
      .from(env.storageBucket)
      .download(version.storage_path);

    if (dlError || !blob) {
      return sendShareError(req, res, 500, 'Download Failed', 'Failed to retrieve file from cloud storage.');
    }

    const buffer = Buffer.from(await blob.arrayBuffer());

    // Best-effort counters
    await Promise.allSettled([
      supabaseAdmin
        .from('share_links')
        .update({ downloads_count: Number(shareLink.downloads_count || 0) + 1 })
        .eq('id', shareLink.id),
      supabaseAdmin
        .from('files')
        .update({ download_count: Number(file.download_count || 0) + 1 })
        .eq('id', file.id)
        .eq('tenant_id', shareLink.tenant_id),
      logActivity({
        tenantId: shareLink.tenant_id,
        userId: null,
        fileId: file.id,
        fileName: file.original_name,
        action: ACTIVITY_ACTIONS.DOWNLOAD,
        details: `Downloaded v${version.version_number} via public expiring share link`,
      }),
    ]);

    res.setHeader('Content-Type', version.mime_type || file.mime_type);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeFilename(file.original_name)}"`
    );
    res.setHeader('Cache-Control', 'no-store');
    return res.send(buffer);
  } catch (err) {
    console.error('[ShareDownload] Unexpected error:', err.message);
    return sendShareError(req, res, 500, 'Server Error', 'Failed to process share link.');
  }
});

module.exports = router;
