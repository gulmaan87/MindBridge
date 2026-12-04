"""006_create_user_adaptation_profiles

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-12-03 19:10:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "c3d4e5f6a7b8"
down_revision: str | Sequence[str] | None = "b2c3d4e5f6a7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create per-user behavioral/emotional adaptation profile and signal tables."""
    op.create_table(
        "user_adaptation_profiles",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("preferred_tone", sa.String(length=32), nullable=False),
        sa.Column("preferred_speech_rate", sa.Float(), nullable=False),
        sa.Column("dominant_mood", sa.String(length=32), nullable=False),
        sa.Column(
            "comfort_categories",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "sensitive_categories",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "peak_engagement_hours",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column("repeated_query_count", sa.Integer(), nullable=False),
        sa.Column("evening_confusion_count", sa.Integer(), nullable=False),
        sa.Column("total_interactions", sa.Integer(), nullable=False),
        sa.Column("positive_feedback_count", sa.Integer(), nullable=False),
        sa.Column("negative_feedback_count", sa.Integer(), nullable=False),
        sa.Column("profile_summary", sa.Text(), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id"),
    )
    op.create_index(
        "ix_user_adaptation_profiles_user_id",
        "user_adaptation_profiles",
        ["user_id"],
        unique=True,
    )

    op.create_table(
        "user_behavior_signals",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("ai_session_id", sa.UUID(), nullable=True),
        sa.Column("ai_message_id", sa.UUID(), nullable=True),
        sa.Column("cited_memory_id", sa.UUID(), nullable=True),
        sa.Column("signal_source", sa.String(length=32), nullable=False),
        sa.Column("detected_emotion", sa.String(length=32), nullable=False),
        sa.Column("feedback_score", sa.Integer(), nullable=True),
        sa.Column("memory_category", sa.String(length=64), nullable=True),
        sa.Column("is_repeated_query", sa.Boolean(), nullable=False),
        sa.Column("hour_of_day", sa.Integer(), nullable=False),
        sa.Column(
            "details",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["ai_message_id"], ["ai_messages.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["ai_session_id"], ["ai_sessions.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["cited_memory_id"], ["memories.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_user_behavior_signals_user_id",
        "user_behavior_signals",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        "ix_user_behavior_signals_ai_session_id",
        "user_behavior_signals",
        ["ai_session_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_user_behavior_signals_ai_session_id", table_name="user_behavior_signals")
    op.drop_index("ix_user_behavior_signals_user_id", table_name="user_behavior_signals")
    op.drop_table("user_behavior_signals")
    op.drop_index(
        "ix_user_adaptation_profiles_user_id",
        table_name="user_adaptation_profiles",
    )
    op.drop_table("user_adaptation_profiles")
