# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import asyncio
import json
import logging
import uuid
from typing import Any, Dict, List

from sqlmodel import delete, select
from sqlmodel.ext.asyncio.session import AsyncSession

from db.config import config
from db.models import ChatParticipants, PushSubscription

logger = logging.getLogger(__name__)


def is_push_configured() -> bool:
    return bool(config.VAPID_PUBLIC_KEY and config.VAPID_PRIVATE_KEY)


async def save_subscription(
    session: AsyncSession,
    user_id: uuid.UUID,
    endpoint: str,
    p256dh: str,
    auth: str,
    user_agent: str | None = None,
) -> PushSubscription:
    res = await session.execute(
        select(PushSubscription).where(PushSubscription.endpoint == endpoint)
    )
    existing = res.scalar_one_or_none()
    if existing:
        existing.user_id = user_id
        existing.p256dh = p256dh
        existing.auth = auth
        existing.user_agent = user_agent
        session.add(existing)
        await session.commit()
        await session.refresh(existing)
        return existing

    sub = PushSubscription(
        user_id=user_id,
        endpoint=endpoint,
        p256dh=p256dh,
        auth=auth,
        user_agent=user_agent,
    )
    session.add(sub)
    await session.commit()
    await session.refresh(sub)
    return sub


async def remove_subscription(session: AsyncSession, user_id: uuid.UUID, endpoint: str) -> None:
    await session.execute(
        delete(PushSubscription).where(
            PushSubscription.user_id == user_id,
            PushSubscription.endpoint == endpoint,
        )
    )
    await session.commit()


def _send_one_sync(sub_info: dict, payload_str: str) -> tuple[bool, int | None]:
    try:
        from pywebpush import WebPushException, webpush
    except ImportError:
        logger.debug("pywebpush not installed; skipping Web Push send")
        return False, None

    try:
        webpush(
            subscription_info=sub_info,
            data=payload_str,
            vapid_private_key=config.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": config.VAPID_SUBJECT},
            ttl=60,
        )
        return True, 201
    except WebPushException as exc:
        status_code = exc.response.status_code if exc.response is not None else None
        logger.warning("WebPush failed (status=%s): %s", status_code, exc)
        return False, status_code
    except Exception as exc:
        logger.warning("Unexpected WebPush error: %s", exc)
        return False, None


async def dispatch_push_for_chat(
    session: AsyncSession,
    chat_id: uuid.UUID,
    exclude_user_id: uuid.UUID,
    payload: Dict[str, Any],
) -> None:
    """Send Web Push notifications to unmuted participants in a chat."""
    if not is_push_configured():
        return

    # Find unmuted participants excluding sender
    cp_res = await session.execute(
        select(ChatParticipants.user_id).where(
            ChatParticipants.chat_id == chat_id,
            ChatParticipants.user_id != exclude_user_id,
            ChatParticipants.is_muted == False,  # noqa: E712
        )
    )
    target_user_ids: List[uuid.UUID] = list(cp_res.scalars().all())
    if not target_user_ids:
        return

    sub_res = await session.execute(
        select(PushSubscription).where(PushSubscription.user_id.in_(target_user_ids))
    )
    subs = list(sub_res.scalars().all())
    if not subs:
        return

    payload_str = json.dumps(payload)
    stale_ids: List[uuid.UUID] = []

    for sub in subs:
        sub_info = {
            "endpoint": sub.endpoint,
            "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
        }
        _, code = await asyncio.to_thread(_send_one_sync, sub_info, payload_str)
        if code in (404, 410):
            stale_ids.append(sub.id)

    if stale_ids:
        await session.execute(delete(PushSubscription).where(PushSubscription.id.in_(stale_ids)))
        await session.commit()
