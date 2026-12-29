# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

"""
WebSocket Message & WebRTC Call Signaling Handlers
"""
import asyncio
import logging
import uuid
from typing import Optional

from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from chats.service import get_chat_participant_ids, verify_chat_membership
from db.models import CallLog, CallStatus, CallType, Message, MessageStatus, MessageType, User, utc_now
from messages.service import (
    create_message,
    hydrate_messages,
    read_message_byID,
    toggle_reaction,
)
from pubsub.publisher import Publisher
from push.service import dispatch_push_for_chat

logger = logging.getLogger(__name__)


async def handle_incoming(
    data: dict,
    user: User,
    session: AsyncSession,
    publisher: Publisher,
    manager,
    conn_id: Optional[str] = None,
):
    msg_type = data.get("type")

    match msg_type:
        case "message":
            await handle_message(data, user, session, publisher, manager, conn_id=conn_id)
        case "typing":
            await handle_typing(data, user, publisher)
        case "read":
            await handle_read(data, user, session, publisher)
        case "reaction":
            await handle_reaction(data, user, session, publisher, manager, conn_id=conn_id)
        case "ping":
            await handle_ping(user, manager, conn_id=conn_id)
        case "call:initiate":
            await handle_call_initiate(data, user, session, publisher, manager, conn_id=conn_id)
        case "call:accept":
            await handle_call_accept(data, user, session, publisher, manager, conn_id=conn_id)
        case "call:reject" | "call:busy":
            await handle_call_reject(data, user, session, publisher, msg_type)
        case "call:hangup":
            await handle_call_hangup(data, user, session, publisher)
        case "call:offer" | "call:answer" | "call:ice" | "call:media_state":
            await handle_call_signal_relay(data, user, session, publisher, msg_type)
        case _:
            await _reply(manager, user.id, conn_id, {
                "type": "error",
                "detail": f"Unknown message type: {msg_type}",
            })


async def _reply(manager, user_id: uuid.UUID, conn_id: Optional[str], payload: dict):
    if conn_id and hasattr(manager, "send_to_connection"):
        await manager.send_to_connection(user_id, conn_id, payload)
    else:
        await manager.send_to_user(user_id, payload)


