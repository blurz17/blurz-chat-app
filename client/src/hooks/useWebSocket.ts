/*
 * Copyright (c) 2026 Blurz
 *
 * Consumer hook that reads from the single WebSocketProvider mounted in AppShell.
 */

import { useWebSocketContext } from '../providers/WebSocketProvider';

export function useWebSocket() {
  return useWebSocketContext();
}
