# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
import uuid
from datetime import datetime
from typing import Dict, List, Optional, Set, Tuple

from fastapi import HTTPException, status
from sqlalchemy import and_, case, func as sa_func
from sqlmodel import delete, select, update
from sqlmodel.ext.asyncio.session import AsyncSession

from db.models import (
    Chat,
    ChatParticipants,
    Message,
    MessageDeletion,
    MessageStatus,
    MessageType,
    ParticipantRole,
    User,
    utc_now,
)
from messages.service import create_message
from .schemas import ChatList, LastMessagePreview, Participant

logger = logging.getLogger(__name__)


async def get_online_user_ids(redis_client, user_ids: List[uuid.UUID]) -> Set[uuid.UUID]:
    """Batch-check presence in Redis for a list of user IDs (1 pipeline round-trip)."""
    if not redis_client or not user_ids:
        return set()
    try:
        pipe = redis_client.pipeline()
        for uid in user_ids:
            pipe.exists(f"presence:{uid}")
        results = await pipe.execute()
        return {uid for uid, exists in zip(user_ids, results) if exists}
    except Exception as e:
        logger.warning("Presence batch lookup failed: %s", e)
        return set()


async def build_chat_list_for_user(
    session: AsyncSession,
    user_id: uuid.UUID,
    redis_client=None,
    chat_ids_filter: Optional[List[uuid.UUID]] = None,
) -> List[ChatList]:
    """
    Efficient bulk query for a user's chats (direct + group) with ZERO N+1 queries:
    1. Load user's ChatParticipants + Chat rows
    2. Bulk-load all members for those chats
    3. Bulk-load last messages by chat.last_message_id (falling back if needed)
    4. Single aggregated unread count query across all chats
    5. Single Redis pipeline for real online status
    """
    my_cp_stmt = (
        select(Chat, ChatParticipants)
        .join(ChatParticipants, ChatParticipants.chat_id == Chat.id)
        .where(ChatParticipants.user_id == user_id)
    )
    if chat_ids_filter is not None:
        my_cp_stmt = my_cp_stmt.where(Chat.id.in_(chat_ids_filter))

    rows = (await session.execute(my_cp_stmt)).all()
    if not rows:
        return []

    chat_ids = [chat.id for chat, _ in rows]
    my_cp_map: Dict[uuid.UUID, ChatParticipants] = {chat.id: cp for chat, cp in rows}

    # 2. Bulk-load all participants + User rows for these chats
    members_stmt = (
        select(ChatParticipants, User)
        .join(User, User.id == ChatParticipants.user_id)
        .where(ChatParticipants.chat_id.in_(chat_ids))
    )
    member_rows = (await session.execute(members_stmt)).all()

    members_by_chat: Dict[uuid.UUID, List[Tuple[ChatParticipants, User]]] = {}
    all_user_ids: Set[uuid.UUID] = set()
    user_name_map: Dict[uuid.UUID, str] = {}
    for cp, u in member_rows:
        members_by_chat.setdefault(cp.chat_id, []).append((cp, u))
        all_user_ids.add(u.id)
        user_name_map[u.id] = f"{u.first_name or ''} {u.last_name or ''}".strip() or u.username

    # 3. Bulk-load last messages
    last_msg_ids = [c.last_message_id for c, _ in rows if c.last_message_id is not None]
    last_msg_map: Dict[uuid.UUID, Message] = {}
    if last_msg_ids:
        lm_res = await session.execute(select(Message).where(Message.id.in_(last_msg_ids)))
        for m in lm_res.scalars().all():
            last_msg_map[m.chat_id] = m

    # Check if any last_message was deleted for me or predates cleared_before -> load visible latest if needed
    deleted_subq = select(MessageDeletion.message_id).where(MessageDeletion.user_id == user_id)

    # 4. Single aggregated unread count query per chat (respecting cleared_before, deletions, and last_read_at)
    unread_stmt = (
        select(Message.chat_id, sa_func.count(Message.id))
        .join(
            ChatParticipants,
            and_(
                ChatParticipants.chat_id == Message.chat_id,
                ChatParticipants.user_id == user_id,
            ),
        )
        .where(
            Message.chat_id.in_(chat_ids),
            Message.sender_id != user_id,
            Message.deleted_for_everyone == False,  # noqa: E712
            ~Message.id.in_(deleted_subq),
            (ChatParticipants.cleared_before.is_(None)) | (Message.sent_at > ChatParticipants.cleared_before),
            case(
                (ChatParticipants.last_read_at.is_not(None), Message.sent_at > ChatParticipants.last_read_at),
                else_=(Message.status != MessageStatus.read),
            ),
        )
        .group_by(Message.chat_id)
    )
    unread_rows = (await session.execute(unread_stmt)).all()
    unread_map: Dict[uuid.UUID, int] = {cid: int(cnt) for cid, cnt in unread_rows}

    # 5. Batch Redis presence check
    online_ids = await get_online_user_ids(redis_client, list(all_user_ids))

    result: List[ChatList] = []
    for chat, my_cp in rows:
        raw_members = members_by_chat.get(chat.id, [])
        participants_list: List[Participant] = []
        primary_partner: Optional[Participant] = None

        for cp, u in raw_members:
            is_online = u.id in online_ids and (u.show_last_seen or u.id == user_id)
            last_seen = u.last_seen_at if (u.show_last_seen or u.id == user_id) else None
            p = Participant(
                user_id=u.id,
                username=u.username,
                first_name=u.first_name,
                last_name=u.last_name,
                profile_url=u.profile_url or "",
                phone=u.phone,
                bio=u.bio,
                role=cp.role,
                is_online=is_online,
                last_seen_at=last_seen,
            )
            participants_list.append(p)
            if not chat.is_group and u.id != user_id:
                primary_partner = p

        # If a 1-to-1 chat somehow has no other member (e.g., partner deleted account), skip safely
        if not chat.is_group and primary_partner is None:
            continue

        last_msg = last_msg_map.get(chat.id)
        if last_msg and my_cp.cleared_before and last_msg.sent_at <= my_cp.cleared_before:
            last_msg = None

        preview: Optional[LastMessagePreview] = None
        if last_msg:
            is_del = bool(last_msg.deleted_for_everyone)
            preview = LastMessagePreview(
                id=last_msg.id,
                content=None if is_del else last_msg.content,
                msg_type=last_msg.msg_type.value if hasattr(last_msg.msg_type, "value") else str(last_msg.msg_type),
                sender_id=last_msg.sender_id,
                sender_name=user_name_map.get(last_msg.sender_id),
                sent_at=last_msg.sent_at,
                status=last_msg.status.value if hasattr(last_msg.status, "value") else str(last_msg.status),
                deleted_for_everyone=is_del,
            )

        result.append(
            ChatList(
                id=chat.id,
                is_group=bool(chat.is_group),
                name=chat.name,
                description=chat.description,
                avatar_url=chat.avatar_url,
                created_by=chat.created_by,
                created_at=chat.created_at,
                participants=primary_partner,
                members=participants_list,
                last_message=preview,
                unread_count=unread_map.get(chat.id, 0),
                is_pinned=bool(my_cp.is_pinned),
                pinned_at=my_cp.pinned_at,
                is_muted=bool(my_cp.is_muted),
                muted_until=my_cp.muted_until,
                is_archived=bool(my_cp.is_archived),
                my_role=my_cp.role,
            )
        )

    # Sort: pinned first (most recently pinned first), then most recent message / chat creation
    def _sort_key(c: ChatList):
        ts = c.last_message.sent_at if c.last_message else c.created_at
        pin_ts = c.pinned_at if c.pinned_at else c.created_at
        return (1 if c.is_pinned else 0, pin_ts if c.is_pinned else ts, ts)

    result.sort(key=_sort_key, reverse=True)
    return result


