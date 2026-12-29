# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy import and_, or_, tuple_
from sqlmodel import delete, select, update
from sqlmodel.ext.asyncio.session import AsyncSession

from db.models import (
    Chat,
    ChatParticipants,
    Message,
    MessageDeletion,
    MessageReaction,
    MessageStatus,
    MessageType,
    StarredMessage,
    User,
    utc_now,
)
from media.cloudinary_service import delete_file
from .schemas import (
    MessageInfoResponse,
    MessageOut,
    MessageReceiptUser,
    PaginatedMessagesResponse,
    ReactionGroup,
    ReplyPreview,
)

logger = logging.getLogger(__name__)


def _encode_cursor(sent_at: datetime, msg_id: uuid.UUID) -> str:
    return f"{sent_at.isoformat()}|{msg_id}"


def _decode_cursor(cursor: str) -> Tuple[datetime, uuid.UUID]:
    try:
        ts_str, id_str = cursor.split("|", 1)
        dt = datetime.fromisoformat(ts_str)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt, uuid.UUID(id_str)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid pagination cursor.",
        )


def _format_user_name(u: Optional[User]) -> str:
    if not u:
        return "Deleted User"
    full = f"{u.first_name or ''} {u.last_name or ''}".strip()
    return full or u.username


async def hydrate_messages(
    messages: List[Message],
    current_user_id: uuid.UUID,
    session: AsyncSession,
) -> List[MessageOut]:
    """Attach sender info, reply previews, grouped reactions, and star status in bulk (zero N+1)."""
    if not messages:
        return []

    msg_ids = [m.id for m in messages]
    reply_ids = list({m.reply_to_id for m in messages if m.reply_to_id is not None})

    # 1. Load reply target messages if any
    reply_map: Dict[uuid.UUID, Message] = {}
    if reply_ids:
        res = await session.execute(select(Message).where(Message.id.in_(reply_ids)))
        for rm in res.scalars().all():
            reply_map[rm.id] = rm

    # 2. Load all relevant sender users (messages + reply targets)
    sender_ids = list(
        {m.sender_id for m in messages}
        | {rm.sender_id for rm in reply_map.values()}
    )
    user_map: Dict[uuid.UUID, User] = {}
    if sender_ids:
        res = await session.execute(select(User).where(User.id.in_(sender_ids)))
        for u in res.scalars().all():
            user_map[u.id] = u

    # 3. Load reactions for these messages
    reactions_by_msg: Dict[uuid.UUID, Dict[str, List[str]]] = {}
    res = await session.execute(
        select(MessageReaction).where(MessageReaction.message_id.in_(msg_ids))
    )
    for r in res.scalars().all():
        reactions_by_msg.setdefault(r.message_id, {}).setdefault(r.emoji, []).append(str(r.user_id))

    # 4. Load starred flags for current_user_id
    starred_ids: set[uuid.UUID] = set()
    res = await session.execute(
        select(StarredMessage.message_id).where(
            StarredMessage.user_id == current_user_id,
            StarredMessage.message_id.in_(msg_ids),
        )
    )
    starred_ids = set(res.scalars().all())

    me_str = str(current_user_id)
    out: List[MessageOut] = []

    for m in messages:
        sender = user_map.get(m.sender_id)
        reply_preview: Optional[ReplyPreview] = None
        if m.reply_to_id and m.reply_to_id in reply_map:
            rm = reply_map[m.reply_to_id]
            r_sender = user_map.get(rm.sender_id)
            reply_preview = ReplyPreview(
                id=rm.id,
                sender_id=rm.sender_id,
                sender_name=_format_user_name(r_sender),
                content=None if rm.deleted_for_everyone else rm.content,
                msg_type=rm.msg_type.value if hasattr(rm.msg_type, "value") else str(rm.msg_type),
                file_name=None if rm.deleted_for_everyone else rm.file_name,
                thumbnail_url=None if rm.deleted_for_everyone else rm.thumbnail_url,
                deleted_for_everyone=bool(rm.deleted_for_everyone),
            )

        r_groups: List[ReactionGroup] = []
        for emoji_char, uids in reactions_by_msg.get(m.id, {}).items():
            r_groups.append(
                ReactionGroup(
                    emoji=emoji_char,
                    count=len(uids),
                    user_ids=uids,
                    me=(me_str in uids),
                )
            )

        is_deleted = bool(m.deleted_for_everyone)
        out.append(
            MessageOut(
                id=m.id,
                chat_id=m.chat_id,
                sender_id=m.sender_id,
                sender_name=_format_user_name(sender),
                sender_avatar=sender.profile_url if sender else None,
                content=None if is_deleted else m.content,
                msg_type=m.msg_type.value if hasattr(m.msg_type, "value") else str(m.msg_type),
                status=m.status.value if hasattr(m.status, "value") else str(m.status),
                sent_at=m.sent_at,
                is_edited=bool(m.is_edited),
                edited_at=m.edited_at,
                deleted_for_everyone=is_deleted,
                deleted_at=m.deleted_at,
                reply_to_id=m.reply_to_id,
                reply_to=reply_preview,
                forwarded_from_id=m.forwarded_from_id,
                client_temp_id=m.client_temp_id,
                file_key=None if is_deleted else m.file_key,
                file_name=None if is_deleted else m.file_name,
                file_url=None if is_deleted else m.file_url,
                file_size=None if is_deleted else m.file_size,
                file_mime=None if is_deleted else m.file_mime,
                thumbnail_url=None if is_deleted else m.thumbnail_url,
                audio_duration_ms=None if is_deleted else m.audio_duration_ms,
                waveform=None if is_deleted else m.waveform,
                reactions=r_groups,
                is_starred=(m.id in starred_ids),
            )
        )

    return out


