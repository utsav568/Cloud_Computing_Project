import React from 'react';
import { Link } from 'react-router-dom';
import { FileQuestion, ArrowLeft, Home } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function NotFoundPage() {
  const { isAuthenticated } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="card max-w-md p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <FileQuestion className="h-7 w-7" />
        </div>
        <div className="text-sm font-bold text-brand-600">Error 404</div>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The page you are looking for does not exist or you may not have permission to view it.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" onClick={() => window.history.back()} className="btn-secondary">
            <ArrowLeft className="h-4 w-4" />
            Go Back
          </button>
          <Link to={isAuthenticated ? '/dashboard' : '/'} className="btn-primary">
            <Home className="h-4 w-4" />
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}
