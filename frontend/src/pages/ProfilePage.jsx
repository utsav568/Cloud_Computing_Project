import React, { useState } from 'react';
import { UserCircle, Save, Building2, LogOut } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../utils';

export default function ProfilePage() {
  const { token, user, tenants, updateUser, selectTenant, logout } = useAuth();
  const toast = useToast();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [saving, setSaving] = useState(false);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await api.updateProfile(token, { fullName, department, bio });
      updateUser(data.user);
      toast.success('Profile updated!');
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
          <UserCircle className="h-6 w-6 text-brand-600" />
          Profile
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your account details and view all workspaces you belong to.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Edit Profile Form */}
        <form onSubmit={handleSave} className="card space-y-4 p-6 lg:col-span-2">
          <div className="flex items-center gap-4 border-b border-slate-100 pb-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-xl font-bold text-white">
              {(user?.fullName || 'U').charAt(0).toUpperCase()}
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">{user?.fullName}</h2>
              <p className="text-xs text-slate-500">{user?.email}</p>
            </div>
          </div>

          <div>
            <label className="label">Full Name</label>
            <input
              type="text"
              className="input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              minLength={2}
            />
          </div>

          <div>
            <label className="label">Email Address (read-only)</label>
            <input type="email" className="input" value={user?.email || ''} disabled />
          </div>

          <div>
            <label className="label">Department / Branch</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., CSE / IT / ECE"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            />
          </div>

          <div>
            <label className="label">Bio</label>
            <textarea
              className="input min-h-[80px]"
              placeholder="Short note about your role or club..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={280}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button type="button" onClick={logout} className="btn-danger py-2 text-xs">
              <LogOut className="h-4 w-4" /> Sign Out
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>

        {/* Joined Workspaces */}
        <div className="card p-6">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Building2 className="h-4 w-4 text-brand-600" />
            Your Workspaces ({tenants.length})
          </h2>
          <div className="mt-4 space-y-2.5">
            {tenants.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  selectTenant(t.id);
                  toast.info(`Switched to ${t.name}`);
                }}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3 text-left transition hover:border-brand-300 hover:bg-brand-50/40"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900">{t.name}</div>
                  <div className="text-[11px] text-slate-500">
                    Joined {formatDateTime(t.joinedAt || t.createdAt)}
                  </div>
                </div>
                <span className="badge ml-2 bg-brand-50 capitalize text-brand-700">{t.role}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