async def _get_membership(
    chat_id: uuid.UUID, user_id: uuid.UUID, session: AsyncSession
) -> ChatParticipants:
    stmt = select(ChatParticipants).where(
        ChatParticipants.chat_id == chat_id,
        ChatParticipants.user_id == user_id,
    )
    res = await session.execute(stmt)
    membership = res.scalar_one_or_none()
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this chat.",
        )
    return membership


async def get_messages_paginated(
    chat_id: uuid.UUID,
    user_id: uuid.UUID,
    session: AsyncSession,
    limit: int = 50,
    before: Optional[str] = None,
) -> PaginatedMessagesResponse:
    """
    Cursor-based newest-first pagination (fixes the 50-message ceiling bug).
    Always returns chronological ascending items for direct rendering.
    """
    membership = await _get_membership(chat_id, user_id, session)

    deleted_subq = select(MessageDeletion.message_id).where(
        MessageDeletion.user_id == user_id
    )

    conditions = [
        Message.chat_id == chat_id,
        ~Message.id.in_(deleted_subq),
    ]
    if membership.cleared_before is not None:
        conditions.append(Message.sent_at > membership.cleared_before)

    if before:
        cursor_ts, cursor_id = _decode_cursor(before)
        conditions.append(
            or_(
                Message.sent_at < cursor_ts,
                and_(Message.sent_at == cursor_ts, Message.id < cursor_id),
            )
        )

    stmt = (
        select(Message)
        .where(*conditions)
        .order_by(Message.sent_at.desc(), Message.id.desc())
        .limit(limit + 1)
    )
    res = await session.execute(stmt)
    rows = list(res.scalars().all())

    has_more = len(rows) > limit
    if has_more:
        rows = rows[:limit]

    # Reverse into chronological ascending order (oldest -> newest)
    rows.reverse()

    next_cursor = _encode_cursor(rows[0].sent_at, rows[0].id) if (has_more and rows) else None
    hydrated = await hydrate_messages(rows, user_id, session)

    return PaginatedMessagesResponse(
        items=hydrated,
        next_cursor=next_cursor,
        has_more=has_more,
    )


async def get_message_by_chatId(
    limit: int,
    skip: int,
    chat_id: uuid.UUID,
    user_id: uuid.UUID,
    session: AsyncSession,
):
    """Legacy-compatible helper returning newest messages in chronological order."""
    statement = (
        select(Message)
        .join(ChatParticipants, ChatParticipants.chat_id == Message.chat_id)
        .where(
            Message.chat_id == chat_id,
            ChatParticipants.user_id == user_id,
        )
        .order_by(Message.sent_at.desc(), Message.id.desc())
        .offset(skip)
        .limit(limit)
    )
    result = await session.exec(statement)
    messages = list(result.all())
    messages.reverse()
    return messages