# ── Legacy helper kept for existing tests ────────────────────────────

async def get_user_chats_with_others(session: AsyncSession, user_id: uuid.UUID):
    subquery = select(ChatParticipants.chat_id).where(ChatParticipants.user_id == user_id)
    statement = (
        select(Chat, User)
        .join(ChatParticipants, ChatParticipants.chat_id == Chat.id)
        .join(User, User.id == ChatParticipants.user_id)
        .where(Chat.id.in_(subquery))
        .where(User.id != user_id)
    )
    result = await session.exec(statement)
    return result.all()


async def get_last_message(session: AsyncSession, chat_id: uuid.UUID) -> Message | None:
    stmt = (
        select(Message)
        .where(Message.chat_id == chat_id)
        .order_by(Message.sent_at.desc(), Message.id.desc())
        .limit(1)
    )
    result = await session.exec(stmt)
    return result.first()


async def get_unread_count(session: AsyncSession, chat_id: uuid.UUID, user_id: uuid.UUID) -> int:
    stmt = (
        select(sa_func.count())
        .select_from(Message)
        .where(
            Message.chat_id == chat_id,
            Message.sender_id != user_id,
            Message.status != MessageStatus.read,
        )
    )
    result = await session.execute(stmt)
    return result.scalar() or 0


async def find_existing_chat(
    session: AsyncSession, user1_id: uuid.UUID, user2_id: uuid.UUID
) -> Chat | None:
    """Find an existing 1-to-1 (non-group) chat between user1 and user2."""
    subquery = (
        select(ChatParticipants.chat_id)
        .where(ChatParticipants.user_id == user1_id)
        .intersect(
            select(ChatParticipants.chat_id).where(ChatParticipants.user_id == user2_id)
        )
    )
    statement = select(Chat).where(
        Chat.id.in_(subquery),
        Chat.is_group == False,  # noqa: E712
    )
    result = await session.execute(statement)
    return result.scalars().first()


