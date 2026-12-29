# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse
from sqlmodel.ext.asyncio.session import AsyncSession

from auth.dependencies import get_current_user
from db.main import get_session
from .schemas import (
    EditMessageBody,
    ForwardMessagesBody,
    MarkReadBody,
    MessageInfoResponse,
    MessageOut,
    PaginatedMessagesResponse,
    SendMessageBody,
    ToggleReactionBody,
)
from .service import (
    _get_membership,
    create_message,
    delete_messages_byID,
    edit_message_byID,
    forward_messages,
    get_chat_shared_media,
    get_message_info,
    get_messages_paginated,
    get_starred_messages,
    hydrate_messages,
    mark_chat_read,
    read_message_byID,
    search_chat_messages,
    toggle_reaction,
    toggle_star,
)

logger = logging.getLogger(__name__)

msg_router = APIRouter(prefix="/messages", tags=["MESSAGE"])


@msg_router.get("/starred", response_model=List[MessageOut])
async def list_starred_messages(
    chat_id: Optional[uuid.UUID] = Query(default=None),
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    return await get_starred_messages(user.id, session, chat_id=chat_id)


@msg_router.post("/forward", response_model=List[MessageOut])
async def forward_messages_route(
    body: ForwardMessagesBody,
    request: Request,
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    created = await forward_messages(
        message_ids=body.message_ids,
        target_chat_ids=body.target_chat_ids,
        user_id=user.id,
        session=session,
    )
    hydrated = await hydrate_messages(created, user.id, session)

    publisher = getattr(request.app.state, "publisher", None)
    if publisher:
        for h in hydrated:
            try:
                await publisher.publish_message_out(h)
            except Exception as e:
                logger.warning("Failed to publish forwarded message %s: %s", h.id, e)
    return hydrated


@msg_router.delete("/delete")
async def delete_message(
    request: Request,
    message_id: List[uuid.UUID] = Query(default=[]),
    scope: str = Query(default="everyone", pattern="^(me|everyone)$"),
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    if not message_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one message ID is required.",
        )

    chat_id, deleted_ids, applied_scope = await delete_messages_byID(
        message_id, user.id, session, scope=scope
    )

    publisher = getattr(request.app.state, "publisher", None)
    if chat_id and publisher and applied_scope == "everyone":
        try:
            await publisher.publish_delete(chat_id, deleted_ids)
        except Exception as e:
            logger.warning("Failed to publish delete event: %s", e)

    return JSONResponse(
        status_code=status.HTTP_200_OK,
        content={
            "message": "Message deleted successfully.",
            "scope": applied_scope,
            "message_ids": [str(mid) for mid in deleted_ids],
        },
    )


@msg_router.get("/{chat_id}", response_model=PaginatedMessagesResponse)
async def get_messages(
    chat_id: uuid.UUID,
    limit: int = Query(default=50, ge=1, le=100),
    before: Optional[str] = Query(default=None),
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    """Cursor-paginated messages (newest 50 by default, returns 200 [] on empty chat)."""
    return await get_messages_paginated(
        chat_id=chat_id,
        user_id=user.id,
        session=session,
        limit=limit,
        before=before,
    )


@msg_router.post("/{chat_id}", response_model=MessageOut, status_code=status.HTTP_201_CREATED)
async def send_message_rest(
    chat_id: uuid.UUID,
    body: SendMessageBody,
    request: Request,
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    """REST fallback / idempotent outbox endpoint for sending text messages."""
    await _get_membership(chat_id, user.id, session)
    msg, created = await create_message(
        session=session,
        chat_id=chat_id,
        sender_id=user.id,
        content=body.content,
        reply_to_id=body.reply_to_id,
        client_temp_id=body.client_temp_id,
    )
    hydrated_list = await hydrate_messages([msg], user.id, session)
    out = hydrated_list[0]

    publisher = getattr(request.app.state, "publisher", None)
    if created and publisher:
        try:
            await publisher.publish_message_out(out)
        except Exception as e:
            logger.warning("Failed to publish REST message %s: %s", out.id, e)

    return out


@msg_router.get("/{chat_id}/search", response_model=List[MessageOut])
async def search_messages_in_chat(
    chat_id: uuid.UUID,
    q: str = Query(min_length=1, max_length=200),
    limit: int = Query(default=40, ge=1, le=100),
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    return await search_chat_messages(chat_id, user.id, q, session, limit=limit)


@msg_router.get("/{chat_id}/media", response_model=List[MessageOut])
async def get_shared_media(
    chat_id: uuid.UUID,
    kind: str = Query(default="media", pattern="^(media|files|links)$"),
    limit: int = Query(default=60, ge=1, le=100),
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    return await get_chat_shared_media(chat_id, user.id, session, kind=kind, limit=limit)


@msg_router.post("/{chat_id}/read")
async def mark_chat_messages_read(
    chat_id: uuid.UUID,
    request: Request,
    body: Optional[MarkReadBody] = None,
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    up_to = body.up_to_message_id if body else None
    last_id, updated_ids = await mark_chat_read(chat_id, user.id, session, up_to_message_id=up_to)

    publisher = getattr(request.app.state, "publisher", None)
    if publisher and last_id and updated_ids:
        try:
            await publisher.publish_read(chat_id=chat_id, message_id=last_id, user_id=user.id)
        except Exception as e:
            logger.warning("Failed to publish read receipt: %s", e)

    return {"message": "Marked as read", "read_count": len(updated_ids)}


@msg_router.patch("/{message_id}", response_model=MessageOut)
async def edit_message(
    message_id: uuid.UUID,
    body: EditMessageBody,
    request: Request,
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    msg = await edit_message_byID(message_id, user.id, body.content, session)
    if not msg:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Message not found or you cannot edit it.",
        )

    hydrated = (await hydrate_messages([msg], user.id, session))[0]
    publisher = getattr(request.app.state, "publisher", None)
    if publisher:
        try:
            await publisher.publish_edit(
                chat_id=msg.chat_id,
                message_id=msg.id,
                content=msg.content or "",
                edited_at=msg.edited_at,
                sender_id=user.id,
            )
        except Exception as e:
            logger.warning("Failed to publish edit event: %s", e)

    return hydrated


@msg_router.patch("/{message_id}/read")
async def read_message(
    message_id: uuid.UUID,
    request: Request,
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    res = await read_message_byID(message_id, user.id, session)
    if not res:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
    chat_id, updated_ids = res
    publisher = getattr(request.app.state, "publisher", None)
    if publisher and updated_ids:
        try:
            await publisher.publish_read(chat_id=chat_id, message_id=message_id, user_id=user.id)
        except Exception as e:
            logger.warning("Failed to publish read receipt: %s", e)
    return {"message": "Message read successfully."}


@msg_router.post("/{message_id}/reactions")
async def toggle_message_reaction(
    message_id: uuid.UUID,
    body: ToggleReactionBody,
    request: Request,
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    chat_id, reactions = await toggle_reaction(message_id, user.id, body.emoji, session)
    publisher = getattr(request.app.state, "publisher", None)
    if publisher:
        try:
            await publisher.publish_reaction(
                chat_id=chat_id,
                message_id=message_id,
                reactions=[r.model_dump() for r in reactions],
            )
        except Exception as e:
            logger.warning("Failed to publish reaction event: %s", e)
    return {"message_id": str(message_id), "reactions": [r.model_dump() for r in reactions]}


@msg_router.post("/{message_id}/star")
async def toggle_star_message(
    message_id: uuid.UUID,
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    is_starred = await toggle_star(message_id, user.id, session)
    return {"message_id": str(message_id), "is_starred": is_starred}


@msg_router.get("/{message_id}/info", response_model=MessageInfoResponse)
async def message_info(
    message_id: uuid.UUID,
    user=Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    return await get_message_info(message_id, user.id, session)
