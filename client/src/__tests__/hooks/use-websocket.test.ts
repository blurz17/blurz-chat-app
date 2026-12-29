/*
 * Copyright (c) 2026 Blurz
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../services/auth.service', () => ({
  authService: {
    issueWsTicket: vi.fn(async () => ({ ticket: 'mock-one-time-ticket', expires_in: 30 })),
  },
}));

class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static lastInstance: MockWebSocket | null = null;

  readyState = MockWebSocket.CONNECTING;
  onopen: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  url: string;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.lastInstance = this;
    setTimeout(() => {
      this.readyState = MockWebSocket.OPEN;
      this.onopen?.(new Event('open'));
    }, 0);
  }

  send = vi.fn();
  close = vi.fn(() => {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.(new CloseEvent('close', { code: 1000 }));
  });
}

describe('WebSocketService (ticket auth + state tracking)', () => {
  let wsService: typeof import('../../services/ws.service').wsService;
  let originalWebSocket: typeof WebSocket;

  beforeEach(async () => {
    originalWebSocket = globalThis.WebSocket;
    (globalThis as unknown as { WebSocket: typeof MockWebSocket }).WebSocket = MockWebSocket;
    MockWebSocket.lastInstance = null;

    vi.resetModules();
    const module = await import('../../services/ws.service');
    wsService = module.wsService;
  });

  afterEach(() => {
    wsService.disconnect();
    globalThis.WebSocket = originalWebSocket;
    vi.restoreAllMocks();
  });

  it('connects using a one-time WS ticket (no JWT in URL)', async () => {
    await wsService.connectWithTicket();
    await vi.waitFor(() => expect(wsService.isConnected).toBe(true));
    expect(MockWebSocket.lastInstance?.url).toContain('ticket=mock-one-time-ticket');
    expect(MockWebSocket.lastInstance?.url).not.toContain('token=');
  });

  it('send() returns false when disconnected and true when open', async () => {
    expect(wsService.send({ type: 'message', content: 'offline' })).toBe(false);

    await wsService.connectWithTicket();
    await vi.waitFor(() => expect(wsService.isConnected).toBe(true));

    expect(wsService.send({ type: 'message', content: 'online' })).toBe(true);
    expect(MockWebSocket.lastInstance?.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'message', content: 'online' }),
    );
  });

  it('delivers incoming messages to subscribers and ignores unsubscribed callbacks', async () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    const unsub1 = wsService.onMessage(cb1);
    wsService.onMessage(cb2);
    unsub1();

    await wsService.connectWithTicket();
    await vi.waitFor(() => expect(wsService.isConnected).toBe(true));

    MockWebSocket.lastInstance?.onmessage?.(
      new MessageEvent('message', { data: JSON.stringify({ type: 'message', content: 'hi' }) }),
    );
    expect(cb1).not.toHaveBeenCalled();
    expect(cb2).toHaveBeenCalledWith({ type: 'message', content: 'hi' });
  });

  it('tracks connection state cleanly across connect and disconnect', async () => {
    const states: string[] = [];
    wsService.onStateChange((s) => states.push(s));

    await wsService.connectWithTicket();
    await vi.waitFor(() => expect(wsService.connectionState).toBe('connected'));

    wsService.disconnect();
    expect(wsService.connectionState).toBe('disconnected');
    expect(states).toContain('connected');
    expect(states[states.length - 1]).toBe('disconnected');
  });
});
