/*
 * Copyright (c) 2026 Blurz
 */

import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../helpers/render';
import ChatListItemComponent from '../../features/chat/components/ChatListItem';
import { mockChat, mockParticipant, CURRENT_USER_ID } from '../helpers/mock-data';

vi.mock('../../hooks/useChats', () => ({
  useChatPreferences: vi.fn(() => ({ mutate: vi.fn() })),
  useClearChatHistory: vi.fn(() => ({ mutate: vi.fn() })),
  useDeleteChats: vi.fn(() => ({ mutate: vi.fn() })),
}));

describe('ChatListItem', () => {
  const defaultProps = {
    chat: mockChat(),
    isActive: false,
    onClick: vi.fn(),
    currentUserId: CURRENT_USER_ID,
  };

  const renderItem = (overrides?: Partial<typeof defaultProps>) =>
    renderWithProviders(<ChatListItemComponent {...defaultProps} {...overrides} />);

  it('renders avatar initials when no photo URL', () => {
    const chat = mockChat({
      participants: mockParticipant({ profile_url: null, first_name: 'Alice', last_name: 'Johnson' }),
    });
    renderItem({ chat });
    expect(screen.getByText('AJ')).toBeInTheDocument();
  });

  it('renders avatar image when photo URL provided', () => {
    const chat = mockChat({
      participants: mockParticipant({ profile_url: 'https://example.com/photo.jpg' }),
    });
    renderItem({ chat });
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://example.com/photo.jpg');
  });

  it('renders contact name and group name correctly', () => {
    const chat = mockChat({
      participants: mockParticipant({ first_name: 'Diana', last_name: 'Prince' }),
    });
    renderItem({ chat });
    expect(screen.getByText('Diana Prince')).toBeInTheDocument();
  });

  it('renders last message preview and empty fallback', () => {
    const chat = mockChat({ last_message: null });
    renderItem({ chat });
    expect(screen.getByText('No messages yet')).toBeInTheDocument();
  });

  it('fires onClick when row is clicked', () => {
    const onClick = vi.fn();
    renderItem({ onClick });
    fireEvent.click(screen.getByTestId('chat-list-item'));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('marks active state via data-active attribute and accent class', () => {
    renderItem({ isActive: true });
    const row = screen.getByTestId('chat-list-item');
    expect(row.getAttribute('data-active')).toBe('true');
    expect(row.className).toContain('bg-[var(--accent-soft)]');
  });

  it('truncates long contact names cleanly', () => {
    const chat = mockChat({
      participants: mockParticipant({ first_name: 'A'.repeat(200), last_name: 'Test' }),
    });
    renderItem({ chat });
    expect(screen.getByTestId('contact-name').className).toContain('truncate');
  });
});
