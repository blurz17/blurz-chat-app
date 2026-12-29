# Copyright (c) 2026 Blurz
#
# Comprehensive v2 tests covering:
# 1. Persistent HttpOnly cookie sessions, rotation, grace window, reuse revocation, WS tickets
# 2. 60+ message cursor pagination (regression test for the 50-message ceiling bug) + empty chat 200
# 3. Multi-device ConnectionManager (no kick-off loop, self-sync, session revocation)
# 4. Group chats, reactions, delete for me vs everyone, edits, preferences

import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlmodel import SQLModel
from sqlmodel.ext.asyncio.session import AsyncSession

from auth.sessions import (
    consume_ws_ticket,
    create_session,
    create_ws_ticket,
    parse_device_name,
    revoke_session_by_cookie,
    rotate_session,
)
from chats.service import (
    add_group_members,
    build_chat_list_for_user,
    create_group_chat,
    get_or_create_direct_chat,
    remove_or_leave_group_member,
    update_chat_preferences,
)
from core.utils import generate_hashed_password
from db.models import MessageType, User
from messages.service import (
    create_message,
    delete_messages_byID,
    edit_message_byID,
    get_messages_paginated,
    search_chat_messages,
    toggle_reaction,
    toggle_star,
)
from websocket.manager import ConnectionManager


@pytest_asyncio.fixture
async def sqlite_session():
    """Real in-memory SQLite async DB with the full v2 SQLModel schema."""
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", future=True)
    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)

    maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with maker() as session:
        yield session

    await engine.dispose()


def _make_user(username: str, email: str, phone: str, first="Alice", last="Smith") -> User:
    return User(
        id=uuid.uuid4(),
        username=username,
        email=email,
        phone=phone,
        first_name=first,
        last_name=last,
        password_hash=generate_hashed_password("StrongPass123"),
        is_verified=True,
    )


def _fake_request(ua="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0"):
    req = MagicMock()
    req.headers = {"user-agent": ua}
    req.client = MagicMock(host="127.0.0.1")
    return req


# ── 1. Persistent Cookie Sessions & Rotation ─────────────────────────

@pytest.mark.asyncio
async def test_session_create_rotate_grace_and_reuse_detection(sqlite_session):
    user = _make_user("alice", "alice@test.com", "+1111111111")
    sqlite_session.add(user)
    await sqlite_session.commit()

    req = _fake_request()
    sess, token1 = await create_session(sqlite_session, user, req)
    assert sess.device_name == "Chrome on Windows"
    assert parse_device_name("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1") == "Safari on iPhone"

    # First rotation succeeds and returns token2
    res1 = await rotate_session(sqlite_session, token1, req)
    assert res1 is not None
    u1, sess1, token2 = res1
    assert u1.id == user.id
    assert token2 and token2 != token1

    # Concurrent retry with token1 within 15s grace window succeeds safely without revoking!
    grace_res = await rotate_session(sqlite_session, token1, req)
    assert grace_res is not None
    assert grace_res[2] == ""  # no re-rotation inside grace

    # Simulate grace window expiring -> reusing old token1 triggers family revocation!
    sess1.prev_token_grace_until = datetime.now(timezone.utc) - timedelta(seconds=5)
    sqlite_session.add(sess1)
    await sqlite_session.commit()

    reuse_res = await rotate_session(sqlite_session, token1, req)
    assert reuse_res is None

    # Active token2 is now ALSO revoked because family was compromised
    after_reuse = await rotate_session(sqlite_session, token2, req)
    assert after_reuse is None


@pytest.mark.asyncio
async def test_session_logout_revokes_cookie(sqlite_session):
    user = _make_user("bob", "bob@test.com", "+1222222222")
    sqlite_session.add(user)
    await sqlite_session.commit()

    req = _fake_request()
    _, raw_tok = await create_session(sqlite_session, user, req)
    revoked_id = await revoke_session_by_cookie(sqlite_session, raw_tok)
    assert revoked_id is not None

    assert await rotate_session(sqlite_session, raw_tok, req) is None


@pytest.mark.asyncio
async def test_ws_ticket_is_single_use(fake_redis, monkeypatch):
    import auth.sessions as sess_mod
    monkeypatch.setattr(sess_mod, "Token_Blacklist", fake_redis)

    uid = uuid.uuid4()
    ticket = await create_ws_ticket(uid, session_id="sess-123")
    first = await consume_ws_ticket(ticket)
    assert first == {"user_id": str(uid), "session_id": "sess-123"}

    # Second attempt MUST fail (atomic single-use)
    second = await consume_ws_ticket(ticket)
    assert second is None


# ── 2. 60+ Message Cursor Pagination (50-Message Bug Regression Test) ─

