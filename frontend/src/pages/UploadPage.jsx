import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  UploadCloud,
  FileCheck2,
  AlertTriangle,
  CheckCircle2,
  X,
  Shield,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import QuotaBar from '../components/QuotaBar';
import { formatBytes, isValidFileExtension } from '../utils';

export default function UploadPage() {
  const { token, activeTenant, usage, refreshUsage, setUsage, systemConfig } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [targetFileId, setTargetFileId] = useState(searchParams.get('fileId') || '');
  const [existingFiles, setExistingFiles] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorInfo, setErrorInfo] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!token || !activeTenant?.id) return;
    api
      .listFiles(token, activeTenant.id)
      .then((d) => setExistingFiles(d.files || []))
      .catch(() => {});
  }, [token, activeTenant?.id]);

  function handleSelect(file) {
    setErrorInfo(null);
    setResult(null);
    if (!file) return;
    if (!isValidFileExtension(file.name)) {
      setErrorInfo({
        error: 'Unsupported file type. Only PDF, PNG, JPG, and DOCX files are allowed.',
      });
      return;
    }
    setSelectedFile(file);
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleSelect(e.dataTransfer.files[0]);
    }
  }

  async function handleUpload(e) {
    e.preventDefault();
    if (!selectedFile) return;
    setUploading(true);
    setErrorInfo(null);
    setResult(null);
    try {
      const data = await api.uploadFile(
        token,
        activeTenant.id,
        selectedFile,
        targetFileId || null
      );
      setResult(data);
      if (data.usage) setUsage(data.usage);
      else refreshUsage(activeTenant.id);
      toast.success(data.message || 'File uploaded to Supabase Storage!');
      setSelectedFile(null);
    } catch (err) {
      setErrorInfo(
        err.data?.quota !== undefined
          ? err.data
          : { error: err.message }
      );
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Upload File</h1>
        <p className="mt-1 text-sm text-slate-500">
          Files upload directly through RAM to private Supabase Object Storage. Uploading the same
          filename creates a new version (max {systemConfig.maxFileVersions}).
        </p>
      </div>

      {/* Quota Card */}
      <div className="card p-5">
        <QuotaBar usage={usage} />
      </div>

      <form onSubmit={handleUpload} className="card space-y-6 p-6">
        {/* Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-10 text-center transition ${
            dragActive
              ? 'border-brand-500 bg-brand-50'
              : selectedFile
              ? 'border-emerald-300 bg-emerald-50/40'
              : 'border-slate-300 bg-slate-50/60 hover:border-brand-400 hover:bg-brand-50/30'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.docx"
            className="hidden"
            onChange={(e) => handleSelect(e.target.files?.[0])}
          />
          {selectedFile ? (
            <>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <FileCheck2 className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-bold text-slate-900">{selectedFile.name}</p>
              <p className="mt-1 text-xs text-slate-500">
                {formatBytes(selectedFile.size)} ({selectedFile.size.toLocaleString()} bytes)
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="mt-3 inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1 text-xs font-semibold text-slate-600 shadow-sm hover:text-red-600"
              >
                <X className="h-3.5 w-3.5" /> Remove
              </button>
            </>
          ) : (
            <>
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 text-brand-600">
                <UploadCloud className="h-7 w-7" />
              </div>
              <p className="mt-4 text-sm font-bold text-slate-900">
                Drag & drop your file here, or click to browse
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Allowed formats: <strong>PDF, PNG, JPG, DOCX</strong> • Max workspace quota: 15 MB
              </p>
            </>
          )}
        </div>

        {/* Optional: Upload as new version of existing file */}
        {existingFiles.length > 0 && (
          <div>
            <label className="label">Upload as new version of existing file (optional)</label>
            <select
              className="input"
              value={targetFileId}
              onChange={(e) => setTargetFileId(e.target.value)}
            >
              <option value="">Auto-detect by filename (new file if unique)</option>
              {existingFiles.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.originalName} (current: v{f.currentVersionNumber}, {f.versionCount}/
                  {f.maxVersions} versions)
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Quota / Validation Error Details */}
        {errorInfo && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div className="space-y-1">
                <p className="font-bold">{errorInfo.error}</p>
                {errorInfo.quota !== undefined && (
                  <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg bg-white/80 p-3 font-mono text-xs text-red-900 sm:grid-cols-4">
                    <div>
                      <span className="block text-[10px] uppercase text-slate-500">Quota</span>
                      {formatBytes(errorInfo.quota)} ({errorInfo.quota} B)
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-slate-500">Used</span>
                      {formatBytes(errorInfo.used)} ({errorInfo.used} B)
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-slate-500">Remaining</span>
                      {formatBytes(errorInfo.remaining)} ({errorInfo.remaining} B)
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-slate-500">Requested</span>
                      {formatBytes(errorInfo.requested)} ({errorInfo.requested} B)
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Upload Success Banner */}
        {result && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="flex-1">
                <p className="font-bold">{result.message}</p>
                <p className="mt-1 text-xs text-emerald-800">
                  Version v{result.file?.currentVersionNumber} •{' '}
                  {formatBytes(result.file?.currentSizeBytes)} • SHA-256:{' '}
                  <span className="font-mono">
                    {(result.file?.contentHash || '').slice(0, 14)}...
                  </span>
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/files/${result.file.id}`)}
                    className="btn-primary py-1.5 text-xs"
                  >
                    Preview File
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/files')}
                    className="btn-secondary py-1.5 text-xs"
                  >
                    Back to File Manager
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col items-center justify-between gap-4 border-t border-slate-100 pt-5 sm:flex-row">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Shield className="h-4 w-4 text-brand-600" />
            Validated strictly on backend • SHA-256 dedup enabled
          </div>
          <button
            type="submit"
            disabled={!selectedFile || uploading}
            className="btn-primary w-full sm:w-auto"
          >
            <UploadCloud className="h-4 w-4" />
            {uploading ? 'Uploading to Cloud...' : 'Upload to Vault'}
          </button>
        </div>
      </form>
    </div>
  );
}
