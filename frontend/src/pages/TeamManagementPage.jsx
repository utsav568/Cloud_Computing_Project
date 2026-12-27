import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Crown,
  User,
  Trash2,
  Plus,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../utils';
import WorkspaceSetupModal from '../components/WorkspaceSetupModal';

export default function TeamManagementPage() {
  const { token, user, activeTenant, isOwner, upsertTenant } = useAuth();
  const toast = useToast();
  const [tenant, setTenant] = useState(null);
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState('');
  const [regenerating, setRegenerating] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!token || !activeTenant?.id) return;
    setLoading(true);
    try {
      const data = await api.getTenant(token, activeTenant.id);
      setTenant(data.tenant);
      setMembers(data.members || []);
      if (data.tenant.role === 'owner') {
        const invRes = await api.listInvitations(token, activeTenant.id);
        setInvitations(invRes.invitations || []);
      } else {
        setInvitations([]);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, activeTenant?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function copyCode(code) {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    toast.success(`Copied invite code: ${code}`);
    setTimeout(() => setCopiedCode(''), 2000);
  }

  async function handleRegenerate() {
    if (!window.confirm('Regenerate invite code? Old active codes will be revoked.')) return;
    setRegenerating(true);
    try {
      const data = await api.regenerateInviteCode(token, activeTenant.id);
      const updated = { ...tenant, inviteCode: data.inviteCode };
      setTenant(updated);
      upsertTenant(updated, false);
      toast.success(`New invitation code: ${data.inviteCode}`);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRegenerating(false);
    }
  }

  async function handleRemoveMember(member) {
    if (!window.confirm(`Remove ${member.fullName} from ${activeTenant.name}?`)) return;
    try {
      await api.removeMember(token, activeTenant.id, member.id);
      toast.success(`${member.fullName} removed.`);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Team Management</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage workspace membership, roles, and invitation codes for {activeTenant?.name}.
          </p>
        </div>
        <button type="button" onClick={() => setSetupOpen(true)} className="btn-primary py-2 text-xs">
          <Plus className="h-4 w-4" /> Create / Join Workspace
        </button>
      </div>

      {/* Workspace Info + Invite Code */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <h2 className="text-sm font-bold text-slate-900">Workspace Information</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Workspace Name</dt>
              <dd className="font-semibold text-slate-900">{tenant?.name || activeTenant?.name}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Your Role</dt>
              <dd>
                <span
                  className={`badge capitalize ${
                    isOwner ? 'bg-amber-50 text-amber-800' : 'bg-brand-50 text-brand-700'
                  }`}
                >
                  {isOwner ? <Crown className="h-3 w-3" /> : <User className="h-3 w-3" />}
                  {activeTenant?.role}
                </span>
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Total Members</dt>
              <dd className="font-semibold text-slate-900">{members.length}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Created On</dt>
              <dd className="text-slate-700">{formatDateTime(tenant?.createdAt)}</dd>
            </div>
            {tenant?.description && (
              <div className="border-t border-slate-100 pt-3">
                <dt className="text-xs font-semibold uppercase text-slate-400">Description</dt>
                <dd className="mt-1 text-xs text-slate-600">{tenant.description}</dd>
              </div>
            )}
          </dl>
        </div>

        <div className="card p-6">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <KeyRound className="h-4 w-4 text-brand-600" />
              Active Invitation Code
            </h2>
            {isOwner && (
              <button
                type="button"
                onClick={handleRegenerate}
                disabled={regenerating}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                Regenerate
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Share this code with ABES club or department members so they can join this private
            workspace as a <strong>Member</strong>.
          </p>
          <div className="mt-4 flex items-center gap-2">
            <div className="flex-1 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-center font-mono text-xl font-bold tracking-[0.2em] text-brand-800">
              {tenant?.inviteCode || activeTenant?.inviteCode || '—'}
            </div>
            <button
              type="button"
              onClick={() => copyCode(tenant?.inviteCode || activeTenant?.inviteCode)}
              className="btn-primary py-3.5"
            >
              {copiedCode === (tenant?.inviteCode || activeTenant?.inviteCode) ? (
                <Check className="h-4 w-4" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              Copy
            </button>
          </div>
        </div>
      </div>

      {/* Members Table */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Users className="h-4 w-4 text-brand-600" />
            Workspace Members ({members.length})
          </h2>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading members...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-6 py-3">Member</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Joined</th>
                  {isOwner && <th className="px-6 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => (
                  <tr key={m.id || m.membershipId}>
                    <td className="px-6 py-3.5 font-semibold text-slate-900">
                      {m.fullName}
                      {m.id === user?.id && (
                        <span className="ml-2 text-xs font-normal text-slate-400">(you)</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">{m.email}</td>
                    <td className="px-4 py-3.5 text-slate-500">{m.department || '—'}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`badge capitalize ${
                          m.role === 'owner'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-brand-50 text-brand-700'
                        }`}
                      >
                        {m.role}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {formatDateTime(m.joinedAt)}
                    </td>
                    {isOwner && (
                      <td className="px-6 py-3.5 text-right">
                        {m.role !== 'owner' && m.id !== user?.id ? (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m)}
                            className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title="Remove member"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Invitation History (Owner Only) */}
      {isOwner && invitations.length > 0 && (
        <div className="card overflow-hidden">
          <div className="border-b border-slate-100 px-6 py-4">
            <h2 className="text-sm font-bold text-slate-900">Invitation Code Audit History</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-6 py-3">Code</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Uses</th>
                  <th className="px-4 py-3">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invitations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-6 py-3 font-mono font-bold text-slate-800">{inv.code}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`badge ${
                          inv.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {inv.isActive ? 'Active' : 'Revoked'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{inv.usesCount}</td>
                    <td className="px-4 py-3 text-slate-500">{formatDateTime(inv.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {setupOpen && <WorkspaceSetupModal onClose={() => setSetupOpen(false)} />}
    </div>
  );
}
