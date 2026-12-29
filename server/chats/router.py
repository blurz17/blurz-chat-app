# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
import uuid
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlmodel.ext.asyncio.session import AsyncSession

from auth.dependencies import get_current_user
from db.main import get_session
from db.models import User
from messages.service import hydrate_messages
from users.service import get_user_by_id
from .schemas import (
    AddMembersRequest,
    ChatList,
    CreateGroupRequest,
    DirectChatRequest,
    StartChatRequest,
    StartChatResponse,
    UpdateChatPreferencesRequest,
    UpdateGroupRequest,
    UpdateMemberRoleRequest,
)
from .service import (
    add_group_members,
    add_message_to_chat,
    build_chat_list_for_user,
    clear_chat_history_for_user,
    create_chat_with_message,
    create_group_chat,
    delete_chats_service,
    find_existing_chat,
    get_chat_participant_ids,
    get_or_create_direct_chat,
    remove_or_leave_group_member,
    update_chat_preferences,
    update_group_member_role,
    update_group_metadata,
)

logger = logging.getLogger(__name__)

chat_router = APIRouter(prefix="/chats", tags=["CHATS"])


async def _notify_users_new_chat(request: Request, chat_id: uuid.UUID, user_ids: List[uuid.UUID]):
    """Dynamically subscribe local connections and publish new_chat via user:{id} Redis channels."""
    try:
        manager = getattr(request.app.state, "manager", None)
        subscriber = getattr(request.app.state, "subscriber", None)
        publisher = getattr(request.app.state, "publisher", None)

        if manager:
            for uid in user_ids:
                await manager.add_user_to_chat(uid, chat_id)
        if subscriber:
            await subscriber.subscribe([chat_id])
        if publisher:
            for uid in user_ids:
                await publisher.publish_user_event(
                    uid, {"type": "new_chat", "chat_id": str(chat_id)}
                )
    except Exception as e:
        logger.warning("Failed to broadcast new_chat %s: %s", chat_id, e)


@chat_router.get("/mine", response_model=List[ChatList])
async def get_all_user_chats(
    request: Request,
    session: AsyncSession = Depends(get_session),
    C_User: User = Depends(get_current_user),
):
    redis_client = getattr(getattr(request.app.state, "manager", None), "redis", None)
    return await build_chat_list_for_user(session, C_User.id, redis_client=redis_client)


