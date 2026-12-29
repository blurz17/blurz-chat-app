from logging.config import fileConfig
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from alembic import context
from sqlalchemy import create_engine, pool
from sqlmodel import SQLModel

from db.config import config as app_settings
from db.models import *  # noqa: F401, F403

alembic_cfg = context.config

if alembic_cfg.config_file_name is not None:
    fileConfig(alembic_cfg.config_file_name)

target_metadata = SQLModel.metadata


def get_sync_url() -> str:
    """Normalize any PostgreSQL URL (asyncpg or plain) for synchronous psycopg2 Alembic runs."""
    url = app_settings.DB_URL.strip()
    if url.startswith("postgres://"):
        url = "postgresql+psycopg2://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg2://" + url[len("postgresql://"):]
    elif url.startswith("postgresql+asyncpg://"):
        url = "postgresql+psycopg2://" + url[len("postgresql+asyncpg://"):]

    parts = urlsplit(url)
    query_items = parse_qsl(parts.query, keep_blank_values=True)
    cleaned: list[tuple[str, str]] = []
    has_sslmode = any(k.lower() == "sslmode" for k, _ in query_items)
    for k, v in query_items:
        if k.lower() == "ssl":
            if not has_sslmode:
                cleaned.append(("sslmode", "require" if v.lower() in ("require", "true", "1") else v))
            continue
        cleaned.append((k, v))

    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(cleaned), parts.fragment))


def run_migrations_offline() -> None:
    url = get_sync_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = create_engine(
        get_sync_url(),
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
