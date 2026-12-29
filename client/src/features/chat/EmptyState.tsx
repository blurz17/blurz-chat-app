/*
 * Copyright (c) 2026 Blurz
 */

import { MessageSquare, PenSquare, Users } from 'lucide-react';
import { useUIStore } from '../../store/ui.store';
import { Button } from '../../components/ui/Button';

export default function EmptyState() {
  const openContactsPanel = useUIStore((s) => s.openContactsPanel);
  const setNewGroupModalOpen = useUIStore((s) => s.setNewGroupModalOpen);

  return (
    <div className="flex flex-col items-center justify-center h-full px-8 text-center select-none animate-fade-in">
      <div className="w-20 h-20 rounded-3xl bg-[var(--accent-soft)] flex items-center justify-center mb-5 shadow-inner">
        <img src="/blurz-logo.png" alt="Blurz" className="w-14 h-14 object-contain" />
      </div>
      <h2 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
        Blurz Web
      </h2>
      <p className="text-sm text-[var(--text-secondary)] mt-2 max-w-sm leading-relaxed">
        Select a conversation from the sidebar or start a new direct chat or group.
      </p>
      <div className="flex items-center gap-3 mt-6">
        <Button size="md" onClick={openContactsPanel}>
          <PenSquare size={16} /> New Chat
        </Button>
        <Button size="md" variant="secondary" onClick={() => setNewGroupModalOpen(true)}>
          <Users size={16} /> New Group
        </Button>
      </div>
      <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mt-10">
        <MessageSquare size={13} />
        <span>Synced across your devices in real time</span>
      </div>
    </div>
  );
}
