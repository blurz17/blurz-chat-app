/*
 * Copyright (c) 2026 Blurz
 */

import { useCallback, useState } from 'react';
import { Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  useMessages,
  removeMessagesFromCache,
  updateMessagesInCache,
  upsertMessageInCache,
} from '../../hooks/useMessages';
import { useWebSocket } from '../../hooks/useWebSocket';
import { useChats, CHATS_KEY } from '../../hooks/useChats';
import { useAuthStore } from '../../store/auth.store';
import { useUIStore } from '../../store/ui.store';
import { queryClient } from '../../lib/queryClient';
import { messageService } from '../../services/message.service';
import { mediaService } from '../../services/media.service';
import { extractErrorMessage } from '../../lib/axios';
import type { Message } from '../../types/message.types';
import ChatHeader from './ChatHeader';
import MessageList from './MessageList';
import MessageInput from './MessageInput';
import EmptyState from './EmptyState';
import { TypingIndicator } from './TypingIndicator';
import { RightDrawer } from './components/RightDrawer';
import { MessageInfoModal } from './components/MessageInfoModal';

export default function ChatWindow() {
  const userId = useAuthStore((s) => s.userId);
  const activeChatId = useUIStore((s) => s.activeChatId);
  const setActiveChat = useUIStore((s) => s.setActiveChat);
  const rightDrawer = useUIStore((s) => s.rightDrawer);
  const typing = useUIStore((s) => (activeChatId ? s.typingUsers[activeChatId] : undefined));
  const replyTo = useUIStore((s) => (activeChatId ? s.replyingTo[activeChatId] : null));
  const setReplyingTo = useUIStore((s) => s.setReplyingTo);
  const setForwardingMessage = useUIStore((s) => s.setForwardingMessage);
  const openLightbox = useUIStore((s) => s.openLightbox);

  const { data: chats = [] } = useChats();
  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;

  const {
    messages,
    isLoading,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useMessages(activeChatId);

  const { sendMessage, retryMessage, sendTyping, sendRead, sendReaction } = useWebSocket();

  const [isDragging, setIsDragging] = useState(false);
  const [droppedFile, setDroppedFile] = useState<File | null>(null);
  const [scrollTargetId, setScrollTargetId] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<Message | null>(null);

  const handleSend = useCallback(
    (text: string) => {
      if (!activeChatId) return;
      sendMessage(activeChatId, text, replyTo);
    },
    [activeChatId, sendMessage, replyTo],
  );

  const handleTyping = useCallback(() => {
    if (!activeChatId) return;
    sendTyping(activeChatId);
  }, [activeChatId, sendTyping]);

  const handleEditMessage = useCallback(
    async (messageId: string, newContent: string) => {
      if (!activeChatId) return;
      try {
        const updated = await messageService.editMessage(messageId, newContent);
        upsertMessageInCache(activeChatId, updated);
        queryClient.invalidateQueries({ queryKey: CHATS_KEY });
      } catch (err) {
        toast.error(extractErrorMessage(err));
      }
    },
    [activeChatId],
  );

  const handleDeleteMessage = useCallback(
    async (messageId: string, scope: 'everyone' | 'me') => {
      if (!activeChatId) return;
      try {
        await messageService.deleteMessages([messageId], scope);
        if (scope === 'me') {
          removeMessagesFromCache(activeChatId, [messageId]);
        } else {
          updateMessagesInCache(activeChatId, (m) =>
            m.id === messageId
              ? {
                  ...m,
                  deleted_for_everyone: true,
                  content: null,
                  file_url: null,
                  thumbnail_url: null,
                }
              : m,
          );
        }
        queryClient.invalidateQueries({ queryKey: CHATS_KEY });
        toast.success(scope === 'me' ? 'Removed for you' : 'Deleted for everyone');
      } catch (err) {
        toast.error(extractErrorMessage(err));
      }
    },
    [activeChatId],
  );

  const handleStarMessage = useCallback(
    async (messageId: string) => {
      if (!activeChatId) return;
      try {
        const res = await messageService.toggleStar(messageId);
        updateMessagesInCache(activeChatId, (m) =>
          m.id === messageId ? { ...m, is_starred: res.is_starred } : m,
        );
        toast.success(res.is_starred ? 'Message starred' : 'Star removed');
      } catch (err) {
        toast.error(extractErrorMessage(err));
      }
    },
    [activeChatId],
  );

  const handleFileUpload = useCallback(
    async (
      file: File,
      opts?: { caption?: string; audioDurationMs?: number; onProgress?: (p: number) => void },
    ) => {
      if (!activeChatId) return;
      try {
        const created = await mediaService.uploadChatMedia(activeChatId, file, {
          caption: opts?.caption,
          replyToId: replyTo?.id ?? null,
          audioDurationMs: opts?.audioDurationMs,
          onProgress: opts?.onProgress,
        });
        setReplyingTo(activeChatId, null);
        upsertMessageInCache(activeChatId, created);
        queryClient.invalidateQueries({ queryKey: CHATS_KEY });
      } catch (err) {
        toast.error(extractErrorMessage(err));
        throw err;
      }
    },
    [activeChatId, replyTo, setReplyingTo],
  );

  const handleOpenLightbox = useCallback(
    (clicked: Message) => {
      const mediaItems = messages.filter(
        (m) => !m.deleted_for_everyone && m.file_url && (m.msg_type === 'image' || m.msg_type === 'video'),
      );
      const idx = Math.max(0, mediaItems.findIndex((m) => m.id === clicked.id));
      openLightbox(mediaItems.length ? mediaItems : [clicked], idx);
    },
    [messages, openLightbox],
  );

  if (!activeChatId || !activeChat) {
    return (
      <div data-testid="empty-chat-state" className="flex-1 h-full bg-[var(--chat-canvas)]">
        <EmptyState />
      </div>
    );
  }

  return (
    <div className="flex h-full w-full min-w-0 overflow-hidden">
      {/* Main Chat Column */}
      <div
        className="relative flex-1 flex flex-col min-w-0 h-full overflow-hidden"
        onDragOver={(e) => {
          e.preventDefault();
          if (e.dataTransfer.types.includes('Files')) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) setDroppedFile(f);
        }}
      >
        <ChatHeader chat={activeChat} onBack={() => setActiveChat(null)} />

        <MessageList
          messages={messages}
          currentUserId={userId}
          chatId={activeChatId}
          isGroup={activeChat.is_group}
          isLoading={isLoading}
          hasMore={Boolean(hasNextPage)}
          isFetchingMore={isFetchingNextPage}
          onLoadMore={() => void fetchNextPage()}
          onMessageRead={sendRead}
          onReply={(m) => setReplyingTo(activeChatId, m)}
          onEdit={handleEditMessage}
          onDelete={handleDeleteMessage}
          onReact={sendReaction}
          onStar={handleStarMessage}
          onForward={(m) => setForwardingMessage(m)}
          onRetry={retryMessage}
          onOpenLightbox={handleOpenLightbox}
          onShowInfo={(m) => setInfoMessage(m)}
          scrollToMessageId={scrollTargetId}
          onScrollHandled={() => setScrollTargetId(null)}
        />

        {typing && (
          <TypingIndicator
            name={
              activeChat.is_group
                ? typing.userName?.split(' ')[0]
                : activeChat.participants?.first_name
            }
          />
        )}

        <MessageInput
          chatId={activeChatId}
          replyTo={replyTo}
          onCancelReply={() => setReplyingTo(activeChatId, null)}
          onSend={handleSend}
          onTyping={handleTyping}
          onFileUpload={handleFileUpload}
          droppedFile={droppedFile}
          onClearDroppedFile={() => setDroppedFile(null)}
        />

        {/* Drag & Drop Overlay */}
        {isDragging && (
          <div className="absolute inset-0 z-40 bg-[var(--bg-app)]/85 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
            <div className="flex flex-col items-center gap-3 px-10 py-8 rounded-3xl border-2 border-dashed border-[var(--accent)] bg-[var(--bg-surface)] shadow-xl">
              <Upload size={36} className="text-[var(--accent-light)]" />
              <p className="text-base font-bold text-[var(--text-primary)]">
                Drop file to share
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Photos, videos, audio, or documents up to 50 MB
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Right Drawer (Info / Search / Starred) */}
      {rightDrawer && (
        <RightDrawer
          chat={activeChat}
          onJumpToMessage={(msgId) => setScrollTargetId(msgId)}
        />
      )}

      {/* Message Delivery / Read Info Modal */}
      <MessageInfoModal
        message={infoMessage}
        onClose={() => setInfoMessage(null)}
      />
    </div>
  );
}
