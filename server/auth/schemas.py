# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class User(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    username: str = Field(max_length=20)
    email: EmailStr
    phone: str
    first_name: str
    last_name: str
    is_verified: bool
    profile_url: Optional[str] = None
    bio: Optional[str] = None
    last_seen_at: Optional[datetime] = None
    show_last_seen: bool = True
    show_read_receipts: bool = True
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class UserInfo(User):
    pass


class Create_User(BaseModel):
    username: str = Field(min_length=3, max_length=20, pattern=r"^[a-zA-Z0-9_]+$")
    email: EmailStr
    phone: str = Field(pattern=r"^\+?[1-9]\d{1,14}$")
    first_name: str = Field(min_length=1, max_length=50, pattern=r"^[a-zA-Z\s\-']+$")
    last_name: str = Field(min_length=1, max_length=50, pattern=r"^[a-zA-Z\s\-']+$")
    password: str = Field(min_length=8, max_length=72)


class User_Activation(BaseModel):
    is_verified: bool


class Login_User(BaseModel):
    # Accepts email, username, or phone via `email` (backwards-compatible) or `identifier`
    email: Optional[str] = Field(default=None, max_length=255)
    identifier: Optional[str] = Field(default=None, max_length=255)
    password: Optional[str] = Field(default=None, min_length=6, max_length=72)
    phone: Optional[str] = Field(default=None, max_length=32)


class SessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    device_name: str
    ip_address: Optional[str] = None
    created_at: datetime
    last_used_at: datetime
    expires_at: datetime
    is_current: bool = False


class Password_Reset(BaseModel):
    email: str


class Password_reset_Confirm(BaseModel):
    new_password: str = Field(min_length=8, max_length=72)
    confirm_password: str = Field(min_length=8, max_length=72)


class ChangePassword(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=72)
