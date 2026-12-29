# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
import uuid
from fastapi import HTTPException
from sqlmodel.ext.asyncio.session import AsyncSession

from chats.service import verify_chat_membership
from db.models import Message, MessageType, User
from messages.service import create_message
from .cloudinary_service import delete_file, get_thumbnail_url
from .schemas import get_msg_type

logger = logging.getLogger(__name__)


async def handle_direct_chat_upload(
    data: dict,
    sender_id: uuid.UUID,
    session: AsyncSession,
) -> Message:
    """Persist metadata for a file uploaded directly to Cloudinary and update chat.last_message."""
    chat_id = data["chat_id"]
    secure_url = data["secure_url"]
    public_id = data["public_id"]
    resource_type = data["resource_type"]
    original_name = data["original_filename"]
    file_size = data["file_size"]
    content_type = data["file_mime"]
    caption = (data.get("caption") or "").strip() or None

    is_member = await verify_chat_membership(session, chat_id, sender_id)
    if not is_member:
        raise HTTPException(status_code=403, detail="You are not a member of this chat")

    msg_type_str = get_msg_type(content_type)
    try:
        db_msg_type = MessageType(msg_type_str)
    except ValueError:
        db_msg_type = MessageType.file

    thumbnail = get_thumbnail_url(secure_url, resource_type)

    message, _ = await create_message(
        session=session,
        chat_id=chat_id,
        sender_id=sender_id,
        content=caption or original_name,
        msg_type=db_msg_type,
        reply_to_id=data.get("reply_to_id"),
        client_temp_id=data.get("client_temp_id"),
        file_key=public_id,
        file_name=original_name,
        file_url=secure_url,
        file_size=file_size,
        file_mime=content_type,
        thumbnail_url=thumbnail,
        audio_duration_ms=data.get("audio_duration_ms"),
        waveform=data.get("waveform"),
    )

    logger.info("Direct media message created: %s (%s, %s bytes)", message.id, msg_type_str, file_size)
    return message


async def handle_direct_profile_upload(
    secure_url: str,
    public_id: str,
    user_id: uuid.UUID,
    session: AsyncSession,
) -> str:
    user = await session.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    old_url = user.profile_url
    if old_url and "cloudinary" in old_url:
        try:
            parts = old_url.split("/upload/")
            if len(parts) == 2:
                path_part = parts[1].split("/", 1)[1]
                old_public_id = path_part.rsplit(".", 1)[0]
                delete_file(old_public_id, resource_type="image")
        except Exception:
            pass

    user.profile_url = secure_url
    await session.commit()
    return secure_url
