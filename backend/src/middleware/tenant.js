// Tenant isolation & role-based authorization middleware.
// Verifies that the logged-in user is actually a member of the requested tenant.
const { supabaseAdmin } = require('../config/supabase');
const { TENANT_ROLES } = require('../config/systemConfig');

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

async function verifyMembership(req, res, next, tenantId) {
  if (!tenantId || !isValidUuid(tenantId)) {
    return res.status(400).json({ error: 'A valid tenant ID is required.' });
  }

  try {
    const { data: membership, error } = await supabaseAdmin
      .from('tenant_members')
      .select('id, tenant_id, role')
      .eq('tenant_id', tenantId)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (error) {
      console.error('[TenantMiddleware] DB error:', error.message);
      return res.status(500).json({ error: 'Failed to verify tenant membership.' });
    }

    if (!membership) {
      return res.status(403).json({
        error: 'Access denied. You are not a member of this organisation.',
      });
    }

    req.tenantId = tenantId;
    req.tenantRole = membership.role;
    return next();
  } catch (err) {
    console.error('[TenantMiddleware] Unexpected error:', err.message);
    return res.status(500).json({ error: 'Failed to verify tenant membership.' });
  }
}

function requireTenantMember(req, res, next) {
  const tenantId = req.headers['x-tenant-id'];
  return verifyMembership(req, res, next, tenantId);
}

function requireTenantMemberByParam(req, res, next) {
  const tenantId = req.params.id;
  return verifyMembership(req, res, next, tenantId);
}

function requireTenantOwner(req, res, next) {
  if (req.tenantRole !== TENANT_ROLES.OWNER) {
    return res.status(403).json({
      error: 'Only the workspace owner is permitted to perform this action.',
    });
  }
  return next();
}

module.exports = {
  isValidUuid,
  requireTenantMember,
  requireTenantMemberByParam,
  requireTenantOwner,
};
