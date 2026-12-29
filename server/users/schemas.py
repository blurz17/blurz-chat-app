# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class other_users(BaseModel):
    id: uuid.UUID
    username: str
    first_name: str
    last_name: str
    phone: Optional[str] = None
    profile_url: Optional[str] = None
    bio: Optional[str] = None
    last_seen_at: Optional[datetime] = None
    is_online: bool = False
    created_at: Optional[datetime] = None


class Update_User(BaseModel):
    username: Optional[str] = Field(min_length=3, max_length=20, pattern=r"^[a-zA-Z0-9_]+$", default=None)
    first_name: Optional[str] = Field(min_length=1, max_length=50, default=None)
    last_name: Optional[str] = Field(min_length=1, max_length=50, default=None)
    bio: Optional[str] = Field(max_length=150, default=None)
    show_last_seen: Optional[bool] = None
    show_read_receipts: Optional[bool] = None
