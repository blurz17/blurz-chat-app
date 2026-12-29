/*
 * Copyright (c) 2026 Blurz
 */

import { useState, useRef, useEffect } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Check,
  CheckCheck,
  Clock,
  AlertCircle,
  MoreVertical,
  Reply,
  SmilePlus,
  Copy,
  Forward,
  Star,
  Edit2,
  Trash2,
  Info,
  Phone,
  Ban,
  CornerUpRight,
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { Message } from '../../../types/message.types';
import { useUIStore } from '../../../store/ui.store';
import { Avatar } from '../../../components/ui/Avatar';
import { formatMessageTime } from '../../../utils/date';
import ImageBubble from './ImageBubble';
import VideoBubble from './VideoBubble';
import AudioBubble from './AudioBubble';
import FileBubble from './FileBubble';

const QUICK_EMOJIS = ['❤️', '😂', '👍', '😮', '😢', '🙏'];

const SENDER_COLORS = [
  'text-violet-400',
  'text-sky-400',
  'text-emerald-400',
  'text-amber-400',
  'text-rose-400',
  'text-fuchsia-400',
];

function colorForSender(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return SENDER_COLORS[Math.abs(h) % SENDER_COLORS.length];
}

interface Props {
  message: Message;
  isMine: boolean;
  isGroup?: boolean;
  isFirstInGroup?: boolean;
  isLastInGroup?: boolean;
  showAvatar?: boolean;
  onReply?: (msg: Message) => void;
  onEdit?: (messageId: string, newContent: string) => void;
  onDelete?: (messageId: string, scope: 'everyone' | 'me') => void;
  onReact?: (messageId: string, emoji: string) => void;
  onStar?: (messageId: string) => void;
  onForward?: (msg: Message) => void;
  onRetry?: (msg: Message) => void;
  onJumpToMessage?: (messageId: string) => void;
  onOpenLightbox?: (msg: Message) => void;
  onShowInfo?: (msg: Message) => void;
}

