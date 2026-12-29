# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
from sqlmodel import or_, select
from sqlmodel.ext.asyncio.session import AsyncSession

from core.errors import UserAlreadyVerify, UserNotFound
from core.utils import generate_hashed_password
from db.models import User as User_Model
from .schemas import Create_User


class User_Service:
    async def get_user_by_email(self, email: str, session: AsyncSession):
        email = email.strip().lower()
        statement = select(User_Model).where(User_Model.email == email)
        result = await session.execute(statement)
        return result.scalar_one_or_none()

    async def get_user_by_phone(self, phone: str, session: AsyncSession):
        phone = phone.strip()
        statement = select(User_Model).where(User_Model.phone == phone)
        result = await session.execute(statement)
        return result.scalar_one_or_none()

    async def get_user_by_username(self, username: str, session: AsyncSession):
        username = username.strip()
        statement = select(User_Model).where(User_Model.username == username)
        result = await session.execute(statement)
        return result.scalar_one_or_none()

    async def get_user_by_identifier(self, identifier: str, session: AsyncSession):
        """Find user by email (case-insensitive), username, or phone."""
        cleaned = identifier.strip()
        if not cleaned:
            return None
        lowered = cleaned.lower()
        statement = select(User_Model).where(
            or_(
                User_Model.email == lowered,
                User_Model.username == cleaned,
                User_Model.phone == cleaned,
            )
        )
        result = await session.execute(statement)
        return result.scalar_one_or_none()

    async def user_exist(
        self, email: str, phone: str | None, username: str | None, session: AsyncSession
    ):
        query = select(User_Model).where(
            or_(
                User_Model.email == email.strip().lower(),
                User_Model.username == username,
                User_Model.phone == phone,
            )
        )
        result = await session.execute(query)
        return result.scalar_one_or_none()

    async def create_user(self, user_data: Create_User, session: AsyncSession):
        user_data_in_dict = user_data.model_dump()
        user_data_in_dict["email"] = user_data_in_dict["email"].strip().lower()

        plain_password = user_data_in_dict.pop("password")
        user_data_in_dict["password_hash"] = generate_hashed_password(plain_password)
        user_data_in_dict.pop("profile_picture", None)

        new_user = User_Model(**user_data_in_dict)
        session.add(new_user)
        await session.commit()
        await session.refresh(new_user)
        return new_user

    async def activation_user(self, email: str, session: AsyncSession):
        user_exist: User_Model = await self.get_user_by_email(email, session)
        if not user_exist:
            raise UserNotFound()
        if user_exist.is_verified:
            raise UserAlreadyVerify()
        user_exist.is_verified = True
        logging.info("User verified successfully: %s", email)
        await session.commit()
        await session.refresh(user_exist)
