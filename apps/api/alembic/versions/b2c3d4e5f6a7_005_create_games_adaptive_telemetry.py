"""005_create_games_adaptive_telemetry

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-12-02 23:20:00.000000

"""

import uuid
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "b2c3d4e5f6a7"
down_revision: str | Sequence[str] | None = "a1b2c3d4e5f6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create games, versions, sessions, trials, results, player models, adaptive decisions, and telemetry tables."""
    op.create_table(
        "games",
        sa.Column("code", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("domain", sa.String(length=32), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index(op.f("ix_games_code"), "games", ["code"], unique=True)
    op.create_index(op.f("ix_games_domain"), "games", ["domain"], unique=False)
    op.create_index(op.f("ix_games_id"), "games", ["id"], unique=False)

    op.create_table(
        "game_versions",
        sa.Column("game_id", sa.UUID(), nullable=False),
        sa.Column("version", sa.String(length=32), nullable=False),
        sa.Column("configuration", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["game_id"], ["games.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("game_id", "version", name="uq_game_version"),
    )
    op.create_index(op.f("ix_game_versions_game_id"), "game_versions", ["game_id"], unique=False)
    op.create_index(op.f("ix_game_versions_id"), "game_versions", ["id"], unique=False)

    op.create_table(
        "game_sessions",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("game_id", sa.UUID(), nullable=False),
        sa.Column("game_version_id", sa.UUID(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("initial_difficulty", sa.Integer(), nullable=False),
        sa.Column("current_difficulty", sa.Integer(), nullable=False),
        sa.Column("final_difficulty", sa.Integer(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("paused_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("abandoned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("duration_ms", sa.BigInteger(), nullable=True),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("initial_difficulty >= 1 AND initial_difficulty <= 8", name="ck_session_init_diff_range"),
        sa.CheckConstraint("current_difficulty >= 1 AND current_difficulty <= 8", name="ck_session_curr_diff_range"),
        sa.ForeignKeyConstraint(["game_id"], ["games.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["game_version_id"], ["game_versions.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_game_sessions_game_id"), "game_sessions", ["game_id"], unique=False)
    op.create_index(op.f("ix_game_sessions_id"), "game_sessions", ["id"], unique=False)
    op.create_index(op.f("ix_game_sessions_idempotency_key"), "game_sessions", ["idempotency_key"], unique=False)
    op.create_index(op.f("ix_game_sessions_status"), "game_sessions", ["status"], unique=False)
    op.create_index(op.f("ix_game_sessions_user_id"), "game_sessions", ["user_id"], unique=False)

    op.create_table(
        "game_trials",
        sa.Column("session_id", sa.UUID(), nullable=False),
        sa.Column("trial_number", sa.Integer(), nullable=False),
        sa.Column("difficulty", sa.Integer(), nullable=False),
        sa.Column("stimulus", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("expected_answer", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("stimulus_seed", sa.String(length=128), nullable=True),
        sa.Column("presented_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("response", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("is_correct", sa.Boolean(), nullable=True),
        sa.Column("response_time_ms", sa.Integer(), nullable=True),
        sa.Column("errors", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["session_id"], ["game_sessions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("session_id", "trial_number", name="uq_session_trial_number"),
    )
    op.create_index(op.f("ix_game_trials_id"), "game_trials", ["id"], unique=False)
    op.create_index(op.f("ix_game_trials_session_id"), "game_trials", ["session_id"], unique=False)

    op.create_table(
        "game_results",
        sa.Column("session_id", sa.UUID(), nullable=False),
        sa.Column("total_trials", sa.Integer(), nullable=False),
        sa.Column("correct_trials", sa.Integer(), nullable=False),
        sa.Column("accuracy", sa.Float(), nullable=False),
        sa.Column("mean_response_time_ms", sa.Float(), nullable=True),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["session_id"], ["game_sessions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("session_id"),
    )
    op.create_index(op.f("ix_game_results_id"), "game_results", ["id"], unique=False)

    op.create_table(
        "player_models",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("domain", sa.String(length=32), nullable=False),
        sa.Column("current_level", sa.Integer(), nullable=False),
        sa.Column("recent_accuracy", sa.Float(), nullable=True),
        sa.Column("recent_response_time_ms", sa.Float(), nullable=True),
        sa.Column("confidence", sa.Float(), nullable=False),
        sa.Column("session_count", sa.Integer(), nullable=False),
        sa.Column("algorithm_version", sa.String(length=32), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "domain", name="uq_player_model_user_domain"),
    )
    op.create_index(op.f("ix_player_models_id"), "player_models", ["id"], unique=False)
    op.create_index(op.f("ix_player_models_user_id"), "player_models", ["user_id"], unique=False)

    op.create_table(
        "player_model_history",
        sa.Column("player_model_id", sa.UUID(), nullable=False),
        sa.Column("previous_level", sa.Integer(), nullable=False),
        sa.Column("new_level", sa.Integer(), nullable=False),
        sa.Column("previous_accuracy", sa.Float(), nullable=True),
        sa.Column("new_accuracy", sa.Float(), nullable=True),
        sa.Column("previous_response_time_ms", sa.Float(), nullable=True),
        sa.Column("new_response_time_ms", sa.Float(), nullable=True),
        sa.Column("algorithm_version", sa.String(length=32), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["player_model_id"], ["player_models.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_player_model_history_id"), "player_model_history", ["id"], unique=False)
    op.create_index(op.f("ix_player_model_history_player_model_id"), "player_model_history", ["player_model_id"], unique=False)

    op.create_table(
        "adaptive_decisions",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("session_id", sa.UUID(), nullable=True),
        sa.Column("game_id", sa.UUID(), nullable=False),
        sa.Column("domain", sa.String(length=32), nullable=False),
        sa.Column("decision", sa.String(length=32), nullable=False),
        sa.Column("previous_difficulty", sa.Integer(), nullable=False),
        sa.Column("new_difficulty", sa.Integer(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("algorithm_version", sa.String(length=32), nullable=False),
        sa.Column("input_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["game_id"], ["games.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["session_id"], ["game_sessions.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_adaptive_decisions_id"), "adaptive_decisions", ["id"], unique=False)
    op.create_index(op.f("ix_adaptive_decisions_session_id"), "adaptive_decisions", ["session_id"], unique=False)
    op.create_index(op.f("ix_adaptive_decisions_user_id"), "adaptive_decisions", ["user_id"], unique=False)

    op.create_table(
        "telemetry_events",
        sa.Column("event_id", sa.UUID(), nullable=False),
        sa.Column("event_type", sa.String(length=128), nullable=False),
        sa.Column("event_version", sa.Integer(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=True),
        sa.Column("session_id", sa.UUID(), nullable=True),
        sa.Column("game_id", sa.UUID(), nullable=True),
        sa.Column("game_version", sa.String(length=32), nullable=True),
        sa.Column("client_platform", sa.String(length=32), nullable=True),
        sa.Column("client_app_version", sa.String(length=32), nullable=True),
        sa.Column("data", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("event_id"),
    )
    op.create_index(op.f("ix_telemetry_events_event_type"), "telemetry_events", ["event_type"], unique=False)
    op.create_index(op.f("ix_telemetry_events_game_id"), "telemetry_events", ["game_id"], unique=False)
    op.create_index(op.f("ix_telemetry_events_occurred_at"), "telemetry_events", ["occurred_at"], unique=False)
    op.create_index(op.f("ix_telemetry_events_session_id"), "telemetry_events", ["session_id"], unique=False)
    op.create_index(op.f("ix_telemetry_events_user_id"), "telemetry_events", ["user_id"], unique=False)

    # Seed the 3 initial MVP cognitive games + active v1.0.0 versions
    games_table = sa.table(
        "games",
        sa.column("id", sa.UUID()),
        sa.column("code", sa.String()),
        sa.column("name", sa.String()),
        sa.column("domain", sa.String()),
        sa.column("description", sa.Text()),
        sa.column("status", sa.String()),
    )
    versions_table = sa.table(
        "game_versions",
        sa.column("id", sa.UUID()),
        sa.column("game_id", sa.UUID()),
        sa.column("version", sa.String()),
        sa.column("configuration", postgresql.JSONB()),
        sa.column("is_active", sa.Boolean()),
    )

    g1 = uuid.UUID("11111111-1111-4111-8111-111111111101")
    g2 = uuid.UUID("11111111-1111-4111-8111-111111111102")
    g3 = uuid.UUID("11111111-1111-4111-8111-111111111103")

    op.bulk_insert(
        games_table,
        [
            {
                "id": g1,
                "code": "memory_sequence",
                "name": "Memory Sequence",
                "domain": "MEMORY",
                "description": "Recall and tap the sequence of familiar items in the exact order shown.",
                "status": "ACTIVE",
            },
            {
                "id": g2,
                "code": "attention_target",
                "name": "Attention Target",
                "domain": "ATTENTION",
                "description": "Scan the calm visual grid and select every matching target symbol.",
                "status": "ACTIVE",
            },
            {
                "id": g3,
                "code": "rule_switching",
                "name": "Rule Switching",
                "domain": "EXECUTIVE_FUNCTION",
                "description": "Match the prompt card by Color or Shape according to the active rule.",
                "status": "ACTIVE",
            },
        ],
    )
    op.bulk_insert(
        versions_table,
        [
            {
                "id": uuid.UUID("22222222-2222-4222-8222-222222222201"),
                "game_id": g1,
                "version": "1.0.0",
                "configuration": {"trials_per_session": 6, "min_level": 1, "max_level": 8},
                "is_active": True,
            },
            {
                "id": uuid.UUID("22222222-2222-4222-8222-222222222202"),
                "game_id": g2,
                "version": "1.0.0",
                "configuration": {"trials_per_session": 6, "min_level": 1, "max_level": 8},
                "is_active": True,
            },
            {
                "id": uuid.UUID("22222222-2222-4222-8222-222222222203"),
                "game_id": g3,
                "version": "1.0.0",
                "configuration": {"trials_per_session": 6, "min_level": 1, "max_level": 8},
                "is_active": True,
            },
        ],
    )


def downgrade() -> None:
    """Drop games, adaptive, and telemetry tables."""
    op.drop_index(op.f("ix_telemetry_events_user_id"), table_name="telemetry_events")
    op.drop_index(op.f("ix_telemetry_events_session_id"), table_name="telemetry_events")
    op.drop_index(op.f("ix_telemetry_events_occurred_at"), table_name="telemetry_events")
    op.drop_index(op.f("ix_telemetry_events_game_id"), table_name="telemetry_events")
    op.drop_index(op.f("ix_telemetry_events_event_type"), table_name="telemetry_events")
    op.drop_table("telemetry_events")

    op.drop_index(op.f("ix_adaptive_decisions_user_id"), table_name="adaptive_decisions")
    op.drop_index(op.f("ix_adaptive_decisions_session_id"), table_name="adaptive_decisions")
    op.drop_index(op.f("ix_adaptive_decisions_id"), table_name="adaptive_decisions")
    op.drop_table("adaptive_decisions")

    op.drop_index(op.f("ix_player_model_history_player_model_id"), table_name="player_model_history")
    op.drop_index(op.f("ix_player_model_history_id"), table_name="player_model_history")
    op.drop_table("player_model_history")

    op.drop_index(op.f("ix_player_models_user_id"), table_name="player_models")
    op.drop_index(op.f("ix_player_models_id"), table_name="player_models")
    op.drop_table("player_models")

    op.drop_index(op.f("ix_game_results_id"), table_name="game_results")
    op.drop_table("game_results")

    op.drop_index(op.f("ix_game_trials_session_id"), table_name="game_trials")
    op.drop_index(op.f("ix_game_trials_id"), table_name="game_trials")
    op.drop_table("game_trials")

    op.drop_index(op.f("ix_game_sessions_user_id"), table_name="game_sessions")
    op.drop_index(op.f("ix_game_sessions_status"), table_name="game_sessions")
    op.drop_index(op.f("ix_game_sessions_idempotency_key"), table_name="game_sessions")
    op.drop_index(op.f("ix_game_sessions_id"), table_name="game_sessions")
    op.drop_index(op.f("ix_game_sessions_game_id"), table_name="game_sessions")
    op.drop_table("game_sessions")

    op.drop_index(op.f("ix_game_versions_id"), table_name="game_versions")
    op.drop_index(op.f("ix_game_versions_game_id"), table_name="game_versions")
    op.drop_table("game_versions")

    op.drop_index(op.f("ix_games_id"), table_name="games")
    op.drop_index(op.f("ix_games_domain"), table_name="games")
    op.drop_index(op.f("ix_games_code"), table_name="games")
    op.drop_table("games")
