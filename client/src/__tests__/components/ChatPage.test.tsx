/*
 * Copyright (c) 2026 Blurz
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../helpers/render';
import ChatPage from '../../pages/ChatPage';
import { useAuthStore } from '../../store/auth.store';
import { useUIStore } from '../../store/ui.store';
import { CURRENT_USER_ID, mockChats, mockMessages } from '../helpers/mock-data';

vi.mock('../../hooks/useWebSocket', () => ({
  useWebSocket: vi.fn(() => ({
    connectionState: 'connected',
    isConnected: true,
    sendMessage: vi.fn(),
    retryMessage: vi.fn(),
    sendTyping: vi.fn(),
    sendRead: vi.fn(),
    sendReaction: vi.fn(),
    sendSignal: vi.fn(),
    subscribeCallSignals: vi.fn(() => () => {}),
  })),
}));
vi.mock('../../hooks/useChats', () => ({
  useChats: vi.fn(() => ({ data: mockChats, isLoading: false })),
  useOpenDirectChat: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useCreateGroup: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useUpdateGroup: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useChatPreferences: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useClearChatHistory: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useDeleteChats: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  CHATS_KEY: ['chats'],
}));
vi.mock('../../hooks/useMessages', () => ({
  useMessages: vi.fn(() => ({
    data: mockMessages,
    messages: mockMessages,
    isLoading: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  })),
  MESSAGES_KEY: (id: string) => ['messages', id],
  upsertMessageInCache: vi.fn(),
  updateMessagesInCache: vi.fn(),
  removeMessagesFromCache: vi.fn(),
}));
vi.mock('../../hooks/useContacts', () => ({
  useContacts: vi.fn(() => ({ data: [], isLoading: false })),
  useSearchUsers: vi.fn(() => ({ query: '', setQuery: vi.fn(), data: [], isLoading: false })),
}));

describe('ChatPage', () => {
  beforeEach(() => {
    useAuthStore.setState({ userId: CURRENT_USER_ID, token: 'test-token', isAuthenticated: true });
    useUIStore.setState({ activeChatId: null, contactsPanelOpen: false, newGroupModalOpen: false });
  });

  const renderLayout = () =>
    renderWithProviders(<ChatPage />, { routerProps: { initialEntries: ['/chat'] } });

  it('renders responsive flex container with sidebar and chat window', () => {
    const { container } = renderLayout();
    expect((container.firstChild as HTMLElement).className).toContain('flex');
    expect(screen.getByTestId('sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('chat-window')).toBeInTheDocument();
  });

  it('hides chat window on mobile when no chat active and hides sidebar when active', () => {
    renderLayout();
    expect(screen.getByTestId('chat-window').className).toContain('hidden md:flex');

    useUIStore.setState({ activeChatId: '10000000-0000-0000-0000-000000000001' });
    renderLayout();
    const sidebars = screen.getAllByTestId('sidebar');
    expect(sidebars[sidebars.length - 1].className).toContain('hidden md:flex');
  });

  it('toggles contacts panel cleanly', () => {
    useUIStore.setState({ contactsPanelOpen: true });
    renderLayout();
    expect(screen.getByText('Start a conversation')).toBeInTheDocument();
  });
});
