// Authentication routes:
// POST /api/auth/signup  -> Register a new user and create their profile
// POST /api/auth/login   -> Sign in and return a Supabase access token
// GET  /api/auth/me      -> Return logged-in user's profile and tenants
const express = require('express');
const { supabaseAdmin, supabaseAuth } = require('../config/supabase');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Helper to fetch all tenants a user belongs to
async function getUserTenants(userId) {
  const { data, error } = await supabaseAdmin
    .from('tenant_members')
    .select(
      'role, joined_at, tenants ( id, name, invite_code, owner_id, storage_quota_bytes, created_at )'
    )
    .eq('user_id', userId)
    .order('joined_at', { ascending: true });

  if (error) throw new Error(error.message);

  return (data || [])
    .filter((row) => row.tenants)
    .map((row) => ({
      id: row.tenants.id,
      name: row.tenants.name,
      inviteCode: row.tenants.invite_code,
      ownerId: row.tenants.owner_id,
      storageQuotaBytes: Number(row.tenants.storage_quota_bytes),
      role: row.role,
      joinedAt: row.joined_at,
      createdAt: row.tenants.created_at,
    }));
}

// POST /api/auth/signup
router.post('/signup', async (req, res) => {
  if (!supabaseAdmin || !supabaseAuth) {
    return res.status(503).json({
      error: 'Supabase is not configured on the server yet.',
    });
  }

  const fullName = String(req.body.fullName || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!fullName || fullName.length < 2) {
    return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
  }
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  try {
    // 1. Create the user in Supabase Auth with email already confirmed
    //    so hackathon users can log in immediately without SMTP setup.
    const { data: created, error: createError } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });

    if (createError) {
      const msg = createError.message.toLowerCase();
      if (msg.includes('already') || msg.includes('exists') || msg.includes('registered')) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      return res.status(400).json({ error: createError.message });
    }

    const userId = created.user.id;

    // 2. Insert row in the required "profiles" table
    const { error: profileError } = await supabaseAdmin.from('profiles').insert({
      id: userId,
      email,
      full_name: fullName,
    });

    if (profileError) {
      // Roll back Auth user if profile insert fails
      await supabaseAdmin.auth.admin.deleteUser(userId);
      return res.status(500).json({ error: 'Failed to create user profile.' });
    }

    // 3. Sign the user in right away to issue a real JWT access token
    const { data: loginData, error: loginError } =
      await supabaseAuth.auth.signInWithPassword({ email, password });

    if (loginError || !loginData?.session) {
      return res.status(201).json({
        message: 'Account created! Please log in.',
        user: { id: userId, email, fullName },
        tenants: [],
      });
    }

    return res.status(201).json({
      token: loginData.session.access_token,
      user: { id: userId, email, fullName },
      tenants: [],
    });
  } catch (err) {
    console.error('[Signup] Error:', err.message);
    return res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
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
      .select('id, email, full_name, created_at')
      .eq('id', data.user.id)
      .maybeSingle();

    // Ensure profile exists (safety check if created outside this route)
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
        .select('id, email, full_name, created_at')
        .single();
      userProfile = inserted;
    }

    const tenants = await getUserTenants(data.user.id);

    return res.json({
      token: data.session.access_token,
      user: {
        id: userProfile.id,
        email: userProfile.email,
        fullName: userProfile.full_name,
      },
      tenants,
    });
  } catch (err) {
    console.error('[Login] Error:', err.message);
    return res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  try {
    const { data: profile, error } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, created_at')
      .eq('id', req.user.id)
      .single();

    if (error || !profile) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    const tenants = await getUserTenants(req.user.id);

    return res.json({
      user: {
        id: profile.id,
        email: profile.email,
        fullName: profile.full_name,
      },
      tenants,
    });
  } catch (err) {
    console.error('[Me] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load user profile.' });
  }
});

module.exports = router;