async def create_message(
    session: AsyncSession,
    chat_id: uuid.UUID,
    sender_id: uuid.UUID,
    content: Optional[str],
    msg_type: MessageType = MessageType.text,
    reply_to_id: Optional[uuid.UUID] = None,
    forwarded_from_id: Optional[uuid.UUID] = None,
    client_temp_id: Optional[str] = None,
    file_key: Optional[str] = None,
    file_name: Optional[str] = None,
    file_url: Optional[str] = None,
    file_size: Optional[int] = None,
    file_mime: Optional[str] = None,
    thumbnail_url: Optional[str] = None,
    audio_duration_ms: Optional[int] = None,
    waveform: Optional[List[float]] = None,
) -> Tuple[Message, bool]:
    """
    Persist a new message idempotently (deduplicating on client_temp_id)
    and update chat.last_message_id / chat.last_message_at atomically.
    Returns (message, created_flag).
    """
    if client_temp_id:
        existing_stmt = select(Message).where(
            Message.chat_id == chat_id,
            Message.sender_id == sender_id,
            Message.client_temp_id == client_temp_id,
        )
        existing_res = await session.execute(existing_stmt)
        existing = existing_res.scalar_one_or_none()
        if existing:
            return existing, False

    now = utc_now()
    message = Message(
        chat_id=chat_id,
        sender_id=sender_id,
        content=content,
        msg_type=msg_type,
        status=MessageStatus.sent,
        sent_at=now,
        updated_at=now,
        reply_to_id=reply_to_id,
        forwarded_from_id=forwarded_from_id,
        client_temp_id=client_temp_id,
        file_key=file_key,
        file_name=file_name,
        file_url=file_url,
        file_size=file_size,
        file_mime=file_mime,
        thumbnail_url=thumbnail_url,
        audio_duration_ms=audio_duration_ms,
        waveform=waveform,
    )
    session.add(message)
    await session.flush()

    await session.execute(
        update(Chat)
        .where(Chat.id == chat_id)
        .values(last_message_id=message.id, last_message_at=message.sent_at, updated_at=now)
    )
    # Unarchive chat for participants if a new message arrives? (Keep archived unless user interacts, or unarchive - WhatsApp unarchives unless muted)
    await session.execute(
        update(ChatParticipants)
        .where(
            ChatParticipants.chat_id == chat_id,
            ChatParticipants.is_archived == True,  # noqa: E712
            ChatParticipants.is_muted == False,    # noqa: E712
        )
        .values(is_archived=False)
    )

    await session.commit()
    await session.refresh(message)
    return message, True


async def delete_messages_byID(
    message_ids: List[uuid.UUID],
    user_id: uuid.UUID,
    session: AsyncSession,
    scope: str = "everyone",
) -> Tuple[Optional[uuid.UUID], List[uuid.UUID], str]:
    """
    Delete messages either:
    - scope == "me": insert into message_deletions for requesting user (works for ANY message in their chats)
    - scope == "everyone": sender-only soft delete (deleted_for_everyone=True) + Cloudinary cleanup
    """
    try:
        unique_ids = list(dict.fromkeys(message_ids))
        res = await session.execute(select(Message).where(Message.id.in_(unique_ids)))
        msgs = list(res.scalars().all())
        if not msgs:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Messages not found.")

        chat_id = msgs[0].chat_id
        # Verify user is a member of the chat(s)
        await _get_membership(chat_id, user_id, session)

        if scope == "me":
            for m in msgs:
                existing = await session.execute(
                    select(MessageDeletion).where(
                        MessageDeletion.message_id == m.id,
                        MessageDeletion.user_id == user_id,
                    )
                )
                if not existing.scalar_one_or_none():
                    session.add(MessageDeletion(message_id=m.id, user_id=user_id))
            await session.commit()
            return chat_id, [m.id for m in msgs], "me"

        # scope == "everyone"
        if len(msgs) != len(unique_ids) or any(m.sender_id != user_id for m in msgs):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only delete your own messages for everyone.",
            )

        now = utc_now()
        cloudinary_cleanup: List[Tuple[str, str]] = []
        for m in msgs:
            if m.file_key:
                mtype = m.msg_type.value if hasattr(m.msg_type, "value") else str(m.msg_type)
                res_type = "image" if mtype == "image" else ("video" if mtype == "video" else "raw")
                cloudinary_cleanup.append((m.file_key, res_type))
            m.deleted_for_everyone = True
            m.deleted_at = now
            m.content = None
            m.file_url = None
            m.file_key = None
            m.thumbnail_url = None
            session.add(m)

        await session.commit()

        # Best-effort Cloudinary cleanup after DB commit
        for public_id, res_type in cloudinary_cleanup:
            try:
                delete_file(public_id, resource_type=res_type)
            except Exception as e:
                logger.warning("Cloudinary cleanup failed for %s: %s", public_id, e)

        return chat_id, [m.id for m in msgs], "everyone"
    except HTTPException:
        raise
    except Exception:
        await session.rollback()
        raise


