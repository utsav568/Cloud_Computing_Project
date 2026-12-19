// Reads environment variables from .env (local development) or hosting platform (Render).
// Never hardcode secrets in source code!
const { execSync } = require('child_process');
const { PROBLEM_NUMBER } = require('../utils/constants');
require('dotenv').config();

// Auto-detect current git commit SHA for the mandatory /health endpoint
function detectCommitSha() {
  if (process.env.RENDER_GIT_COMMIT) {
    return process.env.RENDER_GIT_COMMIT.slice(0, 7);
  }
  if (process.env.GIT_COMMIT_SHA) {
    return process.env.GIT_COMMIT_SHA.trim();
  }
  try {
    return execSync('git rev-parse --short HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
  } catch {
    return 'local-dev';
  }
}

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  rollNumber: process.env.ROLL_NUMBER || 'NOT_SET',
  problemNumber: process.env.PROBLEM_NUMBER || PROBLEM_NUMBER,
  commit: detectCommitSha(),
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  storageBucket: process.env.SUPABASE_STORAGE_BUCKET || 'campusdrive-files',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  publicBackendUrl: (process.env.PUBLIC_BACKEND_URL || '').replace(/\/+$/, ''),
};

const isSupabaseConfigured = Boolean(
  env.supabaseUrl && env.supabaseAnonKey && env.supabaseServiceRoleKey
);

if (!isSupabaseConfigured) {
  console.warn(
    '[CampusDrive] Warning: SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY is missing. ' +
      'Copy backend/.env.example to backend/.env and fill in your Supabase keys.'
  );
}

module.exports = { env, isSupabaseConfigured };
