/*
 * Copyright (c) 2026 Blurz
 */

import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../helpers/render';
import MessageBubble from '../../features/chat/components/MessageBubble';
import { mockMessage, CURRENT_USER_ID } from '../helpers/mock-data';

const defaultGroupProps = { isFirstInGroup: true, isLastInGroup: true };

describe('MessageBubble', () => {
  it('aligns sent messages right and received messages left', () => {
    const { container: mineContainer } = renderWithProviders(
      <MessageBubble
        message={mockMessage({ sender_id: CURRENT_USER_ID })}
        isMine={true}
        {...defaultGroupProps}
      />,
    );
    expect((mineContainer.firstChild as HTMLElement).className).toContain('justify-end');

    const { container: recvContainer } = renderWithProviders(
      <MessageBubble message={mockMessage()} isMine={false} {...defaultGroupProps} />,
    );
    expect((recvContainer.firstChild as HTMLElement).className).toContain('justify-start');
  });

  it('renders message text, timestamp, edited badge, and reactions', () => {
    const onReact = vi.fn();
    renderWithProviders(
      <MessageBubble
        message={mockMessage({
          content: 'Hello world!',
          is_edited: true,
          sent_at: '2026-05-07T14:30:00Z',
          reactions: [{ emoji: '❤️', count: 2, user_ids: [CURRENT_USER_ID, 'other'], me: true }],
        })}
        isMine={true}
        onReact={onReact}
        {...defaultGroupProps}
      />,
    );
    expect(screen.getByText('Hello world!')).toBeInTheDocument();
    expect(screen.getByText('edited')).toBeInTheDocument();
    expect(screen.getByText(/\d{2}:\d{2}/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('❤️'));
    expect(onReact).toHaveBeenCalledWith('20000000-0000-0000-0000-000000000001', '❤️');
  });

  it('renders quoted reply preview and jumps on click', () => {
    const onJump = vi.fn();
    renderWithProviders(
      <MessageBubble
        message={mockMessage({
          content: 'Sounds good!',
          reply_to_id: 'orig-1',
          reply_to: {
            id: 'orig-1',
            sender_id: 'other',
            sender_name: 'Alice',
            content: 'Want coffee?',
            msg_type: 'text',
          },
        })}
        isMine={true}
        onJumpToMessage={onJump}
        {...defaultGroupProps}
      />,
    );
    expect(screen.getByText('Want coffee?')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Want coffee?'));
    expect(onJump).toHaveBeenCalledWith('orig-1');
  });

  it('renders soft-deleted placeholder cleanly', () => {
    renderWithProviders(
      <MessageBubble
        message={mockMessage({ deleted_for_everyone: true, content: null })}
        isMine={true}
        {...defaultGroupProps}
      />,
    );
    expect(screen.getByText(/This message was deleted/i)).toBeInTheDocument();
  });

  it('renders failed status with clickable Retry button', () => {
    const onRetry = vi.fn();
    const failedMsg = mockMessage({ status: 'failed', content: 'Offline msg' });
    renderWithProviders(
      <MessageBubble message={failedMsg} isMine={true} onRetry={onRetry} {...defaultGroupProps} />,
    );
    fireEvent.click(screen.getByText('Retry'));
    expect(onRetry).toHaveBeenCalledWith(failedMsg);
  });

  it('renders HTML safely as plain text (XSS protection)', () => {
    renderWithProviders(
      <MessageBubble
        message={mockMessage({ content: '<script>alert("xss")</script>' })}
        isMine={false}
        {...defaultGroupProps}
      />,
    );
    expect(screen.getByText('<script>alert("xss")</script>')).toBeInTheDocument();
  });
});