async def get_or_create_direct_chat(
    session: AsyncSession,
    user1_id: uuid.UUID,
    user2_id: uuid.UUID,
) -> Tuple[Chat, bool]:
    """Find or create an empty 1-to-1 chat WITHOUT injecting a fake greeting message."""
    existing = await find_existing_chat(session, user1_id, user2_id)
    if existing:
        # If the user previously archived it, unarchive so it opens cleanly
        await session.execute(
            update(ChatParticipants)
            .where(ChatParticipants.chat_id == existing.id, ChatParticipants.user_id == user1_id)
            .values(is_archived=False)
        )
        await session.commit()
        return existing, False

    now = utc_now()
    chat = Chat(is_group=False, created_by=user1_id, created_at=now, updated_at=now)
    session.add(chat)
    await session.flush()

    session.add(ChatParticipants(chat_id=chat.id, user_id=user1_id, role=ParticipantRole.member.value))
    session.add(ChatParticipants(chat_id=chat.id, user_id=user2_id, role=ParticipantRole.member.value))
    await session.commit()
    await session.refresh(chat)
    return chat, True


async def create_chat_with_message(
    session: AsyncSession,
    sender_id: uuid.UUID,
    recipient_id: uuid.UUID,
    content: str,
    msg_type: MessageType = MessageType.text,
) -> Tuple[Chat, Message]:
    chat, _ = await get_or_create_direct_chat(session, sender_id, recipient_id)
    message, _ = await create_message(
        session=session,
        chat_id=chat.id,
        sender_id=sender_id,
        content=content,
        msg_type=msg_type,
    )
    await session.refresh(chat)
    return chat, message


async def add_message_to_chat(
    session: AsyncSession,
    chat_id: uuid.UUID,
    sender_id: uuid.UUID,
    content: str,
    msg_type: MessageType = MessageType.text,
    reply_to_id: Optional[uuid.UUID] = None,
    client_temp_id: Optional[str] = None,
) -> Message:
    msg, _ = await create_message(
        session=session,
        chat_id=chat_id,
        sender_id=sender_id,
        content=content,
        msg_type=msg_type,
        reply_to_id=reply_to_id,
        client_temp_id=client_temp_id,
    )
    return msg


async def create_group_chat(
    session: AsyncSession,
    creator: User,
    name: str,
    member_ids: List[uuid.UUID],
    description: Optional[str] = None,
    avatar_url: Optional[str] = None,
) -> Tuple[Chat, Message, List[uuid.UUID]]:
    unique_members = [uid for uid in dict.fromkeys(member_ids) if uid != creator.id]
    if not unique_members:
        raise HTTPException(status_code=400, detail="A group requires at least one other member.")

    # Verify target users exist
    res = await session.execute(select(User.id).where(User.id.in_(unique_members)))
    valid_member_ids = list(res.scalars().all())
    if not valid_member_ids:
        raise HTTPException(status_code=404, detail="No valid users found to add.")

    now = utc_now()
    chat = Chat(
        is_group=True,
        name=name.strip(),
        description=description.strip() if description else None,
        avatar_url=avatar_url,
        created_by=creator.id,
        created_at=now,
        updated_at=now,
    )
    session.add(chat)
    await session.flush()

    session.add(ChatParticipants(chat_id=chat.id, user_id=creator.id, role=ParticipantRole.owner.value))
    for uid in valid_member_ids:
        session.add(ChatParticipants(chat_id=chat.id, user_id=uid, role=ParticipantRole.member.value))

    creator_name = f"{creator.first_name} {creator.last_name}".strip() or creator.username
    sys_msg = Message(
        chat_id=chat.id,
        sender_id=creator.id,
        content=f'{creator_name} created group "{chat.name}"',
        msg_type=MessageType.system,
        status=MessageStatus.read,
        sent_at=now,
        updated_at=now,
    )
    session.add(sys_msg)
    await session.flush()

    chat.last_message_id = sys_msg.id
    chat.last_message_at = sys_msg.sent_at
    await session.commit()
    await session.refresh(chat)
    await session.refresh(sys_msg)

    all_ids = [creator.id] + valid_member_ids
    return chat, sys_msg, all_ids


