/*
 * Copyright (c) 2026 Blurz
 *
 * Infinite cursor-paginated messages hook + cache helper utilities.
 * Fixes the 50-message ceiling bug: page 0 holds the newest 50 messages,
 * scrolling up fetches older pages seamlessly via `next_cursor`.
 */

import { useMemo } from 'react';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { messageService } from '../services/message.service';
import { queryClient } from '../lib/queryClient';
import type { Message, PaginatedMessagesResponse, ReactionGroup } from '../types/message.types';

export const MESSAGES_KEY = (chatId: string) => ['messages', chatId] as const;

export type MessagesInfiniteData = InfiniteData<PaginatedMessagesResponse, string | null>;

/**
 * Normalize legacy flat Message[] cache or InfiniteData into flat chronological Message[].
 */
export function flattenMessagesData(
  data: MessagesInfiniteData | Message[] | undefined,
): Message[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  // Pages are fetched newest-page-first (page[0] = newest 50, page[1] = older 50, ...).
  // Reverse page order so older pages appear before newer pages, keeping each page's chronological order.
  const orderedPages = [...data.pages].reverse();
  const seen = new Set<string>();
  const flat: Message[] = [];
  for (const page of orderedPages) {
    for (const msg of page.items) {
      if (!seen.has(msg.id)) {
        seen.add(msg.id);
        flat.push(msg);
      }
    }
  }
  return flat;
}

/**
 * Append or replace a message in the newest page (pages[0]) of the infinite query cache.
 */
export function upsertMessageInCache(chatId: string, incoming: Message, replaceTempId?: string) {
  queryClient.setQueryData<MessagesInfiniteData>(MESSAGES_KEY(chatId), (old) => {
    if (!old || !old.pages.length) {
      return {
        pageParams: [null],
        pages: [{ items: [incoming], next_cursor: null, has_more: false }],
      };
    }

    let replaced = false;
    const nextPages = old.pages.map((page, pageIdx) => {
      let changed = false;
      const items = page.items.map((m) => {
        if (m.id === incoming.id || (replaceTempId && m.id === replaceTempId)) {
          replaced = true;
          changed = true;
          return { ...m, ...incoming };
        }
        return m;
      });
      if (changed) return { ...page, items };
      return pageIdx === 0 ? page : page;
    });

    if (replaced) {
      return { ...old, pages: nextPages };
    }

    // Append to newest page (pages[0])
    const newest = nextPages[0];
    nextPages[0] = { ...newest, items: [...newest.items, incoming] };
    return { ...old, pages: nextPages };
  });
}

export function updateMessagesInCache(chatId: string, updater: (msg: Message) => Message) {
  queryClient.setQueryData<MessagesInfiniteData>(MESSAGES_KEY(chatId), (old) => {
    if (!old) return old;
    return {
      ...old,
      pages: old.pages.map((p) => ({ ...p, items: p.items.map(updater) })),
    };
  });
}

export function removeMessagesFromCache(chatId: string, messageIds: string[]) {
  const idSet = new Set(messageIds);
  queryClient.setQueryData<MessagesInfiniteData>(MESSAGES_KEY(chatId), (old) => {
    if (!old) return old;
    return {
      ...old,
      pages: old.pages.map((p) => ({
        ...p,
        items: p.items.filter((m) => !idSet.has(m.id)),
      })),
    };
  });
}

export function updateReactionsInCache(
  chatId: string,
  messageId: string,
  reactions: ReactionGroup[],
  currentUserId: string | null,
) {
  const normalized = reactions.map((r) => ({
    ...r,
    me: currentUserId ? r.user_ids.includes(currentUserId) : r.me,
  }));
  updateMessagesInCache(chatId, (m) =>
    m.id === messageId ? { ...m, reactions: normalized } : m,
  );
}

export function useMessages(chatId: string | null) {
  const query = useInfiniteQuery<
    PaginatedMessagesResponse,
    Error,
    MessagesInfiniteData,
    ReturnType<typeof MESSAGES_KEY> | readonly ['messages', 'none'],
    string | null
  >({
    queryKey: chatId ? MESSAGES_KEY(chatId) : ['messages', 'none'],
    initialPageParam: null,
    queryFn: ({ pageParam }) =>
      messageService.getMessages(chatId!, { limit: 50, before: pageParam }),
    getNextPageParam: (lastPage) => (lastPage.has_more ? lastPage.next_cursor : undefined),
    enabled: !!chatId,
    staleTime: 15_000,
  });

  const messages = useMemo(() => flattenMessagesData(query.data), [query.data]);

  return {
    ...query,
    data: messages,
    messages,
  };
}
