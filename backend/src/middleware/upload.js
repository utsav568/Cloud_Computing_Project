// Multer upload middleware.
// Holds uploaded file briefly in memory so we can validate type, check the 15 MB
// tenant quota, and upload directly to private Supabase Object Storage.
const multer = require('multer');
const { TENANT_QUOTA_BYTES } = require('../utils/constants');
const { validateFileType } = require('../utils/fileValidation');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: TENANT_QUOTA_BYTES, // Single file can never be larger than the 15 MB quota
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const result = validateFileType(file.originalname, file.mimetype);
    if (!result.valid) {
      const err = new Error(result.error);
      err.statusCode = 400;
      return cb(err, false);
    }
    file.validatedExtension = result.extension;
    file.validatedMimeType = result.mimeType;
    return cb(null, true);
  },
});

function handleSingleFileUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: 'File is too large. Maximum tenant storage quota is 15 MB.',
        });
      }
      return res.status(400).json({ error: err.message });
    }

    return res.status(err.statusCode || 400).json({ error: err.message });
  });
}

module.exports = { handleSingleFileUpload };
