/*
 * Copyright (c) 2026 Blurz
 *
 * Clean responsive 3-pane Chat Workspace.
 * Note: WebSocket lifecycle is owned centrally by WebSocketProvider in AppShell
 * (never duplicated here or in ChatWindow).
 */

import { useEffect } from 'react';
import { useParams } from 'react-router';
import { useUIStore } from '../store/ui.store';
import Sidebar from '../features/chat/Sidebar';
import ChatWindow from '../features/chat/ChatWindow';
import { ContactsPanel } from '../features/contacts/ContactsPanel';
import { NewGroupModal } from '../features/chat/components/NewGroupModal';
import { ForwardModal } from '../features/chat/components/ForwardModal';
import { MediaLightbox } from '../features/chat/components/MediaLightbox';

export default function ChatPage() {
  const { id: routeChatId } = useParams<{ id?: string }>();
  const activeChatId = useUIStore((s) => s.activeChatId);
  const setActiveChat = useUIStore((s) => s.setActiveChat);
  const contactsPanelOpen = useUIStore((s) => s.contactsPanelOpen);

  useEffect(() => {
    if (routeChatId && routeChatId !== activeChatId) {
      setActiveChat(routeChatId);
    }
  }, [routeChatId, activeChatId, setActiveChat]);

  return (
    <div className="flex flex-1 min-h-0 h-full w-full overflow-hidden bg-[var(--bg-app)]">
      {/* Left Chat List Sidebar */}
      <aside
        data-testid="sidebar"
        className={`${
          activeChatId ? 'hidden md:flex' : 'flex'
        } w-full md:w-[340px] lg:w-[368px] shrink-0 h-full border-r border-[var(--border-subtle)] overflow-hidden`}
      >
        <Sidebar />
      </aside>

      {/* Main Chat Window + Right Info Drawer */}
      <section
        data-testid="chat-window"
        className={`${
          activeChatId ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 h-full overflow-hidden`}
      >
        <ChatWindow />
      </section>

      {/* Overlays & Modals */}
      {contactsPanelOpen && <ContactsPanel />}
      <NewGroupModal />
      <ForwardModal />
      <MediaLightbox />
    </div>
  );
}
