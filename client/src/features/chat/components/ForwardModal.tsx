/*
 * Copyright (c) 2026 Blurz
 */

import { useState } from 'react';
import { Check, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { useUIStore } from '../../../store/ui.store';
import { useChats, CHATS_KEY } from '../../../hooks/useChats';
import { messageService } from '../../../services/message.service';
import { queryClient } from '../../../lib/queryClient';
import { extractErrorMessage } from '../../../lib/axios';
import { Modal } from '../../../components/ui/Modal';
import { SearchBar } from '../../../components/ui/SearchBar';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';

export function ForwardModal() {
  const forwardingMessage = useUIStore((s) => s.forwardingMessage);
  const setForwardingMessage = useUIStore((s) => s.setForwardingMessage);
  const { data: chats = [] } = useChats();

  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);

  const filtered = chats.filter((c) => {
    const title = c.is_group
      ? c.name || ''
      : `${c.participants?.first_name || ''} ${c.participants?.last_name || ''}`;
    return title.toLowerCase().includes(search.trim().toLowerCase());
  });

  const toggle = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleForward = async () => {
    if (!forwardingMessage || selectedIds.length === 0) return;
    setIsSending(true);
    try {
      await messageService.forwardMessages([forwardingMessage.id], selectedIds);
      queryClient.invalidateQueries({ queryKey: CHATS_KEY });
      toast.success(`Forwarded to ${selectedIds.length} chat${selectedIds.length > 1 ? 's' : ''}`);
      setForwardingMessage(null);
      setSelectedIds([]);
      setSearch('');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Modal
      open={Boolean(forwardingMessage)}
      onOpenChange={(open) => {
        if (!open) {
          setForwardingMessage(null);
          setSelectedIds([]);
        }
      }}
      title="Forward Message"
      description="Select one or more conversations"
    >
      <div className="space-y-3">
        <SearchBar value={search} onChange={setSearch} placeholder="Search chats…" autoFocus />

        <div className="max-h-72 overflow-y-auto space-y-1">
          {filtered.map((c) => {
            const title = c.is_group
              ? c.name || 'Group'
              : `${c.participants?.first_name || ''} ${c.participants?.last_name || ''}`.trim();
            const avatar = c.is_group ? c.avatar_url : c.participants?.profile_url;
            const picked = selectedIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggle(c.id)}
                className={`w-full flex items-center gap-3 p-2.5 rounded-xl text-left transition-colors ${
                  picked ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Avatar src={avatar} name={title} size="sm" isGroup={c.is_group} />
                <span className="flex-1 text-sm font-medium text-[var(--text-primary)] truncate">
                  {title}
                </span>
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                    picked
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                      : 'border-[var(--border-strong)]'
                  }`}
                >
                  {picked && <Check size={12} />}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={() => setForwardingMessage(null)}>
            Cancel
          </Button>
          <Button
            onClick={handleForward}
            loading={isSending}
            disabled={selectedIds.length === 0}
          >
            <Send size={14} /> Forward ({selectedIds.length})
          </Button>
        </div>
      </div>
    </Modal>
  );
}
