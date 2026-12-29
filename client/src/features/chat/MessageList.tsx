/*
 * Copyright (c) 2026 Blurz
 */

import { useMemo, useRef, useEffect, useState, useCallback, useLayoutEffect } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import type { Message } from '../../types/message.types';
import { useUIStore } from '../../store/ui.store';
import { useMessageObserver } from '../../hooks/useMessageObserver';
import { formatDateDivider, isSameCalendarDay } from '../../utils/date';
import MessageBubble from './components/MessageBubble';
import DateDivider from './DateDivider';

interface MessageListProps {
  messages: Message[];
  currentUserId: string | null;
  chatId: string;
  isGroup?: boolean;
  isLoading?: boolean;
  hasMore?: boolean;
  isFetchingMore?: boolean;
  onLoadMore?: () => void;
  onMessageRead: (chatId: string, messageId: string) => void;
  onReply: (msg: Message) => void;
  onEdit: (messageId: string, newContent: string) => void;
  onDelete: (messageId: string, scope: 'everyone' | 'me') => void;
  onReact: (messageId: string, emoji: string) => void;
  onStar: (messageId: string) => void;
  onForward: (msg: Message) => void;
  onRetry: (msg: Message) => void;
  onOpenLightbox: (msg: Message) => void;
  onShowInfo: (msg: Message) => void;
  scrollToMessageId?: string | null;
  onScrollHandled?: () => void;
}

function inSameGroup(a: Message, b: Message): boolean {
  if (a.sender_id !== b.sender_id) return false;
  if (a.msg_type === 'system' || b.msg_type === 'system' || a.msg_type === 'call' || b.msg_type === 'call') {
    return false;
  }
  try {
    return Math.abs(new Date(b.sent_at).getTime() - new Date(a.sent_at).getTime()) <= 5 * 60 * 1000;
  } catch {
    return false;
  }
}

