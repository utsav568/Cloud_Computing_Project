// Tenant management routes:
// POST /api/tenants                           -> Register a new organisation (creator = owner)
// POST /api/tenants/join                      -> Join an existing organisation using invite code
// GET  /api/tenants/:id                       -> View tenant info, invite code, and members
// POST /api/tenants/:id/invite-code/regenerate -> Owner regenerates the invite code
// GET  /api/tenants/:id/usage                 -> REQUIRED: Used & remaining storage quota (15 MB)
// GET  /api/tenants/:id/activity              -> Activity log history for this tenant
const express = require('express');
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth } = require('../middleware/auth');
const { requireTenantMemberByParam } = require('../middleware/tenant');
const { generateInviteCode } = require('../utils/inviteCode');
const { calculateTenantUsage } = require('../utils/usage');
const { TENANT_QUOTA_BYTES } = require('../utils/constants');

const router = express.Router();

// Helper that retries once if a randomly generated invite code collides
async function createUniqueInviteCode() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateInviteCode();
    const { data } = await supabaseAdmin
      .from('tenants')
      .select('id')
      .eq('invite_code', code)
      .maybeSingle();
    if (!data) return code;
  }
  throw new Error('Could not generate a unique invitation code.');
}

// POST /api/tenants (Tenant Signup)
router.post('/', requireAuth, async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name || name.length < 2 || name.length > 80) {
    return res.status(400).json({
      error: 'Organisation / department name must be between 2 and 80 characters.',
    });
  }

  try {
    const inviteCode = await createUniqueInviteCode();

    // 1. Insert the new tenant with default 15 MB quota
    const { data: tenant, error: tenantError } = await supabaseAdmin
      .from('tenants')
      .insert({
        name,
        invite_code: inviteCode,
        owner_id: req.user.id,
        storage_quota_bytes: TENANT_QUOTA_BYTES,
      })
      .select('id, name, invite_code, owner_id, storage_quota_bytes, created_at')
      .single();

    if (tenantError) {
      console.error('[CreateTenant] Error:', tenantError.message);
      return res.status(500).json({ error: 'Failed to create organisation.' });
    }

    // 2. Make the creator the tenant OWNER
    const { error: memberError } = await supabaseAdmin
      .from('tenant_members')
      .insert({
        tenant_id: tenant.id,
        user_id: req.user.id,
        role: 'owner',
      });

    if (memberError) {
      await supabaseAdmin.from('tenants').delete().eq('id', tenant.id);
      return res.status(500).json({ error: 'Failed to assign tenant owner.' });
    }

    return res.status(201).json({
      tenant: {
        id: tenant.id,
        name: tenant.name,
        inviteCode: tenant.invite_code,
        ownerId: tenant.owner_id,
        storageQuotaBytes: Number(tenant.storage_quota_bytes),
        role: 'owner',
        createdAt: tenant.created_at,
      },
    });
  } catch (err) {
    console.error('[CreateTenant] Unexpected error:', err.message);
    return res.status(500).json({ error: 'Failed to create organisation.' });
  }
});

// POST /api/tenants/join (Join via Invite Code)
router.post('/join', requireAuth, async (req, res) => {
  const inviteCode = String(req.body.inviteCode || '').trim().toUpperCase();
  if (!inviteCode) {
    return res.status(400).json({ error: 'Please enter an invitation code.' });
  }

  try {
    const { data: tenant, error: findError } = await supabaseAdmin
      .from('tenants')
      .select('id, name, invite_code, owner_id, storage_quota_bytes, created_at')
      .eq('invite_code', inviteCode)
      .maybeSingle();

    if (findError) {
      return res.status(500).json({ error: 'Failed to validate invitation code.' });
    }

    if (!tenant) {
      return res.status(404).json({ error: 'Invalid invitation code. Please check and try again.' });
    }

    // Check if already a member
    const { data: existing } = await supabaseAdmin
      .from('tenant_members')
      .select('id, role')
      .eq('tenant_id', tenant.id)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (existing) {
      return res.status(200).json({
        message: 'You are already a member of this organisation.',
        tenant: {
          id: tenant.id,
          name: tenant.name,
          inviteCode: tenant.invite_code,
          ownerId: tenant.owner_id,
          storageQuotaBytes: Number(tenant.storage_quota_bytes),
          role: existing.role,
          createdAt: tenant.created_at,
        },
      });
    }

    const { error: joinError } = await supabaseAdmin
      .from('tenant_members')
      .insert({
        tenant_id: tenant.id,
        user_id: req.user.id,
        role: 'member',
      });

    if (joinError) {
      return res.status(500).json({ error: 'Failed to join organisation.' });
    }

    return res.status(200).json({
      message: `Joined ${tenant.name} successfully!`,
      tenant: {
        id: tenant.id,
        name: tenant.name,
        inviteCode: tenant.invite_code,
        ownerId: tenant.owner_id,
        storageQuotaBytes: Number(tenant.storage_quota_bytes),
        role: 'member',
        createdAt: tenant.created_at,
      },
    });
  } catch (err) {
    console.error('[JoinTenant] Unexpected error:', err.message);
    return res.status(500).json({ error: 'Failed to join organisation.' });
  }
});

