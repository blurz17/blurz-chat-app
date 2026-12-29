/*
 * Copyright (c) 2026 Blurz
 */

import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  ArrowLeft,
  Phone,
  Video,
  Search,
  MoreVertical,
  Info,
  Star,
  Pin,
  PinOff,
  BellOff,
  Bell,
  Eraser,
  Trash2,
} from 'lucide-react';
import type { ChatListItem } from '../../types/chat.types';
import { useUIStore } from '../../store/ui.store';
import { useCall } from '../../providers/CallProvider';
import {
  useChatPreferences,
  useClearChatHistory,
  useDeleteChats,
} from '../../hooks/useChats';
import { Avatar } from '../../components/ui/Avatar';
import { formatLastSeen } from '../../utils/date';

interface ChatHeaderProps {
  chat: ChatListItem;
  onBack: () => void;
}

export default function ChatHeader({ chat, onBack }: ChatHeaderProps) {
  const typing = useUIStore((s) => s.typingUsers[chat.id]);
  const presenceMap = useUIStore((s) => s.presenceMap);
  const rightDrawer = useUIStore((s) => s.rightDrawer);
  const toggleRightDrawer = useUIStore((s) => s.toggleRightDrawer);

  const { startCall } = useCall();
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
  const lastSeenAt = livePresence ? livePresence.lastSeenAt : partner?.last_seen_at;

  let subtitle = '';
  let subtitleAccent = false;

  if (typing) {
    subtitle =
      chat.is_group && typing.userName
        ? `${typing.userName.split(' ')[0]} is typing…`
        : 'typing…';
    subtitleAccent = true;
  } else if (chat.is_group) {
    const memberCount = chat.members?.length || 0;
    const onlineCount = (chat.members || []).filter(
      (m) => presenceMap[m.user_id]?.isOnline ?? m.is_online,
    ).length;
    subtitle =
      onlineCount > 1
        ? `${memberCount} members, ${onlineCount} online`
        : `${memberCount} ${memberCount === 1 ? 'member' : 'members'}`;
  } else {
    subtitle = formatLastSeen(isOnline, lastSeenAt);
    subtitleAccent = isOnline;
  }

  return (
    <header className="flex items-center justify-between gap-3 px-3 sm:px-4 h-16 shrink-0 bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] select-none">
      {/* Left: back + avatar + name & presence */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          onClick={onBack}
          aria-label="Go back"
          className="md:hidden w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] shrink-0"
        >
          <ArrowLeft size={20} />
        </button>

        <button
          onClick={() => toggleRightDrawer('info')}
          className="flex items-center gap-3 min-w-0 text-left hover:opacity-90 transition-opacity"
        >
          <Avatar
            src={avatarSrc}
            name={displayName}
            size="md"
            isGroup={chat.is_group}
            showOnline={isOnline}
          />
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-[var(--text-primary)] truncate leading-tight">
              {displayName}
            </h2>
            <p
              className={`text-xs truncate mt-0.5 leading-tight ${
                subtitleAccent
                  ? 'text-[var(--success)] font-medium'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {subtitle}
            </p>
          </div>
        </button>
      </div>

      {/* Right: Call, Search, Info, More */}
      <div className="flex items-center gap-1 shrink-0">
        {!chat.is_group && partner && (
          <>
            <button
              onClick={() =>
                startCall({
                  chatId: chat.id,
                  peerId: partner.user_id,
                  peerName: displayName,
                  peerAvatar: partner.profile_url,
                  callType: 'audio',
                })
              }
              title="Voice call"
              aria-label="Voice call"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            >
              <Phone size={18} />
            </button>
            <button
              onClick={() =>
                startCall({
                  chatId: chat.id,
                  peerId: partner.user_id,
                  peerName: displayName,
                  peerAvatar: partner.profile_url,
                  callType: 'video',
                })
              }
              title="Video call"
              aria-label="Video call"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            >
              <Video size={19} />
            </button>
          </>
        )}

        <button
          onClick={() => toggleRightDrawer('search')}
          title="Search in conversation"
          aria-label="Search messages"
          className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
            rightDrawer === 'search'
              ? 'bg-[var(--accent-soft)] text-[var(--accent-light)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Search size={18} />
        </button>

        <button
          onClick={() => toggleRightDrawer('info')}
          title={chat.is_group ? 'Group info' : 'Contact info'}
          aria-label="Conversation info"
          className={`hidden sm:flex w-9 h-9 rounded-full items-center justify-center transition-colors ${
            rightDrawer === 'info'
              ? 'bg-[var(--accent-soft)] text-[var(--accent-light)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Info size={18} />
        </button>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              aria-label="More options"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            >
              <MoreVertical size={18} />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={6}
              className="z-50 min-w-[200px] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-1.5 shadow-xl text-sm animate-fade-in"
            >
              <DropdownMenu.Item
                onSelect={() => toggleRightDrawer('info')}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
              >
                <Info size={15} /> {chat.is_group ? 'Group info' : 'Contact info'}
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => toggleRightDrawer('starred')}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
              >
                <Star size={15} /> Starred messages
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() =>
                  prefsMutation.mutate({ chatId: chat.id, prefs: { is_pinned: !chat.is_pinned } })
                }
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
              >
                {chat.is_pinned ? <PinOff size={15} /> : <Pin size={15} />}
                {chat.is_pinned ? 'Unpin chat' : 'Pin chat'}
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() =>
                  prefsMutation.mutate({ chatId: chat.id, prefs: { is_muted: !chat.is_muted } })
                }
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
              >
                {chat.is_muted ? <Bell size={15} /> : <BellOff size={15} />}
                {chat.is_muted ? 'Unmute notifications' : 'Mute notifications'}
              </DropdownMenu.Item>

              <DropdownMenu.Separator className="h-px bg-[var(--border-subtle)] my-1" />

              <DropdownMenu.Item
                onSelect={() => clearMutation.mutate(chat.id)}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
              >
                <Eraser size={15} /> Clear messages
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => deleteMutation.mutate([chat.id])}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--danger)] hover:bg-red-500/10 cursor-pointer outline-none"
              >
                <Trash2 size={15} /> Delete chat
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </header>
  );
}
