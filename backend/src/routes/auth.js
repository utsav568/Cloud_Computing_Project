// Authentication routes:
// POST  /api/auth/signup  -> Register a new user and create profile
// POST  /api/auth/login   -> Sign in and return Supabase JWT access token
// POST  /api/auth/logout  -> Sign out current session
// GET   /api/auth/me      -> Return logged-in user's profile and tenants
// PATCH /api/auth/profile -> Update user profile metadata
const express = require('express');
const { supabaseAdmin, supabaseAuth } = require('../config/supabase');
const { requireAuth } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimit');

const router = express.Router();

function formatProfile(profile) {
  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    department: profile.department || '',
    bio: profile.bio || '',
    createdAt: profile.created_at,
  };
}

async function getUserTenants(userId) {
  const { data, error } = await supabaseAdmin
    .from('tenant_members')
    .select(
      'role, joined_at, tenants ( id, name, description, invite_code, owner_id, storage_quota_bytes, allow_member_share, allow_member_delete, created_at )'
    )
    .eq('user_id', userId)
    .order('joined_at', { ascending: true });

  if (error) throw new Error(error.message);

  return (data || [])
    .filter((row) => row.tenants)
    .map((row) => ({
      id: row.tenants.id,
      name: row.tenants.name,
      description: row.tenants.description || '',
      inviteCode: row.tenants.invite_code,
      ownerId: row.tenants.owner_id,
      storageQuotaBytes: Number(row.tenants.storage_quota_bytes),
      allowMemberShare: row.tenants.allow_member_share !== false,
      allowMemberDelete: Boolean(row.tenants.allow_member_delete),
      role: row.role,
      joinedAt: row.joined_at,
      createdAt: row.tenants.created_at,
    }));
}

// POST /api/auth/signup
router.post('/signup', authLimiter, async (req, res) => {
  if (!supabaseAdmin || !supabaseAuth) {
    return res.status(503).json({
      error: 'Supabase is not configured on the server yet.',
    });
  }

  const fullName = String(req.body.fullName || req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const department = String(req.body.department || '').trim().slice(0, 80);

  if (!fullName || fullName.length < 2) {
    return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  try {
    const { data: created, error: createError } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, department },
      });

    if (createError) {
      const msg = createError.message.toLowerCase();
      if (msg.includes('already') || msg.includes('exists') || msg.includes('registered')) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      return res.status(400).json({ error: createError.message });
    }

    const userId = created.user.id;

    const { error: profileError } = await supabaseAdmin.from('profiles').insert({
      id: userId,
      email,
      full_name: fullName,
      department,
    });

    if (profileError) {
      console.error('[Signup] Profile insert error:', JSON.stringify(profileError));
      await supabaseAdmin.auth.admin.deleteUser(userId);
      return res.status(500).json({
        error: 'Failed to create user profile.',
        details: profileError.message || profileError.code || '',
      });
    }

    const { data: loginData, error: loginError } =
      await supabaseAuth.auth.signInWithPassword({ email, password });

    if (loginError || !loginData?.session) {
      return res.status(201).json({
        message: 'Account created! Please log in.',
        user: { id: userId, email, fullName, department, bio: '' },
        tenants: [],
      });
    }

    return res.status(201).json({
      token: loginData.session.access_token,
      user: { id: userId, email, fullName, department, bio: '' },
      tenants: [],
    });
  } catch (err) {
    console.error('[Signup] Error:', err.message);
    return res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// POST /api/auth/login
router.post('/login', authLimiter, async (req, res) => {
  if (!supabaseAdmin || !supabaseAuth) {
    return res.status(503).json({
      error: 'Supabase is not configured on the server yet.',
    });
  }

  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const { data, error } = await supabaseAuth.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data?.session || !data?.user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, department, bio, created_at')
      .eq('id', data.user.id)
      .maybeSingle();

    let userProfile = profile;
    if (!userProfile) {
      const fallbackName =
        data.user.user_metadata?.full_name || email.split('@')[0];
      const { data: inserted } = await supabaseAdmin
        .from('profiles')
        .insert({
          id: data.user.id,
          email: data.user.email,
          full_name: fallbackName,
        })
        .select('id, email, full_name, department, bio, created_at')
        .single();
      userProfile = inserted;
    }

    const tenants = await getUserTenants(data.user.id);

    return res.json({
      token: data.session.access_token,
      user: formatProfile(userProfile),
      tenants,
    });
  } catch (err) {
    console.error('[Login] Error:', err.message);
    return res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// POST /api/auth/logout
router.post('/logout', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  if (supabaseAdmin && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        await supabaseAdmin.auth.admin.signOut(token);
      } catch {
        // Best-effort revocation; client also clears token
      }
    }
  }
  return res.json({ message: 'Logged out successfully.' });
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  try {
    const { data: profile, error } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, department, bio, created_at')
      .eq('id', req.user.id)
      .single();

    if (error || !profile) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    const tenants = await getUserTenants(req.user.id);

    return res.json({
      user: formatProfile(profile),
      tenants,
    });
  } catch (err) {
    console.error('[Me] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load user profile.' });
  }
});

// PATCH /api/auth/profile
router.patch('/profile', requireAuth, async (req, res) => {
  const updates = {};
  if (req.body.fullName !== undefined) {
    const fullName = String(req.body.fullName).trim();
    if (fullName.length < 2 || fullName.length > 80) {
      return res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
    }
    updates.full_name = fullName;
  }
  if (req.body.department !== undefined) {
    updates.department = String(req.body.department).trim().slice(0, 80);
  }
  if (req.body.bio !== undefined) {
    updates.bio = String(req.body.bio).trim().slice(0, 280);
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No valid profile fields provided.' });
  }

  updates.updated_at = new Date().toISOString();

  try {
    const { data: updated, error } = await supabaseAdmin
      .from('profiles')
      .update(updates)
      .eq('id', req.user.id)
      .select('id, email, full_name, department, bio, created_at')
      .single();

    if (error || !updated) {
      return res.status(500).json({ error: 'Failed to update profile.' });
    }

    return res.json({
      message: 'Profile updated successfully.',
      user: formatProfile(updated),
    });
  } catch (err) {
    console.error('[UpdateProfile] Error:', err.message);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
});

module.exports = router;
module.exports.getUserTenants = getUserTenants;
