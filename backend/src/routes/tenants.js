// Tenant management, analytics, sharing, invitations & activity routes:
// GET    /api/tenants                          -> List all user's workspaces
// POST   /api/tenants                          -> Create new workspace (creator = owner)
// POST   /api/tenants/join                     -> Join workspace using invitation code
// GET    /api/tenants/:id                      -> Workspace info + members
// PATCH  /api/tenants/:id                      -> Update workspace settings (owner only)
// GET    /api/tenants/:id/members              -> List workspace members
// DELETE /api/tenants/:id/members/:memberId    -> Remove member (owner only)
// POST   /api/tenants/:id/invite-code/regenerate -> Regenerate invite code (owner only)
// GET    /api/tenants/:id/invitations          -> List invitation history (owner only)
// POST   /api/tenants/:id/invitations          -> Create a new active invite code (owner only)
// GET    /api/tenants/:id/usage                -> REQUIRED: 15 MB quota stats (dedup-aware)
// GET    /api/tenants/:id/activity             -> Activity logs
// GET    /api/tenants/:id/activities           -> Activity logs (prompt alias + filtering)
// GET    /api/tenants/:id/analytics            -> Real DB analytics for charts
// GET    /api/tenants/:id/shares               -> List all share links in workspace
// DELETE /api/tenants/:id/shares/:shareId      -> Revoke a share link
const express = require('express');
const { supabaseAdmin } = require('../config/supabase');
const { env } = require('../config/env');
const { requireAuth } = require('../middleware/auth');
const {
  isValidUuid,
  requireTenantMemberByParam,
  requireTenantOwner,
} = require('../middleware/tenant');
const { generateInviteCode } = require('../utils/inviteCode');
const { calculateTenantUsage } = require('../utils/usage');
const { logActivity } = require('../utils/activity');
const {
  TENANT_QUOTA_BYTES,
  TENANT_ROLES,
  ACTIVITY_ACTIONS,
} = require('../config/systemConfig');

const router = express.Router();

async function createUniqueInviteCode() {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateInviteCode();
    const { data } = await supabaseAdmin
      .from('tenants')
      .select('id')
      .eq('invite_code', code)
      .maybeSingle();
    if (!data) {
      const { data: invData } = await supabaseAdmin
        .from('invitations')
        .select('id')
        .eq('code', code)
        .maybeSingle();
      if (!invData) return code;
    }
  }
  throw new Error('Could not generate a unique invitation code.');
}

function formatTenant(tenant, role) {
  return {
    id: tenant.id,
    name: tenant.name,
    description: tenant.description || '',
    inviteCode: tenant.invite_code,
    ownerId: tenant.owner_id,
    storageQuotaBytes: Number(tenant.storage_quota_bytes),
    allowMemberShare: tenant.allow_member_share !== false,
    allowMemberDelete: Boolean(tenant.allow_member_delete),
    role,
    createdAt: tenant.created_at,
  };
}

// GET /api/tenants — list all tenants current user belongs to
router.get('/', requireAuth, async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('tenant_members')
      .select(
        'role, joined_at, tenants ( id, name, description, invite_code, owner_id, storage_quota_bytes, allow_member_share, allow_member_delete, created_at )'
      )
      .eq('user_id', req.user.id)
      .order('joined_at', { ascending: true });

    if (error) {
      return res.status(500).json({ error: 'Failed to load workspaces.' });
    }

    const tenants = (data || [])
      .filter((row) => row.tenants)
      .map((row) => ({
        ...formatTenant(row.tenants, row.role),
        joinedAt: row.joined_at,
      }));

    return res.json({ tenants });
  } catch (err) {
    console.error('[ListTenants] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load workspaces.' });
  }
});