export default function MessageBubble({
  message,
  isMine,
  isGroup = false,
  isFirstInGroup = true,
  isLastInGroup = true,
  showAvatar = false,
  onReply,
  onEdit,
  onDelete,
  onReact,
  onStar,
  onForward,
  onRetry,
  onJumpToMessage,
  onOpenLightbox,
  onShowInfo,
}: Props) {
  const highlightedMessageId = useUIStore((s) => s.highlightedMessageId);
  const isHighlighted = highlightedMessageId === message.id;

  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(message.content || '');
  const [showReactBar, setShowReactBar] = useState(false);
  const editInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isEditing && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.setSelectionRange(editText.length, editText.length);
    }
  }, [isEditing]);

  // ── System & Call timeline pills ─────────────────────────────────
  if (message.msg_type === 'system' || message.msg_type === 'call') {
    return (
      <div
        data-msg-id={message.id}
        className="flex justify-center my-2.5 px-4 select-none"
      >
        <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-medium bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] shadow-2xs">
          {message.msg_type === 'call' && <Phone size={12} className="text-[var(--accent-light)]" />}
          <span>{message.content}</span>
          <span className="text-[10px] text-[var(--text-muted)] ml-1">
            {formatMessageTime(message.sent_at)}
          </span>
        </div>
      </div>
    );
  }

  const time = formatMessageTime(message.sent_at);
  const isDeleted = Boolean(message.deleted_for_everyone);
  const isTemp = message.id.startsWith('temp-');
  const reactions = message.reactions || [];

  const handleSaveEdit = () => {
    const trimmed = editText.trim();
    if (!trimmed || trimmed === message.content) {
      setIsEditing(false);
      return;
    }
    onEdit?.(message.id, trimmed);
    setIsEditing(false);
  };

  const handleCopy = () => {
    if (!message.content) return;
    navigator.clipboard.writeText(message.content).then(
      () => toast.success('Copied to clipboard'),
      () => toast.error('Copy failed'),
    );
  };

  const bubbleRadius = isMine
    ? isLastInGroup
      ? 'rounded-2xl rounded-br-[4px]'
      : 'rounded-2xl'
    : isLastInGroup
      ? 'rounded-2xl rounded-bl-[4px]'
      : 'rounded-2xl';

  const topSpacing = isFirstInGroup ? 'mt-3' : 'mt-1';

  return (
    <div
      data-testid="message-bubble"
      data-id={message.id}
      data-msg-id={message.id}
      data-mine={isMine ? 'true' : 'false'}
      className={`group flex ${isMine ? 'justify-end' : 'justify-start'} items-end gap-2 px-3 sm:px-6 ${topSpacing} ${
        isHighlighted ? 'animate-flash-highlight' : ''
      } animate-msg-pop`}
      onMouseLeave={() => setShowReactBar(false)}
    >
      {/* Partner avatar on group chats (or last-in-group) */}
      {!isMine && isGroup && (
        <div className="w-7 shrink-0 self-end">
          {showAvatar ? (
            <Avatar
              src={message.sender_avatar}
              name={message.sender_name || 'User'}
              size="xs"
            />
          ) : null}
        </div>
      )}

      {/* Hover Quick Actions (left side of MY bubbles) */}
      {isMine && !isDeleted && !isEditing && !isTemp && (
        <div className="relative flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity self-center">
          {showReactBar && (
            <div className="absolute bottom-full right-0 mb-1.5 flex items-center gap-0.5 px-2 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-xl z-30 animate-fade-in">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    onReact?.(message.id, em);
                    setShowReactBar(false);
                  }}
                  className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] hover:scale-125 transition-transform flex items-center justify-center text-base"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowReactBar((v) => !v)}
            title="React"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <SmilePlus size={15} />
          </button>
          <button
            type="button"
            onClick={() => onReply?.(message)}
            title="Reply"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Reply size={15} />
          </button>
          <MessageContextMenu
            message={message}
            isMine={isMine}
            onReply={onReply}
            onCopy={handleCopy}
            onForward={onForward}
            onStar={onStar}
            onStartEdit={() => {
              setEditText(message.content || '');
              setIsEditing(true);
            }}
            onShowInfo={onShowInfo}
            onDelete={onDelete}
          />
        </div>
      )}

      {/* Main Bubble Column (Bubble + Reactions below) */}
      <div className={`flex flex-col max-w-[82%] sm:max-w-[68%] ${isMine ? 'items-end' : 'items-start'}`}>
        <div
          onDoubleClick={() => {
            if (!isDeleted && !isEditing && !isTemp) onReply?.(message);
          }}
          className={`relative px-3.5 py-2 shadow-xs ${bubbleRadius} ${
            isMine
              ? 'bg-[var(--bubble-mine)] text-[var(--bubble-mine-text)]'
              : 'bg-[var(--bubble-other)] text-[var(--bubble-other-text)] border border-[var(--border-subtle)]'
          }`}
        >
          {/* Sender name in group chats */}
          {!isMine && isGroup && isFirstInGroup && message.sender_name && (
            <p className={`text-xs font-bold mb-1 ${colorForSender(message.sender_id)}`}>
              {message.sender_name}
            </p>
          )}

          {/* Forwarded badge */}
          {!isDeleted && message.forwarded_from_id && (
            <div
              className={`flex items-center gap-1 text-[11px] italic mb-1 ${
                isMine ? 'text-white/70' : 'text-[var(--text-muted)]'
              }`}
            >
              <CornerUpRight size={11} /> Forwarded
            </div>
          )}

          {/* Quoted Reply Strip */}
          {!isDeleted && message.reply_to && (
            <button
              type="button"
              onClick={() => onJumpToMessage?.(message.reply_to!.id)}
              className={`w-full text-left mb-1.5 pl-2.5 pr-3 py-1.5 rounded-lg border-l-[3px] transition-opacity hover:opacity-90 ${
                isMine
                  ? 'bg-black/20 border-white/75'
                  : 'bg-[var(--bg-input)] border-[var(--accent)]'
              }`}
            >
              <p
                className={`text-[11px] font-bold truncate ${
                  isMine ? 'text-white/95' : 'text-[var(--accent-light)]'
                }`}
              >
                {message.reply_to.sender_name}
              </p>
              <p
                className={`text-xs truncate ${
                  isMine ? 'text-white/75' : 'text-[var(--text-secondary)]'
                }`}
              >
                {message.reply_to.deleted_for_everyone
                  ? '🚫 This message was deleted'
                  : message.reply_to.msg_type === 'image'
                    ? '📷 Photo'
                    : message.reply_to.msg_type === 'video'
                      ? '🎥 Video'
                      : message.reply_to.msg_type === 'audio'
                        ? '🎤 Voice note'
                        : message.reply_to.content || message.reply_to.file_name || 'Message'}
              </p>
            </button>
          )}

          {/* Content Body */}
          {isDeleted ? (
            <p
              className={`flex items-center gap-1.5 text-[13.5px] italic ${
                isMine ? 'text-white/65' : 'text-[var(--text-muted)]'
              }`}
            >
              <Ban size={13} /> This message was deleted
            </p>
          ) : isEditing ? (
            <div className="space-y-2 min-w-[220px]">
              <textarea
                ref={editInputRef}
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSaveEdit();
                  }
                  if (e.key === 'Escape') setIsEditing(false);
                }}
                rows={2}
                className="w-full rounded-lg bg-black/25 border border-white/25 px-2.5 py-1.5 text-sm text-white outline-none resize-none"
              />
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-2.5 py-1 rounded-md text-xs font-medium bg-white/10 hover:bg-white/20 text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-white text-slate-900 hover:bg-white/90"
                >
                  Save
                </button>
              </div>
            </div>
          ) : message.file_url && message.msg_type === 'image' ? (
            <ImageBubble
              src={message.file_url}
              alt={message.file_name || undefined}
              caption={message.content}
              isMine={isMine}
              onOpenLightbox={() => onOpenLightbox?.(message)}
            />
          ) : message.file_url && message.msg_type === 'video' ? (
            <VideoBubble
              src={message.file_url}
              thumbnailUrl={message.thumbnail_url}
              caption={message.content}
              isMine={isMine}
              onOpenLightbox={() => onOpenLightbox?.(message)}
            />
          ) : message.file_url && message.msg_type === 'audio' ? (
            <AudioBubble
              src={message.file_url}
              isMine={isMine}
              durationMs={message.audio_duration_ms}
              waveform={message.waveform}
            />
          ) : message.file_url && (message.msg_type === 'document' || message.msg_type === 'file') ? (
            <FileBubble
              fileName={message.file_name || 'File'}
              fileUrl={message.file_url}
              fileSize={message.file_size}
              fileMime={message.file_mime}
              isMine={isMine}
            />
          ) : (
            <p className="text-[14.5px] leading-[1.45] whitespace-pre-wrap break-words">
              {message.content}
            </p>
          )}

          {/* Timestamp + Edited + Star + Delivery Ticks */}
          {!isEditing && (
            <div
              className={`flex items-center justify-end gap-1 mt-1 select-none ${
                isMine ? 'text-[var(--bubble-mine-meta)]' : 'text-[var(--bubble-other-meta)]'
              }`}
            >
              {message.is_starred && <Star size={10} className="fill-amber-400 text-amber-400" />}
              {message.is_edited && !isDeleted && (
                <span className="text-[10.5px] italic opacity-80">edited</span>
              )}
              <span className="text-[10.5px] leading-none">{time}</span>

              {isMine && !isDeleted && (
                <span className="inline-flex items-center ml-0.5">
                  {message.status === 'sending' ? (
                    <Clock size={12} className="opacity-70" />
                  ) : message.status === 'failed' ? (
                    <button
                      type="button"
                      onClick={() => onRetry?.(message)}
                      title="Failed to send — click to retry"
                      className="inline-flex items-center gap-0.5 text-red-300 hover:text-white font-semibold text-[10px]"
                    >
                      <AlertCircle size={13} /> Retry
                    </button>
                  ) : message.status === 'read' ? (
                    <CheckCheck size={14} className="text-[var(--tick-read)]" />
                  ) : message.status === 'delivered' ? (
                    <CheckCheck size={14} className="opacity-80" />
                  ) : (
                    <Check size={13} className="opacity-75" />
                  )}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Reaction Pills */}
        {!isDeleted && reactions.length > 0 && (
          <div className={`flex flex-wrap gap-1 mt-1 px-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
            {reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => onReact?.(message.id, r.emoji)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-all ${
                  r.me
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-semibold'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span>{r.emoji}</span>
                {r.count > 1 && <span className="text-[11px]">{r.count}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Hover Quick Actions (right side of OTHER bubbles) */}
      {!isMine && !isDeleted && !isTemp && (
        <div className="relative flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity self-center">
          {showReactBar && (
            <div className="absolute bottom-full left-0 mb-1.5 flex items-center gap-0.5 px-2 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-xl z-30 animate-fade-in">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    onReact?.(message.id, em);
                    setShowReactBar(false);
                  }}
                  className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] hover:scale-125 transition-transform flex items-center justify-center text-base"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowReactBar((v) => !v)}
            title="React"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <SmilePlus size={15} />
          </button>
          <button
            type="button"
            onClick={() => onReply?.(message)}
            title="Reply"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Reply size={15} />
          </button>
          <MessageContextMenu
            message={message}
            isMine={false}
            onReply={onReply}
            onCopy={handleCopy}
            onForward={onForward}
            onStar={onStar}
            onDelete={onDelete}
          />
        </div>
      )}
    </div>
  );
}

function MessageContextMenu({
  message,
  isMine,
  onReply,
  onCopy,
  onForward,
  onStar,
  onStartEdit,
  onShowInfo,
  onDelete,
}: {
  message: Message;
  isMine: boolean;
  onReply?: (msg: Message) => void;
  onCopy: () => void;
  onForward?: (msg: Message) => void;
  onStar?: (id: string) => void;
  onStartEdit?: () => void;
  onShowInfo?: (msg: Message) => void;
  onDelete?: (id: string, scope: 'everyone' | 'me') => void;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label="Message actions"
          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          <MoreVertical size={15} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={isMine ? 'end' : 'start'}
          sideOffset={4}
          className="z-50 min-w-[180px] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-1.5 shadow-xl text-sm animate-fade-in"
        >
          <DropdownMenu.Item
            onSelect={() => onReply?.(message)}
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
          >
            <Reply size={14} /> Reply
          </DropdownMenu.Item>

          {message.content && (
            <DropdownMenu.Item
              onSelect={onCopy}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
            >
              <Copy size={14} /> Copy text
            </DropdownMenu.Item>
          )}

          <DropdownMenu.Item
            onSelect={() => onForward?.(message)}
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
          >
            <Forward size={14} /> Forward
          </DropdownMenu.Item>

          <DropdownMenu.Item
            onSelect={() => onStar?.(message.id)}
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
          >
            <Star size={14} className={message.is_starred ? 'fill-amber-400 text-amber-400' : ''} />
            {message.is_starred ? 'Unstar' : 'Star message'}
          </DropdownMenu.Item>

          {isMine && message.msg_type === 'text' && onStartEdit && (
            <DropdownMenu.Item
              onSelect={onStartEdit}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
            >
              <Edit2 size={14} /> Edit
            </DropdownMenu.Item>
          )}

          {isMine && onShowInfo && (
            <DropdownMenu.Item
              onSelect={() => onShowInfo(message)}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
            >
              <Info size={14} /> Message info
            </DropdownMenu.Item>
          )}

          <DropdownMenu.Separator className="h-px bg-[var(--border-subtle)] my-1" />

          <DropdownMenu.Item
            onSelect={() => onDelete?.(message.id, 'me')}
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer outline-none"
          >
            <Trash2 size={14} /> Delete for me
          </DropdownMenu.Item>

          {isMine && (
            <DropdownMenu.Item
              onSelect={() => onDelete?.(message.id, 'everyone')}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[var(--danger)] hover:bg-red-500/10 cursor-pointer outline-none"
            >
              <Trash2 size={14} /> Delete for everyone
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
