import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import Navbar from '../components/Navbar';
import StorageMeter from '../components/StorageMeter';
import FileTable from '../components/FileTable';
import ActivityPanel from '../components/ActivityPanel';
import InvitePanel from '../components/InvitePanel';
import UploadModal from '../components/UploadModal';
import VersionsModal from '../components/VersionsModal';
import ShareModal from '../components/ShareModal';

export default function DashboardPage({
  token,
  user,
  tenants,
  activeTenant,
  onSelectTenant,
  onOpenTenantSetup,
  onLogout,
}) {
  const [activeTab, setActiveTab] = useState('files'); // 'files' | 'activity' | 'team'
  const [usage, setUsage] = useState(null);
  const [files, setFiles] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);
  const [tenantDetails, setTenantDetails] = useState(null);
  const [members, setMembers] = useState([]);

  const [loadingFiles, setLoadingFiles] = useState(true);
  const [loadingActivity, setLoadingActivity] = useState(false);
  const [loadingTeam, setLoadingTeam] = useState(false);

  const [notice, setNotice] = useState(null); // { type: 'success'|'error', message }

  const [uploadTarget, setUploadTarget] = useState(undefined); // undefined=closed, null=new file, fileObj=new version
  const [versionsFile, setVersionsFile] = useState(null);
  const [shareFile, setShareFile] = useState(null);

  const tenantId = activeTenant?.id;

  const showNotice = (type, message) => {
    setNotice({ type, message });
    setTimeout(() => {
      setNotice((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const refreshCore = useCallback(async () => {
    if (!tenantId) return;
    setLoadingFiles(true);
    try {
      const [usageData, filesData] = await Promise.all([
        api.getTenantUsage(token, tenantId),
        api.listFiles(token, tenantId),
      ]);
      setUsage(usageData);
      setFiles(filesData.files || []);
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setLoadingFiles(false);
    }
  }, [token, tenantId]);

  const refreshActivity = useCallback(async () => {
    if (!tenantId) return;
    setLoadingActivity(true);
    try {
      const data = await api.getTenantActivity(token, tenantId);
      setActivityLogs(data.logs || []);
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setLoadingActivity(false);
    }
  }, [token, tenantId]);

  const refreshTeam = useCallback(async () => {
    if (!tenantId) return;
    setLoadingTeam(true);
    try {
      const data = await api.getTenant(token, tenantId);
      setTenantDetails(data.tenant);
      setMembers(data.members || []);
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setLoadingTeam(false);
    }
  }, [token, tenantId]);

  // Reload whenever user switches organisation
  useEffect(() => {
    setActiveTab('files');
    setNotice(null);
    refreshCore();
    refreshTeam();
  }, [tenantId, refreshCore, refreshTeam]);

  useEffect(() => {
    if (activeTab === 'activity') refreshActivity();
    if (activeTab === 'team') refreshTeam();
  }, [activeTab, refreshActivity, refreshTeam]);

  async function handleUpload(file, fileId = null) {
    const res = await api.uploadFile(token, tenantId, file, fileId);
    showNotice('success', res.message || 'File uploaded successfully!');
    await refreshCore();
    if (activeTab === 'activity') await refreshActivity();
  }

  async function handleDownload(file) {
    try {
      await api.downloadFile(token, tenantId, file.id, file.originalName);
      showNotice('success', `Downloaded ${file.originalName}`);
      if (activeTab === 'activity') await refreshActivity();
    } catch (err) {
      showNotice('error', err.message);
    }
  }

  async function handleDelete(file) {
    const confirmed = window.confirm(
      `Delete "${file.originalName}" and all stored versions? This cannot be undone.`
    );
    if (!confirmed) return;

    try {
      const res = await api.deleteFile(token, tenantId, file.id);
      showNotice('success', res.message || 'File deleted.');
      await refreshCore();
      if (activeTab === 'activity') await refreshActivity();
    } catch (err) {
      showNotice('error', err.message);
    }
  }

  async function handleRegenerateCode() {
    const res = await api.regenerateInviteCode(token, tenantId);
    setTenantDetails((prev) => ({ ...prev, inviteCode: res.inviteCode }));
    showNotice('success', `New invitation code generated: ${res.inviteCode}`);
  }

  return (
    <div>
      <Navbar
        user={user}
        tenants={tenants}
        activeTenant={activeTenant}
        onSelectTenant={onSelectTenant}
        onOpenTenantSetup={onOpenTenantSetup}
        onLogout={onLogout}
      />

      <main className="container">
        <div className="page-header">
          <div>
            <h1 className="page-title">{activeTenant?.name}</h1>
            <p className="page-subtitle">
              Private multi-tenant file vault · Invite Code:{' '}
              <strong>{tenantDetails?.inviteCode || activeTenant?.inviteCode}</strong>
            </p>
          </div>
          <button
            className="btn btn-primary"
            onClick={() => setUploadTarget(null)}
          >
            + Upload File
          </button>
        </div>

        {notice && (
          <div className={`alert ${notice.type === 'error' ? 'alert-error' : 'alert-success'}`}>
            {notice.message}
          </div>
        )}

        <StorageMeter usage={usage} />

        <div className="nav-tabs">
          <button
            className={`nav-tab ${activeTab === 'files' ? 'active' : ''}`}
            onClick={() => setActiveTab('files')}
          >
            Files
          </button>
          <button
            className={`nav-tab ${activeTab === 'activity' ? 'active' : ''}`}
            onClick={() => setActiveTab('activity')}
          >
            Activity Log
          </button>
          <button
            className={`nav-tab ${activeTab === 'team' ? 'active' : ''}`}
            onClick={() => setActiveTab('team')}
          >
            Team & Invite
          </button>
        </div>

        {activeTab === 'files' && (
          <FileTable
            files={files}
            loading={loadingFiles}
            onUploadClick={() => setUploadTarget(null)}
            onDownload={handleDownload}
            onNewVersion={(file) => setUploadTarget(file)}
            onViewVersions={(file) => setVersionsFile(file)}
            onShare={(file) => setShareFile(file)}
            onDelete={handleDelete}
          />
        )}

        {activeTab === 'activity' && (
          <ActivityPanel logs={activityLogs} loading={loadingActivity} />
        )}

        {activeTab === 'team' && (
          <InvitePanel
            tenantDetails={tenantDetails}
            members={members}
            loading={loadingTeam}
            onRegenerateCode={handleRegenerateCode}
          />
        )}
      </main>

      {uploadTarget !== undefined && (
        <UploadModal
          targetFile={uploadTarget}
          remainingBytes={usage?.remainingBytes || 0}
          onClose={() => setUploadTarget(undefined)}
          onUpload={handleUpload}
        />
      )}

      {versionsFile && (
        <VersionsModal
          token={token}
          tenantId={tenantId}
          file={versionsFile}
          onClose={() => setVersionsFile(null)}
          onRestored={async (msg) => {
            showNotice('success', msg);
            await refreshCore();
            if (activeTab === 'activity') await refreshActivity();
          }}
        />
      )}

      {shareFile && (
        <ShareModal
          token={token}
          tenantId={tenantId}
          file={shareFile}
          onClose={() => setShareFile(null)}
          onShareCreated={() => {
            if (activeTab === 'activity') refreshActivity();
          }}
        />
      )}
    </div>
  );
}
