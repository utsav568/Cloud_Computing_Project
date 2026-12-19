import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { formatBytes, formatDateTime } from '../utils';

export default function VersionsModal({ token, tenantId, file, onClose, onRestored }) {
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState(null);
  const [error, setError] = useState('');

  async function loadVersions() {
    setLoading(true);
    setError('');
    try {
      const data = await api.getVersions(token, tenantId, file.id);
      setVersions(data.versions || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadVersions();
  }, [file.id]);

  async function handleRestore(version) {
    setRestoringId(version.id);
    setError('');
    try {
      const res = await api.restoreVersion(token, tenantId, file.id, version.id);
      await loadVersions();
      onRestored(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Version History: {file.originalName}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="alert alert-error">{error}</div>}
          <p className="helper-text" style={{ marginTop: 0, marginBottom: 14 }}>
            CampusDrive keeps up to 3 versions per file. Older versions are automatically deleted on new uploads.
          </p>

          {loading ? (
            <div className="empty-state">Loading versions...</div>
          ) : versions.length === 0 ? (
            <div className="empty-state">No versions found.</div>
          ) : (
            versions.map((v) => (
              <div
                key={v.id}
                className={`version-item ${v.isCurrent ? 'current' : ''}`}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong>Version v{v.versionNumber}</strong>
                    {v.isCurrent && <span className="badge badge-active">Active</span>}
                  </div>
                  <div className="helper-text" style={{ marginTop: 3 }}>
                    {formatBytes(v.sizeBytes)} · Uploaded by {v.uploadedByName} · {formatDateTime(v.createdAt)}
                  </div>
                </div>

                {!v.isCurrent && (
                  <button
                    className="btn btn-secondary btn-sm"
                    disabled={restoringId === v.id}
                    onClick={() => handleRestore(v)}
                  >
                    {restoringId === v.id ? 'Restoring...' : 'Restore'}
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
