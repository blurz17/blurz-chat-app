/*
 * Copyright (c) 2026 Blurz
 *
 * Single WebSocket Context Provider mounted ONCE in AppShell.
 * Eliminates the duplicate-useWebSocket disconnect bug, manages the IndexedDB
 * offline outbox, syncs presence/typing/reactions/edits/deletes/deliveries/reads,
 * and relays WebRTC signaling events to CallProvider.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from 'react';
import { wsService, type WsConnectionState } from '../services/ws.service';
import { messageService } from '../services/message.service';
import { useAuthStore } from '../store/auth.store';
import { useUIStore } from '../store/ui.store';
import { queryClient } from '../lib/queryClient';
import { CHATS_KEY } from '../hooks/useChats';
import {
  upsertMessageInCache,
  updateMessagesInCache,
  updateReactionsInCache,
} from '../hooks/useMessages';
import {
  enqueueOutbox,
  getOutboxItems,
  removeOutboxItem,
  type OutboxItem,
} from '../lib/outbox';
import { playMessageChime } from '../lib/sound';
import type { ChatListItem } from '../types/chat.types';
import type { Message, ReactionGroup } from '../types/message.types';

export type CallSignalListener = (data: Record<string, unknown>) => void;

export interface WebSocketContextValue {
  connectionState: WsConnectionState;
  isConnected: boolean;
  sendMessage: (chatId: string, content: string, replyTo?: Message | null) => void;
  retryMessage: (msg: Message) => void;
  sendTyping: (chatId: string) => void;
  sendRead: (chatId: string, messageId: string) => void;
  sendReaction: (messageId: string, emoji: string) => void;
  sendSignal: (payload: Record<string, unknown>) => boolean;
  subscribeCallSignals: (listener: CallSignalListener) => () => void;
}

const WebSocketContext = createContext<WebSocketContextValue | null>(null);

export function WebSocketProvider({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const userId = useAuthStore((s) => s.userId);
  const user = useAuthStore((s) => s.user);
  const connectionState = useUIStore((s) => s.connectionState);

  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingRef = useRef(false);
  const callListenersRef = useRef<Set<CallSignalListener>>(new Set());
  const flushingOutboxRef = useRef(false);

  // Flush queued offline messages whenever socket connects
  const flushOutbox = useCallback(async () => {
    if (flushingOutboxRef.current) return;
    flushingOutboxRef.current = true;
    try {
      const items = await getOutboxItems();
      for (const item of items) {
        const sentViaWs = wsService.send({
          type: 'message',
          chat_id: item.chatId,
          content: item.content,
          reply_to_id: item.replyToId ?? null,
          temp_id: item.tempId,
        });
        if (!sentViaWs) {
          // Fallback to idempotent REST send if WS still connecting
          try {
            const saved = await messageService.sendMessageRest(item.chatId, {
              content: item.content,
              reply_to_id: item.replyToId ?? null,
              client_temp_id: item.tempId,
            });
            upsertMessageInCache(item.chatId, saved, item.tempId);
            await removeOutboxItem(item.tempId);
            queryClient.invalidateQueries({ queryKey: CHATS_KEY });
          } catch {
            // Leave in outbox to retry on next reconnect
            break;
          }
        }
      }
    } finally {
      flushingOutboxRef.current = false;
    }
  }, []);

  useEffect(() => {
    const unsubState = wsService.onStateChange((state) => {
      useUIStore.getState().setConnectionState(state);
    });
    return unsubState;
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      wsService.disconnect();
      return;
    }

    void wsService.connectWithTicket();

    const unsubMsg = wsService.onMessage((data) => {
      const type = String(data.type || '');

      // ── Connected snapshot ────────────────────────────────────────
      if (type === 'connected') {
        const onlineIds = (data.online_user_ids as string[]) || [];
        if (onlineIds.length > 0) {
          useUIStore.getState().setOnlineSnapshot(onlineIds);
        }
        void flushOutbox();
        return;
      }

      // ── Remote session revocation ─────────────────────────────────
      if (type === 'session_revoked') {
        const currentSid = useAuthStore.getState().sessionId;
        if (!currentSid || data.session_id === currentSid) {
          useAuthStore.getState().logout();
          window.dispatchEvent(new Event('auth-error'));
        }
        return;
      }

      // ── WebRTC Call Signaling ─────────────────────────────────────
      if (type.startsWith('call:')) {
        callListenersRef.current.forEach((fn) => fn(data));
        return;
      }

      // ── New message or message_ack ────────────────────────────────
      if (type === 'message' || type === 'message_ack') {
        const chatId = String(data.chat_id || '');
        const realId = String(data.id || data.message_id || '');
        const tempId = (data.temp_id || data.client_temp_id) as string | undefined;
        if (!chatId || !realId) return;

        const msg: Message = {
          id: realId,
          chat_id: chatId,
          sender_id: String(data.sender_id || ''),
          sender_name: (data.sender_name as string) ?? null,
          sender_avatar: (data.sender_avatar as string) ?? null,
          content: (data.content as string) ?? null,
          msg_type: ((data.msg_type as Message['msg_type']) || 'text'),
          status: ((data.status as Message['status']) || (data.sender_id === userId ? 'sent' : 'delivered')),
          sent_at: (data.sent_at as string) || new Date().toISOString(),
          is_edited: Boolean(data.is_edited),
          edited_at: (data.edited_at as string) ?? null,
          deleted_for_everyone: Boolean(data.deleted_for_everyone),
          reply_to_id: (data.reply_to_id as string) ?? null,
          reply_to: (data.reply_to as Message['reply_to']) ?? null,
          forwarded_from_id: (data.forwarded_from_id as string) ?? null,
          client_temp_id: tempId ?? null,
          file_key: (data.file_key as string) ?? null,
          file_name: (data.file_name as string) ?? null,
          file_url: (data.file_url as string) ?? null,
          file_size: (data.file_size as number) ?? null,
          file_mime: (data.file_mime as string) ?? null,
          thumbnail_url: (data.thumbnail_url as string) ?? null,
          audio_duration_ms: (data.audio_duration_ms as number) ?? null,
          waveform: (data.waveform as number[]) ?? null,
          reactions: (data.reactions as ReactionGroup[]) || [],
          is_starred: Boolean(data.is_starred),
        };

        if (tempId) {
          void removeOutboxItem(tempId);
        }

        useUIStore.getState().clearTyping(chatId);
        upsertMessageInCache(chatId, msg, tempId);

        // Update chat list preview immediately for instant UI responsiveness
        const activeChatId = useUIStore.getState().activeChatId;
        const isIncoming = msg.sender_id !== userId;
        const isViewingThisChat = activeChatId === chatId && !document.hidden;

        let isMuted = false;
        queryClient.setQueryData<ChatListItem[]>(CHATS_KEY, (old = []) => {
          const idx = old.findIndex((c) => c.id === chatId);
          if (idx === -1) return old;
          const target = old[idx];
          isMuted = target.is_muted;
          const updated: ChatListItem = {
            ...target,
            last_message: {
              id: msg.id,
              content: msg.content,
              msg_type: msg.msg_type,
              sender_id: msg.sender_id,
              sender_name: msg.sender_name,
              sent_at: msg.sent_at,
              status: msg.status,
              deleted_for_everyone: msg.deleted_for_everyone,
            },
            unread_count:
              isIncoming && !isViewingThisChat
                ? (target.unread_count || 0) + 1
                : target.unread_count,
          };
          const next = [...old];
          next[idx] = updated;
          return next;
        });

        // Sound & desktop notification for incoming unmuted messages
        if (isIncoming && !isMuted && msg.msg_type !== 'system') {
          if (useUIStore.getState().soundEnabled && !isViewingThisChat) {
            playMessageChime();
          }
          if (
            !isViewingThisChat &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            const title = msg.sender_name || 'New message';
            const body =
              msg.msg_type === 'image'
                ? '📷 Photo'
                : msg.msg_type === 'video'
                  ? '🎥 Video'
                  : msg.msg_type === 'audio'
                    ? '🎤 Voice note'
                    : msg.content || 'Sent a message';
            new Notification(title, {
              body,
              icon: msg.sender_avatar || '/blurz-logo.png',
              tag: `blurz-msg-${realId}`,
            });
          }
        }

        queryClient.invalidateQueries({ queryKey: CHATS_KEY });
        return;
      }

      // ── Error ack for failed temp message ─────────────────────────
      if (type === 'error' && data.temp_id) {
        const tempId = String(data.temp_id);
        const activeChatId = useUIStore.getState().activeChatId;
        if (activeChatId) {
          updateMessagesInCache(activeChatId, (m) =>
            m.id === tempId ? { ...m, status: 'failed' } : m,
          );
        }
        return;
      }

      // ── Message edited ────────────────────────────────────────────
      if (type === 'message_edited') {
        const chatId = String(data.chat_id || '');
        const messageId = String(data.message_id || '');
        const content = String(data.content || '');
        const editedAt = (data.edited_at as string) || new Date().toISOString();
        if (chatId && messageId) {
          updateMessagesInCache(chatId, (m) =>
            m.id === messageId
              ? { ...m, content, is_edited: true, edited_at: editedAt }
              : m,
          );
          queryClient.invalidateQueries({ queryKey: CHATS_KEY });
        }
        return;
      }

      // ── Message deleted for everyone ──────────────────────────────
      if (type === 'message_deleted') {
        const chatId = String(data.chat_id || '');
        const deletedIds = (data.message_ids as string[]) || [];
        if (chatId && deletedIds.length) {
          const idSet = new Set(deletedIds);
          updateMessagesInCache(chatId, (m) =>
            idSet.has(m.id)
              ? {
                  ...m,
                  deleted_for_everyone: true,
                  content: null,
                  file_url: null,
                  thumbnail_url: null,
                }
              : m,
          );
          queryClient.invalidateQueries({ queryKey: CHATS_KEY });
        }
        return;
      }

      // ── Reactions updated ─────────────────────────────────────────
      if (type === 'reaction_updated') {
        const chatId = String(data.chat_id || '');
        const messageId = String(data.message_id || '');
        const reactions = (data.reactions as ReactionGroup[]) || [];
        if (chatId && messageId) {
          updateReactionsInCache(chatId, messageId, reactions, userId);
        }
        return;
      }

      // ── Delivered receipt ─────────────────────────────────────────
      if (type === 'delivered') {
        const chatId = String(data.chat_id || '');
        const msgIds = new Set((data.message_ids as string[]) || []);
        const byUser = String(data.user_id || '');
        if (chatId && byUser !== userId) {
          updateMessagesInCache(chatId, (m) =>
            m.sender_id === userId && m.status === 'sent' && (msgIds.size === 0 || msgIds.has(m.id))
              ? { ...m, status: 'delivered' }
              : m,
          );
          queryClient.invalidateQueries({ queryKey: CHATS_KEY });
        }
        return;
      }

      // ── Read receipt ──────────────────────────────────────────────
      if (type === 'read') {
        const chatId = String(data.chat_id || '');
        const readBy = String(data.user_id || data.sender_id || '');
        if (chatId && readBy && readBy !== userId) {
          updateMessagesInCache(chatId, (m) =>
            m.sender_id === userId && m.status !== 'read' ? { ...m, status: 'read' } : m,
          );
          queryClient.invalidateQueries({ queryKey: CHATS_KEY });
        }
        return;
      }

      // ── Typing indicator ──────────────────────────────────────────
      if (type === 'typing') {
        const chatId = String(data.chat_id || '');
        const typingUid = String(data.user_id || data.sender_id || '');
        const typingName = data.user_name as string | undefined;
        if (chatId && typingUid && typingUid !== userId) {
          useUIStore.getState().setTyping(chatId, typingUid, typingName);
        }
        return;
      }

      // ── Presence update ───────────────────────────────────────────
      if (type === 'presence') {
        const uid = String(data.user_id || '');
        const isOnline = Boolean(data.is_online);
        const lastSeenAt = (data.last_seen_at as string) ?? null;
        if (uid) {
          useUIStore.getState().setPresence(uid, isOnline, lastSeenAt);
        }
        return;
      }

      // ── Chat membership / metadata updates ────────────────────────
      if (
        type === 'new_chat' ||
        type === 'chat_updated' ||
        type === 'removed_from_chat' ||
        type === 'chat_deleted'
      ) {
        if ((type === 'removed_from_chat' || type === 'chat_deleted') && data.chat_id) {
          if (useUIStore.getState().activeChatId === data.chat_id) {
            useUIStore.getState().setActiveChat(null);
          }
        }
        queryClient.invalidateQueries({ queryKey: CHATS_KEY });
      }
    });

    return () => {
      unsubMsg();
      wsService.disconnect();
    };
  }, [isAuthenticated, userId, flushOutbox]);

  const sendMessage = useCallback(
    (chatId: string, content: string, replyTo?: Message | null) => {
      if (!userId) return;
      const trimmed = content.trim();
      if (!trimmed) return;

      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const myName = user ? `${user.first_name} ${user.last_name}`.trim() || user.username : 'You';

      const optimistic: Message = {
        id: tempId,
        chat_id: chatId,
        sender_id: userId,
        sender_name: myName,
        sender_avatar: user?.profile_url ?? null,
        content: trimmed,
        msg_type: 'text',
        status: 'sending',
        sent_at: new Date().toISOString(),
        reply_to_id: replyTo?.id ?? null,
        reply_to: replyTo
          ? {
              id: replyTo.id,
              sender_id: replyTo.sender_id,
              sender_name: replyTo.sender_name || 'Message',
              content: replyTo.content,
              msg_type: replyTo.msg_type,
              file_name: replyTo.file_name,
              thumbnail_url: replyTo.thumbnail_url,
              deleted_for_everyone: replyTo.deleted_for_everyone,
            }
          : null,
        client_temp_id: tempId,
        reactions: [],
      };

      upsertMessageInCache(chatId, optimistic);
      useUIStore.getState().setReplyingTo(chatId, null);

      const outboxItem: OutboxItem = {
        tempId,
        chatId,
        content: trimmed,
        replyToId: replyTo?.id ?? null,
        createdAt: optimistic.sent_at,
        attempts: 1,
      };
      void enqueueOutbox(outboxItem);

      const transmitted = wsService.send({
        type: 'message',
        chat_id: chatId,
        content: trimmed,
        reply_to_id: replyTo?.id ?? null,
        temp_id: tempId,
      });

      if (!transmitted) {
        // Attempt immediate REST fallback when online; otherwise keep in IndexedDB outbox until reconnect
        if (typeof navigator === 'undefined' || navigator.onLine) {
          void messageService
            .sendMessageRest(chatId, {
              content: trimmed,
              reply_to_id: replyTo?.id ?? null,
              client_temp_id: tempId,
            })
            .then((saved) => {
              upsertMessageInCache(chatId, saved, tempId);
              void removeOutboxItem(tempId);
              queryClient.invalidateQueries({ queryKey: CHATS_KEY });
            })
            .catch(() => {
              updateMessagesInCache(chatId, (m) =>
                m.id === tempId ? { ...m, status: 'failed' } : m,
              );
            });
        }
      }

      isTypingRef.current = false;
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    },
    [userId, user],
  );

  const retryMessage = useCallback(
    (msg: Message) => {
      if (!msg.content) return;
      updateMessagesInCache(msg.chat_id, (m) =>
        m.id === msg.id ? { ...m, status: 'sending' } : m,
      );
      const sent = wsService.send({
        type: 'message',
        chat_id: msg.chat_id,
        content: msg.content,
        reply_to_id: msg.reply_to_id ?? null,
        temp_id: msg.id,
      });
      if (!sent) {
        void messageService
          .sendMessageRest(msg.chat_id, {
            content: msg.content,
            reply_to_id: msg.reply_to_id ?? null,
            client_temp_id: msg.id,
          })
          .then((saved) => {
            upsertMessageInCache(msg.chat_id, saved, msg.id);
            void removeOutboxItem(msg.id);
            queryClient.invalidateQueries({ queryKey: CHATS_KEY });
          })
          .catch(() => {
            updateMessagesInCache(msg.chat_id, (m) =>
              m.id === msg.id ? { ...m, status: 'failed' } : m,
            );
          });
      }
    },
    [],
  );

  const sendTyping = useCallback((chatId: string) => {
    if (isTypingRef.current) return;
    isTypingRef.current = true;
    wsService.send({ type: 'typing', chat_id: chatId });
    typingTimerRef.current = setTimeout(() => {
      isTypingRef.current = false;
    }, 1000);
  }, []);

  const sendRead = useCallback((chatId: string, messageId: string) => {
    // Clear unread count optimistically in sidebar
    queryClient.setQueryData<ChatListItem[]>(CHATS_KEY, (old = []) =>
      old.map((c) => (c.id === chatId ? { ...c, unread_count: 0 } : c)),
    );
    const sent = wsService.send({
      type: 'read',
      chat_id: chatId,
      message_id: messageId,
    });
    if (!sent) {
      void messageService.markChatRead(chatId, messageId).catch(() => {});
    }
  }, []);

  const sendReaction = useCallback((messageId: string, emoji: string) => {
    const sent = wsService.send({ type: 'reaction', message_id: messageId, emoji });
    if (!sent) {
      void messageService.toggleReaction(messageId, emoji).catch(() => {});
    }
  }, []);

  const sendSignal = useCallback((payload: Record<string, unknown>) => {
    return wsService.send(payload);
  }, []);

  const subscribeCallSignals = useCallback((listener: CallSignalListener) => {
    callListenersRef.current.add(listener);
    return () => {
      callListenersRef.current.delete(listener);
    };
  }, []);

  return (
    <WebSocketContext.Provider
      value={{
        connectionState,
        isConnected: connectionState === 'connected',
        sendMessage,
        retryMessage,
        sendTyping,
        sendRead,
        sendReaction,
        sendSignal,
        subscribeCallSignals,
      }}
    >
      {children}
    </WebSocketContext.Provider>
  );
}

export function useWebSocketContext(): WebSocketContextValue {
  const ctx = useContext(WebSocketContext);
  if (!ctx) {
    // Safe fallback for isolated component unit tests rendered without WebSocketProvider
    return {
      connectionState: 'disconnected',
      isConnected: false,
      sendMessage: () => {},
      retryMessage: () => {},
      sendTyping: () => {},
      sendRead: () => {},
      sendReaction: () => {},
      sendSignal: () => false,
      subscribeCallSignals: () => () => {},
    };
  }
  return ctx;
}
