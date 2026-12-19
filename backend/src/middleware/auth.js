// Authentication middleware.
// Checks the "Authorization: Bearer <token>" header and verifies the user with Supabase Auth.
const { supabaseAdmin } = require('../config/supabase');

async function requireAuth(req, res, next) {
  if (!supabaseAdmin) {
    return res.status(503).json({
      error: 'Supabase is not configured on the server yet. Please check backend/.env.',
    });
  }

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Access token is required.' });
  }

  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: 'Invalid or expired session token. Please log in again.' });
    }

    req.user = data.user;
    return next();
  } catch (err) {
    console.error('[AuthMiddleware] Error:', err.message);
    return res.status(500).json({ error: 'Failed to verify authentication token.' });
  }
}

module.exports = { requireAuth };
