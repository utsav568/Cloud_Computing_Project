import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  FileText,
  HardDrive,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import QuotaBar from '../components/QuotaBar';
import { formatBytes } from '../utils';

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#6366f1', '#0ea5e9'];

export default function StorageAnalyticsPage() {
  const { token, activeTenant } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token || !activeTenant?.id) return;
    setLoading(true);
    api
      .getTenantAnalytics(token, activeTenant.id)
      .then(setData)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [token, activeTenant?.id]);

  if (loading) {
    return (
      <div className="card p-12 text-center text-sm text-slate-500">
        Computing real-time analytics from database...
      </div>
    );
  }

  const s = data?.summary || {};
  const timeline = data?.storageTimeline || [];
  const fileTypes = data?.fileTypeDistribution || [];
  const breakdown = data?.activityBreakdown || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
          <BarChart3 className="h-6 w-6 text-brand-600" />
          Storage Analytics
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Live metrics computed directly from PostgreSQL for {activeTenant?.name}.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: 'Total Files', val: s.totalFiles || 0, icon: FileText },
          { label: 'Total Downloads', val: s.totalDownloads || 0, icon: Download },
          { label: 'Quota Used', val: `${(s.percentUsed || 0).toFixed(1)}%`, icon: HardDrive },
          { label: 'Dedup Savings', val: formatBytes(s.deduplicatedSavedBytes || 0), icon: Sparkles },
          { label: 'Workspace Members', val: s.totalMembers || 0, icon: Users },
        ].map(({ label, val, icon: Icon }) => (
          <div key={label} className="card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase text-slate-500">{label}</span>
              <Icon className="h-4 w-4 text-brand-600" />
            </div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">{val}</div>
          </div>
        ))}
      </div>

      <div className="card p-6">
        <h2 className="mb-3 text-sm font-bold text-slate-900">Quota Health (15 MB Allocation)</h2>
        <QuotaBar usage={s} />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <h2 className="text-sm font-bold text-slate-900">Storage Usage Over Time</h2>
          <p className="text-xs text-slate-500">Cumulative unique object storage (MB)</p>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} unit=" MB" />
                <Tooltip formatter={(v) => [`${v} MB`, 'Storage']} />
                <Area
                  type="monotone"
                  dataKey="storageMB"
                  stroke="#2563eb"
                  fill="#bfdbfe"
                  strokeWidth={2.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-6">
          <h2 className="text-sm font-bold text-slate-900">Daily Uploads & Downloads</h2>
          <p className="text-xs text-slate-500">Last 14 days from activity_logs</p>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="uploads" name="Uploads" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="downloads" name="Downloads" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-6">
          <h2 className="text-sm font-bold text-slate-900">File Type Distribution</h2>
          <p className="text-xs text-slate-500">Count of files by allowed format</p>
          <div className="mt-4 h-72">
            {fileTypes.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                No files uploaded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={fileTypes}
                    dataKey="count"
                    nameKey="type"
                    cx="50%"
                    cy="50%"
                    outerRadius={95}
                    label={({ type, count }) => `${type}: ${count}`}
                  >
                    {fileTypes.map((e, i) => (
                      <Cell key={e.type} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card p-6">
          <h2 className="text-sm font-bold text-slate-900">Activity Breakdown</h2>
          <p className="text-xs text-slate-500">Total operations recorded per action</p>
          <div className="mt-4 h-72">
            {breakdown.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                No activities recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={breakdown} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="action" width={110} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#3b82f6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
