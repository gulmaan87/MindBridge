"""SQLAlchemy Models for Cognitive Games, Sessions, Trials, Adaptive Engine, and Telemetry.

Adheres to:
- PostgreSQL Schema & Alembic Migrations §16-24, §35
- Game Engine Specification §3-4
- ADR-010 (Rule-Based Adaptive Engine), ADR-012 (Server Authority), ADR-013/014 (Telemetry)
"""

from __future__ import annotations

import uuid
from datetime import datetime
from enum import Enum

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class CognitiveDomain(str, Enum):
    MEMORY = "MEMORY"
    ATTENTION = "ATTENTION"
    EXECUTIVE_FUNCTION = "EXECUTIVE_FUNCTION"


class SessionStatus(str, Enum):
    CREATED = "CREATED"
    ACTIVE = "ACTIVE"
    PAUSED = "PAUSED"
    COMPLETED = "COMPLETED"
    ABANDONED = "ABANDONED"


class TrialStatus(str, Enum):
    CREATED = "CREATED"
    PRESENTED = "PRESENTED"
    RECORDED = "RECORDED"
    INVALID = "INVALID"


class Game(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Registered cognitive game definition."""

    __tablename__ = "games"

    code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    domain: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="ACTIVE", nullable=False)

    versions: Mapped[list[GameVersion]] = relationship(
        "GameVersion",
        back_populates="game",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class GameVersion(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Immutable versioned configuration for a cognitive game."""

    __tablename__ = "game_versions"

    game_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("games.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    version: Mapped[str] = mapped_column(String(32), nullable=False)
    configuration: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    game: Mapped[Game] = relationship("Game", back_populates="versions")

    __table_args__ = (
        UniqueConstraint("game_id", "version", name="uq_game_version"),
    )


class GameSession(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Server-authoritative cognitive game session lifecycle."""

    __tablename__ = "game_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    game_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("games.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    game_version_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("game_versions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(32),
        default=SessionStatus.CREATED.value,
        nullable=False,
        index=True,
    )
    initial_difficulty: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    current_difficulty: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    final_difficulty: Mapped[int | None] = mapped_column(Integer, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paused_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    abandoned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)

    __table_args__ = (
        CheckConstraint(
            "initial_difficulty >= 1 AND initial_difficulty <= 8",
            name="ck_session_init_diff_range",
        ),
        CheckConstraint(
            "current_difficulty >= 1 AND current_difficulty <= 8",
            name="ck_session_curr_diff_range",
        ),
    )


class GameTrial(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Individual trial inside a game session (ADR-014 raw measurements)."""

    __tablename__ = "game_trials"

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("game_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    trial_number: Mapped[int] = mapped_column(Integer, nullable=False)
    difficulty: Mapped[int] = mapped_column(Integer, nullable=False)
    stimulus: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    expected_answer: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    stimulus_seed: Mapped[str | None] = mapped_column(String(128), nullable=True)
    presented_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    response: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    is_correct: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    response_time_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    errors: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32),
        default=TrialStatus.PRESENTED.value,
        nullable=False,
    )

    __table_args__ = (
        UniqueConstraint("session_id", "trial_number", name="uq_session_trial_number"),
    )


class GameResult(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Authoritative aggregated outcome computed upon session completion."""

    __tablename__ = "game_results"

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("game_sessions.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    total_trials: Mapped[int] = mapped_column(Integer, nullable=False)
    correct_trials: Mapped[int] = mapped_column(Integer, nullable=False)
    accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    mean_response_time_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    score: Mapped[float] = mapped_column(Float, nullable=False)


class PlayerModel(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Longitudinal per-domain player performance model (non-clinical)."""

    __tablename__ = "player_models"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    domain: Mapped[str] = mapped_column(String(32), nullable=False)
    current_level: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    recent_accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    recent_response_time_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    confidence: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    session_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    algorithm_version: Mapped[str] = mapped_column(String(32), default="rules-v1", nullable=False)

    __table_args__ = (
        UniqueConstraint("user_id", "domain", name="uq_player_model_user_domain"),
    )


class PlayerModelHistory(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Immutable history of player model updates."""

    __tablename__ = "player_model_history"

    player_model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("player_models.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    previous_level: Mapped[int] = mapped_column(Integer, nullable=False)
    new_level: Mapped[int] = mapped_column(Integer, nullable=False)
    previous_accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    new_accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    previous_response_time_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    new_response_time_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    algorithm_version: Mapped[str] = mapped_column(String(32), default="rules-v1", nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)


class AdaptiveDecision(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Traceable rule-based difficulty adaptation decision log (ADR-010)."""

    __tablename__ = "adaptive_decisions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    session_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("game_sessions.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    game_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("games.id", ondelete="CASCADE"),
        nullable=False,
    )
    domain: Mapped[str] = mapped_column(String(32), nullable=False)
    decision: Mapped[str] = mapped_column(String(32), nullable=False)
    previous_difficulty: Mapped[int] = mapped_column(Integer, nullable=False)
    new_difficulty: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    algorithm_version: Mapped[str] = mapped_column(String(32), default="rules-v1", nullable=False)
    input_snapshot: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)


class TelemetryEvent(Base):
    """Canonical idempotent research & product telemetry event (ADR-013)."""

    __tablename__ = "telemetry_events"

    event_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    event_type: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    event_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True, index=True)
    session_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True, index=True)
    game_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True, index=True)
    game_version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    client_platform: Mapped[str | None] = mapped_column(String(32), nullable=True)
    client_app_version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    data: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
