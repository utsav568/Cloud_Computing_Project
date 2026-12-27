import React, { useEffect, useState } from 'react';
import { Activity, Filter, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime, getActivityBadgeStyle } from '../utils';

const ACTIONS = [
  'all',
  'Tenant Created',
  'Member Joined',
  'Upload',
  'Download',
  'Share',
  'Restore',
  'Delete',
];

export default function ActivityLogsPage() {
  const { token, activeTenant } = useAuth();
  const toast = useToast();
  const [logs, setLogs] = useState([]);
  const [actionFilter, setActionFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  async function loadLogs() {
    if (!token || !activeTenant?.id) return;
    setLoading(true);
    try {
      const data = await api.getTenantActivities(token, activeTenant.id, {
        action: actionFilter,
        limit: 150,
      });
      setLogs(data.logs || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLogs();
  }, [token, activeTenant?.id, actionFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Activity className="h-6 w-6 text-brand-600" />
            Activity Logs
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Strict tenant-scoped audit trail for {activeTenant?.name}.
          </p>
        </div>
        <button type="button" onClick={loadLogs} className="btn-secondary py-2 text-xs">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filter Bar */}
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <span className="flex items-center gap-1.5 px-2 text-xs font-semibold text-slate-500">
          <Filter className="h-3.5 w-3.5" /> Filter:
        </span>
        {ACTIONS.map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => setActionFilter(a)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              actionFilter === a
                ? 'bg-brand-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {a === 'all' ? 'All Events' : a}
          </button>
        ))}
      </div>

      {/* Timeline */}
      <div className="card p-6">
        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading activity logs...</div>
        ) : logs.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No matching activity events found for this workspace.
          </div>
        ) : (
          <ol className="relative space-y-6 border-l-2 border-slate-200 pl-6">
            {logs.map((log) => (
              <li key={log.id} className="relative">
                <span className="absolute -left-[31px] top-1 h-3 w-3 rounded-full border-2 border-white bg-brand-600 shadow-sm" />
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`badge ${getActivityBadgeStyle(log.action)}`}>
                        {log.action}
                      </span>
                      <span className="text-sm font-bold text-slate-900">{log.fileName}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{log.details}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Actor: <span className="font-semibold text-slate-600">{log.actorName}</span>
                      {log.actorEmail ? ` (${log.actorEmail})` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-slate-400">
                    {formatDateTime(log.createdAt)}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
