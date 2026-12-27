import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  History,
  RotateCcw,
  Download,
  UploadCloud,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDateTime } from '../utils';

export default function VersionHistoryPage() {
  const { id } = useParams();
  const { token, activeTenant, isOwner, refreshUsage } = useAuth();
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyVersionId, setBusyVersionId] = useState('');

  const loadVersions = useCallback(async () => {
    if (!token || !activeTenant?.id || !id) return;
    setLoading(true);
    try {
      const data = await api.getVersions(token, activeTenant.id, id);
      setFile(data.file);
      setVersions(data.versions || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, activeTenant?.id, id]);

  useEffect(() => {
    loadVersions();
  }, [loadVersions]);

  async function handleRestore(version) {
    setBusyVersionId(version.id);
    try {
      const data = await api.restoreVersion(token, activeTenant.id, id, version.id);
      toast.success(data.message || `Restored to v${version.versionNumber}`);
      await Promise.all([loadVersions(), refreshUsage(activeTenant.id)]);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyVersionId('');
    }
  }

  async function handleDownloadVersion(version) {
    try {
      await api.downloadFile(
        token,
        activeTenant.id,
        id,
        `v${version.versionNumber}-${file.originalName}`,
        version.id
      );
      toast.success(`Downloaded v${version.versionNumber}`);
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Link
            to={`/files/${id}`}
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to File Details
          </Link>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <History className="h-6 w-6 text-brand-600" />
            Version History
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {file?.originalName || 'Loading...'} — strictly keeps the latest{' '}
            {file?.maxVersions || 3} versions; older versions are auto-deleted.
          </p>
        </div>
        <Link to={`/upload?fileId=${id}`} className="btn-primary py-2 text-xs">
          <UploadCloud className="h-4 w-4" />
          Upload New Version
        </Link>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading versions...</div>
        ) : versions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No versions found.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {versions.map((v) => (
              <div
                key={v.id}
                className={`flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center ${
                  v.isCurrent ? 'bg-brand-50/40' : ''
                }`}
              >
                <div className="flex items-start gap-4">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-bold ${
                      v.isCurrent
                        ? 'bg-brand-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    v{v.versionNumber}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">
                        Version {v.versionNumber}
                      </span>
                      {v.isCurrent && (
                        <span className="badge bg-emerald-50 text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> Active Version
                        </span>
                      )}
                      {v.isDeduplicated && (
                        <span className="badge bg-sky-50 text-sky-700">SHA-256 Dedup</span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatBytes(v.sizeBytes)} • Uploaded by {v.uploadedByName} •{' '}
                      {formatDateTime(v.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadVersion(v)}
                    className="btn-secondary py-2 text-xs"
                  >
                    <Download className="h-4 w-4" /> Download
                  </button>
                  {!v.isCurrent && isOwner && (
                    <button
                      type="button"
                      disabled={busyVersionId === v.id}
                      onClick={() => handleRestore(v)}
                      className="btn-primary py-2 text-xs"
                    >
                      <RotateCcw className="h-4 w-4" />
                      {busyVersionId === v.id ? 'Restoring...' : 'Restore'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {!isOwner && (
        <p className="text-xs text-slate-500">
          Note: Only the workspace <strong>Owner</strong> can restore a previous file version.
        </p>
      )}
    </div>
  );
}
