/*
 * Copyright (c) 2026 Blurz
 *
 * Collapsible Right Context Drawer:
 *  - 'info'    : Contact or Group Profile, Shared Media/Files/Links gallery, Group member & admin controls
 *  - 'search'  : Live in-chat full-text search with click-to-jump
 *  - 'starred' : Starred messages list with click-to-jump
 */

import { useState, useRef } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  X,
  Phone,
  Video,
  Bell,
  BellOff,
  Search,
  Star,
  UserPlus,
  LogOut,
  Shield,
  ShieldOff,
  Trash2,
  Camera,
  Check,
  FileText,
  ExternalLink,
  Loader2,
  Image as ImageIcon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { ChatListItem } from '../../../types/chat.types';
import { useUIStore } from '../../../store/ui.store';
import { useAuthStore } from '../../../store/auth.store';
import { useCall } from '../../../providers/CallProvider';
import { useChatPreferences, useUpdateGroup, CHATS_KEY } from '../../../hooks/useChats';
import { useSearchUsers } from '../../../hooks/useContacts';
import { messageService } from '../../../services/message.service';
import { chatService } from '../../../services/chat.service';
import { mediaService } from '../../../services/media.service';
import { queryClient } from '../../../lib/queryClient';
import { extractErrorMessage } from '../../../lib/axios';
import { Avatar } from '../../../components/ui/Avatar';
import { SearchBar } from '../../../components/ui/SearchBar';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { formatChatListTime, formatLastSeen, formatFileSize } from '../../../utils/date';

interface RightDrawerProps {
  chat: ChatListItem;
  onJumpToMessage: (messageId: string) => void;
}

