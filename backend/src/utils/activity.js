// Helper function to record Upload, Download, Share, Restore, and Delete events.
const { supabaseAdmin } = require('../config/supabase');

async function logActivity({ tenantId, userId = null, fileId = null, fileName = null, action, details = '' }) {
  try {
    const { error } = await supabaseAdmin.from('activity_logs').insert({
      tenant_id: tenantId,
      user_id: userId,
      file_id: fileId,
      file_name: fileName,
      action,
      details,
    });

    if (error) {
      console.error('[ActivityLog] Insert failed:', error.message);
    }
  } catch (err) {
    console.error('[ActivityLog] Unexpected error:', err.message);
  }
}

module.exports = { logActivity };
