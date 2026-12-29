/*
 * Copyright (c) 2026 Blurz
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface User {
  id: string;
  username: string;
  email: string;
  phone: string;
  first_name: string;
  last_name: string;
  is_verified: boolean;
  profile_url: string | null;
  bio: string | null;
  last_seen_at?: string | null;
  show_last_seen?: boolean;
  show_read_receipts?: boolean;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface ContactUser {
  id: string;
  username: string;
  first_name: string;
  last_name: string;
  phone?: string | null;
  profile_url: string | null;
  bio?: string | null;
  last_seen_at?: string | null;
  is_online?: boolean;
  created_at?: string | null;
}

export interface UpdateUserInput {
  username?: string;
  first_name?: string;
  last_name?: string;
  bio?: string;
  show_last_seen?: boolean;
  show_read_receipts?: boolean;
}
