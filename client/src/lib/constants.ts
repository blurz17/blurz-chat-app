/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// ── Environment URLs ────────────────────────────────────────────────
/**
 * Base URL for the REST API.
 * Defaults to `/api/v1` (same-origin proxy via Vite in dev and Vercel rewrites in prod)
 * so HttpOnly authentication cookies remain 1st-party on all browsers.
 */
export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || '/api/v1';

/**
 * WebSocket endpoint URL.
 * Uses `VITE_WS_URL` when explicitly set (required on Vercel since rewrites don't proxy WSS),
 * otherwise derives `ws(s)://<current-host>/api/v1/ws` so Vite proxy works on localhost & LAN.
 */
export function resolveWsUrl(): string {
  const configured = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (configured) return configured;
  if (typeof window !== 'undefined' && window.location?.host) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/api/v1/ws`;
  }
  return 'ws://localhost:8000/api/v1/ws';
}

export const WS_URL: string = resolveWsUrl();

/** Base URL for user-uploaded media fallback. */
export const MEDIA_URL: string = (import.meta.env.VITE_MEDIA_URL as string | undefined)?.trim() || '/api/v1';

// ── Validation ──────────────────────────────────────────────────────
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 72;
export const MAX_USERNAME_LENGTH = 20;
export const MAX_NAME_LENGTH = 50;
export const MIN_SEARCH_QUERY_LENGTH = 2;
export const MIN_LOGIN_PASSWORD_LENGTH = 6;

// ── File Upload ─────────────────────────────────────────────────────
export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_CHAT_MEDIA_SIZE_BYTES = 50 * 1024 * 1024;
export const VALID_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

// ── Real-Time / WebSocket ───────────────────────────────────────────
export const WS_PING_INTERVAL_MS = 25_000;
export const WS_RECONNECT_INTERVAL_MS = 1_500;
export const WS_MAX_RECONNECT_INTERVAL_MS = 30_000;
export const TYPING_DEBOUNCE_MS = 1_000;
export const TYPING_TIMEOUT_MS = 3_500;

// ── Chat / Messages ─────────────────────────────────────────────────
export const MESSAGE_GROUP_INTERVAL_MS = 5 * 60 * 1_000;
export const SCROLL_BOTTOM_THRESHOLD = 80;
export const MESSAGE_OBSERVER_THRESHOLD = 0.7;
export const CHAT_LIST_SKELETON_COUNT = 7;
export const MESSAGE_SKELETON_COUNT = 6;
export const CONTACT_SKELETON_COUNT = 5;

// ── API Defaults ────────────────────────────────────────────────────
export const DEFAULT_MESSAGE_LIMIT = 50;
export const API_TIMEOUT_MS = 15_000;
export const USER_STALE_TIME_MS = 60_000;
export const DEFAULT_STALE_TIME_MS = 30_000;

// ── Toast ───────────────────────────────────────────────────────────
export const TOAST_DURATION_MS = 4_000;
