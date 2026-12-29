"""daily-driver v2 schema: TIMESTAMPTZ, sessions, groups, reactions, stars, push, calls

Revision ID: d8e9f0a1b2c3
Revises: c5f1a2b3d4e6
Create Date: 2026-12-29 18:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlalchemy.dialects.postgresql as pg


# revision identifiers, used by Alembic.
revision: str = "d8e9f0a1b2c3"
down_revision: Union[str, Sequence[str], None] = "c5f1a2b3d4e6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Additive, zero-data-loss upgrade for Blurz v2."""

    # 1. Expand messagetype enum outside transaction block
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE messagetype ADD VALUE IF NOT EXISTS 'system'")
        op.execute("ALTER TYPE messagetype ADD VALUE IF NOT EXISTS 'call'")

    # 2. Standardize existing naive TIMESTAMP columns to TIMESTAMPTZ (interpreting stored values as UTC)
    for table_name, cols in [
        ("user", ["created_at", "updated_at"]),
        ("chat", ["created_at", "updated_at"]),
        ("message", ["sent_at", "updated_at"]),
    ]:
        for col in cols:
            op.execute(
                f'ALTER TABLE "{table_name}" '
                f'ALTER COLUMN "{col}" TYPE TIMESTAMPTZ '
                f'USING "{col}" AT TIME ZONE \'UTC\''
            )

    # 3. Extend user table (presence + privacy)
    op.add_column("user", sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "user",
        sa.Column("show_last_seen", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )
    op.add_column(
        "user",
        sa.Column("show_read_receipts", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )

    # 4. Extend chat table (groups + denormalized last_message pointers)
    op.add_column(
        "chat",
        sa.Column("is_group", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column("chat", sa.Column("name", sa.String(length=100), nullable=True))
    op.add_column("chat", sa.Column("description", sa.String(length=300), nullable=True))
    op.add_column("chat", sa.Column("avatar_url", sa.Text(), nullable=True))
    op.add_column(
        "chat",
        sa.Column("created_by", pg.UUID(as_uuid=True), sa.ForeignKey("user.id", ondelete="SET NULL"), nullable=True),
    )
    op.add_column("chat", sa.Column("last_message_id", pg.UUID(as_uuid=True), nullable=True))
    op.add_column("chat", sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_chat_last_message_id", "chat", ["last_message_id"])
    op.create_index("ix_chat_last_message_at", "chat", ["last_message_at"])

    # Backfill chat.last_message_id & last_message_at for all existing chats
    op.execute(
        """
        UPDATE chat c
        SET last_message_id = sub.id,
            last_message_at = sub.sent_at
        FROM (
            SELECT DISTINCT ON (chat_id) id, chat_id, sent_at
            FROM message
            ORDER BY chat_id, sent_at DESC, id DESC
        ) sub
        WHERE c.id = sub.chat_id
        """
    )

    # 5. Extend chat_participants (roles, pin/mute/archive, clear history, read/delivery watermarks)
    op.add_column(
        "chat_participants",
        sa.Column("role", sa.String(length=16), nullable=False, server_default="member"),
    )
    op.add_column(
        "chat_participants",
        sa.Column("joined_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.add_column(
        "chat_participants",
        sa.Column("is_pinned", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column("chat_participants", sa.Column("pinned_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "chat_participants",
        sa.Column("is_muted", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column("chat_participants", sa.Column("muted_until", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "chat_participants",
        sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column("chat_participants", sa.Column("cleared_before", sa.DateTime(timezone=True), nullable=True))
    op.add_column("chat_participants", sa.Column("last_read_message_id", pg.UUID(as_uuid=True), nullable=True))
    op.add_column("chat_participants", sa.Column("last_read_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("chat_participants", sa.Column("last_delivered_at", sa.DateTime(timezone=True), nullable=True))

    # 6. Extend message table (reply, forward, edit, soft delete, idempotency, audio metadata)
    op.add_column(
        "message",
        sa.Column("reply_to_id", pg.UUID(as_uuid=True), sa.ForeignKey("message.id", ondelete="SET NULL"), nullable=True),
    )
    op.add_column("message", sa.Column("forwarded_from_id", pg.UUID(as_uuid=True), nullable=True))
    op.add_column(
        "message",
        sa.Column("is_edited", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column("message", sa.Column("edited_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "message",
        sa.Column("deleted_for_everyone", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column("message", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("message", sa.Column("client_temp_id", sa.String(length=64), nullable=True))
    op.add_column("message", sa.Column("audio_duration_ms", sa.Integer(), nullable=True))
    op.add_column("message", sa.Column("waveform", sa.JSON(), nullable=True))

    # Ensure null msg_type / status rows (if any) are backfilled safely
    op.execute("UPDATE message SET msg_type = 'text' WHERE msg_type IS NULL")
    op.execute("UPDATE message SET status = 'sent' WHERE status IS NULL")

    op.create_index("ix_message_reply_to_id", "message", ["reply_to_id"])
    op.create_index(
        "ix_message_chat_sent_id",
        "message",
        ["chat_id", sa.text("sent_at DESC"), sa.text("id DESC")],
    )
    op.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS ix_message_idempotency
        ON message (chat_id, sender_id, client_temp_id)
        WHERE client_temp_id IS NOT NULL
        """
    )

    # 7. Create new tables
    op.create_table(
        "user_sessions",
        sa.Column("id", pg.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", pg.UUID(as_uuid=True), sa.ForeignKey("user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(length=128), nullable=False, unique=True),
        sa.Column("prev_token_hash", sa.String(length=128), nullable=True),
        sa.Column("prev_token_grace_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("token_family_id", pg.UUID(as_uuid=True), nullable=False),
        sa.Column("device_name", sa.String(length=120), nullable=False, server_default="Web Browser"),
        sa.Column("user_agent", sa.String(length=512), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_user_sessions_user_id", "user_sessions", ["user_id"])
    op.create_index("ix_user_sessions_token_hash", "user_sessions", ["token_hash"])
    op.create_index("ix_user_sessions_prev_token_hash", "user_sessions", ["prev_token_hash"])
    op.create_index("ix_user_sessions_family_id", "user_sessions", ["token_family_id"])

    op.create_table(
        "message_reactions",
        sa.Column("message_id", pg.UUID(as_uuid=True), sa.ForeignKey("message.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", pg.UUID(as_uuid=True), sa.ForeignKey("user.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("emoji", sa.String(length=32), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "message_deletions",
        sa.Column("message_id", pg.UUID(as_uuid=True), sa.ForeignKey("message.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", pg.UUID(as_uuid=True), sa.ForeignKey("user.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "starred_messages",
        sa.Column("user_id", pg.UUID(as_uuid=True), sa.ForeignKey("user.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("message_id", pg.UUID(as_uuid=True), sa.ForeignKey("message.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("starred_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "push_subscriptions",
        sa.Column("id", pg.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", pg.UUID(as_uuid=True), sa.ForeignKey("user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("endpoint", sa.Text(), nullable=False, unique=True),
        sa.Column("p256dh", sa.Text(), nullable=False),
        sa.Column("auth", sa.Text(), nullable=False),
        sa.Column("user_agent", sa.String(length=512), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_push_subscriptions_user_id", "push_subscriptions", ["user_id"])

    op.create_table(
        "call_logs",
        sa.Column("id", pg.UUID(as_uuid=True), primary_key=True),
        sa.Column("chat_id", pg.UUID(as_uuid=True), sa.ForeignKey("chat.id", ondelete="CASCADE"), nullable=False),
        sa.Column("caller_id", pg.UUID(as_uuid=True), sa.ForeignKey("user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("call_type", sa.String(length=16), nullable=False, server_default="audio"),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="ringing"),
        sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("duration_sec", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index("ix_call_logs_chat_id", "call_logs", ["chat_id"])
    op.create_index("ix_call_logs_caller_id", "call_logs", ["caller_id"])


def downgrade() -> None:
    """Revert v2 additive tables and columns."""
    op.drop_table("call_logs")
    op.drop_table("push_subscriptions")
    op.drop_table("starred_messages")
    op.drop_table("message_deletions")
    op.drop_table("message_reactions")
    op.drop_table("user_sessions")

    op.execute("DROP INDEX IF EXISTS ix_message_idempotency")
    op.drop_index("ix_message_chat_sent_id", table_name="message")
    op.drop_index("ix_message_reply_to_id", table_name="message")
    for col in [
        "waveform", "audio_duration_ms", "client_temp_id", "deleted_at",
        "deleted_for_everyone", "edited_at", "is_edited", "forwarded_from_id", "reply_to_id",
    ]:
        op.drop_column("message", col)

    for col in [
        "last_delivered_at", "last_read_at", "last_read_message_id", "cleared_before",
        "is_archived", "muted_until", "is_muted", "pinned_at", "is_pinned", "joined_at", "role",
    ]:
        op.drop_column("chat_participants", col)

    op.drop_index("ix_chat_last_message_at", table_name="chat")
    op.drop_index("ix_chat_last_message_id", table_name="chat")
    for col in ["last_message_at", "last_message_id", "created_by", "avatar_url", "description", "name", "is_group"]:
        op.drop_column("chat", col)

    for col in ["show_read_receipts", "show_last_seen", "last_seen_at"]:
        op.drop_column("user", col)
