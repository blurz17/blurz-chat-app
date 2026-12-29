/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

export type MessageType =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'file'
  | 'system'
  | 'call';

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface ReplyPreview {
  id: string;
  sender_id: string;
  sender_name: string;
  content: string | null;
  msg_type: MessageType;
  file_name?: string | null;
  thumbnail_url?: string | null;
  deleted_for_everyone?: boolean;
}

export interface ReactionGroup {
  emoji: string;
  count: number;
  user_ids: string[];
  me: boolean;
}

export interface Message {
  id: string;
  chat_id: string;
  sender_id: string;
  sender_name?: string | null;
  sender_avatar?: string | null;
  content: string | null;
  msg_type: MessageType;
  status: MessageStatus;
  sent_at: string;

  is_edited?: boolean;
  edited_at?: string | null;
  deleted_for_everyone?: boolean;
  deleted_at?: string | null;

  reply_to_id?: string | null;
  reply_to?: ReplyPreview | null;
  forwarded_from_id?: string | null;
  client_temp_id?: string | null;

  file_key?: string | null;
  file_name?: string | null;
  file_url?: string | null;
  file_size?: number | null;
  file_mime?: string | null;
  thumbnail_url?: string | null;
  audio_duration_ms?: number | null;
  waveform?: number[] | null;

  reactions?: ReactionGroup[];
  is_starred?: boolean;

  // Client-only optimistic state
  upload_progress?: number;
}

export interface PaginatedMessagesResponse {
  items: Message[];
  next_cursor: string | null;
  has_more: boolean;
}

export interface MessageReceiptUser {
  user_id: string;
  first_name: string;
  last_name: string;
  profile_url?: string | null;
  read_at?: string | null;
  delivered_at?: string | null;
}

export interface MessageInfoResponse {
  message_id: string;
  read_by: MessageReceiptUser[];
  delivered_to: MessageReceiptUser[];
}
