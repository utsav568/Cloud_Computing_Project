// ============================================================
// CampusDrive — Central System Parameters Configuration
// College: ABES Engineering College, Ghaziabad
// Subject: Fundamental Cloud Computing (25VA302) | Problem 3
//
// ALL strict system parameters live in this single source of truth.
// Do NOT alter these hackathon values.
// ============================================================

const PROBLEM_NUMBER = 3;
const PROBLEM_TITLE = 'Problem 3 - CampusDrive: Multi-Tenant SaaS File Vault';

// Storage quota per tenant: exactly 15 MB
const TENANT_QUOTA_MB = 15;
const TENANT_QUOTA_BYTES = TENANT_QUOTA_MB * 1024 * 1024; // 15,728,640 bytes

// Share-link expiry: exactly 10 minutes
const SHARE_LINK_TTL_MINUTES = 10;
const SHARE_LINK_TTL_MS = SHARE_LINK_TTL_MINUTES * 60 * 1000; // 600,000 ms

// Maximum stored versions per file: exactly 3 (older versions auto-deleted)
const MAX_FILE_VERSIONS = 3;

// Allowed file formats ONLY: PDF, PNG, JPG, DOCX
const ALLOWED_FILE_TYPES = {
  pdf: ['application/pdf'],
  png: ['image/png'],
  jpg: ['image/jpeg', 'image/jpg'],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
};

const ALLOWED_EXTENSIONS = Object.keys(ALLOWED_FILE_TYPES);

// Supported tenant roles
const TENANT_ROLES = {
  OWNER: 'owner',
  MEMBER: 'member',
};

// Tracked activity log actions
const ACTIVITY_ACTIONS = {
  TENANT_CREATED: 'Tenant Created',
  MEMBER_JOINED: 'Member Joined',
  UPLOAD: 'Upload',
  DOWNLOAD: 'Download',
  SHARE: 'Share',
  RESTORE: 'Restore',
  DELETE: 'Delete',
};

// Default private Supabase Storage bucket name
const DEFAULT_STORAGE_BUCKET = 'campusdrive';

// Safe subset exposed to frontend via GET /api/config
function getPublicSystemConfig() {
  return {
    problemNumber: PROBLEM_NUMBER,
    problemTitle: PROBLEM_TITLE,
    tenantQuotaMB: TENANT_QUOTA_MB,
    tenantQuotaBytes: TENANT_QUOTA_BYTES,
    shareLinkTTLMinutes: SHARE_LINK_TTL_MINUTES,
    shareLinkTTLSeconds: SHARE_LINK_TTL_MINUTES * 60,
    maxFileVersions: MAX_FILE_VERSIONS,
    allowedExtensions: ALLOWED_EXTENSIONS,
    allowedMimeTypes: ALLOWED_FILE_TYPES,
    roles: Object.values(TENANT_ROLES),
    activityActions: Object.values(ACTIVITY_ACTIONS),
    deduplicationAlgorithm: 'SHA-256',
  };
}

module.exports = {
  PROBLEM_NUMBER,
  PROBLEM_TITLE,
  TENANT_QUOTA_MB,
  TENANT_QUOTA_BYTES,
  SHARE_LINK_TTL_MINUTES,
  SHARE_LINK_TTL_MS,
  MAX_FILE_VERSIONS,
  ALLOWED_FILE_TYPES,
  ALLOWED_EXTENSIONS,
  TENANT_ROLES,
  ACTIVITY_ACTIONS,
  DEFAULT_STORAGE_BUCKET,
  getPublicSystemConfig,
};
