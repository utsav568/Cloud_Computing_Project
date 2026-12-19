import React, { useEffect, useState } from 'react';
import { api } from './api';
import AuthPage from './pages/AuthPage';
import TenantSetupPage from './pages/TenantSetupPage';
import DashboardPage from './pages/DashboardPage';

const TOKEN_KEY = 'campusdrive_token';
const TENANT_KEY = 'campusdrive_active_tenant_id';

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState(null);
  const [tenants, setTenants] = useState([]);
  const [activeTenantId, setActiveTenantId] = useState(
    () => localStorage.getItem(TENANT_KEY) || ''
  );
  const [showTenantSetup, setShowTenantSetup] = useState(false);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    async function restoreSession() {
      if (!token) {
        setBooting(false);
        return;
      }

      try {
        const data = await api.me(token);
        setUser(data.user);
        setTenants(data.tenants || []);

        const list = data.tenants || [];
        if (list.length > 0) {
          const valid = list.find((t) => t.id === activeTenantId);
          const chosen = valid ? valid.id : list[0].id;
          setActiveTenantId(chosen);
          localStorage.setItem(TENANT_KEY, chosen);
        }
      } catch {
        // Saved token expired or invalid
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(TENANT_KEY);
        setToken('');
        setUser(null);
        setTenants([]);
      } finally {
        setBooting(false);
      }
    }

    restoreSession();
  }, [token]);

  function handleAuthenticated(data) {
    localStorage.setItem(TOKEN_KEY, data.token);
    setToken(data.token);
    setUser(data.user);

    const list = data.tenants || [];
    setTenants(list);
    if (list.length > 0) {
      setActiveTenantId(list[0].id);
      localStorage.setItem(TENANT_KEY, list[0].id);
      setShowTenantSetup(false);
    } else {
      setActiveTenantId('');
      localStorage.removeItem(TENANT_KEY);
    }
  }

  function handleSelectTenant(tenantId) {
    setActiveTenantId(tenantId);
    localStorage.setItem(TENANT_KEY, tenantId);
    setShowTenantSetup(false);
  }

  function handleTenantReady(tenant) {
    setTenants((prev) => {
      const exists = prev.some((t) => t.id === tenant.id);
      return exists ? prev : [...prev, tenant];
    });
    setActiveTenantId(tenant.id);
    localStorage.setItem(TENANT_KEY, tenant.id);
    setShowTenantSetup(false);
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TENANT_KEY);
    setToken('');
    setUser(null);
    setTenants([]);
    setActiveTenantId('');
    setShowTenantSetup(false);
  }

  if (booting) {
    return <div className="loading-screen">Loading CampusDrive...</div>;
  }

  if (!token || !user) {
    return <AuthPage onAuthenticated={handleAuthenticated} />;
  }

  const activeTenant = tenants.find((t) => t.id === activeTenantId) || tenants[0];

  if (!activeTenant || showTenantSetup) {
    return (
      <TenantSetupPage
        token={token}
        user={user}
        canCancel={Boolean(activeTenant)}
        onTenantReady={handleTenantReady}
        onCancel={() => setShowTenantSetup(false)}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <DashboardPage
      token={token}
      user={user}
      tenants={tenants}
      activeTenant={activeTenant}
      onSelectTenant={handleSelectTenant}
      onOpenTenantSetup={() => setShowTenantSetup(true)}
      onLogout={handleLogout}
    />
  );
}