async def handle_message(
    data: dict,
    user: User,
    session: AsyncSession,
    publisher: Publisher,
    manager,
    conn_id: Optional[str] = None,
):
    chat_id_str = data.get("chat_id")
    content = data.get("content")
    temp_id = data.get("temp_id") or data.get("client_temp_id")
    reply_to_str = data.get("reply_to_id")

    if not chat_id_str or not content or not str(content).strip():
        await _reply(manager, user.id, conn_id, {
            "type": "error",
            "temp_id": temp_id,
            "detail": "Missing chat_id or content",
        })
        return

    try:
        chat_id = uuid.UUID(chat_id_str)
        reply_to_id = uuid.UUID(reply_to_str) if reply_to_str else None
    except ValueError:
        await _reply(manager, user.id, conn_id, {
            "type": "error",
            "temp_id": temp_id,
            "detail": "Invalid UUID format",
        })
        return

    try:
        is_member = await verify_chat_membership(session=session, chat_id=chat_id, user_id=user.id)
    except Exception as e:
        logger.error("Membership check failed: %s", e)
        await _reply(manager, user.id, conn_id, {
            "type": "error",
            "temp_id": temp_id,
            "detail": "Failed to verify chat membership",
        })
        return

    if not is_member:
        await _reply(manager, user.id, conn_id, {
            "type": "error",
            "temp_id": temp_id,
            "detail": "You are not a member of this chat",
        })
        return

    # Persist idempotently (deduplicated by client_temp_id)
    try:
        message, created = await create_message(
            session=session,
            chat_id=chat_id,
            sender_id=user.id,
            content=str(content),
            msg_type=MessageType.text,
            reply_to_id=reply_to_id,
            client_temp_id=str(temp_id)[:64] if temp_id else None,
        )
    except Exception as e:
        logger.error("Failed to persist message: %s", e)
        await _reply(manager, user.id, conn_id, {
            "type": "error",
            "temp_id": temp_id,
            "detail": "Failed to save message",
        })
        return

    # Check if any other participant is currently online -> mark delivered immediately
    try:
        member_ids = await get_chat_participant_ids(session, chat_id)
        other_ids = [uid for uid in member_ids if uid != user.id]
        any_online = False
        if other_ids and getattr(manager, "redis", None):
            pipe = manager.redis.pipeline()
            for uid in other_ids:
                pipe.exists(f"presence:{uid}")
            res = await pipe.execute()
            any_online = any(res)
        if any_online and message.status == MessageStatus.sent:
            message.status = MessageStatus.delivered
            session.add(message)
            await session.commit()
            await session.refresh(message)
    except Exception as e:
        logger.debug("Online delivery check skipped: %s", e)

    hydrated = (await hydrate_messages([message], user.id, session))[0]
    hydrated_dict = hydrated.model_dump(mode="json")

    # Send full ack directly to originating connection
    await _reply(manager, user.id, conn_id, {
        **hydrated_dict,
        "type": "message_ack",
        "message_id": str(message.id),
        "temp_id": temp_id,
    })

    # Publish to Redis for recipients AND sender's other devices
    if created:
        try:
            await publisher.publish_message_out(hydrated, origin_conn_id=conn_id)
        except Exception as e:
            logger.error("Failed to publish message %s to Redis: %s", message.id, e)

        # Fire-and-forget Web Push for unmuted participants (if VAPID configured)
        try:
            sender_name = f"{user.first_name} {user.last_name}".strip() or user.username
            await dispatch_push_for_chat(
                session=session,
                chat_id=chat_id,
                exclude_user_id=user.id,
                payload={
                    "type": "message",
                    "title": sender_name,
                    "body": str(content)[:140],
                    "chat_id": str(chat_id),
                    "message_id": str(message.id),
                    "icon": user.profile_url or "/blurz-logo.png",
                    "url": f"/chat/{chat_id}",
                },
            )
        except Exception as e:
            logger.debug("Web Push dispatch error: %s", e)


async def handle_typing(data: dict, user: User, publisher: Publisher):
    chat_id_str = data.get("chat_id")
    if not chat_id_str:
        return
    try:
        chat_id = uuid.UUID(chat_id_str)
    except ValueError:
        return
    sender_name = f"{user.first_name} {user.last_name}".strip() or user.username
    try:
        await publisher.publish_typing(chat_id=chat_id, user_id=user.id, user_name=sender_name)
    except Exception as e:
        logger.debug("Typing publish error: %s", e)


async def handle_read(
    data: dict,
    user: User,
    session: AsyncSession,
    publisher: Publisher,
):
    chat_id_str = data.get("chat_id")
    message_id_str = data.get("message_id")
    if not chat_id_str or not message_id_str:
        return
    try:
        chat_id = uuid.UUID(chat_id_str)
        message_id = uuid.UUID(message_id_str)
    except ValueError:
        return

    try:
        res = await read_message_byID(message_id=message_id, user_id=user.id, session=session)
    except Exception as e:
        logger.error("Failed to update read receipt: %s", e)
        return

    if res and res[1]:
        try:
            await publisher.publish_read(chat_id=chat_id, message_id=message_id, user_id=user.id)
        except Exception as e:
            logger.debug("Read publish error: %s", e)


async def handle_reaction(
    data: dict,
    user: User,
    session: AsyncSession,
    publisher: Publisher,
    manager,
    conn_id: Optional[str] = None,
):
    msg_id_str = data.get("message_id")
    emoji = data.get("emoji")
    if not msg_id_str or not emoji:
        return
    try:
        msg_id = uuid.UUID(msg_id_str)
        chat_id, reactions = await toggle_reaction(msg_id, user.id, str(emoji), session)
        await publisher.publish_reaction(
            chat_id=chat_id,
            message_id=msg_id,
            reactions=[r.model_dump() for r in reactions],
        )
    except Exception as e:
        logger.warning("WS reaction failed: %s", e)
        await _reply(manager, user.id, conn_id, {"type": "error", "detail": "Failed to react"})


