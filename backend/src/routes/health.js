// Mandatory public health check endpoint: GET /health
// Returns required keys: status, roll_no, problem, commit
// plus detailed DB/storage connectivity and uptime info.
const express = require('express');
const { supabaseAdmin } = require('../config/supabase');
const { env, isSupabaseConfigured } = require('../config/env');

const router = express.Router();

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Health check timed out after ${ms}ms`)), ms)
    ),
  ]);
}

router.get('/', async (req, res) => {
  const result = {
    status: 'ok',
    roll_no: env.rollNumber,
    problem: env.problem,
    commit: env.commit,
    // Keep legacy fields for backwards compatibility
    service: 'CampusDrive Backend API',
    rollNumber: env.rollNumber,
    problemNumber: env.problemNumber,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: isSupabaseConfigured ? 'checking' : 'not_configured',
    storage: isSupabaseConfigured ? 'checking' : 'not_configured',
  };

  if (!isSupabaseConfigured || !supabaseAdmin) {
    return res.status(200).json(result);
  }

  try {
    const dbCheck = await withTimeout(
      supabaseAdmin.from('tenants').select('id').limit(1),
      4500
    );
    if (dbCheck?.error) {
      result.database = 'error';
      result.databaseError = dbCheck.error.message || JSON.stringify(dbCheck.error);
      result.databaseStatus = dbCheck.status;
      console.error('[HealthCheck] DB error:', JSON.stringify(dbCheck.error), 'status:', dbCheck.status);
    } else {
      result.database = 'connected';
    }
  } catch (err) {
    result.database = 'error';
    result.databaseError = err.message;
    console.error('[HealthCheck] DB exception:', err.message);
  }

  try {
    const bucketCheck = await withTimeout(
      supabaseAdmin.storage.getBucket(env.storageBucket),
      4500
    );
    if (bucketCheck?.error || !bucketCheck?.data) {
      result.storage = 'error';
      result.storageError = bucketCheck?.error?.message || `Bucket '${env.storageBucket}' not found`;
      console.error('[HealthCheck] Storage error:', result.storageError);
    } else {
      result.storage = 'connected';
    }
  } catch (err) {
    result.storage = 'error';
    result.storageError = err.message;
    console.error('[HealthCheck] Storage exception:', err.message);
  }

  if (result.database !== 'connected' || result.storage !== 'connected') {
    result.status = 'degraded';
  }

  // Always return 200 when the Express API server is healthy and reachable
  // so Render finishes booting and callers can inspect exact DB/storage status.
  return res.status(200).json(result);
});

module.exports = router;
