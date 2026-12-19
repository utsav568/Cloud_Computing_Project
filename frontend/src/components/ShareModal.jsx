import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { formatCountdown, formatDateTime } from '../utils';

export default function ShareModal({ token, tenantId, file, onClose, onShareCreated }) {
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  async function loadLinks() {
    setLoading(true);
    try {
      const data = await api.listShareLinks(token, tenantId, file.id);
      setLinks(data.links || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLinks();
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [file.id]);

  async function handleGenerate() {
    setCreating(true);
    setError('');
    try {
      const newLink = await api.createShareLink(token, tenantId, file.id);
      setLinks((prev) => [{ ...newLink, isExpired: false }, ...prev]);
      onShareCreated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function handleCopy(link) {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiedId(link.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError('Could not copy automatically. Please copy the link text manually.');
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Share File: {file.originalName}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="alert alert-error">{error}</div>}

          <div className="alert alert-info">
            Generated links expire after <strong>exactly 10 minutes</strong>. Expired links are blocked automatically with HTTP 410 Gone.
          </div>

          <button
            className="btn btn-primary btn-block"
            style={{ marginBottom: 18 }}
            disabled={creating}
            onClick={handleGenerate}
          >
            {creating ? 'Generating...' : 'Generate 10-Minute Share Link'}
          </button>

          {loading ? (
            <div className="empty-state">Loading share links...</div>
          ) : links.length === 0 ? (
            <div className="helper-text" style={{ textAlign: 'center', padding: '12px 0' }}>
              No share links created for this file yet.
            </div>
          ) : (
            links.map((link) => {
              const remaining = new Date(link.expiresAt).getTime() - nowMs;
              const isExpired = remaining <= 0;

              return (
                <div
                  key={link.id}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-sm)',
                    padding: 12,
                    marginBottom: 10,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span className={`badge ${isExpired ? 'badge-expired' : 'badge-active'}`}>
                      {isExpired ? 'Expired' : 'Active'}
                    </span>
                    <span className="countdown">
                      {isExpired ? '00:00' : formatCountdown(remaining)}
                    </span>
                  </div>

                  <div className="share-url-box">
                    <input
                      className="input share-url-input"
                      readOnly
                      value={link.url}
                      onFocus={(e) => e.target.select()}
                    />
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleCopy(link)}
                    >
                      {copiedId === link.id ? 'Copied!' : 'Copy'}
                    </button>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      Open
                    </a>
                  </div>

                  <div className="helper-text">
                    Expires: {formatDateTime(link.expiresAt)}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
