# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import uuid
from sqlmodel import select, or_, func, delete
from sqlmodel.ext.asyncio.session import AsyncSession
from db.models import User, ChatParticipants, Message
from core.errors import UserNotFound, UserAlreadyExists
from .schemas import Update_User


async def get_contacts(session: AsyncSession, exclude_user_id: uuid.UUID | None = None):
    query = select(User).where(User.is_verified == True)  # noqa: E712
    if exclude_user_id:
        query = query.where(User.id != exclude_user_id)
    query = query.order_by(User.first_name.asc(), User.last_name.asc()).limit(100)
    result = await session.execute(query)
    return result.scalars().all()


async def search_user(
    query_str: str,
    session: AsyncSession,
    exclude_user_id: uuid.UUID | None = None,
    limit: int = 25,
):
    cleaned = query_str.strip()
    if not cleaned:
        return []
    pattern = f"%{cleaned}%"
    full_name = func.concat(User.first_name, " ", User.last_name)
    query = (
        select(User)
        .where(User.is_verified == True)  # noqa: E712
        .where(
            or_(
                User.username.ilike(pattern),
                User.first_name.ilike(pattern),
                User.last_name.ilike(pattern),
                full_name.ilike(pattern),
                User.phone.ilike(pattern),
            )
        )
    )
    if exclude_user_id:
        query = query.where(User.id != exclude_user_id)
    query = query.limit(limit)
    result = await session.execute(query)
    return result.scalars().all()


async def is_username_exist(username: str, session: AsyncSession):
    query = select(User).where(User.username == username)
    result = await session.execute(query)
    return result.scalar_one_or_none()


async def update_user(user_id: uuid.UUID, session: AsyncSession, update_data: Update_User):
    if update_data.username:
        existing = await is_username_exist(update_data.username, session)
        if existing and existing.id != user_id:
            raise UserAlreadyExists()

    query = select(User).where(User.id == user_id)
    result = await session.execute(query)
    user = result.scalar_one_or_none()
    if not user:
        raise UserNotFound()

    for key, value in update_data.model_dump(exclude_unset=True).items():
        if value is not None or key == "bio":
            setattr(user, key, value)

    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


async def get_user_by_id(id: uuid.UUID, session: AsyncSession):
    statement = select(User).where(User.id == id)
    result = await session.execute(statement)
    return result.scalar_one_or_none()


async def delete_user_account(user_id: uuid.UUID, session: AsyncSession) -> bool:
    """Delete user and all associated data cleanly."""
    try:
        user = await get_user_by_id(user_id, session)
        if not user:
            return False

        await session.execute(delete(Message).where(Message.sender_id == user_id))
        await session.execute(delete(ChatParticipants).where(ChatParticipants.user_id == user_id))
        await session.delete(user)
        await session.commit()
        return True
    except Exception:
        await session.rollback()
        raise