export function RightDrawer({ chat, onJumpToMessage }: RightDrawerProps) {
  const rightDrawer = useUIStore((s) => s.rightDrawer);
  const setRightDrawer = useUIStore((s) => s.setRightDrawer);
  const openLightbox = useUIStore((s) => s.openLightbox);
  const presenceMap = useUIStore((s) => s.presenceMap);
  const userId = useAuthStore((s) => s.userId);
  const { startCall } = useCall();

  const [mediaTab, setMediaTab] = useState<'media' | 'files' | 'links'>('media');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingGroup, setEditingGroup] = useState(false);
  const [groupName, setGroupName] = useState(chat.name || '');
  const [groupDesc, setGroupDesc] = useState(chat.description || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const groupFileRef = useRef<HTMLInputElement>(null);

  const prefsMutation = useChatPreferences();
  const updateGroup = useUpdateGroup();
  const { query: memberQuery, setQuery: setMemberQuery, data: foundUsers = [] } = useSearchUsers();

  const sharedMediaQuery = useQuery({
    queryKey: ['shared-media', chat.id, mediaTab],
    queryFn: () => messageService.getSharedMedia(chat.id, mediaTab),
    enabled: rightDrawer === 'info',
  });

  const searchResultsQuery = useQuery({
    queryKey: ['chat-search', chat.id, searchQuery],
    queryFn: () => messageService.searchInChat(chat.id, searchQuery.trim()),
    enabled: rightDrawer === 'search' && searchQuery.trim().length >= 1,
  });

  const starredQuery = useQuery({
    queryKey: ['starred-messages', chat.id],
    queryFn: () => messageService.getStarredMessages(chat.id),
    enabled: rightDrawer === 'starred',
  });

  const addMemberMutation = useMutation({
    mutationFn: (memberIds: string[]) => chatService.addGroupMembers(chat.id, memberIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CHATS_KEY });
      toast.success('Member added');
      setAddMemberOpen(false);
      setMemberQuery('');
    },
    onError: (err) => toast.error(extractErrorMessage(err)),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberId: string) => chatService.removeGroupMember(chat.id, memberId),
    onSuccess: (_data, memberId) => {
      queryClient.invalidateQueries({ queryKey: CHATS_KEY });
      if (memberId === userId) {
        useUIStore.getState().setActiveChat(null);
        toast.success('You left the group');
      } else {
        toast.success('Member removed');
      }
    },
    onError: (err) => toast.error(extractErrorMessage(err)),
  });

  const roleMutation = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: 'admin' | 'member' }) =>
      chatService.updateMemberRole(chat.id, memberId, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CHATS_KEY });
      toast.success('Member role updated');
    },
    onError: (err) => toast.error(extractErrorMessage(err)),
  });

  const partner = chat.participants;
  const displayName = chat.is_group
    ? chat.name || 'Group Chat'
    : partner
      ? `${partner.first_name} ${partner.last_name}`.trim()
      : 'Contact';
  const avatarSrc = chat.is_group ? chat.avatar_url : partner?.profile_url;
  const isAdmin = chat.my_role === 'owner' || chat.my_role === 'admin';
  const livePresence = partner ? presenceMap[partner.user_id] : undefined;
  const isOnline = !chat.is_group && (livePresence?.isOnline ?? partner?.is_online ?? false);
  const lastSeenAt = livePresence ? livePresence.lastSeenAt : partner?.last_seen_at;

  const handleGroupAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const url = await mediaService.uploadImageForAvatar(file);
      await updateGroup.mutateAsync({ chatId: chat.id, data: { avatar_url: url } });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const title =
    rightDrawer === 'search'
      ? 'Search Messages'
      : rightDrawer === 'starred'
        ? 'Starred Messages'
        : chat.is_group
          ? 'Group Info'
          : 'Contact Info';

  const existingMemberIds = new Set((chat.members || []).map((m) => m.user_id));

  return (
    <aside className="fixed inset-0 z-40 lg:static lg:z-auto lg:w-[340px] shrink-0 flex flex-col bg-[var(--bg-sidebar)] border-l border-[var(--border-subtle)] animate-fade-in overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between px-4 h-16 shrink-0 border-b border-[var(--border-subtle)]">
        <h3 className="text-base font-bold text-[var(--text-primary)]">{title}</h3>
        <button
          onClick={() => setRightDrawer(null)}
          aria-label="Close panel"
          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X size={18} />
        </button>
      </header>

      {/* ── SEARCH TAB ─────────────────────────────────────────────── */}
      {rightDrawer === 'search' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="p-3.5 border-b border-[var(--border-subtle)]">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search in this chat…"
              autoFocus
            />
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {searchQuery.trim().length === 0 ? (
              <div className="flex flex-col items-center py-16 text-center px-6">
                <Search size={32} className="text-[var(--text-muted)] opacity-40 mb-3" />
                <p className="text-sm text-[var(--text-secondary)]">
                  Type a keyword to find messages in this conversation.
                </p>
              </div>
            ) : searchResultsQuery.isLoading ? (
              <div className="flex justify-center py-10">
                <Loader2 size={22} className="animate-spin text-[var(--accent)]" />
              </div>
            ) : (searchResultsQuery.data || []).length === 0 ? (
              <p className="text-center text-sm text-[var(--text-muted)] py-12">
                No matching messages found.
              </p>
            ) : (
              (searchResultsQuery.data || []).map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    onJumpToMessage(m.id);
                    if (window.innerWidth < 1024) setRightDrawer(null);
                  }}
                  className="w-full text-left p-3 rounded-xl hover:bg-[var(--bg-hover)] transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--accent-light)] truncate">
                      {m.sender_name || 'Message'}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                      {formatChatListTime(m.sent_at)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-primary)] line-clamp-2">
                    {m.content || m.file_name}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* ── STARRED TAB ────────────────────────────────────────────── */}
      {rightDrawer === 'starred' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {starredQuery.isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 size={22} className="animate-spin text-[var(--accent)]" />
            </div>
          ) : (starredQuery.data || []).length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center px-6">
              <Star size={32} className="text-[var(--text-muted)] opacity-40 mb-3" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">No starred messages</p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Star important messages to find them quickly later.
              </p>
            </div>
          ) : (
            (starredQuery.data || []).map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  onJumpToMessage(m.id);
                  if (window.innerWidth < 1024) setRightDrawer(null);
                }}
                className="w-full text-left p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--accent-light)] truncate">
                    {m.sender_name || 'Message'}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {formatChatListTime(m.sent_at)}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-primary)] line-clamp-3">
                  {m.content || m.file_name || 'Attachment'}
                </p>
              </button>
            ))
          )}
        </div>
      )}

      {/* ── INFO TAB (Contact / Group + Shared Media) ──────────────── */}
      {rightDrawer === 'info' && (
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Identity Hero */}
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              <Avatar
                src={avatarSrc}
                name={displayName}
                size="2xl"
                isGroup={chat.is_group}
                showOnline={isOnline}
              />
              {chat.is_group && isAdmin && (
                <>
                  <input
                    ref={groupFileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleGroupAvatarUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => groupFileRef.current?.click()}
                    disabled={uploadingAvatar}
                    className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[var(--accent)] text-white flex items-center justify-center border-2 border-[var(--bg-sidebar)] shadow"
                    title="Change group icon"
                  >
                    {uploadingAvatar ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                  </button>
                </>
              )}
            </div>

            {editingGroup && chat.is_group ? (
              <div className="w-full mt-4 space-y-2.5">
                <input
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Group name"
                  className="w-full h-10 px-3 rounded-xl text-sm bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                <textarea
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="Group description (optional)"
                  rows={2}
                  className="w-full p-3 rounded-xl text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] resize-none"
                />
                <div className="flex gap-2 justify-center">
                  <Button size="sm" variant="secondary" onClick={() => setEditingGroup(false)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    loading={updateGroup.isPending}
                    onClick={() => {
                      updateGroup.mutate(
                        { chatId: chat.id, data: { name: groupName, description: groupDesc } },
                        { onSuccess: () => setEditingGroup(false) },
                      );
                    }}
                  >
                    <Check size={14} /> Save
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <h4 className="text-lg font-bold text-[var(--text-primary)] mt-3">{displayName}</h4>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {chat.is_group
                    ? `${chat.members?.length || 0} members`
                    : partner?.username
                      ? `@${partner.username} · ${formatLastSeen(isOnline, lastSeenAt)}`
                      : formatLastSeen(isOnline, lastSeenAt)}
                </p>
                {chat.is_group && isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setGroupName(chat.name || '');
                      setGroupDesc(chat.description || '');
                      setEditingGroup(true);
                    }}
                    className="mt-2 text-xs font-semibold text-[var(--accent-light)] hover:underline"
                  >
                    Edit group details
                  </button>
                )}
              </>
            )}

            {/* Quick Action Buttons */}
            <div className="flex items-center justify-center gap-3 mt-4">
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
                    className="flex flex-col items-center gap-1 px-3 py-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  >
                    <Phone size={16} className="text-[var(--accent-light)]" />
                    <span className="text-[11px]">Audio</span>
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
                    className="flex flex-col items-center gap-1 px-3 py-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  >
                    <Video size={16} className="text-[var(--accent-light)]" />
                    <span className="text-[11px]">Video</span>
                  </button>
                </>
              )}
              <button
                onClick={() =>
                  prefsMutation.mutate({ chatId: chat.id, prefs: { is_muted: !chat.is_muted } })
                }
                className="flex flex-col items-center gap-1 px-3 py-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
              >
                {chat.is_muted ? (
                  <BellOff size={16} className="text-amber-400" />
                ) : (
                  <Bell size={16} className="text-[var(--accent-light)]" />
                )}
                <span className="text-[11px]">{chat.is_muted ? 'Muted' : 'Mute'}</span>
              </button>
              <button
                onClick={() => setRightDrawer('search')}
                className="flex flex-col items-center gap-1 px-3 py-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
              >
                <Search size={16} className="text-[var(--accent-light)]" />
                <span className="text-[11px]">Search</span>
              </button>
            </div>
          </div>

          {/* About / Phone details */}
          <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {chat.is_group ? 'Description' : 'About'}
              </p>
              <p className="text-sm text-[var(--text-primary)] mt-1 leading-relaxed">
                {chat.is_group
                  ? chat.description || 'No description added yet.'
                  : partner?.bio || 'Hey there! I am using Blurz.'}
              </p>
            </div>
            {!chat.is_group && partner?.phone && (
              <div className="pt-2.5 border-t border-[var(--border-subtle)]">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Phone
                </p>
                <p className="text-sm text-[var(--text-primary)] mt-1">{partner.phone}</p>
              </div>
            )}
          </div>

          {/* Group Members Section */}
          {chat.is_group && (
            <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Members ({chat.members?.length || 0})
                </p>
                {isAdmin && (
                  <button
                    onClick={() => setAddMemberOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-light)] hover:underline"
                  >
                    <UserPlus size={14} /> Add
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {(chat.members || []).map((m) => {
                  const mName = `${m.first_name} ${m.last_name}`.trim() || m.username || 'Member';
                  const mOnline = presenceMap[m.user_id]?.isOnline ?? m.is_online;
                  const isMe = m.user_id === userId;
                  return (
                    <div
                      key={m.user_id}
                      className="flex items-center gap-2.5 py-1.5 px-2 rounded-lg hover:bg-[var(--bg-hover)]"
                    >
                      <Avatar src={m.profile_url} name={mName} size="sm" showOnline={mOnline} />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {isMe ? 'You' : mName}
                        </p>
                        {m.role && m.role !== 'member' && (
                          <span className="text-[10px] font-semibold text-[var(--accent-light)] capitalize">
                            {m.role}
                          </span>
                        )}
                      </div>
                      {isAdmin && !isMe && m.role !== 'owner' && (
                        <div className="flex items-center gap-1">
                          <button
                            title={m.role === 'admin' ? 'Remove admin' : 'Make admin'}
                            onClick={() =>
                              roleMutation.mutate({
                                memberId: m.user_id,
                                role: m.role === 'admin' ? 'member' : 'admin',
                              })
                            }
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-light)] hover:bg-[var(--bg-active)]"
                          >
                            {m.role === 'admin' ? <ShieldOff size={14} /> : <Shield size={14} />}
                          </button>
                          <button
                            title="Remove from group"
                            onClick={() => removeMemberMutation.mutate(m.user_id)}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-red-500/10"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                onClick={() => userId && removeMemberMutation.mutate(userId)}
                className="w-full flex items-center justify-center gap-2 py-2 mt-1 rounded-xl text-xs font-semibold text-[var(--danger)] bg-red-500/10 hover:bg-red-500/20 transition-colors"
              >
                <LogOut size={14} /> Leave Group
              </button>
            </div>
          )}

          {/* Shared Media / Files / Links */}
          <div className="space-y-3">
            <div className="grid grid-cols-3 p-1 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]">
              {(['media', 'files', 'links'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setMediaTab(tab)}
                  className={`py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                    mediaTab === tab
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {sharedMediaQuery.isLoading ? (
              <div className="flex justify-center py-6">
                <Loader2 size={18} className="animate-spin text-[var(--accent)]" />
              </div>
            ) : (sharedMediaQuery.data || []).length === 0 ? (
              <div className="flex flex-col items-center py-8 text-center text-[var(--text-muted)]">
                <ImageIcon size={24} className="opacity-40 mb-2" />
                <p className="text-xs">No shared {mediaTab} yet</p>
              </div>
            ) : mediaTab === 'media' ? (
              <div className="grid grid-cols-3 gap-1.5">
                {(sharedMediaQuery.data || []).map((m, idx) => (
                  <button
                    key={m.id}
                    onClick={() => openLightbox(sharedMediaQuery.data || [], idx)}
                    className="aspect-square rounded-lg overflow-hidden bg-[var(--bg-input)] hover:opacity-90 transition-opacity"
                  >
                    <img
                      src={m.thumbnail_url || m.file_url || ''}
                      alt={m.file_name || 'Media'}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            ) : mediaTab === 'files' ? (
              <div className="space-y-1.5">
                {(sharedMediaQuery.data || []).map((m) => (
                  <a
                    key={m.id}
                    href={m.file_url || '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-colors"
                  >
                    <FileText size={16} className="text-[var(--accent-light)] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {m.file_name || m.content}
                      </p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        {formatFileSize(m.file_size)} · {formatChatListTime(m.sent_at)}
                      </p>
                    </div>
                  </a>
                ))}
              </div>
            ) : (
              <div className="space-y-1.5">
                {(sharedMediaQuery.data || []).map((m) => (
                  <button
                    key={m.id}
                    onClick={() => onJumpToMessage(m.id)}
                    className="w-full text-left flex items-start gap-2.5 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-colors"
                  >
                    <ExternalLink size={15} className="text-[var(--accent-light)] shrink-0 mt-0.5" />
                    <p className="text-xs text-[var(--text-primary)] line-clamp-2 break-all">
                      {m.content}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Group Member Modal */}
      <Modal
        open={addMemberOpen}
        onOpenChange={setAddMemberOpen}
        title="Add Members"
        description="Search people to add to this group"
      >
        <div className="space-y-3">
          <SearchBar
            value={memberQuery}
            onChange={setMemberQuery}
            placeholder="Search by name, @username, or phone…"
            autoFocus
          />
          <div className="max-h-64 overflow-y-auto space-y-1">
            {foundUsers
              .filter((u) => !existingMemberIds.has(u.id))
              .map((u) => {
                const uName = `${u.first_name} ${u.last_name}`.trim();
                return (
                  <button
                    key={u.id}
                    disabled={addMemberMutation.isPending}
                    onClick={() => addMemberMutation.mutate([u.id])}
                    className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-[var(--bg-hover)] text-left"
                  >
                    <Avatar src={u.profile_url} name={uName} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {uName}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">@{u.username}</p>
                    </div>
                    <UserPlus size={16} className="text-[var(--accent-light)]" />
                  </button>
                );
              })}
            {memberQuery.trim().length >= 2 &&
              foundUsers.filter((u) => !existingMemberIds.has(u.id)).length === 0 && (
                <p className="text-center text-xs text-[var(--text-muted)] py-6">
                  No new users found.
                </p>
              )}
          </div>
        </div>
      </Modal>
    </aside>
  );
}
