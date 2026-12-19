// Simple API helper that talks to our Express backend.
// Automatically attaches the login JWT token and the active tenant ID header.

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

function buildHeaders({ token, tenantId, isFormData = false } = {}) {
  const headers = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (tenantId) {
    headers['x-tenant-id'] = tenantId;
  }
  return headers;
}

async function request(path, { method = 'GET', body, token, tenantId, isFormData = false } = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: buildHeaders({ token, tenantId, isFormData }),
    body: isFormData ? body : body ? JSON.stringify(body) : undefined,
  });

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    const message = data?.error || `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export const api = {
  // Auth
  signup: (payload) => request('/api/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  me: (token) => request('/api/auth/me', { token }),

  // Tenants
  createTenant: (token, name) =>
    request('/api/tenants', { method: 'POST', token, body: { name } }),
  joinTenant: (token, inviteCode) =>
    request('/api/tenants/join', { method: 'POST', token, body: { inviteCode } }),
  getTenant: (token, tenantId) =>
    request(`/api/tenants/${tenantId}`, { token }),
  regenerateInviteCode: (token, tenantId) =>
    request(`/api/tenants/${tenantId}/invite-code/regenerate`, {
      method: 'POST',
      token,
    }),
  getTenantUsage: (token, tenantId) =>
    request(`/api/tenants/${tenantId}/usage`, { token }),
  getTenantActivity: (token, tenantId) =>
    request(`/api/tenants/${tenantId}/activity`, { token }),

  // Files
  listFiles: (token, tenantId) =>
    request('/api/files', { token, tenantId }),
  uploadFile: (token, tenantId, file, fileId = null) => {
    const formData = new FormData();
    formData.append('file', file);
    if (fileId) formData.append('fileId', fileId);
    return request('/api/files', {
      method: 'POST',
      token,
      tenantId,
      body: formData,
      isFormData: true,
    });
  },
  getVersions: (token, tenantId, fileId) =>
    request(`/api/files/${fileId}/versions`, { token, tenantId }),
  restoreVersion: (token, tenantId, fileId, versionId) =>
    request(`/api/files/${fileId}/versions/${versionId}/restore`, {
      method: 'POST',
      token,
      tenantId,
    }),
  createShareLink: (token, tenantId, fileId) =>
    request(`/api/files/${fileId}/share`, { method: 'POST', token, tenantId }),
  listShareLinks: (token, tenantId, fileId) =>
    request(`/api/files/${fileId}/shares`, { token, tenantId }),
  deleteFile: (token, tenantId, fileId) =>
    request(`/api/files/${fileId}`, { method: 'DELETE', token, tenantId }),

  // Downloads a file securely using the Bearer token & tenant header
  downloadFile: async (token, tenantId, fileId, fallbackName) => {
    const response = await fetch(`${API_BASE}/api/files/${fileId}/download`, {
      method: 'GET',
      headers: buildHeaders({ token, tenantId }),
    });

    if (!response.ok) {
      let msg = `Download failed (${response.status})`;
      try {
        const errData = await response.json();
        if (errData?.error) msg = errData.error;
      } catch {
        // Ignore JSON parse error
      }
      throw new Error(msg);
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fallbackName || 'download';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  // Health check
  health: () => request('/health'),
};
