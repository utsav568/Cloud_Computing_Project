import React, { useState } from 'react';
import { X, Building2, KeyRound, Plus, ArrowRight } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function WorkspaceSetupModal({ onClose, standalone = false }) {
  const { token, upsertTenant } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('create');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api.createTenant(token, { name, description });
      upsertTenant(data.tenant, true);
      toast.success(`Workspace "${data.tenant.name}" created! Invite code: ${data.tenant.inviteCode}`);
      if (onClose) onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleJoin(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api.joinTenant(token, inviteCode.trim().toUpperCase());
      upsertTenant(data.tenant, true);
      toast.success(data.message || `Joined ${data.tenant.name}!`);
      if (onClose) onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const card = (
    <div className={`card w-full max-w-lg p-6 sm:p-8 ${standalone ? '' : 'relative shadow-2xl'}`}>
      {!standalone && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close modal"
        >
          <X className="h-5 w-5" />
        </button>
      )}

      <div className="mb-6">
        <h2 className="text-xl font-bold text-slate-900">
          {standalone ? 'Set up your Workspace' : 'Create or Join a Workspace'}
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Every ABES club or department gets an isolated vault with 15 MB cloud storage.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => {
            setTab('create');
            setError('');
          }}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition ${
            tab === 'create'
              ? 'bg-white text-brand-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Building2 className="h-4 w-4" />
          Create New
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('join');
            setError('');
          }}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition ${
            tab === 'join'
              ? 'bg-white text-brand-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <KeyRound className="h-4 w-4" />
          Join with Code
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {tab === 'create' ? (
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="label">Club / Department Name</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., CSE Cloud Club"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              maxLength={80}
            />
          </div>
          <div>
            <label className="label">Description (optional)</label>
            <textarea
              className="input min-h-[80px]"
              placeholder="Shared notes, event posters, and project reports..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={240}
            />
          </div>
          <p className="text-xs text-slate-500">
            You will automatically become the <strong>Owner</strong> with a unique invite code and 15 MB isolated quota.
          </p>
          <button type="submit" disabled={loading} className="btn-primary w-full">
            <Plus className="h-4 w-4" />
            {loading ? 'Creating workspace...' : 'Create Workspace'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label className="label">Invitation Code</label>
            <input
              type="text"
              className="input font-mono uppercase tracking-widest"
              placeholder="XXXX-XXXX"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              required
            />
          </div>
          <p className="text-xs text-slate-500">
            Ask your club or department Owner for their CampusDrive invitation code. You will join as a <strong>Member</strong>.
          </p>
          <button type="submit" disabled={loading} className="btn-primary w-full">
            <ArrowRight className="h-4 w-4" />
            {loading ? 'Joining...' : 'Join Workspace'}
          </button>
        </form>
      )}
    </div>
  );

  if (standalone) return card;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
      {card}
    </div>
  );
}
