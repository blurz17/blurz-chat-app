/*
 * Copyright (c) 2026 Blurz
 */

import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Check,
  CheckCheck,
  Pin,
  PinOff,
  BellOff,
  Bell,
  Archive,
  ArchiveRestore,
  Trash2,
  MoreHorizontal,
  Eraser,
} from 'lucide-react';
import type { ChatListItem } from '../../../types/chat.types';
import { useUIStore } from '../../../store/ui.store';
import {
  useChatPreferences,
  useClearChatHistory,
  useDeleteChats,
} from '../../../hooks/useChats';
import { Avatar } from '../../../components/ui/Avatar';
import { formatChatListTime } from '../../../utils/date';

interface Props {
  chat: ChatListItem;
  isActive: boolean;
  onClick: () => void;
  currentUserId: string;
  isSelectMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (chatId: string) => void;
}

function getPreviewText(chat: ChatListItem, currentUserId: string): { text: string; isMe: boolean } {
  const m = chat.last_message;
  if (!m) return { text: 'No messages yet', isMe: false };

  const isMe = m.sender_id === currentUserId;
  if (m.deleted_for_everyone) {
    return { text: '🚫 This message was deleted', isMe };
  }

  let body = m.content || '';
  if (m.msg_type === 'image') body = m.content && m.content !== 'Image' ? `📷 ${m.content}` : '📷 Photo';
  else if (m.msg_type === 'video') body = '🎥 Video';
  else if (m.msg_type === 'audio') body = '🎤 Voice message';
  else if (m.msg_type === 'document' || m.msg_type === 'file') body = `📄 ${m.content || 'File'}`;
  else if (m.msg_type === 'call') body = `📞 ${m.content || 'Call'}`;

  if (m.msg_type === 'system' || m.msg_type === 'call') {
    return { text: body, isMe: false };
  }

  if (chat.is_group && !isMe && m.sender_name) {
    const first = m.sender_name.split(' ')[0];
    return { text: `${first}: ${body}`, isMe: false };
  }

  return { text: body, isMe };
}

