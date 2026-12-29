# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import hashlib
import json
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Tuple

from fastapi import Request, Response
from sqlmodel import select, update
from sqlmodel.ext.asyncio.session import AsyncSession

from db.config import config
from db.models import User, UserSession, utc_now
from db.redis import Token_Blacklist

logger = logging.getLogger(__name__)

REFRESH_COOKIE_NAME = "blurz_rt"
REFRESH_COOKIE_PATH = "/api/v1/auth"
WS_TICKET_TTL_SECONDS = 30


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_opaque_token() -> str:
    return secrets.token_urlsafe(48)


def parse_device_name(user_agent: Optional[str]) -> str:
    if not user_agent:
        return "Web Browser"
    ua = user_agent.lower()

    if "edg/" in ua:
        browser = "Edge"
    elif "opr/" in ua or "opera" in ua:
        browser = "Opera"
    elif "chrome/" in ua or "crios/" in ua:
        browser = "Chrome"
    elif "firefox/" in ua or "fxios/" in ua:
        browser = "Firefox"
    elif "safari/" in ua:
        browser = "Safari"
    else:
        browser = "Browser"

    if "iphone" in ua:
        os_name = "iPhone"
    elif "ipad" in ua:
        os_name = "iPad"
    elif "android" in ua:
        os_name = "Android"
    elif "mac os" in ua or "macintosh" in ua:
        os_name = "macOS"
    elif "windows" in ua:
        os_name = "Windows"
    elif "linux" in ua:
        os_name = "Linux"
    else:
        os_name = "Device"

    return f"{browser} on {os_name}"


def get_client_ip(request: Request) -> Optional[str]:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return None


def set_refresh_cookie(response: Response, raw_token: str) -> None:
    max_age = config.refresh_token_expiary * 24 * 60 * 60
    kwargs = dict(
        key=REFRESH_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=config.COOKIE_SECURE,
        samesite=config.COOKIE_SAMESITE,
        path=REFRESH_COOKIE_PATH,
        max_age=max_age,
    )
    if config.COOKIE_DOMAIN:
        kwargs["domain"] = config.COOKIE_DOMAIN
    response.set_cookie(**kwargs)


def clear_refresh_cookie(response: Response) -> None:
    kwargs = dict(
        key=REFRESH_COOKIE_NAME,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        secure=config.COOKIE_SECURE,
        samesite=config.COOKIE_SAMESITE,
    )
    if config.COOKIE_DOMAIN:
        kwargs["domain"] = config.COOKIE_DOMAIN
    response.delete_cookie(**kwargs)


async def create_session(
    session: AsyncSession,
    user: User,
    request: Request,
) -> Tuple[UserSession, str]:
    raw_token = generate_opaque_token()
    now = utc_now()
    expires = now + timedelta(days=config.refresh_token_expiary)
    ua = (request.headers.get("user-agent") or "")[:512] or None

    db_session = UserSession(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        token_family_id=uuid.uuid4(),
        device_name=parse_device_name(ua),
        user_agent=ua,
        ip_address=get_client_ip(request),
        created_at=now,
        last_used_at=now,
        expires_at=expires,
    )
    session.add(db_session)
    await session.commit()
    await session.refresh(db_session)
    return db_session, raw_token


