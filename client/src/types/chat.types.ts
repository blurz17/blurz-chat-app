/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Message, MessageStatus, MessageType } from './message.types';

export interface Participant {
  user_id: string;
  username?: string;
  first_name: string;
  last_name: string;
  profile_url: string | null;
  phone: string;
  bio?: string | null;
  role?: 'owner' | 'admin' | 'member';
  is_online?: boolean;
  last_seen_at?: string | null;
}

export interface LastMessagePreview {
  id?: string | null;
  content: string | null;
  msg_type: MessageType;
  sender_id: string;
  sender_name?: string | null;
  sent_at: string;
  status: MessageStatus;
  deleted_for_everyone?: boolean;
}

export interface ChatListItem {
  id: string;
  is_group: boolean;
  name?: string | null;
  description?: string | null;
  avatar_url?: string | null;
  created_by?: string | null;
  created_at: string;
  participants: Participant | null;
  members: Participant[];
  last_message: LastMessagePreview | null;
  unread_count: number;
  is_pinned: boolean;
  pinned_at?: string | null;
  is_muted: boolean;
  muted_until?: string | null;
  is_archived: boolean;
  my_role?: 'owner' | 'admin' | 'member';
}

export interface StartChatResponse {
  chat_id: string;
  is_new: boolean;
  message: Message;
}

export interface CreateGroupInput {
  name: string;
  description?: string;
  avatar_url?: string;
  member_ids: string[];
}

export interface UpdateGroupInput {
  name?: string;
  description?: string;
  avatar_url?: string;
}

export interface ChatPreferencesInput {
  is_pinned?: boolean;
  is_muted?: boolean;
  muted_until?: string | null;
  is_archived?: boolean;
}
