/*
 * Copyright (c) 2026 Blurz
 *
 * Clean date & presence formatting utilities (WhatsApp / Telegram style).
 */

import { format, isToday, isYesterday, differenceInDays } from 'date-fns';

export function formatMessageTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  try {
    return format(new Date(dateStr), 'HH:mm');
  } catch {
    return '';
  }
}

export function formatChatListTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isToday(d)) return format(d, 'HH:mm');
    if (isYesterday(d)) return 'Yesterday';
    if (differenceInDays(new Date(), d) < 7) return format(d, 'EEE');
    return format(d, 'dd/MM/yy');
  } catch {
    return '';
  }
}

export function formatDateDivider(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isToday(d)) return 'Today';
    if (isYesterday(d)) return 'Yesterday';
    if (differenceInDays(new Date(), d) < 7) return format(d, 'EEEE');
    return format(d, 'd MMM yyyy');
  } catch {
    return '';
  }
}

export function formatLastSeen(
  isOnline: boolean | undefined,
  lastSeenAt: string | null | undefined,
): string {
  if (isOnline) return 'online';
  if (!lastSeenAt) return 'offline';
  try {
    const d = new Date(lastSeenAt);
    if (isToday(d)) return `last seen today at ${format(d, 'HH:mm')}`;
    if (isYesterday(d)) return `last seen yesterday at ${format(d, 'HH:mm')}`;
    return `last seen ${format(d, 'd MMM')} at ${format(d, 'HH:mm')}`;
  } catch {
    return 'offline';
  }
}

export function isSameCalendarDay(a: string, b: string): boolean {
  try {
    const da = new Date(a);
    const db = new Date(b);
    return (
      da.getFullYear() === db.getFullYear() &&
      da.getMonth() === db.getMonth() &&
      da.getDate() === db.getDate()
    );
  } catch {
    return false;
  }
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
