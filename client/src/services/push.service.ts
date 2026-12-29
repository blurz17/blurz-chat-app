/*
 * Copyright (c) 2026 Blurz
 *
 * Web Push (VAPID) subscription management helper.
 */

import api from '../lib/axios';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export const pushService = {
  getVapidConfig: async (): Promise<{ enabled: boolean; public_key: string | null }> => {
    const res = await api.get('/push/vapid-key');
    return res.data;
  },

  subscribeBrowser: async (): Promise<boolean> => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      return false;
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return false;

    const cfg = await pushService.getVapidConfig();
    if (!cfg.enabled || !cfg.public_key) {
      // Browser notifications still work when tab is open even without VAPID push
      return true;
    }

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(cfg.public_key),
      });
    }

    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;

    await api.post('/push/subscribe', {
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
    });
    return true;
  },

  unsubscribeBrowser: async (): Promise<void> => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      try {
        await api.delete('/push/unsubscribe', {
          data: { endpoint: subscription.endpoint },
        });
      } catch {
        // ignore
      }
      await subscription.unsubscribe();
    }
  },
};
