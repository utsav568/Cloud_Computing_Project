import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import ErrorBoundary from './components/ErrorBoundary';
import AppLayout from './layouts/AppLayout';

import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import TenantOnboardingPage from './pages/TenantOnboardingPage';
import DashboardPage from './pages/DashboardPage';
import FileManagerPage from './pages/FileManagerPage';
import UploadPage from './pages/UploadPage';
import FilePreviewPage from './pages/FilePreviewPage';
import VersionHistoryPage from './pages/VersionHistoryPage';
import TeamManagementPage from './pages/TeamManagementPage';
import SharedFilesPage from './pages/SharedFilesPage';
import ActivityLogsPage from './pages/ActivityLogsPage';
import StorageAnalyticsPage from './pages/StorageAnalyticsPage';
import SettingsPage from './pages/SettingsPage';
import ProfilePage from './pages/ProfilePage';
import NotFoundPage from './pages/NotFoundPage';

function BootLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <div className="text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-brand-200 border-t-brand-600" />
        <p className="mt-3 text-sm font-medium text-slate-600">Loading CampusDrive...</p>
      </div>
    </div>
  );
}

function ProtectedRoute({ children, requireTenant = true }) {
  const { booting, isAuthenticated, activeTenant } = useAuth();
  if (booting) return <BootLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (requireTenant && !activeTenant) return <Navigate to="/onboarding" replace />;
  return children;
}

function PublicOnlyRoute({ children }) {
  const { booting, isAuthenticated, activeTenant } = useAuth();
  if (booting) return <BootLoader />;
  if (isAuthenticated) {
    return <Navigate to={activeTenant ? '/dashboard' : '/onboarding'} replace />;
  }
  return children;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public pages */}
      <Route path="/" element={<LandingPage />} />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicOnlyRoute>
            <SignupPage />
          </PublicOnlyRoute>
        }
      />

      {/* Tenant onboarding */}
      <Route
        path="/onboarding"
        element={
          <ProtectedRoute requireTenant={false}>
            <TenantOnboardingPage />
          </ProtectedRoute>
        }
      />

      {/* Authenticated SaaS workspace */}
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/files" element={<FileManagerPage />} />
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/files/:id" element={<FilePreviewPage />} />
        <Route path="/files/:id/versions" element={<VersionHistoryPage />} />
        <Route path="/team" element={<TeamManagementPage />} />
        <Route path="/shared" element={<SharedFilesPage />} />
        <Route path="/activity" element={<ActivityLogsPage />} />
        <Route path="/analytics" element={<StorageAnalyticsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Route>

      {/* Error / 404 */}
      <Route path="/404" element={<NotFoundPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
