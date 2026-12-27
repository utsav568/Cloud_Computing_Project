import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api';

const TOKEN_KEY = 'campusdrive_token';
const TENANT_KEY = 'campusdrive_active_tenant_id';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState(null);
  const [tenants, setTenants] = useState([]);
  const [activeTenantId, setActiveTenantId] = useState(
    () => localStorage.getItem(TENANT_KEY) || ''
  );
  const [usage, setUsage] = useState(null);
  const [systemConfig, setSystemConfig] = useState({
    tenantQuotaMB: 15,
    tenantQuotaBytes: 15728640,
    shareLinkTTLMinutes: 10,
    maxFileVersions: 3,
    allowedExtensions: ['pdf', 'png', 'jpg', 'docx'],
  });
  const [booting, setBooting] = useState(true);

  const activeTenant = tenants.find((t) => t.id === activeTenantId) || tenants[0] || null;

  const refreshUsage = useCallback(
    async (tenantIdOverride) => {
      const targetId = tenantIdOverride || activeTenant?.id;
      if (!token || !targetId) {
        setUsage(null);
        return null;
      }
      try {
        const data = await api.getTenantUsage(token, targetId);
        setUsage(data);
        return data;
      } catch {
        return null;
      }
    },
    [token, activeTenant?.id]
  );

  // Load public system parameters from backend (single source of truth)
  useEffect(() => {
    api.getConfig().then(setSystemConfig).catch(() => {});
  }, []);

  // Restore user session on boot / token change
  useEffect(() => {
    let cancelled = false;

    async function restore() {
      if (!token) {
        if (!cancelled) {
          setUser(null);
          setTenants([]);
          setUsage(null);
          setBooting(false);
        }
        return;
      }

      try {
        const data = await api.me(token);
        if (cancelled) return;
        setUser(data.user);
        const list = data.tenants || [];
        setTenants(list);
        if (list.length > 0) {
          const saved = localStorage.getItem(TENANT_KEY);
          const valid = list.find((t) => t.id === saved);
          const chosen = valid ? valid.id : list[0].id;
          setActiveTenantId(chosen);
          localStorage.setItem(TENANT_KEY, chosen);
        } else {
          setActiveTenantId('');
          localStorage.removeItem(TENANT_KEY);
        }
      } catch {
        if (cancelled) return;
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(TENANT_KEY);
        setToken('');
        setUser(null);
        setTenants([]);
        setUsage(null);
      } finally {
        if (!cancelled) setBooting(false);
      }
    }

    restore();
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Refresh storage usage whenever active tenant changes
  useEffect(() => {
    if (token && activeTenant?.id) {
      refreshUsage(activeTenant.id);
    } else {
      setUsage(null);
    }
  }, [token, activeTenant?.id, refreshUsage]);

  const setAuthSession = useCallback((data) => {
    if (data.token) {
      localStorage.setItem(TOKEN_KEY, data.token);
      setToken(data.token);
    }
    setUser(data.user);
    const list = data.tenants || [];
    setTenants(list);
    if (list.length > 0) {
      setActiveTenantId(list[0].id);
      localStorage.setItem(TENANT_KEY, list[0].id);
    } else {
      setActiveTenantId('');
      localStorage.removeItem(TENANT_KEY);
    }
  }, []);

  const selectTenant = useCallback((tenantId) => {
    setActiveTenantId(tenantId);
    localStorage.setItem(TENANT_KEY, tenantId);
  }, []);

  const upsertTenant = useCallback((tenant, makeActive = true) => {
    setTenants((prev) => {
      const idx = prev.findIndex((t) => t.id === tenant.id);
      if (idx === -1) return [...prev, tenant];
      const next = [...prev];
      next[idx] = { ...next[idx], ...tenant };
      return next;
    });
    if (makeActive) {
      setActiveTenantId(tenant.id);
      localStorage.setItem(TENANT_KEY, tenant.id);
    }
  }, []);

  const updateUser = useCallback((updatedUser) => {
    setUser((prev) => ({ ...prev, ...updatedUser }));
  }, []);

  const logout = useCallback(async () => {
    if (token) {
      api.logout(token).catch(() => {});
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TENANT_KEY);
    setToken('');
    setUser(null);
    setTenants([]);
    setActiveTenantId('');
    setUsage(null);
  }, [token]);

  const value = {
    token,
    user,
    tenants,
    activeTenant,
    activeTenantId: activeTenant?.id || '',
    usage,
    systemConfig,
    booting,
    isAuthenticated: Boolean(token && user),
    isOwner: activeTenant?.role === 'owner',
    setAuthSession,
    selectTenant,
    upsertTenant,
    updateUser,
    refreshUsage,
    setUsage,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
