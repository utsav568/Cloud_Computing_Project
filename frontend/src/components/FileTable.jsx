import React from 'react';
import { formatBytes, formatDateTime } from '../utils';

export default function FileTable({
  files,
  loading,
  onUploadClick,
  onDownload,
  onNewVersion,
  onViewVersions,
  onShare,
  onDelete,
}) {
  if (loading) {
    return (
      <div className="card">
        <div className="empty-state">Loading files...</div>
      </div>
    );
  }

  if (files.length === 0) {
    return (
      <div className="card">
        <div className="empty-state">
          <h3>No files in this organisation yet</h3>
          <p>Upload your first PDF, PNG, JPG, or DOCX document to the private cloud vault.</p>
          <button className="btn btn-primary" onClick={onUploadClick}>
            Upload File
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Stored Files ({files.length})</h2>
          <span className="helper-text">
            Uploading a file with the same name automatically creates a new version (max 3).
          </span>
        </div>
        <button className="btn btn-primary btn-sm" onClick={onUploadClick}>
          + Upload File
        </button>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>File</th>
              <th>Active / Versions</th>
              <th>Total Size (All Versions)</th>
              <th>Uploaded By</th>
              <th>Updated</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {files.map((file) => (
              <tr key={file.id}>
                <td>
                  <div className="file-name-cell">
                    <span className={`badge badge-${file.extension}`}>
                      {file.extension}
                    </span>
                    <span>{file.originalName}</span>
                  </div>
                </td>
                <td>
                  <strong>v{file.currentVersionNumber}</strong>
                  <span className="helper-text">
                    {' '}
                    ({file.versionCount}/{file.maxVersions} kept)
                  </span>
                </td>
                <td>
                  <div>{formatBytes(file.totalVersionsBytes)}</div>
                  <div className="helper-text">
                    Active: {formatBytes(file.currentSizeBytes)}
                  </div>
                </td>
                <td>{file.uploadedByName}</td>
                <td>{formatDateTime(file.updatedAt)}</td>
                <td>
                  <div className="actions-cell">
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => onDownload(file)}
                    >
                      Download
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => onNewVersion(file)}
                    >
                      New Ver
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => onViewVersions(file)}
                    >
                      Versions
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => onShare(file)}
                    >
                      Share
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ color: '#dc2626' }}
                      onClick={() => onDelete(file)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
