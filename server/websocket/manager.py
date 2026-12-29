# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

"""
Multi-Device WebSocket Connection Manager

Supports multiple concurrent tabs / devices per user (e.g. phone + desktop)
with ZERO disconnect ping-pong loops, plus:
  - Cross-device self-sync (message sent on phone syncs to desktop via origin_conn_id)
  - Personal `user:{id}` + `chat:{id}` Pub/Sub routing
  - Remote session revocation (closes only sockets tied to the revoked session_id)
  - Redis-backed presence with accurate last-device offline detection
"""
import logging
import uuid
from typing import Dict, List, Optional, Set, Tuple
from fastapi.websockets import WebSocket
from redis.asyncio import Redis

logger = logging.getLogger(__name__)


class ConnectionManager:
    def __init__(self, redis_client: Redis, subscriber=None):
        self.redis = redis_client
        self._subscriber = subscriber
        # user_id -> {conn_id: WebSocket}
        self.connections: Dict[uuid.UUID, Dict[str, WebSocket]] = {}
        # conn_id -> session_id (for targeted remote sign-out)
        self.conn_sessions: Dict[str, Optional[str]] = {}
        # user_id -> set[chat_id]
        self.user_chats: Dict[uuid.UUID, Set[uuid.UUID]] = {}
        # chat_id -> set[user_id]
        self.chat_members: Dict[uuid.UUID, Set[uuid.UUID]] = {}

    def set_subscriber(self, subscriber):
        self._subscriber = subscriber

    # ── Connection lifecycle ──────────────────────────────────────────

    async def register(
        self,
        user_id: uuid.UUID,
        websocket: WebSocket,
        chat_ids: List[uuid.UUID],
        conn_id: Optional[str] = None,
        session_id: Optional[str] = None,
    ) -> Tuple[str, bool]:
        """
        Register a WebSocket connection for `user_id`.
        Returns (conn_id, became_online) where became_online is True if this was the user's first local connection.
        """
        cid = conn_id or str(uuid.uuid4())
        user_conns = self.connections.setdefault(user_id, {})
        became_online = len(user_conns) == 0

        user_conns[cid] = websocket
        self.conn_sessions[cid] = session_id

        chat_set = self.user_chats.setdefault(user_id, set())
        chat_set.update(chat_ids)
        for chat_id in chat_ids:
            self.chat_members.setdefault(chat_id, set()).add(user_id)

        try:
            await self.redis.set(f"presence:{user_id}", "online", ex=75)
        except Exception as e:
            logger.warning("Failed to set presence for %s: %s", user_id, e)

        logger.info(
            "User %s registered conn=%s (total_conns=%d, chats=%d)",
            user_id, cid, len(user_conns), len(chat_set),
        )
        return cid, became_online

    async def unregister(
        self, user_id: uuid.UUID, conn_id: Optional[str] = None
    ) -> Tuple[List[uuid.UUID], bool]:
        """
        Remove a single connection (or all connections for user_id if conn_id is None).
        Returns (orphaned_chat_ids, went_offline).
        """
        user_conns = self.connections.get(user_id)
        if not user_conns:
            return [], False

        if conn_id is not None:
            user_conns.pop(conn_id, None)
            self.conn_sessions.pop(conn_id, None)
        else:
            for existing_cid in list(user_conns.keys()):
                self.conn_sessions.pop(existing_cid, None)
            user_conns.clear()

        if user_conns:
            # User still has at least one other open tab/device
            logger.info(
                "User %s closed conn=%s (%d remaining)", user_id, conn_id, len(user_conns)
            )
            return [], False

        # Last connection for this user closed
        self.connections.pop(user_id, None)
        chat_ids = list(self.user_chats.pop(user_id, set()))

        for chat_id in chat_ids:
            members = self.chat_members.get(chat_id)
            if members:
                members.discard(user_id)
                if not members:
                    del self.chat_members[chat_id]

        try:
            await self.redis.delete(f"presence:{user_id}")
        except Exception as e:
            logger.warning("Failed to clear presence for %s: %s", user_id, e)

        still_needed = {cid for cids in self.user_chats.values() for cid in cids}
        orphaned = [cid for cid in chat_ids if cid not in still_needed]

        logger.info(
            "User %s went offline. Orphaned chat channels: %d", user_id, len(orphaned)
        )
        return orphaned, True

    # ── Presence ──────────────────────────────────────────────────────

    async def refresh_presence(self, user_id: uuid.UUID):
        try:
            await self.redis.set(f"presence:{user_id}", "online", ex=75)
        except Exception as e:
            logger.warning("Failed to refresh presence for %s: %s", user_id, e)

    def is_online(self, user_id: uuid.UUID) -> bool:
        return bool(self.connections.get(user_id))

    # ── Dynamic chat membership ───────────────────────────────────────

    async def add_user_to_chat(self, user_id: uuid.UUID, chat_id: uuid.UUID):
        if user_id not in self.connections:
            return
        self.user_chats.setdefault(user_id, set()).add(chat_id)
        self.chat_members.setdefault(chat_id, set()).add(user_id)

    async def remove_user_from_chat(self, user_id: uuid.UUID, chat_id: uuid.UUID):
        if user_id in self.user_chats:
            self.user_chats[user_id].discard(chat_id)
        members = self.chat_members.get(chat_id)
        if members:
            members.discard(user_id)
            if not members:
                del self.chat_members[chat_id]

    # ── Delivery ──────────────────────────────────────────────────────

    async def send_to_connection(
        self, user_id: uuid.UUID, conn_id: str, payload: dict
    ):
        ws = self.connections.get(user_id, {}).get(conn_id)
        if not ws:
            return
        try:
            await ws.send_json(payload)
        except Exception as e:
            logger.warning("Send failed for user=%s conn=%s: %s", user_id, conn_id, e)
            await self.unregister(user_id, conn_id)

    async def send_to_user(
        self,
        user_id: uuid.UUID,
        payload: dict,
        exclude_conn_id: Optional[str] = None,
    ):
        """Send payload to ALL active connections of a user (optionally excluding origin_conn_id)."""
        conns = dict(self.connections.get(user_id, {}))
        if not conns:
            return
        for cid, ws in conns.items():
            if exclude_conn_id and cid == exclude_conn_id:
                continue
            try:
                await ws.send_json(payload)
            except Exception as e:
                logger.warning("Send failed for user=%s conn=%s: %s", user_id, cid, e)
                await self.unregister(user_id, cid)

    async def close_session_connections(self, user_id: uuid.UUID, session_id: str):
        """Immediately disconnect any WebSockets belonging to a revoked session."""
        conns = dict(self.connections.get(user_id, {}))
        for cid, ws in conns.items():
            if self.conn_sessions.get(cid) == session_id:
                try:
                    await ws.send_json({"type": "session_revoked", "session_id": session_id})
                    await ws.close(code=4001, reason="Session revoked")
                except Exception:
                    pass
                await self.unregister(user_id, cid)

    async def deliver_to_chat(
        self,
        chat_id: uuid.UUID,
        payload: dict,
        exclude_user_id: Optional[uuid.UUID] = None,
        exclude_conn_id: Optional[str] = None,
    ):
        """
        Deliver payload to all locally connected members of a chat.
        - If `exclude_conn_id` is provided: delivers to ALL members AND the sender's OTHER devices (multi-device sync!).
        - If `exclude_user_id` is provided without `exclude_conn_id`: skips all connections of that user.
        """
        members = set(self.chat_members.get(chat_id, set()))
        for uid in members:
            if exclude_user_id and uid == exclude_user_id and not exclude_conn_id:
                continue
            await self.send_to_user(
                uid,
                payload,
                exclude_conn_id=exclude_conn_id if (not exclude_user_id or uid == exclude_user_id) else None,
            )

    # ── Pub/Sub callback ──────────────────────────────────────────────

    async def handle_pubsub_message(self, decoded: dict):
        """
        Single entry point for Redis Pub/Sub events (`chat:<uuid>` and `user:<uuid>`).
        """
        try:
            channel: str = decoded["channel"]
            data: dict = decoded["data"]
            prefix, target_str = channel.split(":", 1)
            target_id = uuid.UUID(target_str)

            # 1. Personal user channel (`user:<uuid>`)
            if prefix == "user":
                event_type = data.get("type")
                if event_type == "new_chat" and data.get("chat_id"):
                    new_chat_id = uuid.UUID(data["chat_id"])
                    await self.add_user_to_chat(target_id, new_chat_id)
                    if self._subscriber:
                        await self._subscriber.subscribe([new_chat_id])
                elif event_type in ("removed_from_chat", "chat_deleted") and data.get("chat_id"):
                    await self.remove_user_from_chat(target_id, uuid.UUID(data["chat_id"]))
                elif event_type == "session_revoked" and data.get("session_id"):
                    await self.close_session_connections(target_id, data["session_id"])
                    return

                exclude_conn = data.get("origin_conn_id")
                await self.send_to_user(target_id, data, exclude_conn_id=exclude_conn)
                return

            # 2. Chat channel (`chat:<uuid>`)
            if prefix == "chat":
                event_type = data.get("type", "unknown")
                origin_conn_id = data.get("origin_conn_id")

                # Typing indicators should never echo back to the sender on any tab
                if event_type == "typing":
                    uid_str = data.get("user_id") or data.get("sender_id")
                    exclude_uid = uuid.UUID(uid_str) if uid_str else None
                    await self.deliver_to_chat(target_id, data, exclude_user_id=exclude_uid)
                    return

                # For messages with origin_conn_id: deliver to recipients AND sender's other devices!
                if origin_conn_id:
                    await self.deliver_to_chat(target_id, data, exclude_conn_id=origin_conn_id)
                    return

                # For REST-published events (media, edits, deletes, reactions, group updates):
                # deliver to everyone in the chat so all devices stay in sync
                await self.deliver_to_chat(target_id, data)
                return

        except (KeyError, ValueError) as e:
            logger.error("handle_pubsub_message: bad message format: %s | %s", e, decoded)
        except Exception as e:
            logger.error("handle_pubsub_message: unexpected error: %s | %s", e, decoded)
