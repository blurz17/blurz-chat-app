# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
import ssl as ssl_lib
from contextlib import asynccontextmanager
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker, create_async_engine
from sqlmodel import SQLModel
from sqlmodel.ext.asyncio.session import AsyncSession
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

from .config import config

logger = logging.getLogger(__name__)


def normalize_async_db_url(raw_url: str) -> tuple[str, dict]:
    """
    Normalize any PostgreSQL / Neon URL for asyncpg:
    - Converts `postgres://`, `postgresql://`, `postgresql+psycopg2://` -> `postgresql+asyncpg://`
    - Strips psycopg2-only query params (`sslmode`, `channel_binding`) that make asyncpg crash
      with `TypeError: connect() got an unexpected keyword argument 'sslmode'`
    - Passes proper SSL context via `connect_args` when SSL is requested
    """
    url = raw_url.strip()
    if url.startswith("sqlite"):
        return url, {}

    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://"):]
    elif url.startswith("postgresql+psycopg2://"):
        url = "postgresql+asyncpg://" + url[len("postgresql+psycopg2://"):]

    parts = urlsplit(url)
    query_items = parse_qsl(parts.query, keep_blank_values=True)
    cleaned_query: list[tuple[str, str]] = []
    connect_args: dict = {}

    for key, val in query_items:
        low_key = key.lower()
        low_val = val.lower()
        if low_key == "sslmode":
            if low_val in ("require", "prefer", "allow"):
                connect_args["ssl"] = "require"
            elif low_val in ("verify-ca", "verify-full"):
                connect_args["ssl"] = ssl_lib.create_default_context()
            elif low_val == "disable":
                connect_args["ssl"] = False
            continue
        if low_key == "ssl":
            if low_val in ("true", "1", "require"):
                connect_args["ssl"] = "require"
            elif low_val in ("false", "0", "disable"):
                connect_args["ssl"] = False
            continue
        if low_key == "channel_binding":
            # Not supported by asyncpg.connect()
            continue
        cleaned_query.append((key, val))

    normalized = urlunsplit(
        (parts.scheme, parts.netloc, parts.path, urlencode(cleaned_query), parts.fragment)
    )
    return normalized, connect_args


_db_url, _connect_args = normalize_async_db_url(config.DB_URL)

_engine_kwargs: dict = {
    "echo": config.DEBUG,
    "future": True,
    "connect_args": _connect_args,
}
if not _db_url.startswith("sqlite"):
    _engine_kwargs.update(
        pool_size=10,
        max_overflow=20,
        pool_timeout=30,
        pool_recycle=1800,
        pool_pre_ping=True,
    )

engine: AsyncEngine = create_async_engine(_db_url, **_engine_kwargs)

async_session = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


@retry(
    retry=retry_if_exception_type(OperationalError),
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=1, max=5),
    reraise=True,
)
async def init_db() -> None:
    """Create any missing tables. Retries up to 3 times on transient errors."""
    try:
        async with engine.begin() as conn:
            await conn.run_sync(SQLModel.metadata.create_all)
        logger.info("Database tables initialized successfully.")
    except SQLAlchemyError as e:
        logger.error("Failed to initialize database: %s", e)
        raise


async def close_db() -> None:
    """Dispose engine — call on app shutdown."""
    await engine.dispose()
    logger.info("Database engine disposed.")


async def get_session():
    async with async_session() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


@asynccontextmanager
async def get_session_ctx():
    """Context-managed session for WebSockets and background tasks."""
    async with async_session() as session:
        try:
            yield session
            await session.commit()
        except SQLAlchemyError as e:
            await session.rollback()
            logger.error("Session error, rolling back: %s", e)
            raise
