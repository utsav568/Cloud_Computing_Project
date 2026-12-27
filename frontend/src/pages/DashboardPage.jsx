import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  HardDrive,
  Database,
  Percent,
  UploadCloud,
  ArrowRight,
  Building2,
  KeyRound,
  Copy,
  Check,
  Activity as ActivityIcon,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import QuotaBar from '../components/QuotaBar';
import {
  formatBytes,
  formatRelativeTime,
  getExtensionBadgeStyle,
  getActivityBadgeStyle,
} from '../utils';

const PIE_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#6366f1'];

export default function DashboardPage() {
  const { token, user, activeTenant, refreshUsage } = useAuth();
  const toast = useToast();
  const [files, setFiles] = useState([]);
  const [logs, setLogs] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!token || !activeTenant?.id) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        const [filesRes, logsRes, analyticsRes] = await Promise.all([
          api.listFiles(token, activeTenant.id),
          api.getTenantActivities(token, activeTenant.id, { limit: 8 }),
          api.getTenantAnalytics(token, activeTenant.id),
        ]);
        if (cancelled) return;
        setFiles(filesRes.files || []);
        setLogs(logsRes.logs || []);
        setAnalytics(analyticsRes);
        refreshUsage(activeTenant.id);
      } catch (err) {
        if (!cancelled) toast.error(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [token, activeTenant?.id, refreshUsage]);

  function copyInviteCode() {
    if (!activeTenant?.inviteCode) return;
    navigator.clipboard.writeText(activeTenant.inviteCode);
    setCopiedCode(true);
    toast.success('Invitation code copied!');
    setTimeout(() => setCopiedCode(false), 2000);
  }

  const summary = analytics?.summary;
  const usedBytes = summary?.usedBytes || 0;
  const maxBytes = summary?.maxBytes || 15728640;
  const remainingBytes = summary?.remainingBytes ?? Math.max(0, maxBytes - usedBytes);
  const percentUsed = summary?.percentUsed || 0;
  const fileTypes = analytics?.fileTypeDistribution || [];
  const timeline = analytics?.storageTimeline || [];

  const kpis = [
    {
      label: 'Total Files',
      value: summary?.totalFiles ?? files.length,
      sub: `${summary?.versionCount ?? 0} total version(s)`,
      icon: FileText,
      tone: 'bg-brand-50 text-brand-600',
    },
    {
      label: 'Storage Used',
      value: formatBytes(usedBytes),
      sub: `of ${formatBytes(maxBytes)} quota`,
      icon: HardDrive,
      tone: 'bg-sky-50 text-sky-600',
    },
    {
      label: 'Remaining Storage',
      value: formatBytes(remainingBytes),
      sub:
        (summary?.deduplicatedSavedBytes || 0) > 0
          ? `${formatBytes(summary.deduplicatedSavedBytes)} saved (dedup)`
          : 'Available now',
      icon: Database,
      tone: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Storage Usage',
      value: `${percentUsed.toFixed(1)}%`,
      sub: `${summary?.totalDownloads ?? 0} total downloads`,
      icon: Percent,
      tone: percentUsed >= 75 ? 'bg-amber-50 text-amber-600' : 'bg-indigo-50 text-indigo-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-brand-600 to-brand-700 p-6 text-white shadow-soft sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-100">
            Welcome back
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {user?.fullName || 'Student'}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-brand-100">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-medium text-white">
              <Building2 className="h-3.5 w-3.5" />
              {activeTenant?.name}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-medium capitalize text-white">
              Role: {activeTenant?.role}
            </span>
            {activeTenant?.inviteCode && (
              <button
                type="button"
                onClick={copyInviteCode}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-mono text-white transition hover:bg-white/25"
              >
                <KeyRound className="h-3 w-3" />
                {activeTenant.inviteCode}
                {copiedCode ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              </button>
            )}
          </div>
        </div>
        <Link
          to="/upload"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-brand-700 shadow-sm transition hover:bg-brand-50"
        >
          <UploadCloud className="h-4 w-4" />
          Upload New File
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(({ label, value, sub, icon: Icon, tone }) => (
          <div key={label} className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {label}
                </p>
                <p className="mt-2 text-2xl font-extrabold text-slate-900">
                  {loading ? '—' : value}
                </p>
                <p className="mt-1 text-xs text-slate-500">{loading ? 'Loading...' : sub}</p>
              </div>
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Quota Progress Bar */}
      <div className="card p-5 sm:p-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Tenant Storage Quota (15 MB Limit)</h2>
          <Link to="/analytics" className="text-xs font-semibold text-brand-600 hover:underline">
            View full analytics →
          </Link>
        </div>
        <QuotaBar usage={summary} />
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card p-5 sm:p-6 lg:col-span-2">
          <h2 className="text-sm font-bold text-slate-900">Storage Usage Over Time (14 Days)</h2>
          <p className="text-xs text-slate-500">Actual cumulative unique cloud storage in MB</p>
          <div className="mt-4 h-64">
            {timeline.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                No storage history yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timeline}>
                  <defs>
                    <linearGradient id="storageGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} unit=" MB" />
                  <Tooltip
                    formatter={(val) => [`${val} MB`, 'Storage Used']}
                    contentStyle={{ borderRadius: 12, borderColor: '#e2e8f0', fontSize: 12 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="storageMB"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#storageGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card p-5 sm:p-6">
          <h2 className="text-sm font-bold text-slate-900">File Type Distribution</h2>
          <p className="text-xs text-slate-500">Breakdown by format in this workspace</p>
          <div className="mt-4 h-64">
            {fileTypes.length === 0 ? (
              <div className="flex h-full items-center justify-center text-center text-sm text-slate-400">
                Upload PDF, PNG, JPG, or DOCX files to see distribution.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={fileTypes}
                    dataKey="count"
                    nameKey="type"
                    cx="50%"
                    cy="48%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={4}
                  >
                    {fileTypes.map((entry, idx) => (
                      <Cell key={entry.type} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val, name) => [`${val} file(s)`, name]}
                    contentStyle={{ borderRadius: 12, borderColor: '#e2e8f0', fontSize: 12 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          {fileTypes.length > 0 && (
            <div className="mt-2 flex flex-wrap justify-center gap-3">
              {fileTypes.map((ft, idx) => (
                <div key={ft.type} className="flex items-center gap-1.5 text-xs text-slate-600">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                  />
                  <span className="font-semibold">{ft.type}</span>
                  <span>({ft.count})</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Files & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Recent Files</h2>
            <Link
              to="/files"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {files.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center">
              <p className="text-sm font-medium text-slate-600">No files uploaded yet</p>
              <Link to="/upload" className="btn-primary mt-3 py-2 text-xs">
                Upload First File
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {files.slice(0, 5).map((f) => (
                <Link
                  key={f.id}
                  to={`/files/${f.id}`}
                  className="flex items-center justify-between gap-3 py-3 transition hover:bg-slate-50/70"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={`badge uppercase ${getExtensionBadgeStyle(f.extension)}`}>
                      {f.extension}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {f.originalName}
                      </div>
                      <div className="text-xs text-slate-500">
                        v{f.currentVersionNumber} • {formatBytes(f.currentSizeBytes)} •{' '}
                        {f.uploadedByName}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs text-slate-400">
                    {formatRelativeTime(f.updatedAt)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <ActivityIcon className="h-4 w-4 text-brand-600" />
              Recent Activities
            </h2>
            <Link
              to="/activity"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {logs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
              Activity logs will appear here as your team uses this vault.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {logs.slice(0, 6).map((l) => (
                <div key={l.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`badge ${getActivityBadgeStyle(l.action)}`}>{l.action}</span>
                      <span className="truncate text-xs font-semibold text-slate-800">
                        {l.fileName}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {l.actorName} — {l.details}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {formatRelativeTime(l.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
