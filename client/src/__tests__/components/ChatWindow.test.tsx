/*
 * Copyright (c) 2026 Blurz
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../helpers/render';
import ChatWindow from '../../features/chat/ChatWindow';
import { mockChats, mockMessages, CURRENT_USER_ID } from '../helpers/mock-data';
import { useAuthStore } from '../../store/auth.store';
import { useUIStore } from '../../store/ui.store';

vi.mock('../../hooks/useMessages', () => ({
  useMessages: vi.fn(),
  MESSAGES_KEY: (id: string) => ['messages', id],
  upsertMessageInCache: vi.fn(),
  updateMessagesInCache: vi.fn(),
  removeMessagesFromCache: vi.fn(),
}));
vi.mock('../../hooks/useChats', () => ({
  useChats: vi.fn(),
  useChatPreferences: vi.fn(() => ({ mutate: vi.fn() })),
  useClearChatHistory: vi.fn(() => ({ mutate: vi.fn() })),
  useDeleteChats: vi.fn(() => ({ mutate: vi.fn() })),
  useUpdateGroup: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  CHATS_KEY: ['chats'],
}));
vi.mock('../../hooks/useWebSocket', () => ({
  useWebSocket: vi.fn(),
}));

import { useMessages } from '../../hooks/useMessages';
import { useChats } from '../../hooks/useChats';
import { useWebSocket } from '../../hooks/useWebSocket';

const mockedUseMessages = vi.mocked(useMessages);
const mockedUseChats = vi.mocked(useChats);
const mockedUseWebSocket = vi.mocked(useWebSocket);

describe('ChatWindow', () => {
  const mockSendMessage = vi.fn();

  beforeEach(() => {
    useAuthStore.setState({
      userId: CURRENT_USER_ID,
      token: 'test-token',
      isAuthenticated: true,
    });
    useUIStore.setState({ activeChatId: null, rightDrawer: null, replyingTo: {} });

    mockedUseChats.mockReturnValue({
      data: mockChats,
      isLoading: false,
    } as ReturnType<typeof useChats>);

    mockedUseMessages.mockReturnValue({
      data: mockMessages,
      messages: mockMessages,
      isLoading: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
    } as unknown as ReturnType<typeof useMessages>);

    mockSendMessage.mockClear();
    mockedUseWebSocket.mockReturnValue({
      connectionState: 'connected',
      isConnected: true,
      sendMessage: mockSendMessage,
      retryMessage: vi.fn(),
      sendTyping: vi.fn(),
      sendRead: vi.fn(),
      sendReaction: vi.fn(),
      sendSignal: vi.fn(),
      subscribeCallSignals: vi.fn(() => () => {}),
    });
  });

  const renderChatWindow = (activeChatId?: string) => {
    if (activeChatId) useUIStore.setState({ activeChatId });
    return renderWithProviders(<ChatWindow />);
  };

  it('renders empty state when no chat selected', () => {
    renderChatWindow();
    expect(screen.getByText('Blurz Web')).toBeInTheDocument();
    expect(screen.getByText('New Chat')).toBeInTheDocument();
  });

  it('renders active chat header with real presence, call buttons, and messages', () => {
    renderChatWindow('10000000-0000-0000-0000-000000000001');
    expect(screen.getByText('Alice Johnson')).toBeInTheDocument();
    expect(screen.getByText('online')).toBeInTheDocument();
    expect(screen.getByLabelText('Voice call')).toBeInTheDocument();
    expect(screen.getByLabelText('Video call')).toBeInTheDocument();
    expect(screen.getByText('Hey, how are you doing?')).toBeInTheDocument();
  });

  it('sends message on Enter and clears input, ignoring Shift+Enter and whitespace', () => {
    renderChatWindow('10000000-0000-0000-0000-000000000001');
    const textarea = screen.getByPlaceholderText(/Type a message/i) as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: '   ' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    expect(mockSendMessage).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: 'Line 1' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(mockSendMessage).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: 'Hello there!' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    expect(mockSendMessage).toHaveBeenCalledWith(
      '10000000-0000-0000-0000-000000000001',
      'Hello there!',
      undefined,
    );
    expect(textarea.value).toBe('');
  });

  it('back button clears active chat on mobile', () => {
    renderChatWindow('10000000-0000-0000-0000-000000000001');
    fireEvent.click(screen.getByLabelText('Go back'));
    expect(useUIStore.getState().activeChatId).toBeNull();
  });

  it('shows skeletons while loading and greeting prompt when empty', () => {
    mockedUseMessages.mockReturnValue({
      data: [],
      messages: [],
      isLoading: true,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
    } as unknown as ReturnType<typeof useMessages>);
    const { container } = renderChatWindow('10000000-0000-0000-0000-000000000001');
    expect(container.querySelectorAll('.skeleton-shimmer').length).toBeGreaterThan(0);

    mockedUseMessages.mockReturnValue({
      data: [],
      messages: [],
      isLoading: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
    } as unknown as ReturnType<typeof useMessages>);
    renderChatWindow('10000000-0000-0000-0000-000000000001');
    expect(screen.getByText(/Say hello to start the conversation/i)).toBeInTheDocument();
  });
});
