// Validates uploaded files strictly against PDF, PNG, JPG, and DOCX rules.
const path = require('path');
const { ALLOWED_FILE_TYPES } = require('./constants');

function getNormalizedExtension(originalName) {
  const rawExt = path.extname(originalName || '').toLowerCase().replace('.', '');
  if (rawExt === 'jpeg') return 'jpg';
  return rawExt;
}

function validateFileType(originalName, mimeType) {
  const ext = getNormalizedExtension(originalName);
  const allowedMimes = ALLOWED_FILE_TYPES[ext];

  if (!allowedMimes) {
    return {
      valid: false,
      error: 'Unsupported file type. Only PDF, PNG, JPG, and DOCX files are allowed.',
    };
  }

  // Some browsers send generic octet-stream for DOCX on Windows, so check extension carefully
  const normalizedMime = (mimeType || '').toLowerCase();
  const isDocxFallback =
    ext === 'docx' && normalizedMime === 'application/octet-stream';

  if (!allowedMimes.includes(normalizedMime) && !isDocxFallback) {
    return {
      valid: false,
      error: `File MIME type (${normalizedMime || 'unknown'}) does not match .${ext.toUpperCase()} format.`,
    };
  }

  return {
    valid: true,
    extension: ext,
    mimeType: allowedMimes[0],
  };
}

// Removes unsafe characters from file names used in HTTP headers / display
function sanitizeFilename(name) {
  const base = path.basename(name || 'file').trim();
  return base.replace(/[\r\n"]/g, '_').slice(0, 180) || 'file';
}

module.exports = {
  getNormalizedExtension,
  validateFileType,
  sanitizeFilename,
};
