/*
 * Copyright (c) 2026 Blurz
 */

import type { ChatListItem, Participant } from '../../types/chat.types';
import type { Message } from '../../types/message.types';

export const CURRENT_USER_ID = '00000000-0000-0000-0000-000000000001';

export const mockParticipant = (overrides?: Partial<Participant>): Participant => ({
  user_id: '00000000-0000-0000-0000-000000000002',
  username: 'alice',
  first_name: 'Alice',
  last_name: 'Johnson',
  profile_url: null,
  phone: '+1234567890',
  bio: 'Hey there! I am using Blurz.',
  role: 'member',
  is_online: true,
  last_seen_at: null,
  ...overrides,
});

export const mockChat = (overrides?: Partial<ChatListItem>): ChatListItem => {
  const partner = overrides?.participants !== undefined ? overrides.participants : mockParticipant();
  return {
    id: '10000000-0000-0000-0000-000000000001',
    is_group: false,
    name: null,
    description: null,
    avatar_url: null,
    created_by: CURRENT_USER_ID,
    created_at: '2026-05-01T10:00:00Z',
    participants: partner,
    members: partner ? [partner] : [],
    last_message: {
      id: '20000000-0000-0000-0000-000000000099',
      content: 'Hey, how are you?',
      msg_type: 'text',
      sender_id: '00000000-0000-0000-0000-000000000002',
      sent_at: new Date().toISOString(),
      status: 'delivered',
    },
    unread_count: 0,
    is_pinned: false,
    is_muted: false,
    is_archived: false,
    my_role: 'member',
    ...overrides,
  };
};

export const mockChats: ChatListItem[] = [
  mockChat({
    id: '10000000-0000-0000-0000-000000000001',
    participants: mockParticipant({ first_name: 'Alice', last_name: 'Johnson', is_online: true }),
    last_message: {
      content: 'Hey there!',
      msg_type: 'text',
      sender_id: '00000000-0000-0000-0000-000000000002',
      sent_at: new Date().toISOString(),
      status: 'delivered',
    },
  }),
  mockChat({
    id: '10000000-0000-0000-0000-000000000002',
    participants: mockParticipant({
      user_id: '00000000-0000-0000-0000-000000000003',
      username: 'bob',
      first_name: 'Bob',
      last_name: 'Smith',
    }),
    last_message: {
      content: 'See you tomorrow',
      msg_type: 'text',
      sender_id: CURRENT_USER_ID,
      sent_at: '2026-05-06T14:00:00Z',
      status: 'read',
    },
  }),
  mockChat({
    id: '10000000-0000-0000-0000-000000000003',
    participants: mockParticipant({
      user_id: '00000000-0000-0000-0000-000000000004',
      username: 'charlie',
      first_name: 'Charlie',
      last_name: 'Brown',
    }),
    last_message: null,
  }),
  mockChat({
    id: '10000000-0000-0000-0000-000000000004',
    participants: mockParticipant({
      user_id: '00000000-0000-0000-0000-000000000005',
      username: 'diana',
      first_name: 'Diana',
      last_name: 'Prince',
    }),
    last_message: {
      content: 'Thanks for the update on the project!',
      msg_type: 'text',
      sender_id: '00000000-0000-0000-0000-000000000005',
      sent_at: '2026-05-01T09:00:00Z',
      status: 'delivered',
    },
  }),
];

export const mockMessage = (overrides?: Partial<Message>): Message => ({
  id: '20000000-0000-0000-0000-000000000001',
  chat_id: '10000000-0000-0000-0000-000000000001',
  sender_id: '00000000-0000-0000-0000-000000000002',
  sender_name: 'Alice Johnson',
  content: 'Hello!',
  sent_at: '2026-05-07T10:00:00Z',
  msg_type: 'text',
  status: 'read',
  reactions: [],
  ...overrides,
});

export const mockMessages: Message[] = [
  mockMessage({
    id: '20000000-0000-0000-0000-000000000001',
    content: 'Hey, how are you doing?',
    sender_id: '00000000-0000-0000-0000-000000000002',
    sent_at: '2026-05-07T09:00:00Z',
    status: 'read',
  }),
  mockMessage({
    id: '20000000-0000-0000-0000-000000000002',
    content: "I'm doing great, thanks for asking!",
    sender_id: CURRENT_USER_ID,
    sent_at: '2026-05-07T09:01:00Z',
    status: 'read',
  }),
  mockMessage({
    id: '20000000-0000-0000-0000-000000000003',
    content: 'Want to grab lunch later?',
    sender_id: '00000000-0000-0000-0000-000000000002',
    sent_at: '2026-05-07T09:02:00Z',
    status: 'delivered',
  }),
  mockMessage({
    id: '20000000-0000-0000-0000-000000000004',
    content: 'Sure! How about noon?',
    sender_id: CURRENT_USER_ID,
    sent_at: '2026-05-07T09:03:00Z',
    status: 'sent',
  }),
];
