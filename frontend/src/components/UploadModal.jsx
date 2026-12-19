import React, { useRef, useState } from 'react';
import { formatBytes } from '../utils';

const ALLOWED_EXTS = ['pdf', 'png', 'jpg', 'jpeg', 'docx'];

export default function UploadModal({
  targetFile = null,
  remainingBytes = 0,
  onClose,
  onUpload,
}) {
  const inputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function validateAndSelect(file) {
    setError('');
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!ALLOWED_EXTS.includes(ext)) {
      setSelectedFile(null);
      setError('Only PDF, PNG, JPG, and DOCX files are allowed.');
      return;
    }
    setSelectedFile(file);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please select a file first.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await onUpload(selectedFile, targetFile?.id || null);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">
            {targetFile ? `Upload New Version: ${targetFile.originalName}` : 'Upload File'}
          </h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && <div className="alert alert-error">{error}</div>}

            {targetFile && (
              <div className="alert alert-info">
                Currently at <strong>v{targetFile.currentVersionNumber}</strong> ({targetFile.versionCount}/3 versions stored).
                If this exceeds 3 versions, the oldest version is automatically removed.
              </div>
            )}

            <div
              className="dropzone"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                validateAndSelect(e.dataTransfer.files?.[0]);
              }}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.docx"
                style={{ display: 'none' }}
                onChange={(e) => validateAndSelect(e.target.files?.[0])}
              />
              {selectedFile ? (
                <div>
                  <strong>{selectedFile.name}</strong>
                  <div className="helper-text" style={{ marginTop: 4 }}>
                    Size: {formatBytes(selectedFile.size)} (Click to choose a different file)
                  </div>
                </div>
              ) : (
                <div>
                  <strong>Click to choose a file or drag it here</strong>
                  <div className="helper-text" style={{ marginTop: 6 }}>
                    Allowed types: PDF, PNG, JPG, DOCX
                  </div>
                </div>
              )}
            </div>

            <div className="helper-text" style={{ marginTop: 12 }}>
              Remaining tenant quota: <strong>{formatBytes(remainingBytes)}</strong> (15 MB max across all versions).
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting || !selectedFile}>
              {submitting ? 'Uploading...' : targetFile ? 'Upload Version' : 'Upload File'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
