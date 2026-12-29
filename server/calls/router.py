# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import uuid
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from auth.dependencies import get_current_user
from db.config import config
from db.main import get_session
from db.models import CallLog, ChatParticipants, User

calls_router = APIRouter(prefix="/calls", tags=["CALLS"])


class CallLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    chat_id: uuid.UUID
    caller_id: uuid.UUID
    call_type: str
    status: str
    started_at: datetime
    answered_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None
    duration_sec: int = 0


@calls_router.get("/ice-servers")
async def get_ice_servers(user: User = Depends(get_current_user)):
    """Return WebRTC STUN + configured TURN ICE servers."""
    ice_servers: list[dict] = [
        {"urls": ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"]},
    ]
    if config.TURN_URL:
        turn_entry: dict = {"urls": [u.strip() for u in config.TURN_URL.split(",") if u.strip()]}
        if config.TURN_USERNAME:
            turn_entry["username"] = config.TURN_USERNAME
        if config.TURN_CREDENTIAL:
            turn_entry["credential"] = config.TURN_CREDENTIAL
        ice_servers.append(turn_entry)
    return {"ice_servers": ice_servers}


@calls_router.get("/history", response_model=List[CallLogOut])
async def get_call_history(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    chat_subq = select(ChatParticipants.chat_id).where(ChatParticipants.user_id == user.id)
    stmt = (
        select(CallLog)
        .where(CallLog.chat_id.in_(chat_subq))
        .order_by(CallLog.started_at.desc())
        .limit(50)
    )
    res = await session.execute(stmt)
    return list(res.scalars().all())
