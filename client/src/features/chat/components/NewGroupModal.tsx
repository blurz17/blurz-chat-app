/*
 * Copyright (c) 2026 Blurz
 */

import { useState } from 'react';
import { X, Users, Check } from 'lucide-react';
import { useUIStore } from '../../../store/ui.store';
import { useSearchUsers } from '../../../hooks/useContacts';
import { useCreateGroup } from '../../../hooks/useChats';
import type { ContactUser } from '../../../types/user.types';
import { Modal } from '../../../components/ui/Modal';
import { Input } from '../../../components/ui/Input';
import { SearchBar } from '../../../components/ui/SearchBar';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';

export function NewGroupModal() {
  const open = useUIStore((s) => s.newGroupModalOpen);
  const setOpen = useUIStore((s) => s.setNewGroupModalOpen);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selected, setSelected] = useState<ContactUser[]>([]);

  const { query, setQuery, data: results = [], isLoading } = useSearchUsers();
  const createGroup = useCreateGroup();

  const toggleUser = (user: ContactUser) => {
    setSelected((prev) =>
      prev.some((u) => u.id === user.id)
        ? prev.filter((u) => u.id !== user.id)
        : [...prev, user],
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || selected.length === 0) return;
    createGroup.mutate(
      {
        name: name.trim(),
        description: description.trim() || undefined,
        member_ids: selected.map((u) => u.id),
      },
      {
        onSuccess: () => {
          setName('');
          setDescription('');
          setSelected([]);
          setQuery('');
        },
      },
    );
  };

  return (
    <Modal
      open={open}
      onOpenChange={setOpen}
      title="Create New Group"
      description="Choose a name and add members to your group"
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Group name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g., Family, Project Team, Weekend Trip"
          icon={<Users size={16} />}
          maxLength={100}
          required
        />

        <Input
          label="Description (optional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What is this group about?"
          maxLength={300}
        />

        {/* Selected Member Chips */}
        {selected.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selected.map((u) => (
              <span
                key={u.id}
                className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-full text-xs font-medium bg-[var(--accent-soft)] text-[var(--text-primary)] border border-[var(--accent)]/30"
              >
                {u.first_name} {u.last_name}
                <button
                  type="button"
                  onClick={() => toggleUser(u)}
                  className="w-4 h-4 rounded-full hover:bg-white/15 flex items-center justify-center"
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <label className="text-[13px] font-medium text-[var(--text-secondary)]">
            Add members ({selected.length} selected)
          </label>
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder="Search contacts by name, @username, or phone…"
          />

          <div className="max-h-52 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 space-y-0.5">
            {query.trim().length < 2 ? (
              <p className="text-center text-xs text-[var(--text-muted)] py-6">
                Type at least 2 characters to search users.
              </p>
            ) : isLoading ? (
              <p className="text-center text-xs text-[var(--text-muted)] py-6">Searching…</p>
            ) : results.length === 0 ? (
              <p className="text-center text-xs text-[var(--text-muted)] py-6">No users found.</p>
            ) : (
              results.map((u) => {
                const isPicked = selected.some((s) => s.id === u.id);
                const fullName = `${u.first_name} ${u.last_name}`.trim();
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => toggleUser(u)}
                    className={`w-full flex items-center gap-3 p-2 rounded-lg text-left transition-colors ${
                      isPicked ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <Avatar src={u.profile_url} name={fullName} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {fullName}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">@{u.username}</p>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                        isPicked
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                          : 'border-[var(--border-strong)]'
                      }`}
                    >
                      {isPicked && <Check size={12} />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={createGroup.isPending}
            disabled={!name.trim() || selected.length === 0}
          >
            Create Group
          </Button>
        </div>
      </form>
    </Modal>
  );
}