async def _require_group_admin(
    session: AsyncSession, chat_id: uuid.UUID, user_id: uuid.UUID
) -> Tuple[Chat, ChatParticipants]:
    chat_res = await session.execute(select(Chat).where(Chat.id == chat_id))
    chat = chat_res.scalar_one_or_none()
    if not chat or not chat.is_group:
        raise HTTPException(status_code=404, detail="Group not found.")

    cp_res = await session.execute(
        select(ChatParticipants).where(
            ChatParticipants.chat_id == chat_id, ChatParticipants.user_id == user_id
        )
    )
    cp = cp_res.scalar_one_or_none()
    if not cp or cp.role not in (ParticipantRole.owner.value, ParticipantRole.admin.value):
        raise HTTPException(status_code=403, detail="Only group admins can perform this action.")
    return chat, cp


async def update_group_metadata(
    session: AsyncSession,
    chat_id: uuid.UUID,
    actor: User,
    name: Optional[str] = None,
    description: Optional[str] = None,
    avatar_url: Optional[str] = None,
) -> Tuple[Chat, Optional[Message]]:
    chat, _ = await _require_group_admin(session, chat_id, actor.id)
    changes: List[str] = []
    if name is not None and name.strip() and name.strip() != chat.name:
        chat.name = name.strip()
        changes.append(f'changed the group name to "{chat.name}"')
    if description is not None and description != chat.description:
        chat.description = description.strip() or None
        changes.append("updated the group description")
    if avatar_url is not None and avatar_url != chat.avatar_url:
        chat.avatar_url = avatar_url
        changes.append("updated the group icon")

    chat.updated_at = utc_now()
    session.add(chat)
    await session.commit()
    await session.refresh(chat)

    sys_msg = None
    if changes:
        actor_name = f"{actor.first_name} {actor.last_name}".strip() or actor.username
        sys_msg, _ = await create_message(
            session=session,
            chat_id=chat_id,
            sender_id=actor.id,
            content=f"{actor_name} {', '.join(changes)}",
            msg_type=MessageType.system,
        )
    return chat, sys_msg


async def add_group_members(
    session: AsyncSession,
    chat_id: uuid.UUID,
    actor: User,
    member_ids: List[uuid.UUID],
) -> Tuple[List[uuid.UUID], Optional[Message]]:
    await _require_group_admin(session, chat_id, actor.id)

    existing_res = await session.execute(
        select(ChatParticipants.user_id).where(ChatParticipants.chat_id == chat_id)
    )
    existing_ids = set(existing_res.scalars().all())
    to_add = [uid for uid in dict.fromkeys(member_ids) if uid not in existing_ids]
    if not to_add:
        return [], None

    users_res = await session.execute(select(User).where(User.id.in_(to_add)))
    users = list(users_res.scalars().all())
    if not users:
        raise HTTPException(status_code=404, detail="Users not found.")

    for u in users:
        session.add(ChatParticipants(chat_id=chat_id, user_id=u.id, role=ParticipantRole.member.value))
    await session.commit()

    actor_name = f"{actor.first_name} {actor.last_name}".strip() or actor.username
    added_names = ", ".join(f"{u.first_name} {u.last_name}".strip() or u.username for u in users)
    sys_msg, _ = await create_message(
        session=session,
        chat_id=chat_id,
        sender_id=actor.id,
        content=f"{actor_name} added {added_names}",
        msg_type=MessageType.system,
    )
    return [u.id for u in users], sys_msg


async def remove_or_leave_group_member(
    session: AsyncSession,
    chat_id: uuid.UUID,
    actor: User,
    target_user_id: uuid.UUID,
) -> Optional[Message]:
    is_self = actor.id == target_user_id
    if not is_self:
        await _require_group_admin(session, chat_id, actor.id)

    target_cp_res = await session.execute(
        select(ChatParticipants).where(
            ChatParticipants.chat_id == chat_id, ChatParticipants.user_id == target_user_id
        )
    )
    target_cp = target_cp_res.scalar_one_or_none()
    if not target_cp:
        raise HTTPException(status_code=404, detail="Member not in group.")
    if not is_self and target_cp.role == ParticipantRole.owner.value:
        raise HTTPException(status_code=403, detail="Cannot remove the group owner.")

    target_user_res = await session.execute(select(User).where(User.id == target_user_id))
    target_user = target_user_res.scalar_one_or_none()

    await session.delete(target_cp)
    await session.commit()

    actor_name = f"{actor.first_name} {actor.last_name}".strip() or actor.username
    target_name = (
        f"{target_user.first_name} {target_user.last_name}".strip() or target_user.username
        if target_user
        else "a member"
    )
    text = f"{actor_name} left the group" if is_self else f"{actor_name} removed {target_name}"
    sys_msg, _ = await create_message(
        session=session,
        chat_id=chat_id,
        sender_id=actor.id,
        content=text,
        msg_type=MessageType.system,
    )
    return sys_msg


