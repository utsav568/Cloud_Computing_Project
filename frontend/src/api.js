// Centralized API client for CampusDrive backend REST APIs.
// Automatically attaches Bearer JWT token and x-tenant-id header.

export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

function buildHeaders({ token, tenantId, isFormData = false } = {}) {
  const headers = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) headers.Authorization = `Bearer ${token}`;
  if (tenantId) headers['x-tenant-id'] = tenantId;
  return headers;
}

async function request(path, { method = 'GET', body, token, tenantId, isFormData = false } = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: buildHeaders({ token, tenantId, isFormData }),
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    const message = data?.message || data?.error || `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

async function fetchAuthenticatedBlob(path, { token, tenantId }) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'GET',
    headers: buildHeaders({ token, tenantId }),
  });

  if (!response.ok) {
    let msg = `Request failed (${response.status})`;
    try {
      const errData = await response.json();
      if (errData?.error) msg = errData.error;
    } catch {
      // Ignore parse errors
    }
    throw new Error(msg);
  }

  return response.blob();
}

export const api = {
  // Public config & health
  getConfig: () => request('/api/config'),
  health: () => request('/health'),

  // Auth
  signup: (payload) => request('/api/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  logout: (token) => request('/api/auth/logout', { method: 'POST', token }),
  me: (token) => request('/api/auth/me', { token }),
  updateProfile: (token, payload) =>
    request('/api/auth/profile', { method: 'PATCH', token, body: payload }),

  // Tenants
  listTenants: (token) => request('/api/tenants', { token }),
  createTenant: (token, payload) =>
    request('/api/tenants', {
      method: 'POST',
      token,
      body: typeof payload === 'string' ? { name: payload } : payload,
    }),
  joinTenant: (token, inviteCode) =>
    request('/api/tenants/join', { method: 'POST', token, body: { inviteCode } }),
  getTenant: (token, tenantId) => request(`/api/tenants/${tenantId}`, { token }),
  updateTenant: (token, tenantId, payload) =>
    request(`/api/tenants/${tenantId}`, { method: 'PATCH', token, body: payload }),
  getMembers: (token, tenantId) => request(`/api/tenants/${tenantId}/members`, { token }),
  removeMember: (token, tenantId, memberId) =>
    request(`/api/tenants/${tenantId}/members/${memberId}`, { method: 'DELETE', token }),
  regenerateInviteCode: (token, tenantId) =>
    request(`/api/tenants/${tenantId}/invite-code/regenerate`, { method: 'POST', token }),
  listInvitations: (token, tenantId) =>
    request(`/api/tenants/${tenantId}/invitations`, { token }),
  createInvitation: (token, tenantId) =>
    request(`/api/tenants/${tenantId}/invitations`, { method: 'POST', token }),
  getTenantUsage: (token, tenantId) => request(`/api/tenants/${tenantId}/usage`, { token }),
  getTenantActivities: (token, tenantId, params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== 'all')
    ).toString();
    return request(`/api/tenants/${tenantId}/activities${qs ? `?${qs}` : ''}`, { token });
  },
  getTenantAnalytics: (token, tenantId) =>
    request(`/api/tenants/${tenantId}/analytics`, { token }),
  listTenantShares: (token, tenantId) =>
    request(`/api/tenants/${tenantId}/shares`, { token }),
  revokeShare: (token, tenantId, shareId) =>
    request(`/api/tenants/${tenantId}/shares/${shareId}`, { method: 'DELETE', token }),

  // Files
  listFiles: (token, tenantId, params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== 'all')
    ).toString();
    return request(`/api/files${qs ? `?${qs}` : ''}`, { token, tenantId });
  },
  getFile: (token, tenantId, fileId) =>
    request(`/api/files/${fileId}`, { token, tenantId }),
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
    request(`/api/files/${fileId}/restore`, {
      method: 'POST',
      token,
      tenantId,
      body: { versionId },
    }),
  createShareLink: (token, tenantId, fileId) =>
    request(`/api/files/${fileId}/share`, { method: 'POST', token, tenantId }),
  listShareLinks: (token, tenantId, fileId) =>
    request(`/api/files/${fileId}/shares`, { token, tenantId }),
  analyzeFileWithAI: (token, tenantId, fileId) =>
    request(`/api/files/${fileId}/ai-analyze`, { method: 'POST', token, tenantId }),
  deleteFile: (token, tenantId, fileId) =>
    request(`/api/files/${fileId}`, { method: 'DELETE', token, tenantId }),

  // Authenticated binary preview & download
  getPreviewBlobUrl: async (token, tenantId, fileId) => {
    const blob = await fetchAuthenticatedBlob(`/api/files/${fileId}/preview`, {
      token,
      tenantId,
    });
    return window.URL.createObjectURL(blob);
  },
  downloadFile: async (token, tenantId, fileId, fallbackName, versionId = null) => {
    const path = versionId
      ? `/api/files/${fileId}/versions/${versionId}/download`
      : `/api/files/${fileId}/download`;
    const blob = await fetchAuthenticatedBlob(path, { token, tenantId });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fallbackName || 'download';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};
