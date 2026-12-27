// Reference-counted storage object deletion helper.
// Because SHA-256 deduplication allows multiple file_versions within the SAME tenant
// to share one storage_path, we only delete an object from Supabase Storage when NO
// remaining file_versions row in this tenant still references it.
const { supabaseAdmin } = require('../config/supabase');
const { env } = require('../config/env');

async function removeUnreferencedStorageObjects(tenantId, candidatePaths) {
  const uniqueCandidates = [...new Set((candidatePaths || []).filter(Boolean))];
  if (uniqueCandidates.length === 0) return { removedPaths: [], keptPaths: [] };

  const { data: stillReferenced, error } = await supabaseAdmin
    .from('file_versions')
    .select('storage_path')
    .eq('tenant_id', tenantId)
    .in('storage_path', uniqueCandidates);

  if (error) {
    console.error('[StorageCleanup] Reference check failed:', error.message);
    return { removedPaths: [], keptPaths: uniqueCandidates };
  }

  const referencedSet = new Set((stillReferenced || []).map((r) => r.storage_path));
  const pathsToDelete = uniqueCandidates.filter((p) => !referencedSet.has(p));
  const keptPaths = uniqueCandidates.filter((p) => referencedSet.has(p));

  if (pathsToDelete.length > 0) {
    const { error: removeErr } = await supabaseAdmin.storage
      .from(env.storageBucket)
      .remove(pathsToDelete);
    if (removeErr) {
      console.error('[StorageCleanup] Storage remove error:', removeErr.message);
    }
  }

  return { removedPaths: pathsToDelete, keptPaths };
}

module.exports = { removeUnreferencedStorageObjects };
