# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import enum
import uuid
from datetime import datetime, timezone
from typing import Any, List, Optional

import sqlalchemy as sa
from sqlalchemy import Column, DateTime, ForeignKey, JSON, func
from sqlmodel import Field, Relationship, SQLModel


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


# ── Enums ────────────────────────────────────────────────────────────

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


class ParticipantRole(str, enum.Enum):
    owner = "owner"
    admin = "admin"
    member = "member"


class CallType(str, enum.Enum):
    audio = "audio"
    video = "video"


class CallStatus(str, enum.Enum):
    ringing = "ringing"
    answered = "answered"
    missed = "missed"
    rejected = "rejected"
    ended = "ended"


# ── Link / Membership Table ──────────────────────────────────────────

class ChatParticipants(SQLModel, table=True):
    __tablename__ = "chat_participants"

    chat_id: uuid.UUID = Field(
        foreign_key="chat.id", primary_key=True, ondelete="CASCADE"
    )
    user_id: uuid.UUID = Field(
        foreign_key="user.id", primary_key=True, ondelete="CASCADE"
    )
    role: str = Field(default=ParticipantRole.member.value, max_length=16)
    joined_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), server_default=func.now(), nullable=False),
    )
    is_pinned: bool = Field(default=False)
    pinned_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    is_muted: bool = Field(default=False)
    muted_until: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    is_archived: bool = Field(default=False)
    cleared_before: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    last_read_message_id: Optional[uuid.UUID] = Field(default=None)
    last_read_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    last_delivered_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


# ── Core Models ──────────────────────────────────────────────────────

class User(SQLModel, table=True):
    __tablename__ = "user"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    username: str = Field(unique=True, index=True)
    email: str = Field(unique=True, index=True)
    phone: str = Field(unique=True)
    first_name: str = Field(default="new_user")
    last_name: str = Field(default="new_user")
    profile_url: Optional[str] = Field(default=None)
    bio: Optional[str] = Field(default="Hey there! I am using Blurz.", max_length=150)
    password_hash: str = Field(exclude=True)
    is_verified: bool = Field(default=False)

    # Presence & privacy preferences
    last_seen_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    show_last_seen: bool = Field(default=True)
    show_read_receipts: bool = Field(default=True)

    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), server_default=func.now(), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(
            DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
        ),
    )

    # Relationships
    messages_sent: List["Message"] = Relationship(back_populates="sender")
    chats: List["Chat"] = Relationship(
        back_populates="participants", link_model=ChatParticipants
    )

    def __repr__(self):
        return f"User(username={self.username})"


class Chat(SQLModel, table=True):
    __tablename__ = "chat"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)

    # Group metadata (null / false for 1-to-1 direct chats)
    is_group: bool = Field(default=False)
    name: Optional[str] = Field(default=None, max_length=100)
    description: Optional[str] = Field(default=None, max_length=300)
    avatar_url: Optional[str] = Field(default=None)
    created_by: Optional[uuid.UUID] = Field(
        default=None,
        sa_column=Column(ForeignKey("user.id", ondelete="SET NULL"), nullable=True),
    )

    # Denormalized latest-message pointers for O(1) chat list sorting
    last_message_id: Optional[uuid.UUID] = Field(default=None, index=True)
    last_message_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True, index=True)
    )

    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), server_default=func.now(), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(
            DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
        ),
    )

    # Relationships
    participants: List[User] = Relationship(
        back_populates="chats", link_model=ChatParticipants
    )
    messages: List["Message"] = Relationship(back_populates="chat")

    def __repr__(self):
        return f"Chat(id={self.id}, is_group={self.is_group})"


