import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Share2, Copy, Check, Ban, Clock, ExternalLink } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatCountdown, formatDateTime, getExtensionBadgeStyle } from '../utils';

export default function SharedFilesPage() {
  const { token, activeTenant, isOwner } = useAuth();
  const toast = useToast();
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());
  const [copiedId, setCopiedId] = useState('');

  const loadShares = useCallback(async () => {
    if (!token || !activeTenant?.id) return;
    setLoading(true);
    try {
      const data = await api.listTenantShares(token, activeTenant.id);
      setLinks(data.links || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, activeTenant?.id]);

  useEffect(() => {
    loadShares();
  }, [loadShares]);

  // Live 1-second display countdown (backend remains authoritative!)
  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  function copyLink(link) {
    navigator.clipboard.writeText(link.url);
    setCopiedId(link.id);
    toast.success('Share link copied!');
    setTimeout(() => setCopiedId(''), 2000);
  }

  async function handleRevoke(link) {
    if (!window.confirm('Revoke this share link immediately?')) return;
    try {
      await api.revokeShare(token, activeTenant.id, link.id);
      toast.success('Share link revoked (will return HTTP 410 Gone).');
      loadShares();
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Share2 className="h-6 w-6 text-brand-600" />
            Shared Files
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Every share link expires strictly after <strong>10 minutes</strong>. Frontend countdown
            is display-only; backend validates expiration and returns HTTP 410 Gone.
          </p>
        </div>
        <Link to="/files" className="btn-primary py-2 text-xs">
          Create Share Link from Files
        </Link>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading shared links...</div>
        ) : links.length === 0 ? (
          <div className="p-12 text-center">
            <p className="font-semibold text-slate-800">No share links generated yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Open File Manager and click the Share icon on any file to create a 10-minute link.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {links.map((link) => {
              const countdown = formatCountdown(link.expiresAt, nowMs);
              const active = !link.isRevoked && !countdown.isExpired;

              return (
                <div
                  key={link.id}
                  className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`badge uppercase ${getExtensionBadgeStyle(link.extension)}`}
                      >
                        {link.extension || 'FILE'}
                      </span>
                      <span className="font-bold text-slate-900">{link.fileName}</span>
                      {active ? (
                        <span className="badge bg-emerald-50 text-emerald-700">
                          <Clock className="h-3 w-3" />
                          Active • {countdown.formatted} left
                        </span>
                      ) : link.isRevoked ? (
                        <span className="badge bg-slate-200 text-slate-700">Revoked (410)</span>
                      ) : (
                        <span className="badge bg-red-50 text-red-700">Expired (410)</span>
                      )}
                    </div>
                    <p className="truncate font-mono text-xs text-slate-500">{link.url}</p>
                    <p className="text-[11px] text-slate-400">
                      Created by {link.createdByName} on {formatDateTime(link.createdAt)} •{' '}
                      {link.downloadsCount} download(s)
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyLink(link)}
                      className="btn-secondary py-2 text-xs"
                    >
                      {copiedId === link.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedId === link.id ? 'Copied' : 'Copy'}
                    </button>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-secondary py-2 text-xs"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open
                    </a>
                    {active && (isOwner || true) && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(link)}
                        className="btn-danger py-2 text-xs"
                      >
                        <Ban className="h-3.5 w-3.5" /> Revoke
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
