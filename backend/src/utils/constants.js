// ============================================================
// CampusDrive — Central System Parameters Configuration File
// ALL official Problem 3 hackathon values live together here.
// ============================================================

const PROBLEM_NUMBER = 'Problem 3 - CampusDrive: Multi-Tenant SaaS File Vault';

// Storage quota per tenant: 15 MB
const TENANT_QUOTA_MB = 15;
const TENANT_QUOTA_BYTES = TENANT_QUOTA_MB * 1024 * 1024; // 15,728,640 bytes

// Share-link expiry: 10 minutes
const SHARE_LINK_TTL_MINUTES = 10;
const SHARE_LINK_TTL_MS = SHARE_LINK_TTL_MINUTES * 60 * 1000; // 600,000 ms

// Maximum stored versions per file: 3
const MAX_FILE_VERSIONS = 3;

// Allowed file types ONLY: PDF, PNG, JPG, and DOCX (all others rejected)
const ALLOWED_FILE_TYPES = {
  pdf: ['application/pdf'],
  png: ['image/png'],
  jpg: ['image/jpeg', 'image/jpg'],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
};

const ALLOWED_EXTENSIONS = Object.keys(ALLOWED_FILE_TYPES);

// Supported tenant member roles
const TENANT_ROLES = {
  OWNER: 'owner',
  MEMBER: 'member',
};

// Required activity log event names
const ACTIVITY_ACTIONS = {
  UPLOAD: 'Upload',
  DOWNLOAD: 'Download',
  SHARE: 'Share',
  RESTORE: 'Restore',
  DELETE: 'Delete',
};

module.exports = {
  PROBLEM_NUMBER,
  TENANT_QUOTA_MB,
  TENANT_QUOTA_BYTES,
  SHARE_LINK_TTL_MINUTES,
  SHARE_LINK_TTL_MS,
  MAX_FILE_VERSIONS,
  ALLOWED_FILE_TYPES,
  ALLOWED_EXTENSIONS,
  TENANT_ROLES,
  ACTIVITY_ACTIONS,
};
