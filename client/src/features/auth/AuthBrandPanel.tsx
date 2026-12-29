/*
 * Copyright (c) 2026 Blurz
 */

import { MessageSquare, ShieldCheck, PhoneCall, Zap } from 'lucide-react';

export function AuthBrandPanel() {
  return (
    <div className="hidden lg:flex flex-col justify-between w-[440px] xl:w-[480px] shrink-0 p-12 relative overflow-hidden bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)]">
      {/* Subtle radial glow */}
      <div
        className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full opacity-25 blur-3xl"
        style={{ background: 'var(--accent)' }}
      />
      <div
        className="pointer-events-none absolute -bottom-24 -right-24 w-80 h-80 rounded-full opacity-15 blur-3xl"
        style={{ background: 'var(--accent-light)' }}
      />

      <div className="relative z-10 flex items-center gap-3">
        <img src="/blurz-logo.png" alt="Blurz" className="w-12 h-12 object-contain" />
        <span className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Blurz
        </span>
      </div>

      <div className="relative z-10 space-y-6 my-auto">
        <h2 className="text-4xl font-extrabold leading-tight tracking-tight text-[var(--text-primary)]">
          Fast, reliable messaging built for every day.
        </h2>
        <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">
          Stay synced seamlessly across desktop and mobile with real-time delivery, groups, rich media, and crystal-clear calls.
        </p>

        <div className="space-y-3 pt-2">
          {[
            { icon: Zap, text: 'Instant multi-device sync & offline queue' },
            { icon: ShieldCheck, text: 'Stay signed in securely with HttpOnly sessions' },
            { icon: MessageSquare, text: 'Groups, replies, reactions, and media sharing' },
            { icon: PhoneCall, text: 'Direct WebRTC voice & video calling' },
          ].map((item, i) => (
            <div
              key={i}
              className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
            >
              <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-light)] flex items-center justify-center shrink-0">
                <item.icon size={16} />
              </div>
              <span className="text-sm font-medium text-[var(--text-primary)]">{item.text}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="relative z-10 text-xs text-[var(--text-muted)]">
        © {new Date().getFullYear()} Blurz Chat
      </p>
    </div>
  );
}