// GET /api/tenants/:id (Tenant Details + Members)
router.get('/:id', requireAuth, requireTenantMemberByParam, async (req, res) => {
  try {
    const { data: tenant, error: tenantError } = await supabaseAdmin
      .from('tenants')
      .select('id, name, invite_code, owner_id, storage_quota_bytes, created_at')
      .eq('id', req.tenantId)
      .single();

    if (tenantError || !tenant) {
      return res.status(404).json({ error: 'Organisation not found.' });
    }

    const { data: members, error: membersError } = await supabaseAdmin
      .from('tenant_members')
      .select('role, joined_at, profiles ( id, full_name, email )')
      .eq('tenant_id', req.tenantId)
      .order('joined_at', { ascending: true });

    if (membersError) {
      return res.status(500).json({ error: 'Failed to load organisation members.' });
    }

    return res.json({
      tenant: {
        id: tenant.id,
        name: tenant.name,
        inviteCode: tenant.invite_code,
        ownerId: tenant.owner_id,
        storageQuotaBytes: Number(tenant.storage_quota_bytes),
        role: req.tenantRole,
        createdAt: tenant.created_at,
      },
      members: (members || []).map((m) => ({
        id: m.profiles?.id,
        fullName: m.profiles?.full_name || 'Unknown',
        email: m.profiles?.email || '',
        role: m.role,
        joinedAt: m.joined_at,
      })),
    });
  } catch (err) {
    console.error('[GetTenant] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load organisation details.' });
  }
});

// POST /api/tenants/:id/invite-code/regenerate (Owner only)
router.post(
  '/:id/invite-code/regenerate',
  requireAuth,
  requireTenantMemberByParam,
  async (req, res) => {
    if (req.tenantRole !== 'owner') {
      return res.status(403).json({
        error: 'Only the organisation owner can regenerate the invitation code.',
      });
    }

    try {
      const newCode = await createUniqueInviteCode();
      const { data: updated, error } = await supabaseAdmin
        .from('tenants')
        .update({ invite_code: newCode })
        .eq('id', req.tenantId)
        .select('invite_code')
        .single();

      if (error) {
        return res.status(500).json({ error: 'Failed to regenerate invitation code.' });
      }

      return res.json({ inviteCode: updated.invite_code });
    } catch (err) {
      console.error('[RegenerateInvite] Error:', err.message);
      return res.status(500).json({ error: 'Failed to regenerate invitation code.' });
    }
  }
);

// GET /api/tenants/:id/usage (REQUIRED endpoint)
router.get('/:id/usage', requireAuth, requireTenantMemberByParam, async (req, res) => {
  try {
    const usage = await calculateTenantUsage(req.tenantId);
    return res.json(usage);
  } catch (err) {
    console.error('[Usage] Error:', err.message);
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/tenants/:id/activity
router.get('/:id/activity', requireAuth, requireTenantMemberByParam, async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('activity_logs')
      .select(
        'id, action, file_id, file_name, details, created_at, profiles ( full_name, email )'
      )
      .eq('tenant_id', req.tenantId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      return res.status(500).json({ error: 'Failed to load activity logs.' });
    }

    return res.json({
      logs: (data || []).map((row) => ({
        id: row.id,
        action: row.action,
        fileId: row.file_id,
        fileName: row.file_name || 'Deleted file',
        details: row.details || '',
        actorName: row.profiles?.full_name || 'Shared Link',
        actorEmail: row.profiles?.email || '',
        createdAt: row.created_at,
      })),
    });
  } catch (err) {
    console.error('[Activity] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load activity logs.' });
  }
});

module.exports = router;
