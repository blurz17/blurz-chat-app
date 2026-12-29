/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import axios, { type InternalAxiosRequestConfig } from 'axios';
import { API_URL, API_TIMEOUT_MS } from './constants';
import { useAuthStore } from '../store/auth.store';
import type { RefreshResponse } from '../types/auth.types';

const api = axios.create({
  baseURL: API_URL,
  withCredentials: true, // Send HttpOnly refresh cookie automatically on same-origin requests
  headers: {
    'Content-Type': 'application/json',
    'X-Blurz-Client': 'web',
  },
  timeout: API_TIMEOUT_MS,
});

// ── Single-flight refresh lock ───────────────────────────────────────
// Ensures concurrent 401 responses trigger only ONE /auth/refresh request,
// while every other failed request awaits that promise and replays cleanly.
let refreshPromise: Promise<string | null> | null = null;

export async function refreshAccessTokenOnce(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await axios.post<RefreshResponse>(
        `${API_URL}/auth/refresh`,
        {},
        {
          withCredentials: true,
          headers: {
            'Content-Type': 'application/json',
            'X-Blurz-Client': 'web',
          },
          timeout: API_TIMEOUT_MS,
        },
      );
      const data = res.data;
      if (data?.access_token) {
        const uid = data.user_id || data.user?.id || useAuthStore.getState().userId || '';
        useAuthStore.getState().setAuth(
          data.access_token,
          uid,
          data.user ?? null,
          data.session_id ?? null,
        );
        return data.access_token;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// ── Request Interceptor: Attach in-memory JWT ────────────────────────
api.interceptors.request.use(
  (config) => {
    const token = useAuthStore.getState().token;
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

const NO_REFRESH_PATHS = ['/auth/login', '/auth/signup', '/auth/refresh', '/auth/refresh_token', '/auth/logout'];

// ── Response Interceptor: Transparent single-flight refresh on 401 ───
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error.response?.status;
    const originalRequest = error.config as RetryableConfig | undefined;
    const reqUrl = originalRequest?.url || '';

    const isAuthEndpoint = NO_REFRESH_PATHS.some((p) => reqUrl.includes(p));

    if (status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true;
      const newToken = await refreshAccessTokenOnce();
      if (newToken) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      }

      // Refresh failed — session truly expired
      useAuthStore.getState().logout();
      window.dispatchEvent(new Event('auth-error'));
    }

    return Promise.reject(error);
  },
);

/**
 * Extract a user-friendly error message from an Axios error.
 */
export function extractErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    const detail = data?.detail;

    if (typeof detail === 'object' && detail?.message) return detail.message;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0];
      const field = first?.loc?.slice(-1)?.[0] || 'field';
      return `${field}: ${first?.msg || 'Invalid value'}`;
    }
    if (data?.message) return data.message;
    if (error.message) return error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong';
}

/**
 * Extract field-specific validation errors from an Axios 422 response.
 */
export function extractFieldErrors(error: unknown): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === 'object' && Array.isArray(detail?.errors)) {
      for (const err of detail.errors) {
        if (err.field && err.message) {
          fieldErrors[err.field] = err.message;
        }
      }
    }
  }
  return fieldErrors;
}

export default api;