// POST /api/tenants (Create Workspace)
router.post('/', requireAuth, async (req, res) => {
  const name = String(req.body.name || '').trim();
  const description = String(req.body.description || '').trim().slice(0, 240);
  if (!name || name.length < 2 || name.length > 80) {
    return res.status(400).json({
      error: 'Organisation / department name must be between 2 and 80 characters.',
    });
  }

  try {
    const inviteCode = await createUniqueInviteCode();

    const { data: tenant, error: tenantError } = await supabaseAdmin
      .from('tenants')
      .insert({
        name,
        description,
        invite_code: inviteCode,
        owner_id: req.user.id,
        storage_quota_bytes: TENANT_QUOTA_BYTES,
        allow_member_share: true,
        allow_member_delete: false,
      })
      .select(
        'id, name, description, invite_code, owner_id, storage_quota_bytes, allow_member_share, allow_member_delete, created_at'
      )
      .single();

    if (tenantError || !tenant) {
      console.error('[CreateTenant] Error:', tenantError?.message);
      return res.status(500).json({ error: 'Failed to create organisation.' });
    }

    const { error: memberError } = await supabaseAdmin
      .from('tenant_members')
      .insert({
        tenant_id: tenant.id,
        user_id: req.user.id,
        role: TENANT_ROLES.OWNER,
      });

    if (memberError) {
      await supabaseAdmin.from('tenants').delete().eq('id', tenant.id);
      return res.status(500).json({ error: 'Failed to assign tenant owner.' });
    }

    // Track in invitations table (best effort)
    await supabaseAdmin.from('invitations').insert({
      tenant_id: tenant.id,
      code: inviteCode,
      created_by: req.user.id,
      is_active: true,
    });

    await logActivity({
      tenantId: tenant.id,
      userId: req.user.id,
      fileName: tenant.name,
      action: ACTIVITY_ACTIONS.TENANT_CREATED,
      details: `Created workspace "${tenant.name}" with 15 MB quota`,
    });

    return res.status(201).json({
      tenant: formatTenant(tenant, TENANT_ROLES.OWNER),
    });
  } catch (err) {
    console.error('[CreateTenant] Unexpected error:', err.message);
    return res.status(500).json({ error: 'Failed to create organisation.' });
  }
});

// POST /api/tenants/join (Join via Invite Code)
router.post('/join', requireAuth, async (req, res) => {
  const inviteCode = String(req.body.inviteCode || req.body.code || '')
    .trim()
    .toUpperCase();
  if (!inviteCode) {
    return res.status(400).json({ error: 'Please enter an invitation code.' });
  }

  try {
    // Check invitations table first, fallback to tenants.invite_code
    let tenant = null;
    let invitationRecord = null;

    const { data: inv } = await supabaseAdmin
      .from('invitations')
      .select('id, tenant_id, code, is_active, uses_count')
      .eq('code', inviteCode)
      .maybeSingle();

    if (inv) {
      if (!inv.is_active) {
        return res.status(410).json({
          error: 'This invitation code has been revoked by the workspace owner.',
        });
      }
      invitationRecord = inv;
      const { data: foundTenant } = await supabaseAdmin
        .from('tenants')
        .select(
          'id, name, description, invite_code, owner_id, storage_quota_bytes, allow_member_share, allow_member_delete, created_at'
        )
        .eq('id', inv.tenant_id)
        .maybeSingle();
      tenant = foundTenant;
    } else {
      const { data: foundTenant, error: findError } = await supabaseAdmin
        .from('tenants')
        .select(
          'id, name, description, invite_code, owner_id, storage_quota_bytes, allow_member_share, allow_member_delete, created_at'
        )
        .eq('invite_code', inviteCode)
        .maybeSingle();

      if (findError) {
        return res.status(500).json({ error: 'Failed to validate invitation code.' });
      }
      tenant = foundTenant;
    }

    if (!tenant) {
      return res.status(404).json({ error: 'Invalid invitation code. Please check and try again.' });
    }

    const { data: existing } = await supabaseAdmin
      .from('tenant_members')
      .select('id, role')
      .eq('tenant_id', tenant.id)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (existing) {
      return res.status(200).json({
        message: 'You are already a member of this organisation.',
        tenant: formatTenant(tenant, existing.role),
      });
    }

    const { error: joinError } = await supabaseAdmin
      .from('tenant_members')
      .insert({
        tenant_id: tenant.id,
        user_id: req.user.id,
        role: TENANT_ROLES.MEMBER,
      });

    if (joinError) {
      return res.status(500).json({ error: 'Failed to join organisation.' });
    }

    if (invitationRecord) {
      await supabaseAdmin
        .from('invitations')
        .update({ uses_count: Number(invitationRecord.uses_count || 0) + 1 })
        .eq('id', invitationRecord.id);
    }

    await logActivity({
      tenantId: tenant.id,
      userId: req.user.id,
      fileName: tenant.name,
      action: ACTIVITY_ACTIONS.MEMBER_JOINED,
      details: `Joined workspace as member using invite code ${inviteCode}`,
    });

    return res.status(200).json({
      message: `Joined ${tenant.name} successfully!`,
      tenant: formatTenant(tenant, TENANT_ROLES.MEMBER),
    });
  } catch (err) {
    console.error('[JoinTenant] Unexpected error:', err.message);
    return res.status(500).json({ error: 'Failed to join organisation.' });
  }
});