export default function ChatListItemComponent({
  chat,
  isActive,
  onClick,
  currentUserId,
  isSelectMode,
  isSelected,
  onToggleSelect,
}: Props) {
  const typing = useUIStore((s) => s.typingUsers[chat.id]);
  const presenceMap = useUIStore((s) => s.presenceMap);

  const prefsMutation = useChatPreferences();
  const clearMutation = useClearChatHistory();
  const deleteMutation = useDeleteChats();

  const partner = chat.participants;
  const displayName = chat.is_group
    ? chat.name || 'Group Chat'
    : partner
      ? `${partner.first_name} ${partner.last_name}`.trim() || partner.username || 'User'
      : 'Chat';
  const avatarSrc = chat.is_group ? chat.avatar_url : partner?.profile_url;

  const livePresence = partner ? presenceMap[partner.user_id] : undefined;
  const isOnline = !chat.is_group && (livePresence?.isOnline ?? partner?.is_online ?? false);

  const { text: previewText, isMe } = getPreviewText(chat, currentUserId);
  const timeLabel = formatChatListTime(chat.last_message?.sent_at || chat.created_at);
  const lastStatus = chat.last_message?.status;
  const unreadCount = chat.unread_count || 0;

  return (
    <div
      data-testid="chat-list-item"
      data-active={isActive ? 'true' : 'false'}
      onClick={() => {
        if (isSelectMode) {
          onToggleSelect?.(chat.id);
        } else {
          onClick();
        }
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (isSelectMode) onToggleSelect?.(chat.id);
          else onClick();
        }
      }}
      className={`group relative flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-all duration-150 select-none ${
        isActive
          ? 'bg-[var(--accent-soft)]'
          : 'hover:bg-[var(--bg-hover)]'
      }`}
    >
      {/* Active left bar */}
      {isActive && (
        <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-[var(--accent)]" />
      )}

      {/* Avatar or selection checkbox */}
      {isSelectMode ? (
        <div
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 border-2 transition-colors ${
            isSelected
              ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
              : 'bg-[var(--bg-input)] border-[var(--border-strong)]'
          }`}
        >
          {isSelected && <Check size={18} />}
        </div>
      ) : (
        <Avatar
          src={avatarSrc}
          name={displayName}
          size="md"
          isGroup={chat.is_group}
          showOnline={isOnline}
        />
      )}

      {/* Body */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              data-testid="contact-name"
              className="text-[14.5px] font-semibold text-[var(--text-primary)] truncate"
            >
              {displayName}
            </span>
            {chat.is_muted && (
              <BellOff size={12} className="text-[var(--text-muted)] shrink-0" />
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {timeLabel && (
              <span
                className={`text-[11px] font-medium ${
                  unreadCount > 0 ? 'text-[var(--accent-light)] font-semibold' : 'text-[var(--text-muted)]'
                }`}
              >
                {timeLabel}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 mt-0.5">
          {typing ? (
            <p className="text-[13px] font-medium text-[var(--accent-light)] truncate">
              {chat.is_group && typing.userName
                ? `${typing.userName.split(' ')[0]} is typing…`
                : 'typing…'}
            </p>
          ) : (
            <p
              data-testid="last-message"
              className="text-[13px] text-[var(--text-secondary)] truncate flex items-center gap-1 min-w-0"
            >
              {isMe && chat.last_message && !chat.last_message.deleted_for_everyone && (
                <span className="inline-flex shrink-0">
                  {lastStatus === 'read' ? (
                    <CheckCheck size={14} className="text-[var(--tick-read)]" />
                  ) : lastStatus === 'delivered' ? (
                    <CheckCheck size={14} className="text-[var(--text-muted)]" />
                  ) : (
                    <Check size={14} className="text-[var(--text-muted)]" />
                  )}
                </span>
              )}
              <span className="truncate">{previewText}</span>
            </p>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {chat.is_pinned && (
              <Pin size={12} className="text-[var(--text-muted)] rotate-45" />
            )}
            {unreadCount > 0 && (
              <span
                data-testid="unread-badge"
                className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${
                  chat.is_muted
                    ? 'bg-[var(--bg-active)] text-[var(--text-secondary)]'
                    : 'bg-[var(--accent)] text-white'
                }`}
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}

            {/* Quick Radix menu on hover */}
            {!isSelectMode && (
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    onClick={(e) => e.stopPropagation()}
                    aria-label="Chat options"
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] transition-opacity"
                  >
                    <MoreHorizontal size={15} />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    align="end"
                    sideOffset={4}
                    onClick={(e) => e.stopPropagation()}
                    className="z-50 min-w-[180px] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-1.5 shadow-xl text-sm animate-fade-in"
                  >
                    <DropdownMenu.Item
                      onSelect={() =>
                        prefsMutation.mutate({
                          chatId: chat.id,
                          prefs: { is_pinned: !chat.is_pinned },
                        })
                      }
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
                    >
                      {chat.is_pinned ? <PinOff size={15} /> : <Pin size={15} />}
                      {chat.is_pinned ? 'Unpin chat' : 'Pin chat'}
                    </DropdownMenu.Item>

                    <DropdownMenu.Item
                      onSelect={() =>
                        prefsMutation.mutate({
                          chatId: chat.id,
                          prefs: { is_muted: !chat.is_muted },
                        })
                      }
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
                    >
                      {chat.is_muted ? <Bell size={15} /> : <BellOff size={15} />}
                      {chat.is_muted ? 'Unmute notifications' : 'Mute notifications'}
                    </DropdownMenu.Item>

                    <DropdownMenu.Item
                      onSelect={() =>
                        prefsMutation.mutate({
                          chatId: chat.id,
                          prefs: { is_archived: !chat.is_archived },
                        })
                      }
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
                    >
                      {chat.is_archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                      {chat.is_archived ? 'Unarchive chat' : 'Archive chat'}
                    </DropdownMenu.Item>

                    <DropdownMenu.Item
                      onSelect={() => clearMutation.mutate(chat.id)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
                    >
                      <Eraser size={15} /> Clear messages
                    </DropdownMenu.Item>

                    <DropdownMenu.Separator className="h-px bg-[var(--border-subtle)] my-1" />

                    <DropdownMenu.Item
                      onSelect={() => deleteMutation.mutate([chat.id])}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--danger)] hover:bg-red-500/10 cursor-pointer outline-none"
                    >
                      <Trash2 size={15} /> Delete chat
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
