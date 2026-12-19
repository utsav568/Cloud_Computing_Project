// Mandatory public health check endpoint: GET /health
// Returns JSON with roll number, problem number, commit info, DB & storage status.
const express = require('express');
const { supabaseAdmin } = require('../config/supabase');
const { env, isSupabaseConfigured } = require('../config/env');

const router = express.Router();

router.get('/', async (req, res) => {
  const result = {
    status: 'ok',
    service: 'CampusDrive Backend API',
    rollNumber: env.rollNumber,
    problemNumber: env.problemNumber,
    commit: env.commit,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: isSupabaseConfigured ? 'checking' : 'not_configured',
    storage: isSupabaseConfigured ? 'checking' : 'not_configured',
  };

  if (!isSupabaseConfigured) {
    return res.status(200).json(result);
  }

  try {
    const { error: dbError } = await supabaseAdmin
      .from('tenants')
      .select('id', { head: true, count: 'exact' });

    result.database = dbError ? 'error' : 'connected';

    const { data: bucketData, error: bucketError } =
      await supabaseAdmin.storage.getBucket(env.storageBucket);

    result.storage = bucketError || !bucketData ? 'error' : 'connected';
    if (result.database !== 'connected' || result.storage !== 'connected') {
      result.status = 'degraded';
      return res.status(503).json(result);
    }

    return res.status(200).json(result);
  } catch (err) {
    result.status = 'degraded';
    result.database = 'error';
    result.storage = 'error';
    result.error = err.message;
    return res.status(503).json(result);
  }
});

module.exports = router;
