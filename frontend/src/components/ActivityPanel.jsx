import React from 'react';
import { formatDateTime } from '../utils';

export default function ActivityPanel({ logs, loading }) {
  if (loading) {
    return (
      <div className="card">
        <div className="empty-state">Loading activity logs...</div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Activity Log</h2>
          <span className="helper-text">
            Tracks Upload, Download, Share, Restore, and Delete events for this organisation.
          </span>
        </div>
      </div>

      {logs.length === 0 ? (
        <div className="empty-state">
          <h3>No activity recorded yet</h3>
          <p>Upload, download, share, restore, or delete a file to see history here.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Action</th>
                <th>File</th>
                <th>Details</th>
                <th>User</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>
                    <span className={`badge badge-${log.action.toLowerCase()}`}>
                      {log.action}
                    </span>
                  </td>
                  <td style={{ fontWeight: 500 }}>{log.fileName}</td>
                  <td>{log.details}</td>
                  <td>{log.actorName}</td>
                  <td>{formatDateTime(log.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
