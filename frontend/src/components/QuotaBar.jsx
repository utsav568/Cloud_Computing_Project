import React from 'react';
import { HardDrive, AlertTriangle } from 'lucide-react';
import { formatBytes } from '../utils';

export default function QuotaBar({ usage, compact = false }) {
  const used = usage?.usedBytes || 0;
  const max = usage?.maxBytes || 15728640;
  const percent = usage?.percentUsed ?? Math.min(100, Number(((used / max) * 100).toFixed(2)));
  const remaining = Math.max(0, max - used);
  const saved = usage?.deduplicatedSavedBytes || 0;

  const barColor =
    percent >= 90
      ? 'bg-red-500'
      : percent >= 75
      ? 'bg-amber-500'
      : 'bg-brand-600';

  if (compact) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-slate-700">
            <HardDrive className="h-3.5 w-3.5 text-brand-600" />
            Storage
          </span>
          <span className="font-bold text-slate-900">{percent.toFixed(0)}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
            style={{ width: `${Math.min(100, percent)}%` }}
          />
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
          <span>{formatBytes(used)} used</span>
          <span>{formatBytes(max)}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-semibold text-slate-900">
          {formatBytes(used)}{' '}
          <span className="font-normal text-slate-500">of {formatBytes(max)} used</span>
        </span>
        <span className="font-semibold text-brand-700">
          {formatBytes(remaining)} remaining ({percent.toFixed(1)}%)
        </span>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${Math.min(100, percent)}%` }}
        />
      </div>
      {percent >= 75 && (
        <div
          className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium ${
            percent >= 90
              ? 'bg-red-50 text-red-700 border border-red-200'
              : 'bg-amber-50 text-amber-800 border border-amber-200'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {percent >= 90
            ? 'Critical: Workspace storage is almost full. Delete unused files to free quota.'
            : 'Warning: You have used over 75% of your 15 MB tenant quota.'}
        </div>
      )}
      {saved > 0 && (
        <p className="text-xs font-medium text-emerald-700">
          SHA-256 deduplication is saving {formatBytes(saved)} inside this workspace.
        </p>
      )}
    </div>
  );
}
