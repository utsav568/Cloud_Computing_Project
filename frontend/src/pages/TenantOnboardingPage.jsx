import React from 'react';
import { Navigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Logo from '../components/Logo';
import WorkspaceSetupModal from '../components/WorkspaceSetupModal';

export default function TenantOnboardingPage() {
  const { activeTenant, user, logout } = useAuth();

  if (activeTenant) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-brand-50 via-white to-sky-50">
      <header className="flex items-center justify-between px-6 py-4">
        <Logo />
        <button type="button" onClick={logout} className="btn-secondary py-2 text-xs">
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center p-4">
        <p className="mb-3 text-sm font-medium text-brand-700">
          Welcome, {user?.fullName || 'Student'}!
        </p>
        <WorkspaceSetupModal standalone />
      </main>
    </div>
  );
}
