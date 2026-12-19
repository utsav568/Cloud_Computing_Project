// Helper to calculate a tenant's exact storage usage across ALL stored file versions.
const { supabaseAdmin } = require('../config/supabase');
const { TENANT_QUOTA_BYTES } = require('../utils/constants');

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

  // Count ALL stored versions for this tenant
  const { data: versions, error: versionsError } = await supabaseAdmin
    .from('file_versions')
    .select('size_bytes, file_id')
    .eq('tenant_id', tenantId);

  if (versionsError) {
    throw new Error(`Failed to calculate storage usage: ${versionsError.message}`);
  }

  const usedBytes = (versions || []).reduce(
    (sum, v) => sum + Number(v.size_bytes || 0),
    0
  );
  const remainingBytes = Math.max(0, maxBytes - usedBytes);
  const uniqueFileIds = new Set((versions || []).map((v) => v.file_id));
  const percentUsed =
    maxBytes > 0 ? Math.min(100, Number(((usedBytes / maxBytes) * 100).toFixed(2))) : 0;

  return {
    tenantId: tenant.id,
    tenantName: tenant.name,
    usedBytes,
    maxBytes,
    remainingBytes,
    percentUsed,
    fileCount: uniqueFileIds.size,
    versionCount: (versions || []).length,
  };
}

module.exports = { calculateTenantUsage };
