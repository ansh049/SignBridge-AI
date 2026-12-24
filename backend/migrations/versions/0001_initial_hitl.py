"""Initial HITL lifecycle, staff credentials, callback idempotency, and webhook outbox tables.

Revision ID: 0001_initial_hitl
Revises:
Create Date: 2026-12-24
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_hitl"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSON_TYPE = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("pseudonymous_id", sa.String(length=128), nullable=False, unique=True),
        sa.Column("role", sa.String(length=32), nullable=False, server_default="user"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "staff_credentials",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("staff_id", sa.String(length=64), nullable=False, unique=True),
        sa.Column("role", sa.String(length=32), nullable=False, server_default="admin"),
        sa.Column("password_hash", sa.String(length=512), nullable=False),
        sa.Column("is_bootstrap", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_staff_credentials_staff_id", "staff_credentials", ["staff_id"], unique=True)

    op.create_table(
        "sessions",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("user_id", sa.String(length=64), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("language", sa.String(length=16), nullable=False, server_default="en"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="active"),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "agent_drafts",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("session_id", sa.String(length=64), nullable=False),
        sa.Column("draft_type", sa.String(length=64), nullable=False),
        sa.Column("draft_content", JSON_TYPE, nullable=False),
        sa.Column("policy_evidence", JSON_TYPE, nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="pending_review"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_agent_drafts_session_id", "agent_drafts", ["session_id"])
    op.create_index("ix_agent_drafts_status", "agent_drafts", ["status"])
    op.create_index("ix_agent_drafts_expires_at", "agent_drafts", ["expires_at"])

    op.create_table(
        "tickets",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("draft_id", sa.String(length=64), sa.ForeignKey("agent_drafts.id"), nullable=False),
        sa.Column("ticket_data", JSON_TYPE, nullable=False),
        sa.Column("execution_status", sa.String(length=32), nullable=False, server_default="executed"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("draft_id", name="uq_tickets_draft_id"),
    )

    op.create_table(
        "approval_records",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("draft_id", sa.String(length=64), sa.ForeignKey("agent_drafts.id"), nullable=False),
        sa.Column("officer_id", sa.String(length=128), nullable=False),
        sa.Column("decision", sa.String(length=32), nullable=False),
        sa.Column("edited_content", JSON_TYPE, nullable=True),
        sa.Column("comment", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_approval_records_draft_id", "approval_records", ["draft_id"])

    op.create_table(
        "audit_events",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("actor", sa.String(length=128), nullable=False),
        sa.Column("resource_id", sa.String(length=64), nullable=False),
        sa.Column("event_metadata", JSON_TYPE, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_audit_events_event_type", "audit_events", ["event_type"])
    op.create_index("ix_audit_events_resource_id", "audit_events", ["resource_id"])

    op.create_table(
        "processed_callbacks",
        sa.Column("idempotency_key", sa.String(length=256), primary_key=True),
        sa.Column("draft_id", sa.String(length=64), sa.ForeignKey("agent_drafts.id"), nullable=False),
        sa.Column("decision", sa.String(length=32), nullable=False),
        sa.Column("officer_id", sa.String(length=128), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_processed_callbacks_draft_id", "processed_callbacks", ["draft_id"])

    op.create_table(
        "webhook_outbox",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("draft_id", sa.String(length=64), sa.ForeignKey("agent_drafts.id"), nullable=False),
        sa.Column("payload", JSON_TYPE, nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="pending"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_webhook_outbox_draft_id", "webhook_outbox", ["draft_id"])
    op.create_index("ix_webhook_outbox_status_next", "webhook_outbox", ["status", "next_attempt_at"])


def downgrade() -> None:
    op.drop_table("webhook_outbox")
    op.drop_table("processed_callbacks")
    op.drop_table("audit_events")
    op.drop_table("approval_records")
    op.drop_table("tickets")
    op.drop_table("agent_drafts")
    op.drop_table("sessions")
    op.drop_table("staff_credentials")
    op.drop_table("users")
