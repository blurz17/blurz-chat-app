/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { z } from 'zod';
import type { User } from './user.types';

export const SignupSchema = z.object({
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(20, 'Username must be at most 20 characters')
    .regex(/^[a-zA-Z0-9_]+$/, 'Only letters, numbers, and underscores allowed'),
  email: z.string().email('Please enter a valid email address'),
  phone: z
    .string()
    .regex(/^\+?[1-9]\d{1,14}$/, 'Enter a valid international number (e.g. +1234567890)'),
  first_name: z
    .string()
    .min(1, 'First name is required')
    .max(50, 'First name is too long')
    .regex(/^[a-zA-Z\s\-']+$/, 'Letters, spaces, hyphens and apostrophes only'),
  last_name: z
    .string()
    .min(1, 'Last name is required')
    .max(50, 'Last name is too long')
    .regex(/^[a-zA-Z\s\-']+$/, 'Letters, spaces, hyphens and apostrophes only'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters'),
});

export interface LoginInput {
  email?: string;
  identifier?: string;
  password: string;
}

export interface SignupInput {
  username: string;
  email: string;
  phone: string;
  first_name: string;
  last_name: string;
  password: string;
}

export interface LoginResponse {
  message: string;
  access_token: string;
  refresh_token?: string;
  session_id?: string;
  email: string;
  phone: string;
  username: string;
  user_id: string;
  user?: User;
}

export interface RefreshResponse {
  access_token: string;
  session_id?: string;
  user_id?: string;
  user?: User;
}

export interface ActiveSession {
  id: string;
  device_name: string;
  ip_address: string | null;
  created_at: string;
  last_used_at: string;
  expires_at: string;
  is_current: boolean;
}
