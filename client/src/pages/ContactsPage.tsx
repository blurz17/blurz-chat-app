/*
 * Copyright (c) 2026 Blurz
 */

import { Search, MessageCircle, Users } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useSearchUsers } from '../hooks/useContacts';
import { useOpenDirectChat } from '../hooks/useChats';
import { useUIStore } from '../store/ui.store';
import { Avatar } from '../components/ui/Avatar';
import { SearchBar } from '../components/ui/SearchBar';
import { Button } from '../components/ui/Button';

export default function ContactsPage() {
  const navigate = useNavigate();
  const { query, setQuery, data: searchResults, isLoading } = useSearchUsers();
  const openDirectChat = useOpenDirectChat();
  const setNewGroupModalOpen = useUIStore((s) => s.setNewGroupModalOpen);

  const handleOpenChat = (userId: string) => {
    openDirectChat.mutate(userId, {
      onSuccess: (chat) => navigate(`/chat/${chat.id}`),
    });
  };

  return (
    <div className="flex flex-col h-full bg-[var(--bg-app)] overflow-hidden">
      <header className="flex items-center justify-between px-6 h-16 shrink-0 bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="text-lg font-bold text-[var(--text-primary)]">Contacts</h1>
          <p className="text-xs text-[var(--text-secondary)] hidden sm:block">
            Search by name, @username, or phone number
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            navigate('/chat');
            setNewGroupModalOpen(true);
          }}
        >
          <Users size={15} /> New Group
        </Button>
      </header>

      <div className="px-6 py-3.5 bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] shrink-0">
        <div className="max-w-3xl mx-auto">
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder="Search people by name, @username, or phone…"
            autoFocus
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-3xl mx-auto">
          {query.trim().length < 2 && (
            <div className="flex flex-col items-center justify-center py-20 text-center animate-fade-in">
              <div className="w-16 h-16 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-light)] flex items-center justify-center mb-4">
                <Search size={28} />
              </div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Find people on Blurz</h2>
              <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-xs">
                Type at least 2 characters to search by full name, username, or phone number.
              </p>
            </div>
          )}

          {query.trim().length >= 2 && isLoading && (
            <div className="flex flex-col items-center py-16 text-[var(--text-secondary)]">
              <div className="w-8 h-8 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin mb-3" />
              <p className="text-sm">Searching…</p>
            </div>
          )}

          {query.trim().length >= 2 && !isLoading && searchResults?.length === 0 && (
            <div className="flex flex-col items-center py-20 text-center animate-fade-in">
              <Search size={42} className="text-[var(--text-muted)] opacity-40 mb-3" />
              <p className="text-base font-semibold text-[var(--text-primary)]">No users found</p>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Try searching with a different name, username, or phone number.
              </p>
            </div>
          )}

          {query.trim().length >= 2 && !isLoading && searchResults && searchResults.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 animate-fade-in">
              {searchResults.map((user) => {
                const fullName = `${user.first_name} ${user.last_name}`.trim();
                return (
                  <button
                    key={user.id}
                    onClick={() => handleOpenChat(user.id)}
                    disabled={openDirectChat.isPending}
                    className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] transition-all text-left group"
                  >
                    <Avatar src={user.profile_url} name={fullName} size="md" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {fullName}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        @{user.username}
                      </p>
                      {user.bio && (
                        <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">{user.bio}</p>
                      )}
                    </div>
                    <div className="w-9 h-9 rounded-full bg-[var(--accent-soft)] text-[var(--accent-light)] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <MessageCircle size={16} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
