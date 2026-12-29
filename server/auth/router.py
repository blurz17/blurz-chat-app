# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
import uuid
from datetime import timedelta
from typing import List

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy.exc import IntegrityError
from sqlmodel.ext.asyncio.session import AsyncSession

from core.errors import (
    DataNotFound,
    EmailNotVerified,
    InvalidCredentials,
    PasswordAlreadyReset,
    UserAlreadyExists,
    UserAlreadyVerify,
    UserNotFound,
    VerificationError,
)
from core.tasks import bg_send_mail
from core.utils import CreationSafeLink, access_token, decode_token, generate_hashed_password, verify_password
from db.config import config
from db.main import get_session
from db.models import User as User_DB
from db.redis import add_to_blacklist, check_blacklist
from .dependencies import AccessTokenBearer, get_current_user
from .schemas import (
    ChangePassword,
    Create_User as Create_User_Model,
    Login_User,
    Password_Reset,
    Password_reset_Confirm,
    SessionOut,
    User,
    UserInfo,
)
from .sessions import (
    REFRESH_COOKIE_NAME,
    WS_TICKET_TTL_SECONDS,
    clear_refresh_cookie,
    create_session,
    create_ws_ticket,
    hash_token,
    list_active_sessions,
    revoke_other_sessions,
    revoke_session_by_cookie,
    revoke_user_session,
    rotate_session,
    set_refresh_cookie,
)
from .service import User_Service

logger = logging.getLogger(__name__)

auth_router = APIRouter()
user_service = User_Service()
access_token_bearer = AccessTokenBearer()

password_reset_link = CreationSafeLink(config.password_secrete_reset, "password_reset_link")
email_verification_link = CreationSafeLink(config.jwt_secret, "email_verification_link")


def _access_timedelta() -> timedelta:
    return timedelta(minutes=config.access_token_expiary)


def _refresh_timedelta() -> timedelta:
    return timedelta(days=config.refresh_token_expiary)


def _mint_access_jwt(user: User_DB, session_id: str | None = None) -> str:
    payload = {
        "email": user.email,
        "id": str(user.id),
        "username": user.username,
    }
    if session_id:
        payload["sid"] = session_id
    return access_token(user_data=payload, expire=_access_timedelta())


def _serialize_user_info(user: User_DB) -> dict:
    return UserInfo.model_validate(user).model_dump(mode="json")


@auth_router.post("/signup", response_model=User, status_code=status.HTTP_201_CREATED)
async def create_user(
    user_data: Create_User_Model,
    background_tasks: BackgroundTasks,
    session: AsyncSession = Depends(get_session),
):
    is_existed = await user_service.user_exist(
        user_data.email, user_data.phone, user_data.username, session
    )
    if is_existed:
        raise UserAlreadyExists()

    try:
        new_user = await user_service.create_user(user_data, session)
    except IntegrityError:
        raise UserAlreadyExists()

    token = email_verification_link.create_safe_url({"email": new_user.email})
    link = f"{config.domain.rstrip('/')}/auth/verify/{token}"
    background_tasks.add_task(
        bg_send_mail,
        rec=[new_user.email],
        sub="Verify your Blurz account",
        html_path="verify_message.html",
        data_var={"link": link},
    )

    return new_user