async def edit_message_byID(
    message_id: uuid.UUID,
    user_id: uuid.UUID,
    content: str,
    session: AsyncSession,
) -> Optional[Message]:
    try:
        res = await session.execute(
            select(Message).where(
                Message.id == message_id,
                Message.sender_id == user_id,
                Message.deleted_for_everyone == False,  # noqa: E712
            )
        )
        msg = res.scalar_one_or_none()
        if not msg:
            return None

        now = utc_now()
        msg.content = content
        msg.is_edited = True
        msg.edited_at = now
        msg.updated_at = now
        session.add(msg)
        await session.commit()
        await session.refresh(msg)
        return msg
    except Exception:
        await session.rollback()
        raise


async def read_message_byID(
    message_id: uuid.UUID,
    user_id: uuid.UUID,
    session: AsyncSession,
) -> Optional[Tuple[uuid.UUID, List[uuid.UUID]]]:
    """
    Mark target message and all prior unread messages in that chat as read
    (sent by others), and update participant's last_read watermark.
    """
    try:
        res = await session.execute(select(Message).where(Message.id == message_id))
        target = res.scalar_one_or_none()
        if not target:
            return None

        chat_id = target.chat_id
        now = utc_now()

        # Check reader privacy preference
        reader_res = await session.execute(select(User).where(User.id == user_id))
        reader = reader_res.scalar_one_or_none()
        send_receipts = True if reader is None else bool(reader.show_read_receipts)

        # Always advance this user's own unread watermark
        await session.execute(
            update(ChatParticipants)
            .where(
                ChatParticipants.chat_id == chat_id,
                ChatParticipants.user_id == user_id,
            )
            .values(last_read_message_id=target.id, last_read_at=now)
        )

        updated_ids: List[uuid.UUID] = []
        if send_receipts:
            unread_stmt = select(Message.id).where(
                Message.chat_id == chat_id,
                Message.sender_id != user_id,
                Message.status != MessageStatus.read,
                Message.sent_at <= target.sent_at,
            )
            unread_res = await session.execute(unread_stmt)
            updated_ids = list(unread_res.scalars().all())
            if updated_ids:
                await session.execute(
                    update(Message)
                    .where(Message.id.in_(updated_ids))
                    .values(status=MessageStatus.read)
                )

        await session.commit()
        return chat_id, updated_ids
    except Exception:
        await session.rollback()
        raise


async def mark_chat_read(
    chat_id: uuid.UUID,
    user_id: uuid.UUID,
    session: AsyncSession,
    up_to_message_id: Optional[uuid.UUID] = None,
) -> Tuple[Optional[uuid.UUID], List[uuid.UUID]]:
    """Mark all unread messages in a chat (or up to a message ID) as read."""
    await _get_membership(chat_id, user_id, session)

    if up_to_message_id:
        res = await read_message_byID(up_to_message_id, user_id, session)
        if not res:
            return up_to_message_id, []
        return up_to_message_id, res[1]

    # Find latest message in chat
    latest_res = await session.execute(
        select(Message)
        .where(Message.chat_id == chat_id)
        .order_by(Message.sent_at.desc(), Message.id.desc())
        .limit(1)
    )
    latest = latest_res.scalar_one_or_none()
    if not latest:
        return None, []
    res = await read_message_byID(latest.id, user_id, session)
    return latest.id, (res[1] if res else [])


async def mark_messages_delivered_for_user(
    user_id: uuid.UUID,
    chat_ids: List[uuid.UUID],
    session: AsyncSession,
) -> Dict[uuid.UUID, List[uuid.UUID]]:
    """
    When a user comes online, mark pending 'sent' messages from others in their chats as 'delivered'.
    Returns {chat_id: [message_ids]} so callers can notify senders in real time.
    """
    if not chat_ids:
        return {}
    stmt = select(Message.id, Message.chat_id).where(
        Message.chat_id.in_(chat_ids),
        Message.sender_id != user_id,
        Message.status == MessageStatus.sent,
    )
    res = await session.execute(stmt)
    rows = res.all()
    if not rows:
        return {}

    msg_ids = [r[0] for r in rows]
    by_chat: Dict[uuid.UUID, List[uuid.UUID]] = {}
    for mid, cid in rows:
        by_chat.setdefault(cid, []).append(mid)

    now = utc_now()
    await session.execute(
        update(Message).where(Message.id.in_(msg_ids)).values(status=MessageStatus.delivered)
    )
    await session.execute(
        update(ChatParticipants)
        .where(
            ChatParticipants.chat_id.in_(list(by_chat.keys())),
            ChatParticipants.user_id == user_id,
        )
        .values(last_delivered_at=now)
    )
    await session.commit()
    return by_chat


