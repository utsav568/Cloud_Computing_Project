import React from 'react';

export default function Navbar({
  user,
  tenants,
  activeTenant,
  onSelectTenant,
  onOpenTenantSetup,
  onLogout,
}) {
  return (
    <header className="navbar">
      <div className="navbar-inner">
        <div className="brand-mark">
          <div className="brand-icon">C</div>
          <span>CampusDrive</span>
        </div>

        <div className="navbar-controls">
          {tenants.length > 0 && (
            <select
              className="select tenant-switcher"
              value={activeTenant?.id || ''}
              onChange={(e) => onSelectTenant(e.target.value)}
              aria-label="Switch organisation"
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.role})
                </option>
              ))}
            </select>
          )}

          <button className="btn btn-secondary btn-sm" onClick={onOpenTenantSetup}>
            + Org
          </button>

          <div className="user-pill">
            <span>{user?.fullName || user?.email}</span>
          </div>

          <button className="btn btn-ghost btn-sm" onClick={onLogout}>
            Logout
          </button>
        </div>
      </div>
    </header>
  );
}