// GET /api/tenants/:id
router.get('/:id', requireAuth, requireTenantMemberByParam, async (req, res) => {
  try {
    const { data: tenant, error: tenantError } = await supabaseAdmin
      .from('tenants')
      .select(
        'id, name, description, invite_code, owner_id, storage_quota_bytes, allow_member_share, allow_member_delete, created_at'
      )
      .eq('id', req.tenantId)
      .single();

    if (tenantError || !tenant) {
      return res.status(404).json({ error: 'Organisation not found.' });
    }

    const { data: members, error: membersError } = await supabaseAdmin
      .from('tenant_members')
      .select('id, role, joined_at, profiles ( id, full_name, email, department )')
      .eq('tenant_id', req.tenantId)
      .order('joined_at', { ascending: true });

    if (membersError) {
      return res.status(500).json({ error: 'Failed to load organisation members.' });
    }

    return res.json({
      tenant: formatTenant(tenant, req.tenantRole),
      members: (members || []).map((m) => ({
        membershipId: m.id,
        id: m.profiles?.id,
        fullName: m.profiles?.full_name || 'Unknown',
        email: m.profiles?.email || '',
        department: m.profiles?.department || '',
        role: m.role,
        joinedAt: m.joined_at,
      })),
    });
  } catch (err) {
    console.error('[GetTenant] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load organisation details.' });
  }
});

// PATCH /api/tenants/:id (Owner only — update workspace name, description, policies)
router.patch(
  '/:id',
  requireAuth,
  requireTenantMemberByParam,
  requireTenantOwner,
  async (req, res) => {
    const updates = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (name.length < 2 || name.length > 80) {
        return res.status(400).json({
          error: 'Workspace name must be between 2 and 80 characters.',
        });
      }
      updates.name = name;
    }
    if (req.body.description !== undefined) {
      updates.description = String(req.body.description).trim().slice(0, 240);
    }
    if (req.body.allowMemberShare !== undefined) {
      updates.allow_member_share = Boolean(req.body.allowMemberShare);
    }
    if (req.body.allowMemberDelete !== undefined) {
      updates.allow_member_delete = Boolean(req.body.allowMemberDelete);
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No valid settings provided.' });
    }

    updates.updated_at = new Date().toISOString();

    try {
      const { data: updated, error } = await supabaseAdmin
        .from('tenants')
        .update(updates)
        .eq('id', req.tenantId)
        .select(
          'id, name, description, invite_code, owner_id, storage_quota_bytes, allow_member_share, allow_member_delete, created_at'
        )
        .single();

      if (error || !updated) {
        return res.status(500).json({ error: 'Failed to update workspace settings.' });
      }

      return res.json({
        message: 'Workspace settings updated.',
        tenant: formatTenant(updated, req.tenantRole),
      });
    } catch (err) {
      console.error('[UpdateTenant] Error:', err.message);
      return res.status(500).json({ error: 'Failed to update workspace settings.' });
    }
  }
);

// GET /api/tenants/:id/members
router.get('/:id/members', requireAuth, requireTenantMemberByParam, async (req, res) => {
  try {
    const { data: members, error } = await supabaseAdmin
      .from('tenant_members')
      .select('id, role, joined_at, profiles ( id, full_name, email, department )')
      .eq('tenant_id', req.tenantId)
      .order('joined_at', { ascending: true });

    if (error) {
      return res.status(500).json({ error: 'Failed to load workspace members.' });
    }

    return res.json({
      members: (members || []).map((m) => ({
        membershipId: m.id,
        id: m.profiles?.id,
        fullName: m.profiles?.full_name || 'Unknown',
        email: m.profiles?.email || '',
        department: m.profiles?.department || '',
        role: m.role,
        joinedAt: m.joined_at,
      })),
    });
  } catch (err) {
    console.error('[ListMembers] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load workspace members.' });
  }
});

