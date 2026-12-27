import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderOpen,
  UploadCloud,
  Users,
  Share2,
  Activity,
  BarChart3,
  Settings,
  UserCircle,
  LogOut,
  Menu,
  X,
  Plus,
  Building2,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Logo from '../components/Logo';
import QuotaBar from '../components/QuotaBar';
import WorkspaceSetupModal from '../components/WorkspaceSetupModal';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/files', label: 'File Manager', icon: FolderOpen },
  { to: '/upload', label: 'Upload File', icon: UploadCloud },
  { to: '/shared', label: 'Shared Files', icon: Share2 },
  { to: '/team', label: 'Team Management', icon: Users },
  { to: '/activity', label: 'Activity Logs', icon: Activity },
  { to: '/analytics', label: 'Storage Analytics', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/profile', label: 'Profile', icon: UserCircle },
];

export default function AppLayout() {
  const { user, tenants, activeTenant, usage, selectTenant, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [setupModalOpen, setSetupModalOpen] = useState(false);

  async function handleLogout() {
    await logout();
    toast.info('Signed out of CampusDrive.');
    navigate('/login');
  }

  function renderSidebarContent() {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between px-5 py-5">
          <Logo />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Workspace Switcher */}
        <div className="relative px-4 pb-4">
          <button
            type="button"
            onClick={() => setWorkspaceMenuOpen((o) => !o)}
            className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50/40"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-brand-700">
                <Building2 className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-900">
                  {activeTenant?.name || 'No workspace'}
                </div>
                <div className="text-[11px] font-medium capitalize text-slate-500">
                  {activeTenant?.role || 'member'}
                </div>
              </div>
            </div>
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          </button>

          {workspaceMenuOpen && (
            <div className="absolute left-4 right-4 top-full z-30 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
              <div className="max-h-48 overflow-y-auto py-1">
                {tenants.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      selectTenant(t.id);
                      setWorkspaceMenuOpen(false);
                      setMobileOpen(false);
                    }}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition hover:bg-slate-50 ${
                      t.id === activeTenant?.id
                        ? 'bg-brand-50 font-semibold text-brand-700'
                        : 'text-slate-700'
                    }`}
                  >
                    <span className="truncate">{t.name}</span>
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-500">
                      {t.role}
                    </span>
                  </button>
                ))}
              </div>
              <div className="border-t border-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceMenuOpen(false);
                    setSetupModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-brand-600 hover:bg-brand-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create or Join Workspace
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Bottom Storage Meter + Logout */}
        <div className="space-y-3 border-t border-slate-200 p-4">
          {activeTenant && <QuotaBar usage={usage} compact />}
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:fixed lg:inset-y-0 lg:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 w-72 max-w-[85vw] bg-white shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Top Navbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block">
              <div className="text-sm font-bold text-slate-900">
                {activeTenant?.name || 'Workspace'}
              </div>
              <div className="text-xs text-slate-500">
                ABES Cloud Computing • Multi-Tenant Vault
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <NavLink to="/upload" className="btn-primary py-2 text-xs sm:text-sm">
              <UploadCloud className="h-4 w-4" />
              <span className="hidden sm:inline">Upload File</span>
            </NavLink>
            <NavLink
              to="/profile"
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white">
                {(user?.fullName || 'U').charAt(0).toUpperCase()}
              </div>
              <span className="hidden max-w-[120px] truncate md:inline">
                {user?.fullName || 'User'}
              </span>
            </NavLink>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>

      {setupModalOpen && (
        <WorkspaceSetupModal onClose={() => setSetupModalOpen(false)} />
      )}
    </div>
  );
}
