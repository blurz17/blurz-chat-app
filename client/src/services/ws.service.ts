/*
 * Copyright (c) 2026 Blurz
 *
 * Resilient WebSocket Service:
 * - Authenticates via short-lived one-time Redis ticket (`POST /auth/ws-ticket`)
 * - Never retries infinitely with an expired JWT (requests fresh ticket on every reconnect)
 * - Auto-reconnects on browser `online` and tab `visibilitychange` events
 * - Exposes accurate connection state & returns boolean from `send()`
 */

import {
  resolveWsUrl,
  WS_MAX_RECONNECT_INTERVAL_MS,
  WS_PING_INTERVAL_MS,
  WS_RECONNECT_INTERVAL_MS,
} from '../lib/constants';
import { authService } from './auth.service';

export type WsConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
type MessageCallback = (data: Record<string, unknown>) => void;
type StateCallback = (state: WsConnectionState) => void;

class WebSocketService {
  private socket: WebSocket | null = null;
  private messageCallbacks: MessageCallback[] = [];
  private stateCallbacks: StateCallback[] = [];
  private state: WsConnectionState = 'disconnected';

  private currentReconnectInterval = WS_RECONNECT_INTERVAL_MS;
  private isIntentionalClose = false;
  private isConnecting = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private boundListenersAttached = false;

  private setState(next: WsConnectionState) {
    if (this.state === next) return;
    this.state = next;
    this.stateCallbacks.forEach((cb) => cb(next));
  }

  private attachBrowserListeners() {
    if (this.boundListenersAttached || typeof window === 'undefined') return;
    this.boundListenersAttached = true;

    window.addEventListener('online', () => {
      if (!this.isIntentionalClose && this.state !== 'connected') {
        this.currentReconnectInterval = WS_RECONNECT_INTERVAL_MS;
        this.connectWithTicket();
      }
    });

    window.addEventListener('offline', () => {
      if (!this.isIntentionalClose) {
        this.setState('reconnecting');
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.isIntentionalClose && !this.isConnected) {
        this.currentReconnectInterval = WS_RECONNECT_INTERVAL_MS;
        this.connectWithTicket();
      }
    });
  }

  async connectWithTicket(): Promise<void> {
    if (
      this.isConnecting ||
      this.socket?.readyState === WebSocket.OPEN ||
      this.socket?.readyState === WebSocket.CONNECTING
    ) {
      return;
    }

    this.attachBrowserListeners();
    this.isIntentionalClose = false;
    this.isConnecting = true;
    this.setState(this.state === 'disconnected' ? 'connecting' : 'reconnecting');

    let ticket: string;
    try {
      const res = await authService.issueWsTicket();
      ticket = res.ticket;
    } catch {
      this.isConnecting = false;
      if (!this.isIntentionalClose) {
        this.setState('reconnecting');
        this.scheduleReconnect();
      }
      return;
    }

    if (this.isIntentionalClose) {
      this.isConnecting = false;
      return;
    }

    const base = resolveWsUrl();
    const sep = base.includes('?') ? '&' : '?';
    const url = `${base}${sep}ticket=${encodeURIComponent(ticket)}`;

    try {
      this.socket = new WebSocket(url);
    } catch {
      this.isConnecting = false;
      this.setState('reconnecting');
      this.scheduleReconnect();
      return;
    }

    this.socket.onopen = () => {
      this.isConnecting = false;
      this.currentReconnectInterval = WS_RECONNECT_INTERVAL_MS;
      this.setState('connected');
      this.startPing();
    };

    this.socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as Record<string, unknown>;
        if (data.type === 'pong') return;
        this.messageCallbacks.forEach((cb) => cb(data));
      } catch (err) {
        console.error('[WS] Parse error', err);
      }
    };

    this.socket.onclose = (event) => {
      this.isConnecting = false;
      this.stopPing();
      this.socket = null;

      if (this.isIntentionalClose) {
        this.setState('disconnected');
        return;
      }

      // 4003 = account unverified -> stop reconnecting
      if (event.code === 4003) {
        this.setState('disconnected');
        return;
      }

      this.setState('reconnecting');
      this.scheduleReconnect();
    };

    this.socket.onerror = () => {
      // Let onclose drive reconnection cleanly
    };
  }

  /** Legacy compatibility wrapper (used by existing unit tests). */
  connect(_token?: string) {
    void this.connectWithTicket();
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }
    if (this.isIntentionalClose) return;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.isIntentionalClose) {
        void this.connectWithTicket();
      }
    }, this.currentReconnectInterval);

    this.currentReconnectInterval = Math.min(
      Math.round(this.currentReconnectInterval * 1.6),
      WS_MAX_RECONNECT_INTERVAL_MS,
    );
  }

  private startPing() {
    this.stopPing();
    this.pingInterval = setInterval(() => {
      if (this.socket?.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify({ type: 'ping' }));
      }
    }, WS_PING_INTERVAL_MS);
  }

  private stopPing() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  /** Send a JSON payload. Returns true if sent over an open socket, false otherwise. */
  send(payload: Record<string, unknown>): boolean {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  disconnect() {
    this.isIntentionalClose = true;
    this.isConnecting = false;
    this.stopPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      this.socket.close(1000, 'Client disconnect');
      this.socket = null;
    }
    this.setState('disconnected');
  }

  onMessage(callback: MessageCallback): () => void {
    this.messageCallbacks.push(callback);
    return () => {
      this.messageCallbacks = this.messageCallbacks.filter((cb) => cb !== callback);
    };
  }

  onStateChange(callback: StateCallback): () => void {
    this.stateCallbacks.push(callback);
    callback(this.state);
    return () => {
      this.stateCallbacks = this.stateCallbacks.filter((cb) => cb !== callback);
    };
  }

  get connectionState(): WsConnectionState {
    return this.state;
  }

  get isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }
}

export const wsService = new WebSocketService();
