# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import enum
import uuid
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


class MessageType(str, enum.Enum):
    text = "text"
    image = "image"
    video = "video"
    audio = "audio"
    document = "document"
    file = "file"
    system = "system"
    call = "call"


class MessageStatus(str, enum.Enum):
    sent = "sent"
    delivered = "delivered"
    read = "read"


class ReplyPreview(BaseModel):
    id: uuid.UUID
    sender_id: uuid.UUID
    sender_name: str
    content: Optional[str] = None
    msg_type: str = "text"
    file_name: Optional[str] = None
    thumbnail_url: Optional[str] = None
    deleted_for_everyone: bool = False


class ReactionGroup(BaseModel):
    emoji: str
    count: int
    user_ids: List[str]
    me: bool = False


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True, use_enum_values=True)

    id: uuid.UUID
    chat_id: uuid.UUID
    sender_id: uuid.UUID
    sender_name: Optional[str] = None
    sender_avatar: Optional[str] = None
    content: Optional[str] = None
    msg_type: str = "text"
    status: str = "sent"
    sent_at: datetime

    is_edited: bool = False
    edited_at: Optional[datetime] = None
    deleted_for_everyone: bool = False
    deleted_at: Optional[datetime] = None

    reply_to_id: Optional[uuid.UUID] = None
    reply_to: Optional[ReplyPreview] = None
    forwarded_from_id: Optional[uuid.UUID] = None
    client_temp_id: Optional[str] = None

    file_key: Optional[str] = None
    file_name: Optional[str] = None
    file_url: Optional[str] = None
    file_size: Optional[int] = None
    file_mime: Optional[str] = None
    thumbnail_url: Optional[str] = None
    audio_duration_ms: Optional[int] = None
    waveform: Optional[List[float]] = None

    reactions: List[ReactionGroup] = []
    is_starred: bool = False


class PaginatedMessagesResponse(BaseModel):
    items: List[MessageOut]
    next_cursor: Optional[str] = None
    has_more: bool = False


class SendMessageBody(BaseModel):
    content: str = Field(min_length=1, max_length=10_000)
    reply_to_id: Optional[uuid.UUID] = None
    client_temp_id: Optional[str] = Field(default=None, max_length=64)


class EditMessageBody(BaseModel):
    content: str = Field(min_length=1, max_length=10_000)


class ToggleReactionBody(BaseModel):
    emoji: str = Field(min_length=1, max_length=32)


class ForwardMessagesBody(BaseModel):
    message_ids: List[uuid.UUID] = Field(min_length=1, max_length=20)
    target_chat_ids: List[uuid.UUID] = Field(min_length=1, max_length=20)


class MarkReadBody(BaseModel):
    up_to_message_id: Optional[uuid.UUID] = None


class MessageReceiptUser(BaseModel):
    user_id: uuid.UUID
    first_name: str
    last_name: str
    profile_url: Optional[str] = None
    read_at: Optional[datetime] = None
    delivered_at: Optional[datetime] = None


class MessageInfoResponse(BaseModel):
    message_id: uuid.UUID
    read_by: List[MessageReceiptUser] = []
    delivered_to: List[MessageReceiptUser] = []
