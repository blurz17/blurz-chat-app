/*
 * Copyright (c) 2026 Blurz
 */

import { X, MessageCircle, Users } from 'lucide-react';
import { useUIStore } from '../../store/ui.store';
import { useSearchUsers } from '../../hooks/useContacts';
import { useOpenDirectChat } from '../../hooks/useChats';
import { Avatar } from '../../components/ui/Avatar';
import { SearchBar } from '../../components/ui/SearchBar';
import { Skeleton } from '../../components/ui/Skeleton';

export function ContactsPanel() {
  const closeContactsPanel = useUIStore((s) => s.closeContactsPanel);
  const setNewGroupModalOpen = useUIStore((s) => s.setNewGroupModalOpen);
  const { query, setQuery, data: searchResults, isLoading } = useSearchUsers();
  const openDirectChat = useOpenDirectChat();

  const displayList = query.trim().length >= 2 ? (searchResults ?? []) : [];
  const isSearching = query.trim().length >= 2 && isLoading;

  const handleSelect = (userId: string) => {
    openDirectChat.mutate(userId, {
      onSuccess: () => closeContactsPanel(),
    });
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs animate-fade-in"
        onClick={closeContactsPanel}
      />

      <div className="fixed right-0 top-0 bottom-0 w-full max-w-sm z-50 flex flex-col bg-[var(--bg-sidebar)] border-l border-[var(--border-subtle)] shadow-2xl animate-fade-in">
        <header className="flex items-center justify-between px-5 h-16 shrink-0 border-b border-[var(--border-subtle)]">
          <h2 className="text-base font-bold text-[var(--text-primary)]">New Chat</h2>
          <button
            onClick={closeContactsPanel}
            aria-label="Close panel"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <X size={18} />
          </button>
        </header>

        <div className="p-4 space-y-3 border-b border-[var(--border-subtle)]">
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder="Name, @username, or phone…"
            autoFocus
          />
          <button
            onClick={() => {
              closeContactsPanel();
              setNewGroupModalOpen(true);
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--bg-hover)] transition-colors text-left"
          >
            <div className="w-10 h-10 rounded-full bg-[var(--accent-soft)] text-[var(--accent-light)] flex items-center justify-center shrink-0">
              <Users size={18} />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">New Group</p>
              <p className="text-xs text-[var(--text-secondary)]">Chat with multiple people at once</p>
            </div>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {isSearching && (
            <div className="space-y-2 p-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 p-2">
                  <Skeleton variant="circle" className="w-10 h-10 shrink-0" />
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-3.5 w-28" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!isSearching && displayList.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-light)] flex items-center justify-center mb-3">
                <MessageCircle size={22} />
              </div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {query.trim().length >= 2 ? 'No users found' : 'Start a conversation'}
              </p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                {query.trim().length >= 2
                  ? 'Try another name, username, or phone number.'
                  : 'Type at least 2 characters to search.'}
              </p>
            </div>
          )}

          {!isSearching &&
            displayList.map((user) => {
              const fullName = `${user.first_name} ${user.last_name}`.trim();
              return (
                <button
                  key={user.id}
                  onClick={() => handleSelect(user.id)}
                  disabled={openDirectChat.isPending}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--bg-hover)] transition-colors text-left"
                >
                  <Avatar src={user.profile_url} name={fullName} size="md" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {fullName}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] truncate">
                      @{user.username}
                    </p>
                  </div>
                </button>
              );
            })}
        </div>
      </div>
    </>
  );
}
