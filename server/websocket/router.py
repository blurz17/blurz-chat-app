# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

"""
WebSocket Gateway Route

Supports:
  1. Primary:  ws://host/api/v1/ws?ticket=<one_time_opaque_ticket>
  2. Fallback: ws://host/api/v1/ws?token=<JWT>  (kept for tests/legacy clients)

Features:
  - Clean 4001/4003 close codes on invalid/expired auth (never uncaught ASGI crash)
  - Multi-device support per user (phone + desktop simultaneously)
  - Subscribes to both `user:{user_id}` and all `chat:{chat_id}` Redis channels
  - Sends initial online presence snapshot on connect
  - Marks pending messages as `delivered` on connect and notifies senders
  - Updates `user.last_seen_at` and broadcasts offline presence only when last device disconnects
"""
import logging
import uuid
from typing import Optional

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlmodel import select

from auth.service import User_Service
from auth.sessions import consume_ws_ticket
from chats.service import get_chat_participant_ids, get_online_user_ids, get_user_chat_ids
from core.errors import InvalidToken, TokenExpired
from core.utils import decode_token
from db.main import get_session_ctx
from db.models import User, utc_now
from messages.service import mark_messages_delivered_for_user
from .handlers import handle_incoming
from .rate_limiter import RateLimiter

logger = logging.getLogger(__name__)

ws_router = APIRouter()


async def _authenticate_ws(
    ticket: Optional[str], token: Optional[str]
) -> tuple[Optional[uuid.UUID], Optional[str], Optional[str]]:
    """
    Authenticate WebSocket via one-time Redis ticket (preferred) or JWT token (fallback).
    Returns (user_id, email, session_id).
    """
    if ticket:
        ticket_data = await consume_ws_ticket(ticket)
        if not ticket_data:
            return None, None, None
        try:
            return uuid.UUID(ticket_data["user_id"]), None, ticket_data.get("session_id")
        except Exception:
            return None, None, None

    if token:
        try:
            token_data = decode_token(token)
        except (TokenExpired, InvalidToken):
            return None, None, None
        if not token_data:
            return None, None, None
        user_claim = token_data.get("user") or {}
        email = user_claim.get("email")
        uid_str = user_claim.get("id")
        sid = user_claim.get("sid")
        try:
            uid = uuid.UUID(uid_str) if uid_str else None
        except Exception:
            uid = None
        return uid, email, sid

    return None, None, None


@ws_router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    ticket: Optional[str] = Query(default=None),
    token: Optional[str] = Query(default=None),
):
    uid, email, session_id = await _authenticate_ws(ticket, token)
    if not uid and not email:
        await websocket.close(code=4001, reason="Invalid or expired credentials")
        return

    partner_ids: set[uuid.UUID] = set()

    async with get_session_ctx() as session:
        user: Optional[User] = None
        if uid:
            user = await session.get(User, uid)
        if not user and email:
            user = await User_Service().get_user_by_email(email, session)

        if not user:
            await websocket.close(code=4001, reason="User not found")
            return
        if not user.is_verified:
            await websocket.close(code=4003, reason="Account not verified")
            return

        chat_ids = await get_user_chat_ids(session=session, user_id=user.id)
        for cid in chat_ids:
            members = await get_chat_participant_ids(session, cid)
            partner_ids.update(m for m in members if m != user.id)

        # Mark undelivered messages from others as 'delivered' immediately upon reconnect
        delivered_by_chat = await mark_messages_delivered_for_user(user.id, chat_ids, session)

    await websocket.accept()

    manager = websocket.app.state.manager
    publisher = websocket.app.state.publisher
    subscriber = websocket.app.state.subscriber

    conn_id, became_online = await manager.register(
        user_id=user.id,
        websocket=websocket,
        chat_ids=chat_ids,
        session_id=session_id,
    )

    await subscriber.subscribe_user(user.id)
    await subscriber.subscribe(chat_ids)

    # Fetch initial online snapshot for this user's partners
    online_partners = await get_online_user_ids(manager.redis, list(partner_ids))

    await websocket.send_json({
        "type": "connected",
        "user_id": str(user.id),
        "conn_id": conn_id,
        "online_user_ids": [str(pid) for pid in online_partners],
    })

    # Notify senders of newly delivered messages
    for cid, mids in delivered_by_chat.items():
        try:
            await publisher.publish_delivered(chat_id=cid, message_ids=mids, user_id=user.id)
        except Exception as e:
            logger.debug("Delivered broadcast failed: %s", e)

    # Broadcast online presence to partners if this is the user's first active device
    if became_online and partner_ids and user.show_last_seen:
        try:
            await publisher.publish_presence(
                partner_user_ids=list(partner_ids),
                user_id=user.id,
                is_online=True,
                last_seen_at=None,
            )
        except Exception as e:
            logger.debug("Online presence broadcast failed: %s", e)

    logger.info("WebSocket connected: %s conn=%s", user.username, conn_id)

    rate_limiter = RateLimiter(max_messages=60, window_seconds=10)

    try:
        while True:
            data = await websocket.receive_json()

            if not rate_limiter.allow(user.id):
                await websocket.send_json({
                    "type": "error",
                    "detail": "Rate limited — slow down",
                })
                continue

            async with get_session_ctx() as msg_session:
                await handle_incoming(
                    data=data,
                    user=user,
                    session=msg_session,
                    publisher=publisher,
                    manager=manager,
                    conn_id=conn_id,
                )

    except WebSocketDisconnect:
        logger.info("WebSocket disconnected: %s conn=%s", user.username, conn_id)
    except Exception as e:
        logger.error("WebSocket error for %s conn=%s: %s", user.username, conn_id, e)
    finally:
        orphaned_channels, went_offline = await manager.unregister(user.id, conn_id=conn_id)
        rate_limiter.cleanup(user.id)

        if orphaned_channels:
            try:
                await subscriber.unsubscribe(orphaned_channels)
            except Exception:
                pass

        if went_offline:
            try:
                await subscriber.unsubscribe_user(user.id)
            except Exception:
                pass

            now = utc_now()
            try:
                async with get_session_ctx() as off_session:
                    db_user = await off_session.get(User, user.id)
                    if db_user:
                        db_user.last_seen_at = now
                        off_session.add(db_user)
                        await off_session.commit()
                    if partner_ids and (db_user is None or db_user.show_last_seen):
                        await publisher.publish_presence(
                            partner_user_ids=list(partner_ids),
                            user_id=user.id,
                            is_online=False,
                            last_seen_at=now,
                        )
            except Exception as e:
                logger.warning("Failed to record last_seen for %s: %s", user.username, e)

        logger.info("Cleanup complete for %s conn=%s (went_offline=%s)", user.username, conn_id, went_offline)
