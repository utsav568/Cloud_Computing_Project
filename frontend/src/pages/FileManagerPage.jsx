import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  UploadCloud,
  Download,
  Eye,
  History,
  Share2,
  Trash2,
  ArrowUpDown,
  Copy,
  Check,
  Sparkles,
  FolderOpen,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDateTime, getExtensionBadgeStyle } from '../utils';

export default function FileManagerPage() {
  const { token, activeTenant, isOwner, refreshUsage } = useAuth();
  const toast = useToast();
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('date');
  const [order, setOrder] = useState('desc');
  const [busyId, setBusyId] = useState('');
  const [shareModalData, setShareModalData] = useState(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const canDelete = isOwner || Boolean(activeTenant?.allowMemberDelete);
  const canShare = isOwner || activeTenant?.allowMemberShare !== false;

  const loadFiles = useCallback(async () => {
    if (!token || !activeTenant?.id) return;
    setLoading(true);
    try {
      const data = await api.listFiles(token, activeTenant.id, {
        search,
        type: typeFilter,
        sort: sortBy,
        order,
      });
      setFiles(data.files || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, activeTenant?.id, search, typeFilter, sortBy, order]);

  useEffect(() => {
    const timer = setTimeout(loadFiles, 180);
    return () => clearTimeout(timer);
  }, [loadFiles]);

  async function handleDownload(file) {
    setBusyId(file.id);
    try {
      await api.downloadFile(token, activeTenant.id, file.id, file.originalName);
      toast.success(`Downloaded ${file.originalName}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId('');
    }
  }

  async function handleShare(file) {
    setBusyId(file.id);
    try {
      const link = await api.createShareLink(token, activeTenant.id, file.id);
      setShareModalData(link);
      setCopiedUrl(false);
      toast.success('10-minute expiring share link created!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId('');
    }
  }

  async function handleDelete(file) {
    const ok = window.confirm(
      `Delete "${file.originalName}" and all its stored versions from cloud storage?`
    );
    if (!ok) return;
    setBusyId(file.id);
    try {
      await api.deleteFile(token, activeTenant.id, file.id);
      toast.success(`Deleted ${file.originalName} and freed storage.`);
      await Promise.all([loadFiles(), refreshUsage(activeTenant.id)]);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId('');
    }
  }

  function copyLink(url) {
    navigator.clipboard.writeText(url);
    setCopiedUrl(true);
    toast.success('Share link copied to clipboard!');
    setTimeout(() => setCopiedUrl(false), 2000);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">File Manager</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage, search, preview, version, and share files in {activeTenant?.name}.
          </p>
        </div>
        <Link to="/upload" className="btn-primary">
          <UploadCloud className="h-4 w-4" />
          Upload File
        </Link>
      </div>

      {/* Filters Toolbar */}
      <div className="card flex flex-col gap-3 p-4 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            className="input pl-10"
            placeholder="Search by file name, format, or AI tag..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="input w-auto"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="all">All Types</option>
            <option value="pdf">PDF</option>
            <option value="png">PNG</option>
            <option value="jpg">JPG</option>
            <option value="docx">DOCX</option>
          </select>
          <select
            className="input w-auto"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="date">Sort: Date</option>
            <option value="name">Sort: Name</option>
            <option value="size">Sort: Size</option>
          </select>
          <button
            type="button"
            onClick={() => setOrder((o) => (o === 'asc' ? 'desc' : 'asc'))}
            className="btn-secondary px-3 py-2.5"
            title={`Order: ${order.toUpperCase()}`}
          >
            <ArrowUpDown className="h-4 w-4" />
            <span className="text-xs uppercase">{order}</span>
          </button>
        </div>
      </div>

      {/* Files Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">Loading files...</div>
        ) : files.length === 0 ? (
          <div className="p-12 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <FolderOpen className="h-6 w-6" />
            </div>
            <p className="font-semibold text-slate-800">No files found</p>
            <p className="mt-1 text-sm text-slate-500">
              {search || typeFilter !== 'all'
                ? 'Try clearing your search or filter.'
                : 'Upload your first PDF, PNG, JPG, or DOCX file.'}
            </p>
            <Link to="/upload" className="btn-primary mt-4">
              <UploadCloud className="h-4 w-4" />
              Upload File
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">File Name</th>
                  <th className="px-4 py-3.5">Type</th>
                  <th className="px-4 py-3.5">Size</th>
                  <th className="px-4 py-3.5">Versions</th>
                  <th className="px-4 py-3.5">Uploaded By</th>
                  <th className="px-4 py-3.5">Updated</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {files.map((file) => (
                  <tr key={file.id} className="transition hover:bg-brand-50/30">
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/files/${file.id}`}
                        className="font-semibold text-slate-900 hover:text-brand-600"
                      >
                        {file.originalName}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap gap-1.5">
                        {file.isDeduplicated && (
                          <span className="badge bg-emerald-50 text-emerald-700 text-[10px]">
                            SHA-256 Dedup
                          </span>
                        )}
                        {(file.aiTags || []).slice(0, 2).map((tag) => (
                          <span
                            key={tag}
                            className="badge bg-violet-50 text-violet-700 text-[10px]"
                          >
                            <Sparkles className="h-2.5 w-2.5" />
                            {tag}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`badge uppercase ${getExtensionBadgeStyle(file.extension)}`}>
                        {file.extension}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      <div className="font-medium">{formatBytes(file.currentSizeBytes)}</div>
                      {file.versionCount > 1 && (
                        <div className="text-[11px] text-slate-400">
                          All versions: {formatBytes(file.totalVersionsBytes)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <Link
                        to={`/files/${file.id}/versions`}
                        className="badge bg-slate-100 text-slate-700 hover:bg-brand-100 hover:text-brand-700"
                      >
                        v{file.currentVersionNumber} ({file.versionCount}/{file.maxVersions})
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">{file.uploadedByName}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {formatDateTime(file.updatedAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          to={`/files/${file.id}`}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-brand-600"
                          title="Preview & Details"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDownload(file)}
                          disabled={busyId === file.id}
                          className="rounded-lg p-2 text-slate-500 hover:bg-emerald-50 hover:text-emerald-600"
                          title="Download"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <Link
                          to={`/files/${file.id}/versions`}
                          className="rounded-lg p-2 text-slate-500 hover:bg-amber-50 hover:text-amber-600"
                          title="Version History"
                        >
                          <History className="h-4 w-4" />
                        </Link>
                        {canShare && (
                          <button
                            type="button"
                            onClick={() => handleShare(file)}
                            disabled={busyId === file.id}
                            className="rounded-lg p-2 text-slate-500 hover:bg-violet-50 hover:text-violet-600"
                            title="Create 10-min Share Link"
                          >
                            <Share2 className="h-4 w-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(file)}
                            disabled={busyId === file.id}
                            className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                            title="Delete File"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Generated Share Link Modal */}
      {shareModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="card w-full max-w-lg p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">10-Minute Share Link Created</h3>
            <p className="mt-1 text-sm text-slate-600">
              Anyone with this link can download <strong>{shareModalData.fileName}</strong> until{' '}
              <strong>{formatDateTime(shareModalData.expiresAt)}</strong>. After that, the server
              blocks downloads with HTTP 410 Gone.
            </p>
            <div className="mt-4 flex gap-2">
              <input
                type="text"
                readOnly
                value={shareModalData.url}
                className="input font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => copyLink(shareModalData.url)}
                className="btn-primary shrink-0"
              >
                {copiedUrl ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copiedUrl ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Link to="/shared" className="btn-secondary text-xs">
                View All Shared Links
              </Link>
              <button
                type="button"
                onClick={() => setShareModalData(null)}
                className="btn-primary text-xs"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
