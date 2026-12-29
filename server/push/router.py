# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

from fastapi import APIRouter, Depends, Request
from sqlmodel.ext.asyncio.session import AsyncSession

from auth.dependencies import get_current_user
from db.config import config
from db.main import get_session
from db.models import User
from .schemas import PushSubscribeRequest, PushUnsubscribeRequest
from .service import is_push_configured, remove_subscription, save_subscription

push_router = APIRouter(prefix="/push", tags=["PUSH"])


@push_router.get("/vapid-key")
async def get_vapid_public_key():
    return {
        "enabled": is_push_configured(),
        "public_key": config.VAPID_PUBLIC_KEY or None,
    }


@push_router.post("/subscribe")
async def subscribe_push(
    body: PushSubscribeRequest,
    request: Request,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    ua = (request.headers.get("user-agent") or "")[:512] or None
    sub = await save_subscription(
        session=session,
        user_id=user.id,
        endpoint=body.endpoint,
        p256dh=body.keys.p256dh,
        auth=body.keys.auth,
        user_agent=ua,
    )
    return {"id": str(sub.id), "message": "Push notifications enabled"}


@push_router.delete("/unsubscribe")
async def unsubscribe_push(
    body: PushUnsubscribeRequest,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    await remove_subscription(session, user.id, body.endpoint)
    return {"message": "Push notifications disabled"}