// DELETE /api/tenants/:id/members/:memberId (Owner only)
router.delete(
  '/:id/members/:memberId',
  requireAuth,
  requireTenantMemberByParam,
  requireTenantOwner,
  async (req, res) => {
    const memberId = req.params.memberId;
    if (!isValidUuid(memberId)) {
      return res.status(400).json({ error: 'Invalid member user ID.' });
    }
    if (memberId === req.user.id) {
      return res.status(400).json({ error: 'Workspace owner cannot remove themselves.' });
    }

    try {
      const { data: target } = await supabaseAdmin
        .from('tenant_members')
        .select('id, role')
        .eq('tenant_id', req.tenantId)
        .eq('user_id', memberId)
        .maybeSingle();

      if (!target) {
        return res.status(404).json({ error: 'Member not found in this workspace.' });
      }
      if (target.role === TENANT_ROLES.OWNER) {
        return res.status(400).json({ error: 'Cannot remove workspace owner.' });
      }

      const { error } = await supabaseAdmin
        .from('tenant_members')
        .delete()
        .eq('id', target.id)
        .eq('tenant_id', req.tenantId);

      if (error) {
        return res.status(500).json({ error: 'Failed to remove member.' });
      }

      return res.json({ message: 'Member removed from workspace.' });
    } catch (err) {
      console.error('[RemoveMember] Error:', err.message);
      return res.status(500).json({ error: 'Failed to remove member.' });
    }
  }
);

// POST /api/tenants/:id/invite-code/regenerate (Owner only)
router.post(
  '/:id/invite-code/regenerate',
  requireAuth,
  requireTenantMemberByParam,
  requireTenantOwner,
  async (req, res) => {
    try {
      const newCode = await createUniqueInviteCode();

      // Revoke old active invitations
      await supabaseAdmin
        .from('invitations')
        .update({ is_active: false, revoked_at: new Date().toISOString() })
        .eq('tenant_id', req.tenantId)
        .eq('is_active', true);

      const { data: updated, error } = await supabaseAdmin
        .from('tenants')
        .update({ invite_code: newCode, updated_at: new Date().toISOString() })
        .eq('id', req.tenantId)
        .select('invite_code')
        .single();

      if (error || !updated) {
        return res.status(500).json({ error: 'Failed to regenerate invitation code.' });
      }

      await supabaseAdmin.from('invitations').insert({
        tenant_id: req.tenantId,
        code: newCode,
        created_by: req.user.id,
        is_active: true,
      });

      return res.json({ inviteCode: updated.invite_code });
    } catch (err) {
      console.error('[RegenerateInvite] Error:', err.message);
      return res.status(500).json({ error: 'Failed to regenerate invitation code.' });
    }
  }
);

// GET /api/tenants/:id/invitations (Owner only)
router.get(
  '/:id/invitations',
  requireAuth,
  requireTenantMemberByParam,
  requireTenantOwner,
  async (req, res) => {
    try {
      const { data, error } = await supabaseAdmin
        .from('invitations')
        .select('id, code, is_active, uses_count, created_at, revoked_at')
        .eq('tenant_id', req.tenantId)
        .order('created_at', { ascending: false })
        .limit(25);

      if (error) {
        return res.status(500).json({ error: 'Failed to load invitations.' });
      }

      return res.json({
        invitations: (data || []).map((inv) => ({
          id: inv.id,
          code: inv.code,
          isActive: inv.is_active,
          usesCount: inv.uses_count,
          createdAt: inv.created_at,
          revokedAt: inv.revoked_at,
        })),
      });
    } catch (err) {
      console.error('[ListInvitations] Error:', err.message);
      return res.status(500).json({ error: 'Failed to load invitations.' });
    }
  }
);

