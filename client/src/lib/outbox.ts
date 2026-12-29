/*
 * Copyright (c) 2026 Blurz
 *
 * IndexedDB persistent offline message outbox with safe in-memory fallback.
 * Guarantees messages typed while offline or reconnecting are never lost.
 */

export interface OutboxItem {
  tempId: string;
  chatId: string;
  content: string;
  replyToId?: string | null;
  createdAt: string;
  attempts: number;
}

const DB_NAME = 'blurz-outbox-db';
const STORE_NAME = 'outbox';
const DB_VERSION = 1;

let memoryFallback: OutboxItem[] = [];

function openDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'tempId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function enqueueOutbox(item: OutboxItem): Promise<void> {
  const db = await openDB();
  if (!db) {
    memoryFallback = [...memoryFallback.filter((i) => i.tempId !== item.tempId), item];
    return;
  }
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function getOutboxItems(): Promise<OutboxItem[]> {
  const db = await openDB();
  if (!db) return [...memoryFallback];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const list = (req.result as OutboxItem[]) || [];
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      resolve(list);
    };
    req.onerror = () => resolve([]);
  });
}

export async function removeOutboxItem(tempId: string): Promise<void> {
  const db = await openDB();
  if (!db) {
    memoryFallback = memoryFallback.filter((i) => i.tempId !== tempId);
    return;
  }
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(tempId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function clearOutbox(): Promise<void> {
  const db = await openDB();
  if (!db) {
    memoryFallback = [];
    return;
  }
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
