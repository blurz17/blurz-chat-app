# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

"""
Redis Pub/Sub Publisher
Publishes real-time events to:
  - chat:{chat_id}  (messages, edits, deletes, reactions, typing, receipts, group updates)
  - user:{user_id}  (new_chat, removed_from_chat, chat_deleted, presence, call signaling, session_revoked)
"""
import json
import uuid
from datetime import datetime
from typing import Any, List, Optional
from redis.asyncio import Redis


class Publisher:
    def __init__(self, redis_client: Redis):
        self.redis = redis_client

    async def publish_chat_event(self, chat_id: uuid.UUID, payload: dict):
        await self.redis.publish(f"chat:{chat_id}", json.dumps(payload, default=str))

    async def publish_user_event(self, user_id: uuid.UUID, payload: dict):
        await self.redis.publish(f"user:{user_id}", json.dumps(payload, default=str))

    async def publish_message_out(self, message_out: Any, origin_conn_id: Optional[str] = None):
        """Publish a full hydrated MessageOut payload (supports media, replies, forwarding, multi-device sync)."""
        data = (
            message_out.model_dump(mode="json")
            if hasattr(message_out, "model_dump")
            else dict(message_out)
        )
        payload = {
            **data,
            "type": "message",
            "message_id": str(data.get("id")),
            "origin_conn_id": origin_conn_id,
        }
        await self.publish_chat_event(uuid.UUID(str(data["chat_id"])), payload)

    async def publish_message(
        self,
        chat_id: uuid.UUID,
        message_id: uuid.UUID,
        sender_id: uuid.UUID,
        content: str,
        sent_at: datetime,
        origin_conn_id: Optional[str] = None,
    ):
        """Backwards-compatible minimal message publish."""
        payload = {
            "type": "message",
            "id": str(message_id),
            "chat_id": str(chat_id),
            "message_id": str(message_id),
            "sender_id": str(sender_id),
            "content": content,
            "msg_type": "text",
            "status": "sent",
            "sent_at": sent_at.isoformat(),
            "origin_conn_id": origin_conn_id,
        }
        await self.publish_chat_event(chat_id, payload)

    async def publish_typing(
        self, chat_id: uuid.UUID, user_id: uuid.UUID, user_name: Optional[str] = None
    ):
        payload = {
            "type": "typing",
            "chat_id": str(chat_id),
            "user_id": str(user_id),
            "user_name": user_name,
        }
        await self.publish_chat_event(chat_id, payload)

    async def publish_read(
        self, chat_id: uuid.UUID, message_id: uuid.UUID, user_id: uuid.UUID
    ):
        payload = {
            "type": "read",
            "chat_id": str(chat_id),
            "message_id": str(message_id),
            "user_id": str(user_id),
        }
        await self.publish_chat_event(chat_id, payload)

    async def publish_delivered(
        self, chat_id: uuid.UUID, message_ids: List[uuid.UUID], user_id: uuid.UUID
    ):
        payload = {
            "type": "delivered",
            "chat_id": str(chat_id),
            "message_ids": [str(mid) for mid in message_ids],
            "user_id": str(user_id),
        }
        await self.publish_chat_event(chat_id, payload)

    async def publish_edit(
        self,
        chat_id: uuid.UUID,
        message_id: uuid.UUID,
        content: str,
        edited_at: Optional[datetime],
        sender_id: uuid.UUID,
    ):
        payload = {
            "type": "message_edited",
            "chat_id": str(chat_id),
            "message_id": str(message_id),
            "content": content,
            "is_edited": True,
            "edited_at": edited_at.isoformat() if edited_at else None,
            "sender_id": str(sender_id),
        }
        await self.publish_chat_event(chat_id, payload)

    async def publish_delete(
        self, chat_id: uuid.UUID, message_ids: List[uuid.UUID]
    ):
        payload = {
            "type": "message_deleted",
            "chat_id": str(chat_id),
            "message_ids": [str(mid) for mid in message_ids],
            "scope": "everyone",
        }
        await self.publish_chat_event(chat_id, payload)

    async def publish_reaction(
        self, chat_id: uuid.UUID, message_id: uuid.UUID, reactions: list[dict]
    ):
        payload = {
            "type": "reaction_updated",
            "chat_id": str(chat_id),
            "message_id": str(message_id),
            "reactions": reactions,
        }
        await self.publish_chat_event(chat_id, payload)

    async def publish_chat_updated(self, chat_id: uuid.UUID):
        payload = {
            "type": "chat_updated",
            "chat_id": str(chat_id),
        }
        await self.publish_chat_event(chat_id, payload)

    async def publish_presence(
        self,
        partner_user_ids: List[uuid.UUID],
        user_id: uuid.UUID,
        is_online: bool,
        last_seen_at: Optional[datetime] = None,
    ):
        payload = {
            "type": "presence",
            "user_id": str(user_id),
            "is_online": is_online,
            "last_seen_at": last_seen_at.isoformat() if last_seen_at else None,
        }
        for pid in partner_user_ids:
            if pid != user_id:
                await self.publish_user_event(pid, payload)