async def update_group_member_role(
    session: AsyncSession,
    chat_id: uuid.UUID,
    actor: User,
    target_user_id: uuid.UUID,
    role: str,
) -> None:
    await _require_group_admin(session, chat_id, actor.id)
    target_res = await session.execute(
        select(ChatParticipants).where(
            ChatParticipants.chat_id == chat_id, ChatParticipants.user_id == target_user_id
        )
    )
    target_cp = target_res.scalar_one_or_none()
    if not target_cp:
        raise HTTPException(status_code=404, detail="Member not found.")
    if target_cp.role == ParticipantRole.owner.value:
        raise HTTPException(status_code=403, detail="Cannot change owner role.")
    target_cp.role = role
    session.add(target_cp)
    await session.commit()


async def update_chat_preferences(
    session: AsyncSession,
    chat_id: uuid.UUID,
    user_id: uuid.UUID,
    is_pinned: Optional[bool] = None,
    is_muted: Optional[bool] = None,
    muted_until: Optional[datetime] = None,
    is_archived: Optional[bool] = None,
) -> ChatParticipants:
    cp_res = await session.execute(
        select(ChatParticipants).where(
            ChatParticipants.chat_id == chat_id, ChatParticipants.user_id == user_id
        )
    )
    cp = cp_res.scalar_one_or_none()
    if not cp:
        raise HTTPException(status_code=404, detail="Chat not found.")

    if is_pinned is not None:
        cp.is_pinned = is_pinned
        cp.pinned_at = utc_now() if is_pinned else None
    if is_muted is not None:
        cp.is_muted = is_muted
        cp.muted_until = muted_until if is_muted else None
    if is_archived is not None:
        cp.is_archived = is_archived
        if is_archived:
            cp.is_pinned = False
            cp.pinned_at = None

    session.add(cp)
    await session.commit()
    await session.refresh(cp)
    return cp


async def clear_chat_history_for_user(
    session: AsyncSession, chat_id: uuid.UUID, user_id: uuid.UUID
) -> None:
    cp_res = await session.execute(
        select(ChatParticipants).where(
            ChatParticipants.chat_id == chat_id, ChatParticipants.user_id == user_id
        )
    )
    cp = cp_res.scalar_one_or_none()
    if not cp:
        raise HTTPException(status_code=404, detail="Chat not found.")
    cp.cleared_before = utc_now()
    session.add(cp)
    await session.commit()


async def delete_chats_service(
    ids: List[uuid.UUID], current_user_id: uuid.UUID, session: AsyncSession
) -> bool:
    if not ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide at least one ID.",
        )
    try:
        verify_query = select(ChatParticipants.chat_id).where(
            ChatParticipants.chat_id.in_(ids),
            ChatParticipants.user_id == current_user_id,
        )
        result = await session.execute(verify_query)
        valid_ids = result.scalars().all()

        if len(valid_ids) != len(set(ids)):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="One or more chat IDs are invalid or unauthorized.",
            )

        await session.execute(delete(Message).where(Message.chat_id.in_(valid_ids)))
        await session.execute(delete(ChatParticipants).where(ChatParticipants.chat_id.in_(valid_ids)))
        await session.execute(delete(Chat).where(Chat.id.in_(valid_ids)))
        await session.commit()
        return True
    except HTTPException:
        raise
    except Exception:
        await session.rollback()
        raise


async def get_user_chat_ids(session: AsyncSession, user_id: uuid.UUID) -> list[uuid.UUID]:
    stmt = select(ChatParticipants.chat_id).where(ChatParticipants.user_id == user_id)
    result = await session.exec(stmt)
    return list(result.all())


async def get_chat_participant_ids(session: AsyncSession, chat_id: uuid.UUID) -> list[uuid.UUID]:
    stmt = select(ChatParticipants.user_id).where(ChatParticipants.chat_id == chat_id)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def verify_chat_membership(
    session: AsyncSession, chat_id: uuid.UUID, user_id: uuid.UUID
) -> bool:
    stmt = select(ChatParticipants).where(
        ChatParticipants.chat_id == chat_id,
        ChatParticipants.user_id == user_id,
    )
    result = await session.exec(stmt)
    return result.first() is not None