@auth_router.get("/verify/{token}")
async def activation_user(
    token: str,
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    data = email_verification_link.de_serializ_url(token)
    if await check_blacklist(data["token_id"]):
        raise UserAlreadyVerify()

    email = data.get("email")
    if not email:
        raise VerificationError()

    await user_service.activation_user(email, session)
    await add_to_blacklist(data["token_id"], exp=1800)

    accept = request.headers.get("accept", "")
    if "text/html" in accept and config.FRONTEND_URL:
        return RedirectResponse(
            url=f"{config.FRONTEND_URL.rstrip('/')}/login?verified=1",
            status_code=status.HTTP_302_FOUND,
        )

    return JSONResponse(
        content={"message": "Account verified successfully"},
        status_code=status.HTTP_200_OK,
    )


@auth_router.post("/resend_verify_link")
async def create_url_verification(
    email_data: Password_Reset,
    background_tasks: BackgroundTasks,
    session: AsyncSession = Depends(get_session),
):
    identifier = (email_data.email or "").strip()
    if not identifier:
        raise DataNotFound()

    user = await user_service.get_user_by_identifier(identifier, session)
    if user and not user.is_verified:
        token = email_verification_link.create_safe_url({"email": user.email})
        link = f"{config.domain.rstrip('/')}/auth/verify/{token}"
        background_tasks.add_task(
            bg_send_mail,
            rec=[user.email],
            sub="Verify your Blurz account",
            html_path="verify_message.html",
            data_var={"link": link},
        )

    return JSONResponse(
        content={"message": "If the account exists, a verification link has been sent."},
        status_code=status.HTTP_200_OK,
    )


@auth_router.post("/login")
async def login_user(
    user_data: Login_User,
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    identifier = (user_data.identifier or user_data.email or user_data.phone or "").strip()
    password = user_data.password

    if not identifier or not password:
        raise InvalidCredentials()

    user_existence: User_DB | None = await user_service.get_user_by_identifier(identifier, session)
    if not user_existence:
        raise UserNotFound()

    if not verify_password(password, user_existence.password_hash):
        raise InvalidCredentials()

    if not user_existence.is_verified:
        raise EmailNotVerified()

    # Create persistent DB-backed cookie session (30-day sliding window)
    db_sess, raw_cookie_token = await create_session(session, user_existence, request)
    access_token_str = _mint_access_jwt(user_existence, session_id=str(db_sess.id))

    # Keep legacy refresh_token field for API/test backwards compatibility
    legacy_refresh_str = access_token(
        user_data={
            "email": user_existence.email,
            "id": str(user_existence.id),
            "username": user_existence.username,
            "sid": str(db_sess.id),
        },
        expire=_refresh_timedelta(),
        refresh=True,
    )

    response = JSONResponse(
        content={
            "message": "you have login successfully",
            "access_token": access_token_str,
            "refresh_token": legacy_refresh_str,
            "session_id": str(db_sess.id),
            "email": user_existence.email,
            "phone": user_existence.phone,
            "username": user_existence.username,
            "user_id": str(user_existence.id),
            "user": _serialize_user_info(user_existence),
        },
        status_code=status.HTTP_200_OK,
    )
    set_refresh_cookie(response, raw_cookie_token)
    return response


async def _handle_refresh(request: Request, session: AsyncSession) -> JSONResponse:
    """Shared handler for POST /auth/refresh and POST /auth/refresh_token."""
    raw_cookie = request.cookies.get(REFRESH_COOKIE_NAME)

    if raw_cookie:
        rotated = await rotate_session(session, raw_cookie, request)
        if not rotated:
            resp = JSONResponse(
                status_code=status.HTTP_401_UNAUTHORIZED,
                content={"detail": {"message": "Session expired. Please sign in again.", "error_code": "session_expired"}},
            )
            clear_refresh_cookie(resp)
            return resp

        user, db_sess, new_raw_cookie = rotated
        new_access = _mint_access_jwt(user, session_id=str(db_sess.id))
        resp = JSONResponse(
            content={
                "access_token": new_access,
                "session_id": str(db_sess.id),
                "user_id": str(user.id),
                "user": _serialize_user_info(user),
            },
            status_code=status.HTTP_200_OK,
        )
        if new_raw_cookie:
            set_refresh_cookie(resp, new_raw_cookie)
        return resp

    # Fallback: legacy Authorization: Bearer <refresh_jwt> header (for tests / non-cookie clients)
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        raw_jwt = auth_header.split(" ", 1)[1].strip()
        token_data = decode_token(raw_jwt)
        if token_data and token_data.get("refresh_token") is True:
            if not await check_blacklist(token_data["jti"]):
                new_access = access_token(user_data=token_data["user"], expire=_access_timedelta())
                return JSONResponse(content={"access_token": new_access}, status_code=200)

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="No valid refresh session found.",
    )


@auth_router.post("/refresh")
async def refresh_session(request: Request, session: AsyncSession = Depends(get_session)):
    return await _handle_refresh(request, session)


@auth_router.post("/refresh_token")
async def get_acces_by_refresh(request: Request, session: AsyncSession = Depends(get_session)):
    return await _handle_refresh(request, session)


@auth_router.post("/logout")
async def logout(request: Request, session: AsyncSession = Depends(get_session)):
    """Revoke cookie session + blacklist access JWT if sent, and clear refresh cookie."""
    raw_cookie = request.cookies.get(REFRESH_COOKIE_NAME)
    if raw_cookie:
        try:
            await revoke_session_by_cookie(session, raw_cookie)
        except Exception as e:
            logger.warning("Failed to revoke cookie session on logout: %s", e)

    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        try:
            token_data = decode_token(auth_header.split(" ", 1)[1].strip())
            if token_data and token_data.get("jti"):
                await add_to_blacklist(token_data["jti"])
        except Exception:
            pass

    response = JSONResponse(
        content={"message": "you have logged out successfully"},
        status_code=status.HTTP_200_OK,
    )
    clear_refresh_cookie(response)
    return response


@auth_router.post("/ws-ticket")
async def issue_ws_ticket(
    token: dict = Depends(AccessTokenBearer()),
    user: User_DB = Depends(get_current_user),
):
    """Issue a 30-second, single-use opaque ticket for authenticating WebSocket connections."""
    sid = token.get("user", {}).get("sid")
    ticket = await create_ws_ticket(user.id, session_id=sid)
    return {"ticket": ticket, "expires_in": WS_TICKET_TTL_SECONDS}


@auth_router.get("/sessions", response_model=List[SessionOut])
async def get_sessions(
    request: Request,
    token: dict = Depends(AccessTokenBearer()),
    user: User_DB = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    current_sid = token.get("user", {}).get("sid")
    raw_cookie = request.cookies.get(REFRESH_COOKIE_NAME)
    cookie_hash = hash_token(raw_cookie) if raw_cookie else None

    active = await list_active_sessions(session, user.id)
    out: List[SessionOut] = []
    for s in active:
        is_cur = (str(s.id) == current_sid) or (cookie_hash is not None and s.token_hash == cookie_hash)
        out.append(
            SessionOut(
                id=s.id,
                device_name=s.device_name,
                ip_address=s.ip_address,
                created_at=s.created_at,
                last_used_at=s.last_used_at,
                expires_at=s.expires_at,
                is_current=is_cur,
            )
        )
    return out


@auth_router.delete("/sessions/{session_id}")
async def delete_session(
    session_id: uuid.UUID,
    request: Request,
    user: User_DB = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    revoked = await revoke_user_session(session, user.id, session_id)
    if not revoked:
        raise HTTPException(status_code=404, detail="Session not found.")

    publisher = getattr(request.app.state, "publisher", None)
    if publisher:
        try:
            await publisher.publish_user_event(
                user.id, {"type": "session_revoked", "session_id": str(session_id)}
            )
        except Exception:
            pass
    return {"message": "Device signed out"}


@auth_router.delete("/sessions")
async def revoke_all_other_user_sessions(
    token: dict = Depends(AccessTokenBearer()),
    user: User_DB = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    current_sid_str = token.get("user", {}).get("sid")
    keep_sid = uuid.UUID(current_sid_str) if current_sid_str else None
    count = await revoke_other_sessions(session, user.id, keep_sid)
    return {"message": f"Signed out {count} other device(s)", "revoked_count": count}


@auth_router.post("/password_reset")
async def passsword_reset(
    Email: Password_Reset,
    background_tasks: BackgroundTasks,
    session: AsyncSession = Depends(get_session),
):
    email = Email.email.strip().lower()
    user_existence = await user_service.get_user_by_email(email, session)
    if not user_existence:
        raise UserNotFound()

    try:
        token = password_reset_link.create_safe_url({"email": email})
        link = f"{config.FRONTEND_URL.rstrip('/')}/reset-password/{token}"
        background_tasks.add_task(
            bg_send_mail,
            rec=[email],
            data_var={"link": link},
            html_path="password_reset_link.html",
            sub="Reset your Blurz password",
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to send password reset email",
        )

    return JSONResponse(
        content={"message": "If the email exists, a reset link has been sent."},
        status_code=200,
    )


@auth_router.post("/confirm_password/{token}")
async def confirm_password(
    passwords: Password_reset_Confirm,
    token: str,
    session: AsyncSession = Depends(get_session),
):
    data = password_reset_link.de_serializ_url(token, 600)
    if await check_blacklist(data["token_id"]):
        raise PasswordAlreadyReset()

    if passwords.new_password != passwords.confirm_password:
        raise InvalidCredentials()

    email = data.get("email")
    if not email:
        raise DataNotFound()

    user_exist = await user_service.get_user_by_email(email, session)
    if not user_exist:
        raise UserNotFound()

    user_exist.password_hash = generate_hashed_password(passwords.new_password)
    await session.commit()
    await session.refresh(user_exist)

    # Revoke all existing sessions on password reset for security
    await revoke_other_sessions(session, user_exist.id, keep_session_id=None)
    await add_to_blacklist(data["token_id"], exp=600)

    return JSONResponse(
        content={"message": "Password has been updated successfully"},
        status_code=status.HTTP_200_OK,
    )


@auth_router.post("/change_password")
async def change_password(
    passwords: ChangePassword,
    token: dict = Depends(AccessTokenBearer()),
    session: AsyncSession = Depends(get_session),
    user_data: User_DB = Depends(get_current_user),
):
    user = await user_service.get_user_by_email(user_data.email, session)
    if not user:
        raise UserNotFound()

    if not verify_password(passwords.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Incorrect current password")

    user.password_hash = generate_hashed_password(passwords.new_password)
    await session.commit()

    # Revoke all OTHER devices when password changes
    current_sid_str = token.get("user", {}).get("sid")
    keep_sid = uuid.UUID(current_sid_str) if current_sid_str else None
    await revoke_other_sessions(session, user.id, keep_session_id=keep_sid)

    return JSONResponse(
        content={"message": "Password updated successfully"},
        status_code=200,
    )