export default function MessageList({
  messages,
  currentUserId,
  chatId,
  isGroup = false,
  isLoading,
  hasMore = false,
  isFetchingMore = false,
  onLoadMore,
  onMessageRead,
  onReply,
  onEdit,
  onDelete,
  onReact,
  onStar,
  onForward,
  onRetry,
  onOpenLightbox,
  onShowInfo,
  scrollToMessageId,
  onScrollHandled,
}: MessageListProps) {
  const showWallpaper = useUIStore((s) => s.showWallpaper);
  const flashHighlightMessage = useUIStore((s) => s.flashHighlightMessage);

  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const prevScrollHeightRef = useRef<number>(0);
  const prevFirstIdRef = useRef<string | null>(null);
  const prevLastIdRef = useRef<string | null>(null);
  const didInitialScrollRef = useRef<string | null>(null);

  const [isAtBottom, setIsAtBottom] = useState(true);
  const [newMsgCount, setNewMsgCount] = useState(0);

  useMessageObserver({
    containerRef,
    messages,
    currentUserId,
    chatId,
    onMessageRead,
  });

  // Reset initial scroll marker when switching chats
  useEffect(() => {
    didInitialScrollRef.current = null;
    prevFirstIdRef.current = null;
    prevLastIdRef.current = null;
    setNewMsgCount(0);
    setIsAtBottom(true);
  }, [chatId]);

  // Preserve scroll position when older messages are prepended
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || messages.length === 0) return;

    const firstId = messages[0]?.id;
    const lastId = messages[messages.length - 1]?.id;

    // 1. First load of this chat -> snap straight to bottom
    if (didInitialScrollRef.current !== chatId && !isLoading) {
      didInitialScrollRef.current = chatId;
      el.scrollTop = el.scrollHeight;
      prevFirstIdRef.current = firstId;
      prevLastIdRef.current = lastId;
      return;
    }

    // 2. Older messages prepended at the top -> maintain exact visual viewport offset!
    if (prevFirstIdRef.current && firstId !== prevFirstIdRef.current && prevScrollHeightRef.current > 0) {
      const addedHeight = el.scrollHeight - prevScrollHeightRef.current;
      if (addedHeight > 0) {
        el.scrollTop += addedHeight;
      }
      prevScrollHeightRef.current = 0;
    } else if (prevLastIdRef.current && lastId !== prevLastIdRef.current) {
      // 3. New message appended at bottom
      const lastMsg = messages[messages.length - 1];
      if (isAtBottom || lastMsg.sender_id === currentUserId) {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
        setNewMsgCount(0);
      } else {
        setNewMsgCount((c) => c + 1);
      }
    }

    prevFirstIdRef.current = firstId;
    prevLastIdRef.current = lastId;
  }, [messages, chatId, isLoading, isAtBottom, currentUserId]);

  const handleScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBot = distanceFromBottom < 90;
    setIsAtBottom(atBot);
    if (atBot) setNewMsgCount(0);

    // Load older page when scrolling near the top
    if (el.scrollTop < 120 && hasMore && !isFetchingMore && onLoadMore) {
      prevScrollHeightRef.current = el.scrollHeight;
      onLoadMore();
    }
  }, [hasMore, isFetchingMore, onLoadMore]);

  const scrollToMessage = useCallback(
    (msgId: string) => {
      const el = containerRef.current?.querySelector(`[data-msg-id="${msgId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        flashHighlightMessage(msgId);
      }
    },
    [flashHighlightMessage],
  );

  useEffect(() => {
    if (scrollToMessageId) {
      scrollToMessage(scrollToMessageId);
      onScrollHandled?.();
    }
  }, [scrollToMessageId, scrollToMessage, onScrollHandled]);

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    setNewMsgCount(0);
  }, []);

  const renderItems = useMemo(() => {
    const items: React.ReactNode[] = [];
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      const prev = i > 0 ? messages[i - 1] : null;
      const next = i < messages.length - 1 ? messages[i + 1] : null;

      if (i === 0 || !isSameCalendarDay(msg.sent_at, prev!.sent_at)) {
        items.push(
          <DateDivider
            key={`date-${msg.sent_at.slice(0, 10)}-${i}`}
            label={formatDateDivider(msg.sent_at)}
          />,
        );
      }

      const isFirstInGroup =
        !prev || !inSameGroup(prev, msg) || !isSameCalendarDay(prev.sent_at, msg.sent_at);
      const isLastInGroup =
        !next || !inSameGroup(msg, next) || !isSameCalendarDay(msg.sent_at, next.sent_at);

      const isMine = msg.sender_id === currentUserId;
      items.push(
        <MessageBubble
          key={msg.id}
          message={msg}
          isMine={isMine}
          isGroup={isGroup}
          isFirstInGroup={isFirstInGroup}
          isLastInGroup={isLastInGroup}
          showAvatar={!isMine && isLastInGroup}
          onReply={onReply}
          onEdit={onEdit}
          onDelete={onDelete}
          onReact={onReact}
          onStar={onStar}
          onForward={onForward}
          onRetry={onRetry}
          onJumpToMessage={scrollToMessage}
          onOpenLightbox={onOpenLightbox}
          onShowInfo={onShowInfo}
        />,
      );
    }
    return items;
  }, [
    messages,
    currentUserId,
    isGroup,
    onReply,
    onEdit,
    onDelete,
    onReact,
    onStar,
    onForward,
    onRetry,
    scrollToMessage,
    onOpenLightbox,
    onShowInfo,
  ]);

  if (isLoading) {
    return (
      <div
        className={`flex-1 overflow-y-auto p-6 space-y-3 ${
          showWallpaper ? 'chat-wallpaper' : 'chat-canvas-plain'
        }`}
      >
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className={`flex ${i % 2 === 0 ? 'justify-start' : 'justify-end'}`}>
            <div
              className="skeleton-shimmer h-10 rounded-2xl"
              style={{ width: `${140 + ((i * 47) % 140)}px` }}
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="message-list"
      onScroll={handleScroll}
      className={`flex-1 overflow-y-auto relative py-3 ${
        showWallpaper ? 'chat-wallpaper' : 'chat-canvas-plain'
      }`}
    >
      {/* Older messages loader */}
      {hasMore && (
        <div className="flex justify-center py-2">
          {isFetchingMore ? (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
              <Loader2 size={13} className="animate-spin" /> Loading older messages…
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (containerRef.current) prevScrollHeightRef.current = containerRef.current.scrollHeight;
                onLoadMore?.();
              }}
              className="px-3 py-1 rounded-full text-xs font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] border border-[var(--border-subtle)]"
            >
              Load older messages
            </button>
          )}
        </div>
      )}

      {messages.length === 0 ? (
        <div className="flex items-center justify-center h-full px-6">
          <div className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] shadow-xs">
            Say hello to start the conversation 👋
          </div>
        </div>
      ) : (
        <div className="pb-2">{renderItems}</div>
      )}

      <div ref={bottomRef} />

      {/* Jump to bottom floating pill */}
      {!isAtBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Scroll to latest messages"
          className="sticky bottom-4 left-full mr-4 float-right z-20 flex items-center gap-1.5 px-3 py-2 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-active)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-lg transition-all animate-fade-in"
        >
          {newMsgCount > 0 && (
            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--accent)] text-white text-[11px] font-bold flex items-center justify-center">
              {newMsgCount}
            </span>
          )}
          <ChevronDown size={18} />
        </button>
      )}
    </div>
  );
}