async def toggle_reaction(
    message_id: uuid.UUID,
    user_id: uuid.UUID,
    emoji: str,
    session: AsyncSession,
) -> Tuple[uuid.UUID, List[ReactionGroup]]:
    res = await session.execute(select(Message).where(Message.id == message_id))
    msg = res.scalar_one_or_none()
    if not msg or msg.deleted_for_everyone:
        raise HTTPException(status_code=404, detail="Message not found.")
    await _get_membership(msg.chat_id, user_id, session)

    existing_res = await session.execute(
        select(MessageReaction).where(
            MessageReaction.message_id == message_id,
            MessageReaction.user_id == user_id,
            MessageReaction.emoji == emoji,
        )
    )
    existing = existing_res.scalar_one_or_none()
    if existing:
        await session.delete(existing)
    else:
        session.add(MessageReaction(message_id=message_id, user_id=user_id, emoji=emoji))
    await session.commit()

    # Re-aggregate reactions for this message
    all_res = await session.execute(
        select(MessageReaction).where(MessageReaction.message_id == message_id)
    )
    grouped: Dict[str, List[str]] = {}
    for r in all_res.scalars().all():
        grouped.setdefault(r.emoji, []).append(str(r.user_id))

    me_str = str(user_id)
    groups = [
        ReactionGroup(emoji=em, count=len(uids), user_ids=uids, me=(me_str in uids))
        for em, uids in grouped.items()
    ]
    return msg.chat_id, groups


async def toggle_star(
    message_id: uuid.UUID, user_id: uuid.UUID, session: AsyncSession
) -> bool:
    res = await session.execute(select(Message).where(Message.id == message_id))
    msg = res.scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found.")
    await _get_membership(msg.chat_id, user_id, session)

    existing_res = await session.execute(
        select(StarredMessage).where(
            StarredMessage.user_id == user_id,
            StarredMessage.message_id == message_id,
        )
    )
    existing = existing_res.scalar_one_or_none()
    if existing:
        await session.delete(existing)
        await session.commit()
        return False

    session.add(StarredMessage(user_id=user_id, message_id=message_id))
    await session.commit()
    return True


async def get_starred_messages(
    user_id: uuid.UUID,
    session: AsyncSession,
    chat_id: Optional[uuid.UUID] = None,
) -> List[MessageOut]:
    deleted_subq = select(MessageDeletion.message_id).where(MessageDeletion.user_id == user_id)
    stmt = (
        select(Message)
        .join(StarredMessage, StarredMessage.message_id == Message.id)
        .where(
            StarredMessage.user_id == user_id,
            Message.deleted_for_everyone == False,  # noqa: E712
            ~Message.id.in_(deleted_subq),
        )
        .order_by(StarredMessage.starred_at.desc())
        .limit(100)
    )
    if chat_id:
        stmt = stmt.where(Message.chat_id == chat_id)
    res = await session.execute(stmt)
    msgs = list(res.scalars().all())
    return await hydrate_messages(msgs, user_id, session)


async def search_chat_messages(
    chat_id: uuid.UUID,
    user_id: uuid.UUID,
    query_str: str,
    session: AsyncSession,
    limit: int = 40,
) -> List[MessageOut]:
    membership = await _get_membership(chat_id, user_id, session)
    cleaned = query_str.strip()
    if not cleaned:
        return []

    deleted_subq = select(MessageDeletion.message_id).where(MessageDeletion.user_id == user_id)
    conditions = [
        Message.chat_id == chat_id,
        Message.deleted_for_everyone == False,  # noqa: E712
        ~Message.id.in_(deleted_subq),
        or_(
            Message.content.ilike(f"%{cleaned}%"),
            Message.file_name.ilike(f"%{cleaned}%"),
        ),
    ]
    if membership.cleared_before is not None:
        conditions.append(Message.sent_at > membership.cleared_before)

    stmt = (
        select(Message)
        .where(*conditions)
        .order_by(Message.sent_at.desc())
        .limit(limit)
    )
    res = await session.execute(stmt)
    msgs = list(res.scalars().all())
    return await hydrate_messages(msgs, user_id, session)