// POST /api/tenants/:id/invitations (Owner only — create additional active invite code)
router.post(
  '/:id/invitations',
  requireAuth,
  requireTenantMemberByParam,
  requireTenantOwner,
  async (req, res) => {
    try {
      const code = await createUniqueInviteCode();
      const { data: inv, error } = await supabaseAdmin
        .from('invitations')
        .insert({
          tenant_id: req.tenantId,
          code,
          created_by: req.user.id,
          is_active: true,
        })
        .select('id, code, is_active, uses_count, created_at')
        .single();

      if (error || !inv) {
        return res.status(500).json({ error: 'Failed to create invitation code.' });
      }

      return res.status(201).json({
        invitation: {
          id: inv.id,
          code: inv.code,
          isActive: inv.is_active,
          usesCount: inv.uses_count,
          createdAt: inv.created_at,
        },
      });
    } catch (err) {
      console.error('[CreateInvitation] Error:', err.message);
      return res.status(500).json({ error: 'Failed to create invitation code.' });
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

// Shared activity log fetcher
async function handleActivityLogs(req, res) {
  try {
    const actionFilter = req.query.action ? String(req.query.action).trim() : '';
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));

    let query = supabaseAdmin
      .from('activity_logs')
      .select(
        'id, tenant_id, user_id, action, file_id, file_name, details, created_at, profiles ( full_name, email )'
      )
      .eq('tenant_id', req.tenantId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (actionFilter && actionFilter !== 'all') {
      query = query.eq('action', actionFilter);
    }

    const { data, error } = await query;

    if (error) {
      return res.status(500).json({ error: 'Failed to load activity logs.' });
    }

    return res.json({
      logs: (data || []).map((row) => ({
        id: row.id,
        tenantId: row.tenant_id,
        userId: row.user_id,
        action: row.action,
        fileId: row.file_id,
        fileName: row.file_name || 'Workspace',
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
}

router.get('/:id/activity', requireAuth, requireTenantMemberByParam, handleActivityLogs);
router.get('/:id/activities', requireAuth, requireTenantMemberByParam, handleActivityLogs);

// GET /api/tenants/:id/analytics — real database analytics for charts
router.get('/:id/analytics', requireAuth, requireTenantMemberByParam, async (req, res) => {
  try {
    const [usage, filesRes, versionsRes, logsRes, sharesRes, membersRes] =
      await Promise.all([
        calculateTenantUsage(req.tenantId),
        supabaseAdmin
          .from('files')
          .select('id, extension, current_size_bytes, download_count, created_at')
          .eq('tenant_id', req.tenantId),
        supabaseAdmin
          .from('file_versions')
          .select('size_bytes, storage_path, created_at')
          .eq('tenant_id', req.tenantId)
          .order('created_at', { ascending: true }),
        supabaseAdmin
          .from('activity_logs')
          .select('action, created_at')
          .eq('tenant_id', req.tenantId)
          .order('created_at', { ascending: true }),
        supabaseAdmin
          .from('share_links')
          .select('id, expires_at, revoked_at, downloads_count')
          .eq('tenant_id', req.tenantId),
        supabaseAdmin
          .from('tenant_members')
          .select('id')
          .eq('tenant_id', req.tenantId),
      ]);

    const files = filesRes.data || [];
    const versions = versionsRes.data || [];
    const logs = logsRes.data || [];
    const shares = sharesRes.data || [];
    const nowMs = Date.now();

    // 1. File type distribution (count + bytes)
    const typeMap = {};
    for (const f of files) {
      const ext = (f.extension || 'other').toUpperCase();
      if (!typeMap[ext]) typeMap[ext] = { type: ext, count: 0, bytes: 0 };
      typeMap[ext].count += 1;
      typeMap[ext].bytes += Number(f.current_size_bytes || 0);
    }

    // 2. Total downloads
    const fileDownloadsSum = files.reduce(
      (sum, f) => sum + Number(f.download_count || 0),
      0
    );
    const logDownloadsCount = logs.filter((l) => l.action === 'Download').length;
    const totalDownloads = Math.max(fileDownloadsSum, logDownloadsCount);

    // 3. Daily uploads & storage over time (last 14 days)
    const days = [];
    const dailyMap = {};
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(nowMs - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
      dailyMap[key] = { date: key, label, uploads: 0, downloads: 0, bytesAdded: 0 };
      days.push(key);
    }

    for (const l of logs) {
      const key = (l.created_at || '').slice(0, 10);
      if (dailyMap[key]) {
        if (l.action === 'Upload') dailyMap[key].uploads += 1;
        if (l.action === 'Download') dailyMap[key].downloads += 1;
      }
    }

    // Cumulative storage curve (unique storage objects ordered by creation date)
    const seenPaths = new Set();
    let cumulativeBeforeWindow = 0;
    const windowStart = days[0];

    for (const v of versions) {
      if (v.storage_path && seenPaths.has(v.storage_path)) continue;
      if (v.storage_path) seenPaths.add(v.storage_path);
      const size = Number(v.size_bytes || 0);
      const key = (v.created_at || '').slice(0, 10);
      if (key < windowStart) {
        cumulativeBeforeWindow += size;
      } else if (dailyMap[key]) {
        dailyMap[key].bytesAdded += size;
      }
    }

    let runningBytes = cumulativeBeforeWindow;
    const storageTimeline = days.map((key) => {
      runningBytes += dailyMap[key].bytesAdded;
      return {
        date: key,
        label: dailyMap[key].label,
        storageBytes: runningBytes,
        storageMB: Number((runningBytes / (1024 * 1024)).toFixed(2)),
        uploads: dailyMap[key].uploads,
        downloads: dailyMap[key].downloads,
      };
    });

    // 4. Activity breakdown
    const actionCounts = {};
    for (const l of logs) {
      actionCounts[l.action] = (actionCounts[l.action] || 0) + 1;
    }

    const activeShareLinks = shares.filter(
      (s) => !s.revoked_at && nowMs < new Date(s.expires_at).getTime()
    ).length;

    return res.json({
      summary: {
        ...usage,
        totalDownloads,
        totalFiles: files.length,
        totalMembers: (membersRes.data || []).length,
        activeShareLinks,
        totalShareLinks: shares.length,
        totalActivities: logs.length,
      },
      fileTypeDistribution: Object.values(typeMap),
      storageTimeline,
      activityBreakdown: Object.entries(actionCounts).map(([action, count]) => ({
        action,
        count,
      })),
    });
  } catch (err) {
    console.error('[Analytics] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load analytics.' });
  }
});

// GET /api/tenants/:id/shares — list all share links inside this workspace
router.get('/:id/shares', requireAuth, requireTenantMemberByParam, async (req, res) => {
  try {
    const { data: links, error } = await supabaseAdmin
      .from('share_links')
      .select(
        'id, file_id, token, expires_at, revoked_at, downloads_count, created_at, files ( original_name, extension, current_size_bytes ), profiles:created_by ( full_name )'
      )
      .eq('tenant_id', req.tenantId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      return res.status(500).json({ error: 'Failed to load share links.' });
    }

    const baseUrl = env.publicBackendUrl || `${req.protocol}://${req.get('host')}`;
    const nowMs = Date.now();

    return res.json({
      links: (links || []).map((l) => {
        const expiresMs = new Date(l.expires_at).getTime();
        const isExpired = nowMs >= expiresMs;
        const isRevoked = Boolean(l.revoked_at);
        return {
          id: l.id,
          fileId: l.file_id,
          fileName: l.files?.original_name || 'Deleted file',
          extension: l.files?.extension || '',
          fileSizeBytes: Number(l.files?.current_size_bytes || 0),
          createdByName: l.profiles?.full_name || 'Member',
          token: l.token,
          url: `${baseUrl}/s/${l.token}`,
          expiresAt: l.expires_at,
          revokedAt: l.revoked_at,
          isExpired,
          isRevoked,
          isActive: !isExpired && !isRevoked,
          remainingSeconds: isExpired || isRevoked ? 0 : Math.max(0, Math.floor((expiresMs - nowMs) / 1000)),
          downloadsCount: Number(l.downloads_count || 0),
          createdAt: l.created_at,
        };
      }),
    });
  } catch (err) {
    console.error('[TenantShares] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load share links.' });
  }
});

// DELETE /api/tenants/:id/shares/:shareId — revoke share link
router.delete(
  '/:id/shares/:shareId',
  requireAuth,
  requireTenantMemberByParam,
  async (req, res) => {
    const shareId = req.params.shareId;
    if (!isValidUuid(shareId)) {
      return res.status(400).json({ error: 'Invalid share link ID.' });
    }

    try {
      const { data: link } = await supabaseAdmin
        .from('share_links')
        .select('id, created_by')
        .eq('id', shareId)
        .eq('tenant_id', req.tenantId)
        .maybeSingle();

      if (!link) {
        return res.status(404).json({ error: 'Share link not found in this workspace.' });
      }

      if (req.tenantRole !== TENANT_ROLES.OWNER && link.created_by !== req.user.id) {
        return res.status(403).json({
          error: 'Only the owner or link creator can revoke this share link.',
        });
      }

      const { error } = await supabaseAdmin
        .from('share_links')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', shareId)
        .eq('tenant_id', req.tenantId);

      if (error) {
        return res.status(500).json({ error: 'Failed to revoke share link.' });
      }

      return res.json({ message: 'Share link revoked.' });
    } catch (err) {
      console.error('[RevokeShare] Error:', err.message);
      return res.status(500).json({ error: 'Failed to revoke share link.' });
    }
  }
);

module.exports = router;
