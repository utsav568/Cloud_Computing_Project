import React, { useEffect, useState } from 'react';
import { Settings, Shield, Server, Save, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function SettingsPage() {
  const { token, activeTenant, isOwner, systemConfig, upsertTenant } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(activeTenant?.name || '');
  const [description, setDescription] = useState(activeTenant?.description || '');
  const [allowMemberShare, setAllowMemberShare] = useState(
    activeTenant?.allowMemberShare !== false
  );
  const [allowMemberDelete, setAllowMemberDelete] = useState(
    Boolean(activeTenant?.allowMemberDelete)
  );
  const [saving, setSaving] = useState(false);
  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(false);

  useEffect(() => {
    setName(activeTenant?.name || '');
    setDescription(activeTenant?.description || '');
    setAllowMemberShare(activeTenant?.allowMemberShare !== false);
    setAllowMemberDelete(Boolean(activeTenant?.allowMemberDelete));
  }, [activeTenant]);

  async function checkHealth() {
    setHealthLoading(true);
    try {
      const data = await api.health();
      setHealth(data);
    } catch (err) {
      setHealth({ status: 'error', error: err.message });
    } finally {
      setHealthLoading(false);
    }
  }

  useEffect(() => {
    checkHealth();
  }, []);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await api.updateTenant(token, activeTenant.id, {
        name,
        description,
        allowMemberShare,
        allowMemberDelete,
      });
      upsertTenant(data.tenant, false);
      toast.success('Workspace settings saved!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
          <Settings className="h-6 w-6 text-brand-600" />
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Workspace permissions, enforced system parameters, and backend health status.
        </p>
      </div>

      {/* Workspace Settings Form */}
      <form onSubmit={handleSave} className="card space-y-5 p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Workspace Policies</h2>
          {!isOwner && (
            <span className="badge bg-slate-100 text-slate-600">Read-only (Owner only)</span>
          )}
        </div>

        <div>
          <label className="label">Workspace Name</label>
          <input
            type="text"
            className="input"
            value={name}
            disabled={!isOwner}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label">Description</label>
          <textarea
            className="input min-h-[80px]"
            value={description}
            disabled={!isOwner}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-4">
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 p-3.5">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Allow Members to create share links
              </div>
              <div className="text-xs text-slate-500">
                Members can generate 10-minute expiring download links for workspace files.
              </div>
            </div>
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-600"
              checked={allowMemberShare}
              disabled={!isOwner}
              onChange={(e) => setAllowMemberShare(e.target.checked)}
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 p-3.5">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Allow Members to delete files
              </div>
              <div className="text-xs text-slate-500">
                If disabled, only the workspace Owner can permanently delete files.
              </div>
            </div>
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-600"
              checked={allowMemberDelete}
              disabled={!isOwner}
              onChange={(e) => setAllowMemberDelete(e.target.checked)}
            />
          </label>
        </div>

        {isOwner && (
          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="btn-primary">
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        )}
      </form>

      {/* Enforced System Parameters */}
      <div className="card p-6">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Shield className="h-4 w-4 text-brand-600" />
          Central System Parameters (from backend config/systemConfig.js)
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Tenant Quota', value: `${systemConfig.tenantQuotaMB} MB` },
            { label: 'Share Link Expiry', value: `${systemConfig.shareLinkTTLMinutes} minutes` },
            { label: 'Max Versions / File', value: `${systemConfig.maxFileVersions} versions` },
            {
              label: 'Allowed Formats',
              value: (systemConfig.allowedExtensions || []).join(', ').toUpperCase(),
            },
          ].map((p) => (
            <div key={p.label} className="rounded-xl bg-slate-50 p-4">
              <div className="text-[11px] font-semibold uppercase text-slate-500">{p.label}</div>
              <div className="mt-1 text-base font-bold text-slate-900">{p.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Backend Health Status */}
      <div className="card p-6">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Server className="h-4 w-4 text-brand-600" />
            Backend Health Check (GET /health)
          </h2>
          <button
            type="button"
            onClick={checkHealth}
            disabled={healthLoading}
            className="btn-secondary py-1.5 text-xs"
          >
            {healthLoading ? 'Checking...' : 'Re-check'}
          </button>
        </div>
        {health && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-bold">
              {health.status === 'ok' ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span className="text-emerald-700">API Status: OK</span>
                </>
              ) : (
                <>
                  <AlertCircle className="h-4 w-4 text-amber-600" />
                  <span className="text-amber-700">Status: {health.status}</span>
                </>
              )}
            </div>
            <pre className="overflow-x-auto text-xs text-slate-700">
              {JSON.stringify(health, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
