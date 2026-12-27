// Helper to compute exact tenant storage usage.
// Counts UNIQUE storage objects inside the tenant (SHA-256 deduplication means
// identical content stored multiple times in the SAME tenant counts only ONCE).
const { supabaseAdmin } = require('../config/supabase');
const { TENANT_QUOTA_BYTES } = require('../config/systemConfig');

function getQuotaWarning(percentUsed) {
  if (percentUsed >= 100) return 'full';
  if (percentUsed >= 90) return 'critical';
  if (percentUsed >= 75) return 'warning';
  return 'none';
}

async function calculateTenantUsage(tenantId) {
  const { data: tenant, error: tenantError } = await supabaseAdmin
    .from('tenants')
    .select('id, name, storage_quota_bytes')
    .eq('id', tenantId)
    .single();

  if (tenantError || !tenant) {
    throw new Error('Tenant not found.');
  }

  const maxBytes = Number(tenant.storage_quota_bytes) || TENANT_QUOTA_BYTES;

  // Fetch ALL stored versions for this tenant
  const { data: versions, error: versionsError } = await supabaseAdmin
    .from('file_versions')
    .select('size_bytes, file_id, storage_path, content_hash')
    .eq('tenant_id', tenantId);

  if (versionsError) {
    throw new Error(`Failed to calculate storage usage: ${versionsError.message}`);
  }

  const allVersions = versions || [];
  let logicalBytes = 0;
  const uniqueObjects = new Map(); // storage_path -> size_bytes
  const uniqueFileIds = new Set();

  for (const v of allVersions) {
    const size = Number(v.size_bytes || 0);
    logicalBytes += size;
    uniqueFileIds.add(v.file_id);
    if (v.storage_path && !uniqueObjects.has(v.storage_path)) {
      uniqueObjects.set(v.storage_path, size);
    }
  }

  let usedBytes = 0;
  for (const size of uniqueObjects.values()) {
    usedBytes += size;
  }

  const deduplicatedSavedBytes = Math.max(0, logicalBytes - usedBytes);
  const remainingBytes = Math.max(0, maxBytes - usedBytes);
  const percentUsed =
    maxBytes > 0 ? Math.min(100, Number(((usedBytes / maxBytes) * 100).toFixed(2))) : 0;

  return {
    tenantId: tenant.id,
    tenantName: tenant.name,
    usedBytes,
    logicalBytes,
    deduplicatedSavedBytes,
    maxBytes,
    remainingBytes,
    percentUsed,
    quotaWarning: getQuotaWarning(percentUsed),
    fileCount: uniqueFileIds.size,
    versionCount: allVersions.length,
    uniqueObjectCount: uniqueObjects.size,
  };
}

module.exports = { calculateTenantUsage, getQuotaWarning };