async def handle_ping(user: User, manager, conn_id: Optional[str] = None):
    await manager.refresh_presence(user.id)
    await _reply(manager, user.id, conn_id, {"type": "pong"})


# ── WebRTC Call Signaling ────────────────────────────────────────────

async def _emit_call_message(
    session: AsyncSession,
    publisher: Publisher,
    chat_id: uuid.UUID,
    caller_id: uuid.UUID,
    text: str,
):
    msg, _ = await create_message(
        session=session,
        chat_id=chat_id,
        sender_id=caller_id,
        content=text,
        msg_type=MessageType.call,
    )
    hydrated = (await hydrate_messages([msg], caller_id, session))[0]
    await publisher.publish_message_out(hydrated)


async def handle_call_initiate(
    data: dict,
    user: User,
    session: AsyncSession,
    publisher: Publisher,
    manager,
    conn_id: Optional[str] = None,
):
    chat_id_str = data.get("chat_id")
    call_type = data.get("call_type", CallType.audio.value)
    if call_type not in (CallType.audio.value, CallType.video.value):
        call_type = CallType.audio.value
    if not chat_id_str:
        return
    try:
        chat_id = uuid.UUID(chat_id_str)
    except ValueError:
        return

    if not await verify_chat_membership(session, chat_id, user.id):
        return

    member_ids = await get_chat_participant_ids(session, chat_id)
    targets = [uid for uid in member_ids if uid != user.id]
    if not targets:
        return

    call_log = CallLog(
        chat_id=chat_id,
        caller_id=user.id,
        call_type=call_type,
        status=CallStatus.ringing.value,
    )
    session.add(call_log)
    await session.commit()
    await session.refresh(call_log)

    caller_name = f"{user.first_name} {user.last_name}".strip() or user.username

    # Tell caller the created call_id
    await _reply(manager, user.id, conn_id, {
        "type": "call:created",
        "call_id": str(call_log.id),
        "chat_id": str(chat_id),
        "call_type": call_type,
        "target_user_id": str(targets[0]),
    })

    # Ring target(s) on their personal Redis channel
    ring_payload = {
        "type": "call:ring",
        "call_id": str(call_log.id),
        "chat_id": str(chat_id),
        "call_type": call_type,
        "caller_id": str(user.id),
        "caller_name": caller_name,
        "caller_avatar": user.profile_url,
    }
    for tid in targets:
        await publisher.publish_user_event(tid, ring_payload)

    # Also trigger Web Push so backgrounded mobile devices ring/notify
    try:
        await dispatch_push_for_chat(
            session=session,
            chat_id=chat_id,
            exclude_user_id=user.id,
            payload={
                "type": "call",
                "title": f"Incoming {call_type} call",
                "body": f"{caller_name} is calling you on Blurz",
                "chat_id": str(chat_id),
                "call_id": str(call_log.id),
                "icon": user.profile_url or "/blurz-logo.png",
                "url": f"/chat/{chat_id}",
            },
        )
    except Exception:
        pass


async def handle_call_accept(
    data: dict,
    user: User,
    session: AsyncSession,
    publisher: Publisher,
    manager,
    conn_id: Optional[str] = None,
):
    call_id_str = data.get("call_id")
    if not call_id_str:
        return
    try:
        call_id = uuid.UUID(call_id_str)
    except ValueError:
        return

    call_log = await session.get(CallLog, call_id)
    if not call_log:
        return
    call_log.status = CallStatus.answered.value
    call_log.answered_at = utc_now()
    session.add(call_log)
    await session.commit()

    # Notify caller that callee accepted
    await publisher.publish_user_event(call_log.caller_id, {
        "type": "call:accepted",
        "call_id": str(call_log.id),
        "chat_id": str(call_log.chat_id),
        "callee_id": str(user.id),
    })
    # Dismiss ringing on callee's OTHER devices
    await publisher.publish_user_event(user.id, {
        "type": "call:answered_elsewhere",
        "call_id": str(call_log.id),
        "origin_conn_id": conn_id,
    })


