export function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(iso) {
  if (!iso) return '—';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return formatDateTime(iso);
}

export function formatCountdown(expiresAt, nowMs = Date.now()) {
  const diff = Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
  const mins = Math.floor(diff / 60);
  const secs = diff % 60;
  return {
    totalSeconds: diff,
    isExpired: diff <= 0,
    formatted: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
  };
}

export function getExtensionBadgeStyle(ext) {
  switch ((ext || '').toLowerCase()) {
    case 'pdf':
      return 'bg-red-50 text-red-700 border border-red-200';
    case 'png':
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    case 'jpg':
    case 'jpeg':
      return 'bg-amber-50 text-amber-700 border border-amber-200';
    case 'docx':
      return 'bg-brand-50 text-brand-700 border border-brand-200';
    default:
      return 'bg-slate-100 text-slate-600 border border-slate-200';
  }
}

export function getActivityBadgeStyle(action) {
  switch (action) {
    case 'Upload':
      return 'bg-brand-50 text-brand-700';
    case 'Download':
      return 'bg-emerald-50 text-emerald-700';
    case 'Share':
      return 'bg-violet-50 text-violet-700';
    case 'Restore':
      return 'bg-amber-50 text-amber-700';
    case 'Delete':
      return 'bg-red-50 text-red-700';
    case 'Tenant Created':
      return 'bg-sky-50 text-sky-700';
    case 'Member Joined':
      return 'bg-indigo-50 text-indigo-700';
    default:
      return 'bg-slate-100 text-slate-600';
  }
}

export function isValidFileExtension(filename) {
  const parts = (filename || '').toLowerCase().split('.');
  if (parts.length < 2) return false;
  const ext = parts.pop();
  return ['pdf', 'png', 'jpg', 'jpeg', 'docx'].includes(ext);
}
