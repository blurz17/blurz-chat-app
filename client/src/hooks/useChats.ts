/*
 * Copyright (c) 2026 Blurz
 *
 * Chat list & group management React Query hooks.
 */

import { useMutation, useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { chatService } from '../services/chat.service';
import { useUIStore } from '../store/ui.store';
import { useAuthStore } from '../store/auth.store';
import { queryClient } from '../lib/queryClient';
import { extractErrorMessage } from '../lib/axios';
import { MESSAGES_KEY } from './useMessages';
import type {
  ChatListItem,
  ChatPreferencesInput,
  CreateGroupInput,
  UpdateGroupInput,
} from '../types/chat.types';

export const CHATS_KEY = ['chats'] as const;

export function useChats() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery<ChatListItem[]>({
    queryKey: CHATS_KEY,
    queryFn: chatService.getMyChats,
    enabled: isAuthenticated,
    staleTime: 15_000,
  });
}

export function useOpenDirectChat() {
  const setActiveChat = useUIStore((s) => s.setActiveChat);

  return useMutation({
    mutationFn: (recipientId: string) => chatService.openDirectChat(recipientId),
    onSuccess: (chat) => {
      queryClient.setQueryData<ChatListItem[]>(CHATS_KEY, (old = []) => {
        if (old.some((c) => c.id === chat.id)) return old;
        return [chat, ...old];
      });
      setActiveChat(chat.id);
    },
    onError: (err) => toast.error(extractErrorMessage(err)),
  });
}

export function useStartChat() {
  const setActiveChat = useUIStore((s) => s.setActiveChat);

  return useMutation({
    mutationFn: ({ recipientId, message }: { recipientId: string; message: string }) =>
      chatService.startChat(recipientId, message),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: CHATS_KEY });
      setActiveChat(data.chat_id);
    },
  });
}

export function useCreateGroup() {
  const setActiveChat = useUIStore((s) => s.setActiveChat);
  const setNewGroupModalOpen = useUIStore((s) => s.setNewGroupModalOpen);

  return useMutation({
    mutationFn: (data: CreateGroupInput) => chatService.createGroup(data),
    onSuccess: (chat) => {
      queryClient.setQueryData<ChatListItem[]>(CHATS_KEY, (old = []) => [
        chat,
        ...old.filter((c) => c.id !== chat.id),
      ]);
      setNewGroupModalOpen(false);
      setActiveChat(chat.id);
      toast.success(`Group "${chat.name}" created`);
    },
    onError: (err) => toast.error(extractErrorMessage(err)),
  });
}

export function useUpdateGroup() {
  return useMutation({
    mutationFn: ({ chatId, data }: { chatId: string; data: UpdateGroupInput }) =>
      chatService.updateGroup(chatId, data),
    onSuccess: (updated) => {
      queryClient.setQueryData<ChatListItem[]>(CHATS_KEY, (old = []) =>
        old.map((c) => (c.id === updated.id ? updated : c)),
      );
      toast.success('Group updated');
    },
    onError: (err) => toast.error(extractErrorMessage(err)),
  });
}

export function useChatPreferences() {
  return useMutation({
    mutationFn: ({ chatId, prefs }: { chatId: string; prefs: ChatPreferencesInput }) =>
      chatService.updatePreferences(chatId, prefs),
    onMutate: async ({ chatId, prefs }) => {
      await queryClient.cancelQueries({ queryKey: CHATS_KEY });
      const prev = queryClient.getQueryData<ChatListItem[]>(CHATS_KEY);
      queryClient.setQueryData<ChatListItem[]>(CHATS_KEY, (old = []) =>
        old.map((c) =>
          c.id === chatId
            ? {
                ...c,
                ...(prefs.is_pinned !== undefined ? { is_pinned: prefs.is_pinned } : {}),
                ...(prefs.is_muted !== undefined ? { is_muted: prefs.is_muted } : {}),
                ...(prefs.is_archived !== undefined ? { is_archived: prefs.is_archived } : {}),
              }
            : c,
        ),
      );
      return { prev };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(CHATS_KEY, ctx.prev);
      toast.error(extractErrorMessage(err));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: CHATS_KEY });
    },
  });
}

export function useClearChatHistory() {
  return useMutation({
    mutationFn: (chatId: string) => chatService.clearHistory(chatId),
    onSuccess: (_data, chatId) => {
      queryClient.invalidateQueries({ queryKey: MESSAGES_KEY(chatId) });
      queryClient.invalidateQueries({ queryKey: CHATS_KEY });
      toast.success('Chat cleared');
    },
    onError: (err) => toast.error(extractErrorMessage(err)),
  });
}

export function useDeleteChats() {
  const activeChatId = useUIStore((s) => s.activeChatId);
  const setActiveChat = useUIStore((s) => s.setActiveChat);

  return useMutation({
    mutationFn: (ids: string[]) => chatService.deleteChats(ids),
    onSuccess: (_data, ids) => {
      if (activeChatId && ids.includes(activeChatId)) {
        setActiveChat(null);
      }
      queryClient.invalidateQueries({ queryKey: CHATS_KEY });
      toast.success(ids.length > 1 ? 'Chats deleted' : 'Chat deleted');
    },
    onError: (err) => toast.error(extractErrorMessage(err)),
  });
}