async def handle_call_reject(
    data: dict,
    user: User,
    session: AsyncSession,
    publisher: Publisher,
    event_type: str,
):
    call_id_str = data.get("call_id")
    if not call_id_str:
        return
    try:
        call_id = uuid.UUID(call_id_str)
    except ValueError:
        return

    call_log = await session.get(CallLog, call_id)
    if not call_log:
        return
    call_log.status = CallStatus.rejected.value
    call_log.ended_at = utc_now()
    session.add(call_log)
    await session.commit()

    await publisher.publish_user_event(call_log.caller_id, {
        "type": event_type,
        "call_id": str(call_log.id),
        "chat_id": str(call_log.chat_id),
        "by_user_id": str(user.id),
    })
    label = "Video call" if call_log.call_type == "video" else "Voice call"
    await _emit_call_message(session, publisher, call_log.chat_id, call_log.caller_id, f"Missed {label.lower()}")


async def handle_call_hangup(
    data: dict,
    user: User,
    session: AsyncSession,
    publisher: Publisher,
):
    call_id_str = data.get("call_id")
    if not call_id_str:
        return
    try:
        call_id = uuid.UUID(call_id_str)
    except ValueError:
        return

    call_log = await session.get(CallLog, call_id)
    if not call_log or call_log.ended_at is not None:
        return

    now = utc_now()
    call_log.ended_at = now
    if call_log.answered_at:
        call_log.status = CallStatus.ended.value
        answered_dt = call_log.answered_at
        if answered_dt.tzinfo is None:
            from datetime import timezone
            answered_dt = answered_dt.replace(tzinfo=timezone.utc)
        call_log.duration_sec = max(0, int((now - answered_dt).total_seconds()))
    else:
        call_log.status = CallStatus.missed.value
        call_log.duration_sec = 0

    session.add(call_log)
    await session.commit()

    member_ids = await get_chat_participant_ids(session, call_log.chat_id)
    for uid in member_ids:
        if uid != user.id:
            await publisher.publish_user_event(uid, {
                "type": "call:hangup",
                "call_id": str(call_log.id),
                "chat_id": str(call_log.chat_id),
                "by_user_id": str(user.id),
            })

    label = "Video call" if call_log.call_type == "video" else "Voice call"
    if call_log.duration_sec > 0:
        mins, secs = divmod(call_log.duration_sec, 60)
        dur = f"{mins}m {secs}s" if mins else f"{secs}s"
        summary = f"{label} · {dur}"
    else:
        summary = f"Missed {label.lower()}"

    await _emit_call_message(session, publisher, call_log.chat_id, call_log.caller_id, summary)


async def handle_call_signal_relay(
    data: dict,
    user: User,
    session: AsyncSession,
    publisher: Publisher,
    event_type: str,
):
    """Relay SDP offer/answer, ICE candidates, and mute/video media state to peer."""
    target_str = data.get("target_user_id")
    call_id_str = data.get("call_id")
    if not call_id_str:
        return
    try:
        call_id = uuid.UUID(call_id_str)
    except ValueError:
        return

    target_ids: list[uuid.UUID] = []
    if target_str:
        try:
            target_ids = [uuid.UUID(target_str)]
        except ValueError:
            return
    else:
        call_log = await session.get(CallLog, call_id)
        if call_log:
            members = await get_chat_participant_ids(session, call_log.chat_id)
            target_ids = [uid for uid in members if uid != user.id]

    relay_payload = {
        **data,
        "type": event_type,
        "from_user_id": str(user.id),
    }
    for tid in target_ids:
        await publisher.publish_user_event(tid, relay_payload)
