/*
 * Copyright (c) 2026 Blurz
 */

import { useState, useMemo, useCallback } from 'react';
import {
  PenSquare,
  Users,
  CheckSquare,
  X,
  Trash2,
  Archive,
  MessageSquarePlus,
} from 'lucide-react';
import { useChats, useDeleteChats } from '../../hooks/useChats';
import { useUIStore, type ChatFilter } from '../../store/ui.store';
import { useAuthStore } from '../../store/auth.store';
import { SearchBar } from '../../components/ui/SearchBar';
import { ChatListSkeleton } from '../../components/ui/Skeleton';
import ChatListItemComponent from './components/ChatListItem';

const FILTERS: { id: ChatFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'groups', label: 'Groups' },
  { id: 'archived', label: 'Archived' },
];

export default function Sidebar() {
  const {
    activeChatId,
    setActiveChat,
    openContactsPanel,
    setNewGroupModalOpen,
    chatFilter,
    setChatFilter,
  } = useUIStore();
  const userId = useAuthStore((s) => s.userId);
  const { data: chats = [], isLoading } = useChats();
  const deleteChatsMutation = useDeleteChats();

  const [search, setSearch] = useState('');
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedChatIds, setSelectedChatIds] = useState<string[]>([]);

  const archivedCount = useMemo(
    () => chats.filter((c) => c.is_archived).length,
    [chats],
  );

  const unreadTabCount = useMemo(
    () => chats.filter((c) => !c.is_archived && (c.unread_count || 0) > 0).length,
    [chats],
  );

  const filteredChats = useMemo(() => {
    let list = [...chats];

    // Filter by tab
    if (chatFilter === 'archived') {
      list = list.filter((c) => c.is_archived);
    } else {
      list = list.filter((c) => !c.is_archived);
      if (chatFilter === 'unread') {
        list = list.filter((c) => (c.unread_count || 0) > 0);
      } else if (chatFilter === 'groups') {
        list = list.filter((c) => c.is_group);
      }
    }

    // Search filter
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((c) => {
        const title = c.is_group
          ? c.name || ''
          : `${c.participants?.first_name || ''} ${c.participants?.last_name || ''} ${c.participants?.username || ''}`;
        if (title.toLowerCase().includes(q)) return true;
        if (c.last_message?.content?.toLowerCase().includes(q)) return true;
        return false;
      });
    }

    // Sort: pinned first, then most recent activity
    list.sort((a, b) => {
      if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
      const tA = new Date(a.last_message?.sent_at || a.created_at).getTime();
      const tB = new Date(b.last_message?.sent_at || b.created_at).getTime();
      return tB - tA;
    });

    return list;
  }, [chats, chatFilter, search]);

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedChatIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }, []);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedChatIds.length) return;
    deleteChatsMutation.mutate(selectedChatIds, {
      onSuccess: () => {
        setIsSelectMode(false);
        setSelectedChatIds([]);
      },
    });
  }, [selectedChatIds, deleteChatsMutation]);

  return (
    <div className="flex flex-col h-full w-full bg-[var(--bg-sidebar)] overflow-hidden">
      {/* ── Header ─────────────────────────────────────────────────── */}
      <header className="flex items-center justify-between px-4 h-16 shrink-0 border-b border-[var(--border-subtle)]">
        {isSelectMode ? (
          <>
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => {
                  setIsSelectMode(false);
                  setSelectedChatIds([]);
                }}
                aria-label="Cancel selection"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <X size={19} />
              </button>
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                {selectedChatIds.length} selected
              </span>
            </div>
            <button
              onClick={handleDeleteSelected}
              disabled={selectedChatIds.length === 0 || deleteChatsMutation.isPending}
              aria-label="Delete selected chats"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--danger)] hover:bg-red-500/10 disabled:opacity-40"
            >
              <Trash2 size={18} />
            </button>
          </>
        ) : (
          <>
            <h1 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
              Chats
            </h1>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setNewGroupModalOpen(true)}
                title="New Group"
                aria-label="New Group"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                <Users size={19} />
              </button>
              <button
                onClick={openContactsPanel}
                title="New Chat"
                aria-label="New chat"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                <PenSquare size={19} />
              </button>
              <button
                onClick={() => setIsSelectMode(true)}
                title="Select chats"
                aria-label="Select chats"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                <CheckSquare size={18} />
              </button>
            </div>
          </>
        )}
      </header>

      {/* ── Search + Filter Pills ──────────────────────────────────── */}
      <div className="px-3.5 pt-3 pb-2 space-y-2.5 shrink-0">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search chats…"
        />

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {FILTERS.map((f) => {
            const active = chatFilter === f.id;
            const count =
              f.id === 'unread' ? unreadTabCount : f.id === 'archived' ? archivedCount : 0;
            return (
              <button
                key={f.id}
                onClick={() => setChatFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 ${
                  active
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : 'bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {f.id === 'archived' && <Archive size={12} />}
                <span>{f.label}</span>
                {count > 0 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      active ? 'bg-white/25 text-white' : 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Scrollable Chat List ───────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-2 py-1 space-y-0.5">
        {isLoading &&
          Array.from({ length: 7 }).map((_, i) => <ChatListSkeleton key={i} />)}

        {!isLoading && filteredChats.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center animate-fade-in">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-light)] flex items-center justify-center mb-3">
              <MessageSquarePlus size={22} />
            </div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {search
                ? 'No matching chats'
                : chatFilter === 'archived'
                  ? 'No archived chats'
                  : chatFilter === 'unread'
                    ? 'All caught up!'
                    : chatFilter === 'groups'
                      ? 'No groups yet'
                      : 'No conversations yet'}
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {search
                ? 'Try searching for another name or message.'
                : chatFilter === 'all'
                  ? 'Start a new chat or create a group above.'
                  : 'Switch filter tabs to view other conversations.'}
            </p>
          </div>
        )}

        {!isLoading &&
          filteredChats.map((chat) => (
            <ChatListItemComponent
              key={chat.id}
              chat={chat}
              isActive={!isSelectMode && chat.id === activeChatId}
              onClick={() => setActiveChat(chat.id)}
              currentUserId={userId ?? ''}
              isSelectMode={isSelectMode}
              isSelected={selectedChatIds.includes(chat.id)}
              onToggleSelect={handleToggleSelect}
            />
          ))}
      </div>
    </div>
  );
}
