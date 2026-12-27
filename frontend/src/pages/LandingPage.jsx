import React from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  HardDrive,
  History,
  Clock,
  Activity,
  Lock,
  Layers,
  Cloud,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  Users,
} from 'lucide-react';
import Logo from '../components/Logo';
import { useAuth } from '../context/AuthContext';

const FEATURES = [
  {
    icon: Lock,
    title: 'Strict Tenant Isolation',
    desc: 'Every ABES club or department gets a private workspace enforced by backend membership verification and PostgreSQL Row Level Security.',
  },
  {
    icon: HardDrive,
    title: '15 MB Quota Accounting',
    desc: 'Real-time storage tracking across all stored versions with exact byte-level rejection errors and concurrency-safe locking.',
  },
  {
    icon: History,
    title: '3-Version File History',
    desc: 'Re-uploading the same filename creates a new version. Only the latest 3 versions are retained; older cloud objects are auto-deleted.',
  },
  {
    icon: Clock,
    title: '10-Minute Share Links',
    desc: 'Cryptographically random share links enforced strictly by the server. Expired or revoked links return HTTP 410 Gone.',
  },
  {
    icon: Activity,
    title: 'Complete Activity Logs',
    desc: 'Every workspace creation, join, upload, download, share, restore, and delete event is recorded with actor and timestamp.',
  },
  {
    icon: Sparkles,
    title: 'Deduplication & AI Bonus',
    desc: 'SHA-256 content deduplication saves storage within each tenant, plus browser previews, Recharts analytics, and optional PDF AI summaries.',
  },
];

const STEPS = [
  {
    num: '01',
    title: 'Create Account & Workspace',
    desc: 'Sign up with Supabase Authentication, then create a private club vault or join using an invitation code.',
  },
  {
    num: '02',
    title: 'Upload & Version Files',
    desc: 'Upload PDF, PNG, JPG, or DOCX files directly to private Supabase Object Storage with automatic SHA-256 deduplication.',
  },
  {
    num: '03',
    title: 'Share & Track Everything',
    desc: 'Generate 10-minute expiring download links, preview documents, monitor quotas, and audit every activity in real time.',
  },
];

export default function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Logo />
          <div className="flex items-center gap-3">
            {isAuthenticated ? (
              <Link to="/dashboard" className="btn-primary">
                Open Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-secondary py-2">
                  Log in
                </Link>
                <Link to="/signup" className="btn-primary py-2">
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-brand-50/80 via-white to-white py-20 sm:py-28">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-96 w-[900px] -translate-x-1/2 rounded-full bg-brand-200/35 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-4 py-1.5 text-xs font-semibold text-brand-700">
              <Cloud className="h-3.5 w-3.5" />
              ABES Engineering College • Cloud Computing (25VA302) • Problem 3
            </div>
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
              Secure Multi-Tenant{' '}
              <span className="bg-gradient-to-r from-brand-600 to-sky-500 bg-clip-text text-transparent">
                Cloud File Vault
              </span>{' '}
              for Campus Teams
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-slate-600">
              CampusDrive gives every club and department its own isolated cloud vault with
              15 MB enforced quotas, automatic 3-version history, 10-minute expiring share links,
              SHA-256 deduplication, and full activity auditing.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Link to={isAuthenticated ? '/dashboard' : '/signup'} className="btn-primary px-7 py-3 text-base">
                {isAuthenticated ? 'Go to Dashboard' : 'Create Free Workspace'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/login" className="btn-secondary px-7 py-3 text-base">
                Sign in to Vault
              </Link>
            </div>
          </div>

          {/* Highlight Metrics */}
          <div className="mx-auto mt-16 grid max-w-4xl grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { label: 'Quota per Tenant', value: '15 MB' },
              { label: 'Max Versions / File', value: '3' },
              { label: 'Share Link Expiry', value: '10 min' },
              { label: 'Allowed Formats', value: '4 Types' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-brand-100 bg-white p-5 text-center shadow-soft"
              >
                <div className="text-2xl font-extrabold text-brand-600">{item.value}</div>
                <div className="mt-1 text-xs font-medium text-slate-500">{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">
              Built like a real SaaS cloud platform
            </h2>
            <p className="mt-3 text-slate-600">
              Stateless Express.js API on Render, React + Tailwind UI on Vercel, and Supabase
              Auth, PostgreSQL, and private Object Storage.
            </p>
          </div>
          <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="card p-6 transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-soft"
              >
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-y border-slate-100 bg-slate-50 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">How It Works</h2>
            <p className="mt-3 text-slate-600">
              Get your department workspace online in under a minute.
            </p>
          </div>
          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.num} className="rounded-2xl border border-slate-200 bg-white p-7 shadow-card">
                <div className="text-3xl font-black text-brand-100">{s.num}</div>
                <h3 className="mt-3 text-lg font-bold text-slate-900">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Cloud Storage Benefits */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-12 rounded-3xl bg-gradient-to-br from-brand-600 to-brand-800 p-8 text-white shadow-xl sm:p-12 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">
                Zero local disk. 100% persistent cloud storage.
              </h2>
              <p className="mt-4 text-brand-100 leading-relaxed">
                Every file is streamed through RAM straight into a private Supabase Object Storage
                bucket. When the backend restarts or redeploys, every file, version, share link,
                and log stays completely intact.
              </p>
              <ul className="mt-6 space-y-3 text-sm text-brand-50">
                {[
                  'Private bucket — never exposed by public URL',
                  'RLS policies + backend RBAC on every request',
                  '100% free-tier approved architecture (Vercel, Render, Supabase)',
                  'Ready to scale horizontally behind a load balancer',
                ].map((point) => (
                  <li key={point} className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-300" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {[
                { icon: Layers, title: 'Frontend (PaaS)', sub: 'React + Vite on Vercel' },
                { icon: Cloud, title: 'Backend (PaaS)', sub: 'Express API on Render' },
                { icon: Users, title: 'Auth & DB (DBaaS)', sub: 'Supabase Auth & Postgres' },
                { icon: ShieldCheck, title: 'Storage (BaaS)', sub: 'Private Object Bucket' },
              ].map(({ icon: Icon, title, sub }) => (
                <div
                  key={title}
                  className="rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-sm"
                >
                  <Icon className="h-6 w-6 text-sky-200" />
                  <div className="mt-3 text-sm font-bold">{title}</div>
                  <div className="mt-1 text-xs text-brand-100">{sub}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-100 py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <div className="font-semibold text-slate-700">
            CampusDrive — Multi-Tenant SaaS File Vault
          </div>
          <div>ABES Engineering College, Ghaziabad • Fundamental Cloud Computing (25VA302)</div>
        </div>
      </footer>
    </div>
  );
}
