/*
 * Copyright (c) 2026 Blurz
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../helpers/render';
import Sidebar from '../../features/chat/Sidebar';
import { mockChats, CURRENT_USER_ID } from '../helpers/mock-data';
import { useAuthStore } from '../../store/auth.store';
import { useUIStore } from '../../store/ui.store';

vi.mock('../../hooks/useChats', () => ({
  useChats: vi.fn(),
  useDeleteChats: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useChatPreferences: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useClearChatHistory: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  CHATS_KEY: ['chats'],
}));

import { useChats } from '../../hooks/useChats';
const mockedUseChats = vi.mocked(useChats);

describe('Sidebar', () => {
  beforeEach(() => {
    useAuthStore.setState({
      userId: CURRENT_USER_ID,
      token: 'test-token',
      isAuthenticated: true,
    });
    useUIStore.setState({
      activeChatId: null,
      contactsPanelOpen: false,
      chatFilter: 'all',
    });
    mockedUseChats.mockReturnValue({
      data: mockChats,
      isLoading: false,
    } as ReturnType<typeof useChats>);
  });

  const renderSidebar = () => renderWithProviders(<Sidebar />);

  it('renders correct number of chat list items from mock data', () => {
    renderSidebar();
    expect(screen.getAllByTestId('chat-list-item')).toHaveLength(4);
  });

  it('renders header with new chat and new group buttons', () => {
    renderSidebar();
    expect(screen.getByLabelText('New chat')).toBeInTheDocument();
    expect(screen.getByLabelText('New Group')).toBeInTheDocument();
  });

  it('renders search input and filter pills', () => {
    renderSidebar();
    expect(screen.getByPlaceholderText('Search chats…')).toBeInTheDocument();
    expect(screen.getByText('All')).toBeInTheDocument();
    expect(screen.getByText('Unread')).toBeInTheDocument();
    expect(screen.getByText('Groups')).toBeInTheDocument();
    expect(screen.getByText('Archived')).toBeInTheDocument();
  });

  it('shows loading skeletons while data loads', () => {
    mockedUseChats.mockReturnValue({
      data: [],
      isLoading: true,
    } as ReturnType<typeof useChats>);
    const { container } = renderSidebar();
    expect(container.querySelectorAll('.skeleton-shimmer').length).toBeGreaterThan(0);
  });

  it('search filters chats by contact name in real time (case-insensitive)', () => {
    renderSidebar();
    const input = screen.getByPlaceholderText('Search chats…');
    fireEvent.change(input, { target: { value: 'ALICE' } });
    expect(screen.getByText('Alice Johnson')).toBeInTheDocument();
    expect(screen.queryByText('Bob Smith')).not.toBeInTheDocument();
  });

  it('search with no results shows empty search message', () => {
    renderSidebar();
    const input = screen.getByPlaceholderText('Search chats…');
    fireEvent.change(input, { target: { value: 'zzzznonexistent' } });
    expect(screen.getByText('No matching chats')).toBeInTheDocument();
  });

  it('clicking a chat item sets it as active', () => {
    renderSidebar();
    const aliceChat = screen.getByText('Alice Johnson').closest('[data-testid="chat-list-item"]')!;
    fireEvent.click(aliceChat);
    expect(useUIStore.getState().activeChatId).toBe('10000000-0000-0000-0000-000000000001');
  });

  it('shows "No conversations yet" when there are zero chats', () => {
    mockedUseChats.mockReturnValue({
      data: [],
      isLoading: false,
    } as ReturnType<typeof useChats>);
    renderSidebar();
    expect(screen.getByText('No conversations yet')).toBeInTheDocument();
  });

  it('new chat button opens contacts panel', () => {
    renderSidebar();
    fireEvent.click(screen.getByLabelText('New chat'));
    expect(useUIStore.getState().contactsPanelOpen).toBe(true);
  });
});
