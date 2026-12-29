# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
from fastapi import APIRouter, Depends, Request
from sqlmodel.ext.asyncio.session import AsyncSession

from auth.dependencies import get_current_user
from db.main import get_session
from db.models import User
from messages.service import hydrate_messages
from .cloudinary_service import generate_upload_signature
from .schemas import (
    ConfirmChatUploadRequest,
    ConfirmProfileUploadRequest,
    MediaUploadResponse,
    ProfilePictureResponse,
    SignUploadRequest,
    SignUploadResponse,
)
from .service import handle_direct_chat_upload, handle_direct_profile_upload

logger = logging.getLogger(__name__)

media_router = APIRouter(prefix="/media", tags=["MEDIA"])


@media_router.post("/sign-upload", response_model=SignUploadResponse)
async def sign_upload(
    req: SignUploadRequest,
    user: User = Depends(get_current_user),
):
    return generate_upload_signature(req.category)


@media_router.post("/confirm-upload", response_model=MediaUploadResponse)
async def confirm_upload(
    request: Request,
    req: ConfirmChatUploadRequest,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    message = await handle_direct_chat_upload(
        data=req.model_dump(),
        sender_id=user.id,
        session=session,
    )

    # Broadcast FULL hydrated media payload so recipients render image/video/audio immediately
    try:
        hydrated = (await hydrate_messages([message], user.id, session))[0]
        publisher = getattr(request.app.state, "publisher", None)
        if publisher:
            await publisher.publish_message_out(hydrated)
    except Exception as e:
        logger.error("Failed to publish media message event: %s", e)

    return MediaUploadResponse(
        id=message.id,
        message_id=message.id,
        chat_id=message.chat_id,
        sender_id=message.sender_id,
        content=message.content,
        msg_type=message.msg_type.value if hasattr(message.msg_type, "value") else str(message.msg_type),
        status=message.status.value if hasattr(message.status, "value") else str(message.status),
        file_url=message.file_url or "",
        file_name=message.file_name,
        file_key=message.file_key,
        file_size=message.file_size,
        file_mime=message.file_mime,
        thumbnail_url=message.thumbnail_url,
        audio_duration_ms=message.audio_duration_ms,
        waveform=message.waveform,
        reply_to_id=message.reply_to_id,
        sent_at=message.sent_at,
    )


@media_router.post("/confirm-profile-upload", response_model=ProfilePictureResponse)
async def confirm_profile_upload(
    req: ConfirmProfileUploadRequest,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    new_url = await handle_direct_profile_upload(
        secure_url=req.secure_url,
        public_id=req.public_id,
        user_id=user.id,
        session=session,
    )
    return ProfilePictureResponse(
        message="Profile picture updated",
        profile_url=new_url,
    )
