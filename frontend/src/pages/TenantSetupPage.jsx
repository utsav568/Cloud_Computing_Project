import React, { useState } from 'react';
import { api } from '../api';

export default function TenantSetupPage({
  token,
  user,
  canCancel,
  onTenantReady,
  onCancel,
  onLogout,
}) {
  const [orgName, setOrgName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [loadingCreate, setLoadingCreate] = useState(false);
  const [loadingJoin, setLoadingJoin] = useState(false);

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setLoadingCreate(true);
    try {
      const data = await api.createTenant(token, orgName);
      onTenantReady(data.tenant);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingCreate(false);
    }
  }

  async function handleJoin(e) {
    e.preventDefault();
    setError('');
    setLoadingJoin(true);
    try {
      const data = await api.joinTenant(token, inviteCode);
      onTenantReady(data.tenant);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingJoin(false);
    }
  }

  return (
    <div className="auth-shell" style={{ flexDirection: 'column', gap: 20 }}>
      <div style={{ textAlign: 'center', maxWidth: 640 }}>
        <div className="brand-mark" style={{ justifyContent: 'center' }}>
          <div className="brand-icon">C</div>
          <span>CampusDrive</span>
        </div>
        <h1 className="page-title" style={{ marginTop: 14 }}>
          Welcome, {user?.fullName || user?.email}
        </h1>
        <p className="page-subtitle">
          Register a new organisation or join an existing one with an invitation code.
        </p>
      </div>

      {error && (
        <div className="alert alert-error" style={{ maxWidth: 780, width: '100%', margin: 0 }}>
          {error}
        </div>
      )}

      <div className="setup-grid">
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 6 }}>
            Register Organisation
          </h2>
          <p className="helper-text" style={{ marginTop: 0, marginBottom: 18 }}>
            Create a private workspace with a 15 MB cloud storage quota. You will become the tenant owner.
          </p>

          <form onSubmit={handleCreate}>
            <div className="form-group">
              <label htmlFor="orgName">Organisation / Department Name</label>
              <input
                id="orgName"
                className="input"
                type="text"
                placeholder="e.g. CSE Department"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={loadingCreate}
            >
              {loadingCreate ? 'Creating...' : 'Create Organisation'}
            </button>
          </form>
        </div>

        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 6 }}>
            Join with Invitation Code
          </h2>
          <p className="helper-text" style={{ marginTop: 0, marginBottom: 18 }}>
            Ask your organisation owner for their 8-character invite code (for example: ABCD-1234).
          </p>

          <form onSubmit={handleJoin}>
            <div className="form-group">
              <label htmlFor="inviteCode">Invitation Code</label>
              <input
                id="inviteCode"
                className="input"
                type="text"
                placeholder="ABCD-1234"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-secondary btn-block"
              disabled={loadingJoin}
            >
              {loadingJoin ? 'Joining...' : 'Join Organisation'}
            </button>
          </form>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10 }}>
        {canCancel && (
          <button className="btn btn-secondary btn-sm" onClick={onCancel}>
            Back to Dashboard
          </button>
        )}
        <button className="btn btn-ghost btn-sm" onClick={onLogout}>
          Logout
        </button>
      </div>
    </div>
  );
}
