# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

from fastapi import APIRouter, Depends, HTTPException, Query
from auth.dependencies import get_current_user
from auth.schemas import User, UserInfo
from .schemas import other_users, Update_User
from .service import update_user, get_contacts, search_user, delete_user_account
from db.main import get_session
from sqlmodel.ext.asyncio.session import AsyncSession

user_router = APIRouter()


@user_router.get("/me", response_model=UserInfo)
async def get_me(user_details: User = Depends(get_current_user)):
    return user_details


@user_router.patch("/update", response_model=UserInfo)
async def Update_user(
    update_data: Update_User,
    user_details: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    return await update_user(user_details.id, session, update_data)


@user_router.get("/contacts", response_model=list[other_users])
async def Get_contacts(
    user_details: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    return await get_contacts(session, exclude_user_id=user_details.id)


@user_router.get("/search/{query}", response_model=list[other_users])
async def Search_user(
    query: str,
    limit: int = Query(default=25, ge=1, le=50),
    user_details: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    return await search_user(query, session, exclude_user_id=user_details.id, limit=limit)


@user_router.delete("/me")
async def delete_account(
    user_details: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    deleted = await delete_user_account(user_details.id, session)
    if not deleted:
        raise HTTPException(status_code=404, detail="Account not found")
    return {"message": "Account deleted successfully"}