@chat_router.post("/direct", response_model=ChatList)
async def open_direct_chat(
    body: DirectChatRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Find or create a 1-to-1 chat cleanly without forcing an unwanted initial message."""
    if body.recipient_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot start a chat with yourself.")

    recipient = await get_user_by_id(id=body.recipient_id, session=session)
    if not recipient:
        raise HTTPException(status_code=404, detail="User not found.")

    chat, is_new = await get_or_create_direct_chat(session, current_user.id, recipient.id)
    if is_new:
        await _notify_users_new_chat(request, chat.id, [current_user.id, recipient.id])

    redis_client = getattr(getattr(request.app.state, "manager", None), "redis", None)
    items = await build_chat_list_for_user(
        session, current_user.id, redis_client=redis_client, chat_ids_filter=[chat.id]
    )
    if not items:
        raise HTTPException(status_code=500, detail="Failed to load created chat.")
    return items[0]


@chat_router.post("/start", response_model=StartChatResponse)
async def start_chat(
    body: StartChatRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    if body.recipient_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot start a chat with yourself.")

    recipient = await get_user_by_id(id=body.recipient_id, session=session)
    if not recipient:
        raise HTTPException(status_code=404, detail="User not found.")

    existing_chat = await find_existing_chat(
        session=session, user1_id=current_user.id, user2_id=recipient.id
    )
    publisher = getattr(request.app.state, "publisher", None)

    if existing_chat:
        message = await add_message_to_chat(
            session=session,
            chat_id=existing_chat.id,
            sender_id=current_user.id,
            content=body.message,
        )
        hydrated = (await hydrate_messages([message], current_user.id, session))[0]
        if publisher:
            try:
                await publisher.publish_message_out(hydrated)
            except Exception as e:
                logger.warning("Failed to publish start_chat message: %s", e)
        return StartChatResponse(chat_id=existing_chat.id, is_new=False, message=hydrated)

    chat, message = await create_chat_with_message(
        session=session,
        sender_id=current_user.id,
        recipient_id=recipient.id,
        content=body.message,
    )
    await _notify_users_new_chat(request, chat.id, [current_user.id, recipient.id])
    hydrated = (await hydrate_messages([message], current_user.id, session))[0]
    if publisher:
        try:
            await publisher.publish_message_out(hydrated)
        except Exception as e:
            logger.warning("Failed to publish initial message: %s", e)

    return StartChatResponse(chat_id=chat.id, is_new=True, message=hydrated)


# ── Group Chats ──────────────────────────────────────────────────────

@chat_router.post("/group", response_model=ChatList, status_code=status.HTTP_201_CREATED)
async def create_group(
    body: CreateGroupRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    chat, sys_msg, all_member_ids = await create_group_chat(
        session=session,
        creator=current_user,
        name=body.name,
        member_ids=body.member_ids,
        description=body.description,
        avatar_url=body.avatar_url,
    )
    await _notify_users_new_chat(request, chat.id, all_member_ids)
    redis_client = getattr(getattr(request.app.state, "manager", None), "redis", None)
    items = await build_chat_list_for_user(
        session, current_user.id, redis_client=redis_client, chat_ids_filter=[chat.id]
    )
    return items[0]


@chat_router.patch("/{chat_id}/group", response_model=ChatList)
async def update_group(
    chat_id: uuid.UUID,
    body: UpdateGroupRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    chat, sys_msg = await update_group_metadata(
        session=session,
        chat_id=chat_id,
        actor=current_user,
        name=body.name,
        description=body.description,
        avatar_url=body.avatar_url,
    )
    publisher = getattr(request.app.state, "publisher", None)
    if publisher:
        if sys_msg:
            hydrated = (await hydrate_messages([sys_msg], current_user.id, session))[0]
            await publisher.publish_message_out(hydrated)
        await publisher.publish_chat_updated(chat_id)

    redis_client = getattr(getattr(request.app.state, "manager", None), "redis", None)
    items = await build_chat_list_for_user(
        session, current_user.id, redis_client=redis_client, chat_ids_filter=[chat.id]
    )
    return items[0]


@chat_router.post("/{chat_id}/members")
async def add_members(
    chat_id: uuid.UUID,
    body: AddMembersRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    added_ids, sys_msg = await add_group_members(session, chat_id, current_user, body.member_ids)
    if added_ids:
        await _notify_users_new_chat(request, chat_id, added_ids)
    publisher = getattr(request.app.state, "publisher", None)
    if publisher:
        if sys_msg:
            hydrated = (await hydrate_messages([sys_msg], current_user.id, session))[0]
            await publisher.publish_message_out(hydrated)
        await publisher.publish_chat_updated(chat_id)
    return {"added": [str(uid) for uid in added_ids]}


@chat_router.delete("/{chat_id}/members/{member_id}")
async def remove_member(
    chat_id: uuid.UUID,
    member_id: uuid.UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    sys_msg = await remove_or_leave_group_member(session, chat_id, current_user, member_id)
    publisher = getattr(request.app.state, "publisher", None)
    if publisher:
        if sys_msg:
            hydrated = (await hydrate_messages([sys_msg], current_user.id, session))[0]
            await publisher.publish_message_out(hydrated)
        await publisher.publish_chat_updated(chat_id)
        await publisher.publish_user_event(
            member_id, {"type": "removed_from_chat", "chat_id": str(chat_id)}
        )
    return {"message": "Member removed"}


@chat_router.patch("/{chat_id}/members/{member_id}/role")
async def set_member_role(
    chat_id: uuid.UUID,
    member_id: uuid.UUID,
    body: UpdateMemberRoleRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    await update_group_member_role(session, chat_id, current_user, member_id, body.role)
    publisher = getattr(request.app.state, "publisher", None)
    if publisher:
        await publisher.publish_chat_updated(chat_id)
    return {"message": "Role updated", "role": body.role}


# ── Per-User Chat Preferences (Pin / Mute / Archive / Clear) ─────────

@chat_router.patch("/{chat_id}/preferences")
async def patch_chat_preferences(
    chat_id: uuid.UUID,
    body: UpdateChatPreferencesRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    cp = await update_chat_preferences(
        session=session,
        chat_id=chat_id,
        user_id=current_user.id,
        is_pinned=body.is_pinned,
        is_muted=body.is_muted,
        muted_until=body.muted_until,
        is_archived=body.is_archived,
    )
    return {
        "chat_id": str(chat_id),
        "is_pinned": cp.is_pinned,
        "pinned_at": cp.pinned_at,
        "is_muted": cp.is_muted,
        "muted_until": cp.muted_until,
        "is_archived": cp.is_archived,
    }


@chat_router.post("/{chat_id}/clear")
async def clear_chat(
    chat_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    await clear_chat_history_for_user(session, chat_id, current_user.id)
    return {"message": "Chat history cleared"}


@chat_router.delete("/delete", status_code=status.HTTP_200_OK)
async def delete_chats(
    request: Request,
    ids: List[uuid.UUID] = Query(default=[]),
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    if not ids:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one chat ID is required.",
        )

    # Capture participants before deleting so we can broadcast chat_deleted
    affected_users: dict[uuid.UUID, list[uuid.UUID]] = {}
    for cid in ids:
        affected_users[cid] = await get_chat_participant_ids(session, cid)

    success = await delete_chats_service(ids, current_user.id, session)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No chats found or you don't have permission to delete them.",
        )

    publisher = getattr(request.app.state, "publisher", None)
    if publisher:
        for cid, uids in affected_users.items():
            for uid in uids:
                try:
                    await publisher.publish_user_event(
                        uid, {"type": "chat_deleted", "chat_id": str(cid)}
                    )
                except Exception:
                    pass

    return {"message": f"Successfully deleted {len(ids)} chat(s)"}
