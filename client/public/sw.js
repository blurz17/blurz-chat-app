/*
 * Blurz Chat Service Worker (PWA Shell + Background Web Push)
 */
const CACHE_NAME = 'blurz-shell-v2';
const PRECACHE_ASSETS = [
  '/blurz-logo.png',
  '/android-chrome-192x192.png',
  '/apple-touch-icon.png',
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)).catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Never cache or intercept API, WebSocket, or cross-origin requests
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/')
  ) {
    return;
  }

  // Static icon / font cache-first
  if (PRECACHE_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request)),
    );
  }
});

// ── Background Web Push Notifications ───────────────────────────────
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Blurz',
    body: 'You have a new message',
    icon: '/android-chrome-192x192.png',
    url: '/chat',
    type: 'message',
    chat_id: '',
    message_id: '',
  };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text();
    }
  }

  const tag =
    payload.type === 'call'
      ? `blurz-call-${payload.call_id || Date.now()}`
      : `blurz-chat-${payload.chat_id || 'general'}`;

  event.waitUntil(
    self.registration.showNotification(payload.title || 'Blurz', {
      body: payload.body || 'New notification',
      icon: payload.icon || '/android-chrome-192x192.png',
      badge: '/android-chrome-192x192.png',
      tag,
      renotify: true,
      requireInteraction: payload.type === 'call',
      data: { url: payload.url || '/chat' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/chat';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl).catch(() => {});
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});
