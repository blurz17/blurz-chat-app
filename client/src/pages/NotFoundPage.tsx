/*
 * Copyright (c) 2026 Blurz
 */

import { Link } from 'react-router';
import { Home } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-[var(--bg-app)] p-6">
      <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-8 text-center shadow-xl animate-fade-in">
        <div className="text-7xl font-black tracking-tight text-[var(--accent)] mb-3">404</div>
        <h1 className="text-xl font-bold text-[var(--text-primary)] mb-2">Page not found</h1>
        <p className="text-sm text-[var(--text-secondary)] mb-6">
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>
        <Link
          to="/chat"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors"
        >
          <Home size={16} /> Back to Chats
        </Link>
      </div>
    </div>
  );
}