@pytest.mark.asyncio
async def test_cursor_pagination_exceeding_50_messages_and_empty_chat(sqlite_session):
    u1 = _make_user("u1", "u1@test.com", "+1333333331", "User", "One")
    u2 = _make_user("u2", "u2@test.com", "+1333333332", "User", "Two")
    sqlite_session.add_all([u1, u2])
    await sqlite_session.commit()

    chat, is_new = await get_or_create_direct_chat(sqlite_session, u1.id, u2.id)
    assert is_new is True

    # Empty chat returns 200-equivalent empty list, NOT 404!
    empty_page = await get_messages_paginated(chat.id, u1.id, sqlite_session, limit=50)
    assert empty_page.items == []
    assert empty_page.has_more is False
    assert empty_page.next_cursor is None

    # Insert 65 messages with strictly ascending timestamps (1s apart)
    base_ts = datetime.now(timezone.utc) - timedelta(minutes=10)
    for i in range(1, 66):
        m, _ = await create_message(
            session=sqlite_session,
            chat_id=chat.id,
            sender_id=u1.id if i % 2 else u2.id,
            content=f"Message #{i}",
            client_temp_id=f"tmp-{i}",
        )
        m.sent_at = base_ts + timedelta(seconds=i)
        sqlite_session.add(m)
    await sqlite_session.commit()

    # Idempotency check: retrying tmp-65 MUST NOT create a duplicate!
    dup_msg, created = await create_message(
        session=sqlite_session,
        chat_id=chat.id,
        sender_id=u1.id,
        content="Message #65",
        client_temp_id="tmp-65",
    )
    assert created is False
    assert dup_msg.content == "Message #65"

    # Page 1: MUST return newest 50 messages (#16..#65) in chronological ascending order!
    page1 = await get_messages_paginated(chat.id, u1.id, sqlite_session, limit=50)
    assert len(page1.items) == 50
    assert page1.items[0].content == "Message #16"
    assert page1.items[-1].content == "Message #65"
    assert page1.has_more is True
    assert page1.next_cursor is not None

    # Page 2 using next_cursor: MUST return oldest 15 messages (#1..#15)
    page2 = await get_messages_paginated(
        chat.id, u1.id, sqlite_session, limit=50, before=page1.next_cursor
    )
    assert len(page2.items) == 15
    assert page2.items[0].content == "Message #1"
    assert page2.items[-1].content == "Message #15"
    assert page2.has_more is False


# ── 3. Multi-Device ConnectionManager ────────────────────────────────

@pytest.mark.asyncio
async def test_multi_device_connection_manager_and_self_sync(fake_redis):
    mgr = ConnectionManager(redis_client=fake_redis)
    u1, u2, chat_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()

    ws_phone = AsyncMock()
    ws_desktop = AsyncMock()
    ws_partner = AsyncMock()

    c_phone, online1 = await mgr.register(u1, ws_phone, [chat_id], session_id="s-phone")
    c_desk, online2 = await mgr.register(u1, ws_desktop, [chat_id], session_id="s-desk")
    await mgr.register(u2, ws_partner, [chat_id], session_id="s-partner")

    # Phone did NOT get kicked off when desktop connected!
    assert online1 is True
    assert online2 is False
    ws_phone.close.assert_not_awaited()
    assert len(mgr.connections[u1]) == 2

    # Message sent from phone syncs to desktop AND partner, but NOT echoed to phone!
    await mgr.handle_pubsub_message({
        "channel": f"chat:{chat_id}",
        "data": {
            "type": "message",
            "id": str(uuid.uuid4()),
            "chat_id": str(chat_id),
            "sender_id": str(u1),
            "content": "Hi from phone",
            "origin_conn_id": c_phone,
        },
    })
    ws_phone.send_json.assert_not_awaited()
    ws_desktop.send_json.assert_awaited_once()
    ws_partner.send_json.assert_awaited_once()

    # Remote session revocation disconnects ONLY phone, leaving desktop connected!
    await mgr.handle_pubsub_message({
        "channel": f"user:{u1}",
        "data": {"type": "session_revoked", "session_id": "s-phone"},
    })
    ws_phone.close.assert_awaited_once()
    assert c_desk in mgr.connections[u1]
    assert mgr.is_online(u1) is True

    # Disconnecting desktop marks u1 truly offline
    orphaned, went_offline = await mgr.unregister(u1, conn_id=c_desk)
    assert went_offline is True
    assert orphaned == []  # u2 still in chat_id


# ── 4. WhatsApp Daily-Driver Features & Group Chats ──────────────────