class Message(SQLModel, table=True):
    __tablename__ = "message"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    content: Optional[str] = Field(default=None)
    file_key: Optional[str] = Field(default=None)
    file_name: Optional[str] = Field(default=None)
    file_url: Optional[str] = Field(default=None)
    file_size: Optional[int] = Field(default=None)
    file_mime: Optional[str] = Field(default=None)
    thumbnail_url: Optional[str] = Field(default=None)

    # Audio metadata
    audio_duration_ms: Optional[int] = Field(default=None)
    waveform: Optional[List[float]] = Field(default=None, sa_column=Column(JSON, nullable=True))

    # Foreign Keys
    sender_id: uuid.UUID = Field(foreign_key="user.id", nullable=False)
    chat_id: uuid.UUID = Field(foreign_key="chat.id", nullable=False, index=True)

    # Threading / Forwarding / Editing / Soft Delete / Idempotency
    reply_to_id: Optional[uuid.UUID] = Field(
        default=None,
        sa_column=Column(ForeignKey("message.id", ondelete="SET NULL"), nullable=True, index=True),
    )
    forwarded_from_id: Optional[uuid.UUID] = Field(default=None)
    is_edited: bool = Field(default=False)
    edited_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    deleted_for_everyone: bool = Field(default=False)
    deleted_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    client_temp_id: Optional[str] = Field(default=None, max_length=64)

    # Enums
    msg_type: MessageType = Field(
        default=MessageType.text,
        sa_column=Column(
            sa.Enum(MessageType, name="messagetype"),
            default=MessageType.text,
            nullable=False,
        ),
    )
    status: MessageStatus = Field(
        default=MessageStatus.sent,
        sa_column=Column(
            sa.Enum(MessageStatus, name="messagestatus"),
            default=MessageStatus.sent,
            nullable=False,
        ),
    )

    sent_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), server_default=func.now(), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(
            DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
        ),
    )

    # Relationships
    sender: User = Relationship(back_populates="messages_sent")
    chat: Chat = Relationship(back_populates="messages")

    def __repr__(self):
        return f"Message(id={self.id}, sender_id={self.sender_id}, chat_id={self.chat_id})"


# ── Auth Sessions (Persistent HttpOnly Cookie Refresh Tokens) ────────

class UserSession(SQLModel, table=True):
    __tablename__ = "user_sessions"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    token_hash: str = Field(max_length=128, unique=True, index=True)
    prev_token_hash: Optional[str] = Field(default=None, max_length=128, index=True)
    prev_token_grace_until: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    token_family_id: uuid.UUID = Field(default_factory=uuid.uuid4, index=True)

    device_name: str = Field(default="Web Browser", max_length=120)
    user_agent: Optional[str] = Field(default=None, max_length=512)
    ip_address: Optional[str] = Field(default=None, max_length=64)

    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), server_default=func.now(), nullable=False),
    )
    last_used_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), server_default=func.now(), nullable=False),
    )
    expires_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    revoked_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


# ── Reactions, Per-User Deletions, Stars, Push, Calls ────────────────

class MessageReaction(SQLModel, table=True):
    __tablename__ = "message_reactions"

    message_id: uuid.UUID = Field(
        sa_column=Column(ForeignKey("message.id", ondelete="CASCADE"), primary_key=True)
    )
    user_id: uuid.UUID = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), primary_key=True)
    )
    emoji: str = Field(primary_key=True, max_length=32)
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), server_default=func.now(), nullable=False),
    )


class MessageDeletion(SQLModel, table=True):
    """Per-user soft deletion ('Delete for me')."""
    __tablename__ = "message_deletions"

    message_id: uuid.UUID = Field(
        sa_column=Column(ForeignKey("message.id", ondelete="CASCADE"), primary_key=True)
    )
    user_id: uuid.UUID = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), primary_key=True)
    )
    deleted_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), server_default=func.now(), nullable=False),
    )


class StarredMessage(SQLModel, table=True):
    __tablename__ = "starred_messages"

    user_id: uuid.UUID = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), primary_key=True)
    )
    message_id: uuid.UUID = Field(
        sa_column=Column(ForeignKey("message.id", ondelete="CASCADE"), primary_key=True)
    )
    starred_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), server_default=func.now(), nullable=False),
    )


class PushSubscription(SQLModel, table=True):
    __tablename__ = "push_subscriptions"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    endpoint: str = Field(unique=True)
    p256dh: str
    auth: str
    user_agent: Optional[str] = Field(default=None, max_length=512)
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), server_default=func.now(), nullable=False),
    )


class CallLog(SQLModel, table=True):
    __tablename__ = "call_logs"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    chat_id: uuid.UUID = Field(
        sa_column=Column(ForeignKey("chat.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    caller_id: uuid.UUID = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    call_type: str = Field(default=CallType.audio.value, max_length=16)
    status: str = Field(default=CallStatus.ringing.value, max_length=16)
    started_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), server_default=func.now(), nullable=False),
    )
    answered_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    ended_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    duration_sec: int = Field(default=0)
