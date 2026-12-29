# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

"""
Application entry point.

Object wiring order (linear, no circular dependency):
    1. Publisher   — needs only redis
    2. Subscriber  — needs only redis
    3. Manager     — needs redis (and subscriber ref for dynamic chat subscriptions)
    4. Wire:         subscriber.set_handler(manager.handle_pubsub_message)
    5. Start:        asyncio.create_task(subscriber.listen())
"""
import asyncio
import os
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.requests import Request
from fastapi.templating import Jinja2Templates

from auth.router import auth_router
from calls.router import calls_router
from chats.router import chat_router
from core.errors import register_error_handlers
from core.middleware import custome_simple_middle
from db.main import close_db, init_db
from db.redis import PubSub_Redis, Token_Blacklist
from mailserver.router import mail_router
from media.cloudinary_service import configure_cloudinary
from media.router import media_router
from messages.router import msg_router
from pubsub.publisher import Publisher
from pubsub.subscriber import PubSubListener
from push.router import push_router
from users.router import user_router
from websocket.manager import ConnectionManager
from websocket.router import ws_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # ── Startup ───────────────────────────────────────────────────────────
    await init_db()
    configure_cloudinary()

    publisher = Publisher(redis_client=PubSub_Redis)
    subscriber = PubSubListener(redis_client=PubSub_Redis)
    manager = ConnectionManager(redis_client=PubSub_Redis, subscriber=subscriber)

    subscriber.set_handler(manager.handle_pubsub_message)

    app.state.publisher = publisher
    app.state.subscriber = subscriber
    app.state.manager = manager

    listener_task = asyncio.create_task(
        subscriber.listen(),
        name="pubsub-listener",
    )

    yield

    # ── Shutdown ──────────────────────────────────────────────────────────
    listener_task.cancel()
    try:
        await listener_task
    except asyncio.CancelledError:
        pass

    await PubSub_Redis.aclose()
    await Token_Blacklist.aclose()
    await close_db()


app = FastAPI(title="Blurz Chat API", version="2.0.0", lifespan=lifespan)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
templates = Jinja2Templates(directory=os.path.join(BASE_DIR, "templates"))

custome_simple_middle(app)
register_error_handlers(app)

api_v1 = APIRouter(prefix="/api/v1")
api_v1.include_router(auth_router, prefix="/auth", tags=["auth"])
api_v1.include_router(user_router, prefix="/users", tags=["users"])
api_v1.include_router(chat_router)
api_v1.include_router(msg_router)
api_v1.include_router(media_router)
api_v1.include_router(push_router)
api_v1.include_router(calls_router)
api_v1.include_router(mail_router, prefix="/mail", tags=["mail"])
api_v1.include_router(ws_router)

app.include_router(api_v1)


@app.get("/")
async def root(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})


@app.head("/")
async def root_head():
    return {"status": "ok"}


@app.api_route("/healthz", methods=["GET", "HEAD"])
async def health_check():
    return {"status": "healthy"}