@pytest.mark.asyncio
async def test_whatsapp_features_and_group_chats(sqlite_session, fake_redis):
    alice = _make_user("alice2", "a2@test.com", "+1444444441", "Alice", "A")
    bob = _make_user("bob2", "b2@test.com", "+1444444442", "Bob", "B")
    carol = _make_user("carol2", "c2@test.com", "+1444444443", "Carol", "C")
    sqlite_session.add_all([alice, bob, carol])
    await sqlite_session.commit()

    # Create group
    group, sys_msg, all_ids = await create_group_chat(
        sqlite_session, alice, "Weekend Crew", [bob.id], description="Trip planning"
    )
    assert group.is_group is True
    assert group.name == "Weekend Crew"
    assert sys_msg.msg_type == MessageType.system
    assert set(all_ids) == {alice.id, bob.id}

    # Add Carol
    added, _ = await add_group_members(sqlite_session, group.id, alice, [carol.id])
    assert added == [carol.id]

    # Send message + reply + reaction + star + edit + search
    m1, _ = await create_message(sqlite_session, group.id, alice.id, "Bring snacks!")
    m2, _ = await create_message(sqlite_session, group.id, bob.id, "Got chips!", reply_to_id=m1.id)

    _, reacts = await toggle_reaction(m1.id, bob.id, "👍", sqlite_session)
    assert len(reacts) == 1 and reacts[0].emoji == "👍" and reacts[0].count == 1

    starred = await toggle_star(m1.id, bob.id, sqlite_session)
    assert starred is True

    edited = await edit_message_byID(m1.id, alice.id, "Bring snacks & drinks!", sqlite_session)
    assert edited is not None and edited.is_edited is True

    found = await search_chat_messages(group.id, bob.id, "drinks", sqlite_session)
    assert len(found) == 1 and found[0].id == m1.id
    assert found[0].is_starred is True

    # Delete m2 for Alice ONLY ('me') -> Bob still sees it, Alice doesn't!
    await delete_messages_byID([m2.id], alice.id, sqlite_session, scope="me")
    alice_msgs = await get_messages_paginated(group.id, alice.id, sqlite_session)
    bob_msgs = await get_messages_paginated(group.id, bob.id, sqlite_session)
    assert all(m.id != m2.id for m in alice_msgs.items)
    assert any(m.id == m2.id and m.reply_to is not None for m in bob_msgs.items)

    # Pin & mute chat for Alice, verify bulk chat list query returns group metadata cleanly
    await update_chat_preferences(sqlite_session, group.id, alice.id, is_pinned=True, is_muted=True)
    chat_list = await build_chat_list_for_user(sqlite_session, alice.id, redis_client=fake_redis)
    assert len(chat_list) == 1
    assert chat_list[0].is_group is True
    assert chat_list[0].is_pinned is True
    assert chat_list[0].is_muted is True
    assert len(chat_list[0].members) == 3

    # Carol leaves group
    await remove_or_leave_group_member(sqlite_session, group.id, carol, carol.id)
    chat_list_after = await build_chat_list_for_user(sqlite_session, alice.id, redis_client=fake_redis)
    assert len(chat_list_after[0].members) == 2


# ── 5. Full HTTP Cookie Auth Flow (Login -> Refresh -> WS-Ticket -> Logout) ─

@pytest.mark.asyncio
async def test_http_cookie_auth_end_to_end(sqlite_session, fake_redis, monkeypatch):
    from httpx import ASGITransport, AsyncClient
    from main import app
    from db.main import get_session
    import auth.sessions as sess_mod
    import db.redis as redis_mod

    monkeypatch.setattr(sess_mod, "Token_Blacklist", fake_redis)
    monkeypatch.setattr(redis_mod, "Token_Blacklist", fake_redis)

    user = _make_user("cookieuser", "cookie@test.com", "+1555555555", "Cookie", "Tester")
    sqlite_session.add(user)
    await sqlite_session.commit()

    async def _override_session():
        yield sqlite_session

    app.dependency_overrides[get_session] = _override_session
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            # 1. Login via username (not just email!) -> sets HttpOnly blurz_rt cookie
            login_resp = await client.post(
                "/api/v1/auth/login",
                json={"identifier": "cookieuser", "password": "StrongPass123"},
            )
            assert login_resp.status_code == 200
            body = login_resp.json()
            assert body["access_token"]
            assert "blurz_rt" in login_resp.cookies
            set_cookie_hdr = login_resp.headers.get("set-cookie", "").lower()
            assert "httponly" in set_cookie_hdr
            assert "samesite=lax" in set_cookie_hdr

            # 2. Simulate browser restart: call /auth/refresh using ONLY the stored cookie (no Bearer header!)
            refresh_resp = await client.post("/api/v1/auth/refresh")
            assert refresh_resp.status_code == 200
            new_token = refresh_resp.json()["access_token"]
            assert new_token
            assert refresh_resp.json()["user"]["username"] == "cookieuser"

            # 3. Issue single-use WS ticket with fresh access token
            ticket_resp = await client.post(
                "/api/v1/auth/ws-ticket",
                headers={"Authorization": f"Bearer {new_token}"},
            )
            assert ticket_resp.status_code == 200
            assert ticket_resp.json()["ticket"]

            # 4. List active sessions -> shows this device
            sess_resp = await client.get(
                "/api/v1/auth/sessions",
                headers={"Authorization": f"Bearer {new_token}"},
            )
            assert sess_resp.status_code == 200
            assert len(sess_resp.json()) == 1

            # 5. Logout revokes cookie session -> subsequent refresh fails with 401
            logout_resp = await client.post(
                "/api/v1/auth/logout",
                headers={"Authorization": f"Bearer {new_token}"},
            )
            assert logout_resp.status_code == 200

            after_logout = await client.post("/api/v1/auth/refresh")
            assert after_logout.status_code == 401
    finally:
        app.dependency_overrides.clear()
