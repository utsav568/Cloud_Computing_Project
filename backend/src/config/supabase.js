// Creates two Supabase clients:
// 1. supabaseAdmin: uses the SECRET service_role key (backend only, NEVER expose to frontend).
//    Used for database operations and private object storage after we verify user & tenant membership.
// 2. supabaseAuth: uses the public anon key, used for password login.
const { createClient } = require('@supabase/supabase-js');
const { env, isSupabaseConfigured } = require('./env');

let supabaseAdmin = null;
let supabaseAuth = null;

if (isSupabaseConfigured) {
  supabaseAdmin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  supabaseAuth = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

module.exports = { supabaseAdmin, supabaseAuth };
