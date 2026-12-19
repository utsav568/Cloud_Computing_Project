import React, { useState } from 'react';
import { formatDateTime } from '../utils';

export default function InvitePanel({
  tenantDetails,
  members,
  loading,
  onRegenerateCode,
}) {
  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState('');

  if (loading || !tenantDetails) {
    return (
      <div className="card">
        <div className="empty-state">Loading team & invite details...</div>
      </div>
    );
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(tenantDetails.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Could not copy automatically. Please select and copy the code.');
    }
  }

  async function handleRegenerate() {
    setRegenerating(true);
    setError('');
    try {
      await onRegenerateCode();
    } catch (err) {
      setError(err.message);
    } finally {
      setRegenerating(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Member Invitation Code</h2>
            <span className="helper-text">
              Share this code with teammates so they can join <strong>{tenantDetails.name}</strong>.
            </span>
          </div>
          <span className={`badge badge-${tenantDetails.role}`}>
            Your role: {tenantDetails.role}
          </span>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <div className="invite-box">
          <div className="invite-code">{tenantDetails.inviteCode}</div>
          <div className="actions-cell">
            <button className="btn btn-primary btn-sm" onClick={handleCopy}>
              {copied ? 'Copied!' : 'Copy Code'}
            </button>
            {tenantDetails.role === 'owner' && (
              <button
                className="btn btn-secondary btn-sm"
                disabled={regenerating}
                onClick={handleRegenerate}
              >
                {regenerating ? 'Regenerating...' : 'Regenerate'}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Organisation Members ({members.length})</h2>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td style={{ fontWeight: 500 }}>{m.fullName}</td>
                  <td>{m.email}</td>
                  <td>
                    <span className={`badge badge-${m.role}`}>{m.role}</span>
                  </td>
                  <td>{formatDateTime(m.joinedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
