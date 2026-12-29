# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import uuid
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field
from messages.schemas import MessageOut, MessageType


class Participant(BaseModel):
    user_id: uuid.UUID
    username: str = ""
    first_name: str
    last_name: str
    profile_url: Optional[str] = None
    phone: str = ""
    bio: Optional[str] = None
    role: str = "member"
    is_online: bool = False
    last_seen_at: Optional[datetime] = None


class LastMessagePreview(BaseModel):
    id: Optional[uuid.UUID] = None
    content: Optional[str] = None
    msg_type: str = "text"
    sender_id: uuid.UUID
    sender_name: Optional[str] = None
    sent_at: datetime
    status: str = "sent"
    deleted_for_everyone: bool = False


class ChatList(BaseModel):
    id: uuid.UUID
    is_group: bool = False
    name: Optional[str] = None
    description: Optional[str] = None
    avatar_url: Optional[str] = None
    created_by: Optional[uuid.UUID] = None
    created_at: datetime

    # For 1-to-1 chats, `participants` holds the other user for backwards compatibility.
    # For both 1-to-1 and group chats, `members` lists all participants.
    participants: Optional[Participant] = None
    members: List[Participant] = []

    last_message: Optional[LastMessagePreview] = None
    unread_count: int = 0

    # Per-user preferences
    is_pinned: bool = False
    pinned_at: Optional[datetime] = None
    is_muted: bool = False
    muted_until: Optional[datetime] = None
    is_archived: bool = False
    my_role: str = "member"


class DirectChatRequest(BaseModel):
    recipient_id: uuid.UUID


class StartChatRequest(BaseModel):
    recipient_id: uuid.UUID
    message: str


class StartChatResponse(BaseModel):
    chat_id: uuid.UUID
    is_new: bool
    message: MessageOut


class CreateGroupRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: Optional[str] = Field(default=None, max_length=300)
    avatar_url: Optional[str] = None
    member_ids: List[uuid.UUID] = Field(min_length=1, max_length=200)


class UpdateGroupRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    description: Optional[str] = Field(default=None, max_length=300)
    avatar_url: Optional[str] = None


class AddMembersRequest(BaseModel):
    member_ids: List[uuid.UUID] = Field(min_length=1, max_length=100)


class UpdateMemberRoleRequest(BaseModel):
    role: str = Field(pattern="^(admin|member)$")


class UpdateChatPreferencesRequest(BaseModel):
    is_pinned: Optional[bool] = None
    is_muted: Optional[bool] = None
    muted_until: Optional[datetime] = None
    is_archived: Optional[bool] = None
