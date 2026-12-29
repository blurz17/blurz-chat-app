/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import api from '../lib/axios';
import type {
  ChatListItem,
  ChatPreferencesInput,
  CreateGroupInput,
  StartChatResponse,
  UpdateGroupInput,
} from '../types/chat.types';

export const chatService = {
  getMyChats: async (): Promise<ChatListItem[]> => {
    const response = await api.get<ChatListItem[]>('/chats/mine');
    return response.data;
  },

  openDirectChat: async (recipientId: string): Promise<ChatListItem> => {
    const response = await api.post<ChatListItem>('/chats/direct', {
      recipient_id: recipientId,
    });
    return response.data;
  },

  startChat: async (recipientId: string, message: string): Promise<StartChatResponse> => {
    const response = await api.post<StartChatResponse>('/chats/start', {
      recipient_id: recipientId,
      message,
    });
    return response.data;
  },

  createGroup: async (data: CreateGroupInput): Promise<ChatListItem> => {
    const response = await api.post<ChatListItem>('/chats/group', data);
    return response.data;
  },

  updateGroup: async (chatId: string, data: UpdateGroupInput): Promise<ChatListItem> => {
    const response = await api.patch<ChatListItem>(`/chats/${chatId}/group`, data);
    return response.data;
  },

  addGroupMembers: async (chatId: string, memberIds: string[]): Promise<{ added: string[] }> => {
    const response = await api.post(`/chats/${chatId}/members`, { member_ids: memberIds });
    return response.data;
  },

  removeGroupMember: async (chatId: string, memberId: string): Promise<void> => {
    await api.delete(`/chats/${chatId}/members/${memberId}`);
  },

  updateMemberRole: async (
    chatId: string,
    memberId: string,
    role: 'admin' | 'member',
  ): Promise<void> => {
    await api.patch(`/chats/${chatId}/members/${memberId}/role`, { role });
  },

  updatePreferences: async (chatId: string, prefs: ChatPreferencesInput): Promise<void> => {
    await api.patch(`/chats/${chatId}/preferences`, prefs);
  },

  clearHistory: async (chatId: string): Promise<void> => {
    await api.post(`/chats/${chatId}/clear`);
  },

  deleteChats: async (ids: string[]): Promise<void> => {
    await api.delete('/chats/delete', {
      params: { ids },
      paramsSerializer: {
        indexes: null,
      },
    });
  },
};
