/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import toast from 'react-hot-toast';
import { authService } from '../services/auth.service';
import { useAuthStore } from '../store/auth.store';
import { queryClient } from '../lib/queryClient';
import { extractErrorMessage } from '../lib/axios';
import type { ActiveSession, LoginInput, SignupInput } from '../types/auth.types';

export const SESSIONS_KEY = ['auth', 'sessions'] as const;

export function useLogin() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);

  return useMutation({
    mutationFn: (data: LoginInput) => authService.login(data),
    onSuccess: (res) => {
      setAuth(res.access_token, res.user_id, res.user ?? null, res.session_id ?? null);
      toast.success('Welcome back!');
      navigate('/chat', { replace: true });
    },
    onError: (error) => {
      toast.error(extractErrorMessage(error));
    },
  });
}

export function useSignup() {
  const navigate = useNavigate();

  return useMutation({
    mutationFn: (data: SignupInput) => authService.signup(data),
    onSuccess: () => {
      toast.success('Account created! Check your email to verify.');
      navigate('/login');
    },
    onError: (error) => {
      toast.error(extractErrorMessage(error));
    },
  });
}

export function useLogout() {
  const navigate = useNavigate();
  const logout = useAuthStore((s) => s.logout);

  return useMutation({
    mutationFn: () => authService.logout(),
    onSettled: () => {
      logout();
      queryClient.clear();
      navigate('/login', { replace: true });
    },
  });
}

export function useSessions() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery<ActiveSession[]>({
    queryKey: SESSIONS_KEY,
    queryFn: authService.getSessions,
    enabled: isAuthenticated,
  });
}

export function useRevokeSession() {
  return useMutation({
    mutationFn: (sessionId: string) => authService.revokeSession(sessionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });
      toast.success('Device signed out');
    },
    onError: (err) => toast.error(extractErrorMessage(err)),
  });
}

export function useRevokeOtherSessions() {
  return useMutation({
    mutationFn: () => authService.revokeOtherSessions(),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });
      toast.success(res.message || 'Signed out other devices');
    },
    onError: (err) => toast.error(extractErrorMessage(err)),
  });
}
