import React from 'react';
import { formatBytes } from '../utils';

export default function StorageMeter({ usage }) {
  if (!usage) return null;

  const percent = Math.min(100, Number(usage.percentUsed) || 0);
  let barClass = 'progress-fill';
  if (percent >= 90) barClass += ' danger';
  else if (percent >= 75) barClass += ' warning';

  return (
    <section className="card storage-card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Tenant Storage Quota</h2>
          <span className="helper-text">
            Counts all stored file versions (maximum 3 versions per file, 15 MB per organisation)
          </span>
        </div>
        <span className="badge badge-active">{percent.toFixed(1)}% Used</span>
      </div>

      <div className="storage-stats">
        <div className="stat-box">
          <div className="stat-label">Used Storage</div>
          <div className="stat-value">{formatBytes(usage.usedBytes)}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Remaining Storage</div>
          <div className="stat-value">{formatBytes(usage.remainingBytes)}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Maximum Quota</div>
          <div className="stat-value">{formatBytes(usage.maxBytes)}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Files / Versions</div>
          <div className="stat-value">
            {usage.fileCount} / {usage.versionCount}
          </div>
        </div>
      </div>

      <div className="progress-track" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div className={barClass} style={{ width: `${percent}%` }} />
      </div>
    </section>
  );
}
