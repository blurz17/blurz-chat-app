/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import api from '../lib/axios';
import type {
  Message,
  MessageInfoResponse,
  PaginatedMessagesResponse,
  ReactionGroup,
} from '../types/message.types';

export const messageService = {
  getMessages: async (
    chatId: string,
    opts?: { limit?: number; before?: string | null },
  ): Promise<PaginatedMessagesResponse> => {
    const params: Record<string, string | number> = {
      limit: opts?.limit ?? 50,
    };
    if (opts?.before) params.before = opts.before;

    const response = await api.get<PaginatedMessagesResponse | Message[]>(`/messages/${chatId}`, {
      params,
    });
    // Backwards-compatible handling if mocked tests return a plain array
    if (Array.isArray(response.data)) {
      return { items: response.data, next_cursor: null, has_more: false };
    }
    return response.data;
  },

  sendMessageRest: async (
    chatId: string,
    payload: { content: string; reply_to_id?: string | null; client_temp_id?: string },
  ): Promise<Message> => {
    const response = await api.post<Message>(`/messages/${chatId}`, payload);
    return response.data;
  },

  deleteMessages: async (
    messageIds: string[],
    scope: 'everyone' | 'me' = 'everyone',
  ): Promise<void> => {
    await api.delete('/messages/delete', {
      params: { message_id: messageIds, scope },
      paramsSerializer: {
        indexes: null,
      },
    });
  },

  editMessage: async (messageId: string, content: string): Promise<Message> => {
    const response = await api.patch<Message>(`/messages/${messageId}`, { content });
    return response.data;
  },

  readMessage: async (messageId: string): Promise<void> => {
    await api.patch(`/messages/${messageId}/read`);
  },

  markChatRead: async (chatId: string, upToMessageId?: string): Promise<void> => {
    await api.post(`/messages/${chatId}/read`, {
      up_to_message_id: upToMessageId ?? null,
    });
  },

  toggleReaction: async (
    messageId: string,
    emoji: string,
  ): Promise<{ message_id: string; reactions: ReactionGroup[] }> => {
    const response = await api.post(`/messages/${messageId}/reactions`, { emoji });
    return response.data;
  },

  toggleStar: async (messageId: string): Promise<{ message_id: string; is_starred: boolean }> => {
    const response = await api.post(`/messages/${messageId}/star`);
    return response.data;
  },

  getStarredMessages: async (chatId?: string): Promise<Message[]> => {
    const response = await api.get<Message[]>('/messages/starred', {
      params: chatId ? { chat_id: chatId } : undefined,
    });
    return response.data;
  },

  searchInChat: async (chatId: string, query: string): Promise<Message[]> => {
    const response = await api.get<Message[]>(`/messages/${chatId}/search`, {
      params: { q: query },
    });
    return response.data;
  },

  getSharedMedia: async (
    chatId: string,
    kind: 'media' | 'files' | 'links' = 'media',
  ): Promise<Message[]> => {
    const response = await api.get<Message[]>(`/messages/${chatId}/media`, {
      params: { kind },
    });
    return response.data;
  },

  forwardMessages: async (messageIds: string[], targetChatIds: string[]): Promise<Message[]> => {
    const response = await api.post<Message[]>('/messages/forward', {
      message_ids: messageIds,
      target_chat_ids: targetChatIds,
    });
    return response.data;
  },

  getMessageInfo: async (messageId: string): Promise<MessageInfoResponse> => {
    const response = await api.get<MessageInfoResponse>(`/messages/${messageId}/info`);
    return response.data;
  },
};
