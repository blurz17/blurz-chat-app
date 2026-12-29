/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import api from '../lib/axios';
import type {
  ActiveSession,
  LoginInput,
  LoginResponse,
  RefreshResponse,
  SignupInput,
} from '../types/auth.types';
import type { User } from '../types/user.types';

export const authService = {
  login: async (data: LoginInput): Promise<LoginResponse> => {
    const response = await api.post('/auth/login', {
      identifier: data.identifier || data.email,
      email: data.email || data.identifier,
      password: data.password,
    });
    return response.data;
  },

  signup: async (data: SignupInput): Promise<User> => {
    const response = await api.post('/auth/signup', data);
    return response.data;
  },

  logout: async (): Promise<void> => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Logout always succeeds client-side
    }
  },

  getMe: async (): Promise<User> => {
    const response = await api.get('/users/me');
    return response.data;
  },

  refresh: async (): Promise<RefreshResponse> => {
    const response = await api.post('/auth/refresh');
    return response.data;
  },

  issueWsTicket: async (): Promise<{ ticket: string; expires_in: number }> => {
    const response = await api.post('/auth/ws-ticket');
    return response.data;
  },

  getSessions: async (): Promise<ActiveSession[]> => {
    const response = await api.get('/auth/sessions');
    return response.data;
  },

  revokeSession: async (sessionId: string): Promise<{ message: string }> => {
    const response = await api.delete(`/auth/sessions/${sessionId}`);
    return response.data;
  },

  revokeOtherSessions: async (): Promise<{ message: string; revoked_count: number }> => {
    const response = await api.delete('/auth/sessions');
    return response.data;
  },

  changePassword: async (currentPassword: string, newPassword: string) => {
    const response = await api.post('/auth/change_password', {
      current_password: currentPassword,
      new_password: newPassword,
    });
    return response.data;
  },

  resendVerification: async (email: string): Promise<{ message: string }> => {
    const response = await api.post('/auth/resend_verify_link', { email });
    return response.data;
  },

  requestPasswordReset: async (email: string): Promise<{ message: string }> => {
    const response = await api.post('/auth/password_reset', { email });
    return response.data;
  },

  confirmPasswordReset: async (
    token: string,
    newPassword: string,
    confirmPassword: string,
  ): Promise<{ message: string }> => {
    const response = await api.post(`/auth/confirm_password/${token}`, {
      new_password: newPassword,
      confirm_password: confirmPassword,
    });
    return response.data;
  },

  deleteAccount: async (): Promise<{ message: string }> => {
    const response = await api.delete('/users/me');
    return response.data;
  },
};
