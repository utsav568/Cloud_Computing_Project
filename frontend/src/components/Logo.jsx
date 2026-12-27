import React from 'react';
import { ShieldCheck } from 'lucide-react';

export default function Logo({ compact = false, light = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-sm ${
          light
            ? 'bg-white text-brand-600'
            : 'bg-gradient-to-br from-brand-500 to-brand-700 text-white'
        }`}
      >
        <ShieldCheck className="h-5 w-5" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div
            className={`text-base font-bold tracking-tight ${
              light ? 'text-white' : 'text-slate-900'
            }`}
          >
            CampusDrive
          </div>
          <div
            className={`text-[10px] font-semibold uppercase tracking-wider ${
              light ? 'text-brand-100' : 'text-brand-600'
            }`}
          >
            SaaS File Vault
          </div>
        </div>
      )}
    </div>
  );
}