async def rotate_session(
    session: AsyncSession,
    raw_token: str,
    request: Request,
) -> Optional[Tuple[User, UserSession, str]]:
    """
    Validate and rotate a refresh token cookie:
    - Matches active `token_hash` -> rotates to a fresh token and saves previous hash for a short grace window.
    - Matches `prev_token_hash` within `prev_token_grace_until` -> allows concurrent tab refresh safely without revoking.
    - Matches `prev_token_hash` OUTSIDE grace window -> token reuse/theft detected -> revokes entire token family!
    """
    token_h = hash_token(raw_token)
    now = utc_now()

    # 1. Active token lookup
    res = await session.execute(
        select(UserSession).where(UserSession.token_hash == token_h)
    )
    db_sess = res.scalar_one_or_none()

    if db_sess is not None:
        if db_sess.revoked_at is not None or _as_utc(db_sess.expires_at) <= now:
            return None

        user = await session.get(User, db_sess.user_id)
        if not user or not user.is_verified:
            return None

        # Respect absolute max session age
        max_deadline = _as_utc(db_sess.created_at) + timedelta(days=config.REFRESH_SESSION_MAX_DAYS)
        next_exp = min(now + timedelta(days=config.refresh_token_expiary), max_deadline)
        if next_exp <= now:
            db_sess.revoked_at = now
            session.add(db_sess)
            await session.commit()
            return None

        new_raw = generate_opaque_token()
        db_sess.prev_token_hash = db_sess.token_hash
        db_sess.prev_token_grace_until = now + timedelta(seconds=config.REFRESH_GRACE_SECONDS)
        db_sess.token_hash = hash_token(new_raw)
        db_sess.last_used_at = now
        db_sess.expires_at = next_exp
        db_sess.ip_address = get_client_ip(request) or db_sess.ip_address
        session.add(db_sess)
        await session.commit()
        await session.refresh(db_sess)
        return user, db_sess, new_raw

    # 2. Check previous token hash (grace window vs replay attack)
    prev_res = await session.execute(
        select(UserSession).where(UserSession.prev_token_hash == token_h)
    )
    prev_sess = prev_res.scalar_one_or_none()
    if prev_sess is None:
        return None

    if prev_sess.revoked_at is not None:
        return None

    if prev_sess.prev_token_grace_until and _as_utc(prev_sess.prev_token_grace_until) >= now:
        # Legitimate concurrent request within grace window — issue fresh access token without breaking family
        user = await session.get(User, prev_sess.user_id)
        if not user or not user.is_verified:
            return None
        return user, prev_sess, ""

    # Token reuse outside grace window -> revoke entire family
    logger.warning(
        "Refresh token reuse detected for user=%s family=%s — revoking family",
        prev_sess.user_id,
        prev_sess.token_family_id,
    )
    await session.execute(
        update(UserSession)
        .where(UserSession.token_family_id == prev_sess.token_family_id)
        .values(revoked_at=now)
    )
    await session.commit()
    return None


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


async def revoke_session_by_cookie(session: AsyncSession, raw_token: str) -> Optional[uuid.UUID]:
    token_h = hash_token(raw_token)
    res = await session.execute(
        select(UserSession).where(
            (UserSession.token_hash == token_h) | (UserSession.prev_token_hash == token_h)
        )
    )
    db_sess = res.scalar_one_or_none()
    if not db_sess:
        return None
    db_sess.revoked_at = utc_now()
    session.add(db_sess)
    await session.commit()
    return db_sess.id


async def list_active_sessions(session: AsyncSession, user_id: uuid.UUID) -> List[UserSession]:
    now = utc_now()
    stmt = (
        select(UserSession)
        .where(
            UserSession.user_id == user_id,
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > now,
        )
        .order_by(UserSession.last_used_at.desc())
    )
    res = await session.execute(stmt)
    return list(res.scalars().all())


async def revoke_user_session(
    session: AsyncSession, user_id: uuid.UUID, session_id: uuid.UUID
) -> bool:
    res = await session.execute(
        select(UserSession).where(
            UserSession.id == session_id,
            UserSession.user_id == user_id,
            UserSession.revoked_at.is_(None),
        )
    )
    db_sess = res.scalar_one_or_none()
    if not db_sess:
        return False
    db_sess.revoked_at = utc_now()
    session.add(db_sess)
    await session.commit()
    return True


async def revoke_other_sessions(
    session: AsyncSession, user_id: uuid.UUID, keep_session_id: Optional[uuid.UUID]
) -> int:
    now = utc_now()
    conditions = [
        UserSession.user_id == user_id,
        UserSession.revoked_at.is_(None),
    ]
    if keep_session_id:
        conditions.append(UserSession.id != keep_session_id)
    res = await session.execute(
        update(UserSession).where(*conditions).values(revoked_at=now)
    )
    await session.commit()
    return res.rowcount or 0


# ── Short-lived Single-Use WebSocket Tickets ─────────────────────────

async def create_ws_ticket(user_id: uuid.UUID, session_id: Optional[str] = None) -> str:
    ticket = secrets.token_urlsafe(32)
    payload = json.dumps({"user_id": str(user_id), "session_id": session_id})
    await Token_Blacklist.set(
        name=f"ws_ticket:{ticket}", value=payload, ex=WS_TICKET_TTL_SECONDS
    )
    return ticket


async def consume_ws_ticket(ticket: str) -> Optional[dict]:
    """Atomically read and delete a one-time WebSocket ticket from Redis."""
    if not ticket:
        return None
    key = f"ws_ticket:{ticket}"
    try:
        raw = await Token_Blacklist.getdel(key)
        if not raw:
            return None
        return json.loads(raw)
    except Exception as e:
        logger.warning("Failed to consume ws ticket: %s", e)
        return None
