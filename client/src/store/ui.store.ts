/*
 * Copyright (c) 2026 Blurz
 *
 * Central UI state: theme, accent palette, wallpaper, sound, active chat,
 * filters, drawers, reply/edit/forward states, real presence, and typing.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Message } from '../types/message.types';
import type { WsConnectionState } from '../services/ws.service';

export type ThemeMode = 'dark' | 'light';
export type AccentPalette = 'violet' | 'sky' | 'emerald' | 'rose' | 'amber';
export type ChatFilter = 'all' | 'unread' | 'groups' | 'archived';
export type RightDrawerTab = null | 'info' | 'search' | 'starred';

export interface TypingInfo {
  userId: string;
  userName?: string;
}

export interface PresenceInfo {
  isOnline: boolean;
  lastSeenAt: string | null;
}

const _typingTimers: Record<string, ReturnType<typeof setTimeout>> = {};

interface UIState {
  // Persisted appearance preferences
  theme: ThemeMode;
  accent: AccentPalette;
  showWallpaper: boolean;
  soundEnabled: boolean;

  // Navigation & panels
  activeChatId: string | null;
  chatFilter: ChatFilter;
  rightDrawer: RightDrawerTab;
  contactsPanelOpen: boolean;
  newGroupModalOpen: boolean;
  mobileSidebarOpen: boolean;

  // Message composer & overlay states
  replyingTo: Record<string, Message | null>;
  editingMessage: Message | null;
  forwardingMessage: Message | null;
  highlightedMessageId: string | null;
  lightbox: { items: Message[]; index: number } | null;

  // Live ephemeral realtime states
  connectionState: WsConnectionState;
  typingUsers: Record<string, TypingInfo>;
  presenceMap: Record<string, PresenceInfo>;

  // Actions
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setAccent: (accent: AccentPalette) => void;
  setShowWallpaper: (v: boolean) => void;
  setSoundEnabled: (v: boolean) => void;

  setActiveChat: (chatId: string | null) => void;
  setChatFilter: (filter: ChatFilter) => void;
  setRightDrawer: (tab: RightDrawerTab) => void;
  toggleRightDrawer: (tab: Exclude<RightDrawerTab, null>) => void;

  openContactsPanel: () => void;
  closeContactsPanel: () => void;
  setNewGroupModalOpen: (open: boolean) => void;
  toggleMobileSidebar: () => void;

  setReplyingTo: (chatId: string, msg: Message | null) => void;
  setEditingMessage: (msg: Message | null) => void;
  setForwardingMessage: (msg: Message | null) => void;
  flashHighlightMessage: (messageId: string) => void;
  openLightbox: (items: Message[], index: number) => void;
  closeLightbox: () => void;

  setConnectionState: (state: WsConnectionState) => void;
  setTyping: (chatId: string, userId: string, userName?: string) => void;
  clearTyping: (chatId: string) => void;
  setPresence: (userId: string, isOnline: boolean, lastSeenAt?: string | null) => void;
  setOnlineSnapshot: (onlineUserIds: string[]) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      theme: 'dark',
      accent: 'violet',
      showWallpaper: true,
      soundEnabled: true,

      activeChatId: null,
      chatFilter: 'all',
      rightDrawer: null,
      contactsPanelOpen: false,
      newGroupModalOpen: false,
      mobileSidebarOpen: true,

      replyingTo: {},
      editingMessage: null,
      forwardingMessage: null,
      highlightedMessageId: null,
      lightbox: null,

      connectionState: 'disconnected',
      typingUsers: {},
      presenceMap: {},

      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
      setAccent: (accent) => set({ accent }),
      setShowWallpaper: (showWallpaper) => set({ showWallpaper }),
      setSoundEnabled: (soundEnabled) => set({ soundEnabled }),

      setActiveChat: (chatId) =>
        set({
          activeChatId: chatId,
          contactsPanelOpen: false,
          editingMessage: null,
          rightDrawer: null,
        }),
      setChatFilter: (chatFilter) => set({ chatFilter }),
      setRightDrawer: (rightDrawer) => set({ rightDrawer }),
      toggleRightDrawer: (tab) =>
        set((s) => ({ rightDrawer: s.rightDrawer === tab ? null : tab })),

      openContactsPanel: () => set({ contactsPanelOpen: true }),
      closeContactsPanel: () => set({ contactsPanelOpen: false }),
      setNewGroupModalOpen: (newGroupModalOpen) => set({ newGroupModalOpen }),
      toggleMobileSidebar: () => set((s) => ({ mobileSidebarOpen: !s.mobileSidebarOpen })),

      setReplyingTo: (chatId, msg) =>
        set((s) => ({ replyingTo: { ...s.replyingTo, [chatId]: msg } })),
      setEditingMessage: (editingMessage) => set({ editingMessage }),
      setForwardingMessage: (forwardingMessage) => set({ forwardingMessage }),
      flashHighlightMessage: (messageId) => {
        set({ highlightedMessageId: messageId });
        setTimeout(() => {
          set((s) => (s.highlightedMessageId === messageId ? { highlightedMessageId: null } : s));
        }, 2000);
      },
      openLightbox: (items, index) => set({ lightbox: { items, index } }),
      closeLightbox: () => set({ lightbox: null }),

      setConnectionState: (connectionState) => set({ connectionState }),

      setTyping: (chatId, userId, userName) => {
        if (_typingTimers[chatId]) clearTimeout(_typingTimers[chatId]);
        _typingTimers[chatId] = setTimeout(() => {
          set((s) => {
            const next = { ...s.typingUsers };
            delete next[chatId];
            return { typingUsers: next };
          });
          delete _typingTimers[chatId];
        }, 3500);

        set((s) => ({
          typingUsers: { ...s.typingUsers, [chatId]: { userId, userName } },
        }));
      },

      clearTyping: (chatId) => {
        if (_typingTimers[chatId]) {
          clearTimeout(_typingTimers[chatId]);
          delete _typingTimers[chatId];
        }
        set((s) => {
          const next = { ...s.typingUsers };
          delete next[chatId];
          return { typingUsers: next };
        });
      },

      setPresence: (userId, isOnline, lastSeenAt = null) =>
        set((s) => ({
          presenceMap: {
            ...s.presenceMap,
            [userId]: {
              isOnline,
              lastSeenAt: isOnline ? null : lastSeenAt ?? s.presenceMap[userId]?.lastSeenAt ?? new Date().toISOString(),
            },
          },
        })),

      setOnlineSnapshot: (onlineUserIds) =>
        set((s) => {
          const next = { ...s.presenceMap };
          for (const uid of onlineUserIds) {
            next[uid] = { isOnline: true, lastSeenAt: null };
          }
          return { presenceMap: next };
        }),
    }),
    {
      name: 'blurz-ui',
      partialize: (state) => ({
        theme: state.theme,
        accent: state.accent,
        showWallpaper: state.showWallpaper,
        soundEnabled: state.soundEnabled,
      }),
    },
  ),
);