async def get_chat_shared_media(
    chat_id: uuid.UUID,
    user_id: uuid.UUID,
    session: AsyncSession,
    kind: str = "media",
    limit: int = 60,
) -> List[MessageOut]:
    membership = await _get_membership(chat_id, user_id, session)
    deleted_subq = select(MessageDeletion.message_id).where(MessageDeletion.user_id == user_id)

    conditions = [
        Message.chat_id == chat_id,
        Message.deleted_for_everyone == False,  # noqa: E712
        ~Message.id.in_(deleted_subq),
    ]
    if membership.cleared_before is not None:
        conditions.append(Message.sent_at > membership.cleared_before)

    if kind == "media":
        conditions.append(Message.msg_type.in_([MessageType.image, MessageType.video]))
        conditions.append(Message.file_url.is_not(None))
    elif kind == "files":
        conditions.append(Message.msg_type.in_([MessageType.document, MessageType.file, MessageType.audio]))
        conditions.append(Message.file_url.is_not(None))
    elif kind == "links":
        conditions.append(
            or_(Message.content.ilike("%http://%"), Message.content.ilike("%https://%"))
        )

    stmt = (
        select(Message)
        .where(*conditions)
        .order_by(Message.sent_at.desc())
        .limit(limit)
    )
    res = await session.execute(stmt)
    msgs = list(res.scalars().all())
    return await hydrate_messages(msgs, user_id, session)


async def forward_messages(
    message_ids: List[uuid.UUID],
    target_chat_ids: List[uuid.UUID],
    user_id: uuid.UUID,
    session: AsyncSession,
) -> List[Message]:
    """Forward verified messages into one or more target chats the user belongs to."""
    # Load source messages
    src_res = await session.execute(
        select(Message)
        .where(Message.id.in_(message_ids), Message.deleted_for_everyone == False)  # noqa: E712
        .order_by(Message.sent_at.asc())
    )
    src_msgs = list(src_res.scalars().all())
    if not src_msgs:
        raise HTTPException(status_code=404, detail="No valid messages to forward.")

    # Verify user is member of all source and target chats
    checked_chats: set[uuid.UUID] = set()
    for cid in {m.chat_id for m in src_msgs} | set(target_chat_ids):
        if cid not in checked_chats:
            await _get_membership(cid, user_id, session)
            checked_chats.add(cid)

    created: List[Message] = []
    for target_chat_id in target_chat_ids:
        for src in src_msgs:
            msg, _ = await create_message(
                session=session,
                chat_id=target_chat_id,
                sender_id=user_id,
                content=src.content,
                msg_type=src.msg_type,
                forwarded_from_id=src.id,
                file_key=src.file_key,
                file_name=src.file_name,
                file_url=src.file_url,
                file_size=src.file_size,
                file_mime=src.file_mime,
                thumbnail_url=src.thumbnail_url,
                audio_duration_ms=src.audio_duration_ms,
                waveform=src.waveform,
            )
            created.append(msg)
    return created


async def get_message_info(
    message_id: uuid.UUID, user_id: uuid.UUID, session: AsyncSession
) -> MessageInfoResponse:
    """Return read_by and delivered_to lists for a message (especially useful in groups)."""
    res = await session.execute(select(Message).where(Message.id == message_id))
    msg = res.scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found.")
    await _get_membership(msg.chat_id, user_id, session)

    stmt = (
        select(ChatParticipants, User)
        .join(User, User.id == ChatParticipants.user_id)
        .where(
            ChatParticipants.chat_id == msg.chat_id,
            ChatParticipants.user_id != msg.sender_id,
        )
    )
    rows = (await session.execute(stmt)).all()

    read_by: List[MessageReceiptUser] = []
    delivered_to: List[MessageReceiptUser] = []
    for cp, u in rows:
        item = MessageReceiptUser(
            user_id=u.id,
            first_name=u.first_name,
            last_name=u.last_name,
            profile_url=u.profile_url,
            read_at=cp.last_read_at,
            delivered_at=cp.last_delivered_at,
        )
        if cp.last_read_at and cp.last_read_at >= msg.sent_at and u.show_read_receipts:
            read_by.append(item)
        elif cp.last_delivered_at and cp.last_delivered_at >= msg.sent_at:
            delivered_to.append(item)

    return MessageInfoResponse(
        message_id=msg.id,
        read_by=read_by,
        delivered_to=delivered_to,
    )
