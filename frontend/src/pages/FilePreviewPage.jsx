import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  History,
  Share2,
  Trash2,
  Sparkles,
  FileText,
  Copy,
  Check,
  Hash,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDateTime, getExtensionBadgeStyle } from '../utils';

export default function FilePreviewPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { token, activeTenant, isOwner, refreshUsage } = useAuth();
  const toast = useToast();

  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [shareData, setShareData] = useState(null);
  const [copied, setCopied] = useState(false);

  const canDelete = isOwner || Boolean(activeTenant?.allowMemberDelete);
  const canShare = isOwner || activeTenant?.allowMemberShare !== false;

  useEffect(() => {
    if (!token || !activeTenant?.id || !id) return;
    let objectUrl = '';
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError('');
      try {
        const data = await api.getFile(token, activeTenant.id, id);
        if (cancelled) return;
        setFile(data.file);

        if (['pdf', 'png', 'jpg'].includes(data.file.extension)) {
          try {
            objectUrl = await api.getPreviewBlobUrl(token, activeTenant.id, id);
            if (!cancelled) setPreviewUrl(objectUrl);
          } catch {
            // Preview unavailable gracefully
          }
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
      if (objectUrl) window.URL.revokeObjectURL(objectUrl);
    };
  }, [token, activeTenant?.id, id]);

  async function handleDownload() {
    try {
      await api.downloadFile(token, activeTenant.id, file.id, file.originalName);
      toast.success(`Downloaded ${file.originalName}`);
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleShare() {
    try {
      const data = await api.createShareLink(token, activeTenant.id, file.id);
      setShareData(data);
      setCopied(false);
      toast.success('10-minute share link generated!');
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Delete "${file.originalName}" permanently?`)) return;
    try {
      await api.deleteFile(token, activeTenant.id, file.id);
      toast.success('File deleted and storage freed.');
      refreshUsage(activeTenant.id);
      navigate('/files');
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleAIAnalyze() {
    setAiLoading(true);
    try {
      const res = await api.analyzeFileWithAI(token, activeTenant.id, file.id);
      setFile((prev) => ({
        ...prev,
        aiSummary: res.summary,
        aiTags: res.tags,
        aiKeywords: res.keywords,
        aiUpdatedAt: res.aiUpdatedAt,
      }));
      toast.success('AI document insights generated!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAiLoading(false);
    }
  }

  if (loading) {
    return <div className="card p-12 text-center text-sm text-slate-500">Loading file...</div>;
  }

  if (error || !file) {
    return (
      <div className="card p-10 text-center">
        <p className="font-bold text-red-700">{error || 'File not found.'}</p>
        <Link to="/files" className="btn-secondary mt-4">
          <ArrowLeft className="h-4 w-4" /> Back to File Manager
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <Link
            to="/files"
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to File Manager
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="truncate text-2xl font-bold text-slate-900">{file.originalName}</h1>
            <span className={`badge uppercase ${getExtensionBadgeStyle(file.extension)}`}>
              {file.extension}
            </span>
            {file.isDeduplicated && (
              <span className="badge bg-emerald-50 text-emerald-700">SHA-256 Deduplicated</span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={handleDownload} className="btn-primary py-2 text-xs">
            <Download className="h-4 w-4" /> Download
          </button>
          <Link to={`/files/${file.id}/versions`} className="btn-secondary py-2 text-xs">
            <History className="h-4 w-4" /> Versions ({file.versionCount}/{file.maxVersions})
          </Link>
          {canShare && (
            <button type="button" onClick={handleShare} className="btn-secondary py-2 text-xs">
              <Share2 className="h-4 w-4" /> Share
            </button>
          )}
          {canDelete && (
            <button type="button" onClick={handleDelete} className="btn-danger py-2 text-xs">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          )}
        </div>
      </div>

      {shareData && (
        <div className="card flex flex-col gap-3 border-brand-200 bg-brand-50/50 p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-brand-800">
              10-minute expiring share link (expires {formatDateTime(shareData.expiresAt)})
            </p>
            <p className="mt-0.5 truncate font-mono text-xs text-slate-700">{shareData.url}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(shareData.url);
              setCopied(true);
              toast.success('Copied share link!');
            }}
            className="btn-primary py-2 text-xs"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied' : 'Copy Link'}
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Preview Pane */}
        <div className="card overflow-hidden lg:col-span-2">
          <div className="border-b border-slate-100 bg-slate-50 px-5 py-3 text-xs font-semibold text-slate-600">
            Secure Private Cloud Preview (v{file.currentVersionNumber})
          </div>
          <div className="flex min-h-[420px] items-center justify-center bg-slate-100/60 p-4">
            {file.extension === 'pdf' && previewUrl ? (
              <iframe
                title={file.originalName}
                src={previewUrl}
                className="h-[520px] w-full rounded-xl border border-slate-200 bg-white"
              />
            ) : (file.extension === 'png' || file.extension === 'jpg') && previewUrl ? (
              <img
                src={previewUrl}
                alt={file.originalName}
                className="max-h-[520px] rounded-xl object-contain shadow-sm"
              />
            ) : (
              <div className="p-8 text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-brand-600 shadow-sm">
                  <FileText className="h-7 w-7" />
                </div>
                <p className="font-semibold text-slate-800">
                  Preview not available for .{file.extension.toUpperCase()} files
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Use the Download button to open this document safely on your device.
                </p>
                <button type="button" onClick={handleDownload} className="btn-primary mt-4 text-xs">
                  <Download className="h-4 w-4" /> Download File
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Metadata & Optional AI Assistant */}
        <div className="space-y-6">
          <div className="card p-5">
            <h2 className="text-sm font-bold text-slate-900">File Details</h2>
            <dl className="mt-4 space-y-3 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Current Version</dt>
                <dd className="font-semibold text-slate-900">v{file.currentVersionNumber}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">File Size</dt>
                <dd className="font-semibold text-slate-900">
                  {formatBytes(file.currentSizeBytes)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Downloads</dt>
                <dd className="font-semibold text-slate-900">{file.downloadCount}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Uploaded By</dt>
                <dd className="font-semibold text-slate-900">{file.uploadedByName}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Last Updated</dt>
                <dd className="font-semibold text-slate-900">{formatDateTime(file.updatedAt)}</dd>
              </div>
              {file.contentHash && (
                <div className="border-t border-slate-100 pt-3">
                  <dt className="flex items-center gap-1 text-slate-500">
                    <Hash className="h-3 w-3" /> SHA-256 Content Hash
                  </dt>
                  <dd className="mt-1 break-all rounded-lg bg-slate-50 p-2 font-mono text-[10px] text-slate-700">
                    {file.contentHash}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {file.extension === 'pdf' && (
            <div className="card p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Sparkles className="h-4 w-4 text-violet-600" />
                  AI PDF Assistant
                </h2>
                <button
                  type="button"
                  onClick={handleAIAnalyze}
                  disabled={aiLoading}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  {aiLoading ? 'Analyzing...' : file.aiSummary ? 'Refresh' : 'Analyze PDF'}
                </button>
              </div>
              {file.aiSummary ? (
                <div className="mt-3 space-y-3">
                  <p className="text-xs leading-relaxed text-slate-700">{file.aiSummary}</p>
                  {file.aiTags?.length > 0 && (
                    <div>
                      <div className="mb-1 text-[10px] font-bold uppercase text-slate-400">
                        Auto Tags
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {file.aiTags.map((tag) => (
                          <span key={tag} className="badge bg-violet-50 text-violet-700">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {file.aiKeywords?.length > 0 && (
                    <div>
                      <div className="mb-1 text-[10px] font-bold uppercase text-slate-400">
                        Keywords
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {file.aiKeywords.map((kw) => (
                          <span key={kw} className="badge bg-slate-100 text-slate-600">
                            #{kw}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  Generate automatic tags, keywords, and a short summary for this PDF (optional
                  bonus feature — uses Hugging Face if configured, with local fallback).
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
