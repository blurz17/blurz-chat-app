/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { create } from 'zustand';
import type { User } from '../types/user.types';

export type AuthStatus = 'booting' | 'authenticated' | 'guest';

interface AuthState {
  token: string | null;
  userId: string | null;
  sessionId: string | null;
  user: User | null;
  isAuthenticated: boolean;
  authStatus: AuthStatus;

  setAuth: (token: string, userId: string, user?: User | null, sessionId?: string | null) => void;
  setAccessToken: (token: string) => void;
  setUser: (user: User) => void;
  setBootFinished: (authenticated: boolean) => void;
  logout: () => void;
}

/**
 * In-memory authentication store.
 * Refresh tokens are stored exclusively in HttpOnly cookies set by the server,
 * so the browser stays signed in across restarts without exposing tokens to JS/localStorage.
 */
export const useAuthStore = create<AuthState>()((set) => ({
  token: null,
  userId: null,
  sessionId: null,
  user: null,
  isAuthenticated: false,
  authStatus: 'booting',

  setAuth: (token, userId, user = null, sessionId = null) =>
    set((prev) => ({
      token,
      userId,
      sessionId: sessionId ?? prev.sessionId,
      user: user ?? prev.user,
      isAuthenticated: true,
      authStatus: 'authenticated',
    })),

  setAccessToken: (token) => set({ token }),

  setUser: (user) => set({ user, userId: user.id }),

  setBootFinished: (authenticated) =>
    set((prev) => ({
      authStatus: authenticated ? 'authenticated' : 'guest',
      isAuthenticated: authenticated ? true : prev.isAuthenticated && authenticated,
    })),

  logout: () => {
    // Clean up any legacy storage keys from v1
    try {
      sessionStorage.removeItem('access_token');
      sessionStorage.removeItem('user_id');
      localStorage.removeItem('blurz-auth');
    } catch {
      // ignore storage errors in restricted contexts
    }
    set({
      token: null,
      userId: null,
      sessionId: null,
      user: null,
      isAuthenticated: false,
      authStatus: 'guest',
    });
  },
}));
