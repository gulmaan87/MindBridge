"""SQLAlchemy Models for Per-User Behavioral, Emotional & Memory-Response Adaptation."""

from __future__ import annotations

import uuid
from enum import Enum

from sqlalchemy import Boolean, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class DetectedEmotion(str, Enum):
    CALM = "CALM"
    POSITIVE = "POSITIVE"
    NOSTALGIC = "NOSTALGIC"
    CONFUSED = "CONFUSED"
    ANXIOUS = "ANXIOUS"
    FRUSTRATED = "FRUSTRATED"


class CommunicationTone(str, Enum):
    WARM_CONCISE = "WARM_CONCISE"
    CALM_DETAILED = "CALM_DETAILED"
    GENTLE_SHORT = "GENTLE_SHORT"


class UserAdaptationProfile(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Strict tenant-isolated personalization profile per elder/subject user_id."""

    __tablename__ = "user_adaptation_profiles"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    preferred_tone: Mapped[str] = mapped_column(
        String(32), default=CommunicationTone.WARM_CONCISE.value, nullable=False
    )
    preferred_speech_rate: Mapped[float] = mapped_column(Float, default=0.92, nullable=False)
    dominant_mood: Mapped[str] = mapped_column(
        String(32), default=DetectedEmotion.CALM.value, nullable=False
    )
    comfort_categories: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    sensitive_categories: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    peak_engagement_hours: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    repeated_query_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    evening_confusion_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_interactions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    positive_feedback_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    negative_feedback_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    profile_summary: Mapped[str] = mapped_column(
        Text,
        default="Tone: warm and concise. No confusion triggers recorded yet.",
        nullable=False,
    )


class UserBehaviorSignal(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Append-only non-PII emotional, repetition, and memory-response telemetry per user."""

    __tablename__ = "user_behavior_signals"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    ai_session_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("ai_sessions.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    ai_message_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("ai_messages.id", ondelete="SET NULL"),
        nullable=True,
    )
    cited_memory_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("memories.id", ondelete="SET NULL"),
        nullable=True,
    )
    signal_source: Mapped[str] = mapped_column(String(32), nullable=False)
    detected_emotion: Mapped[str] = mapped_column(
        String(32), default=DetectedEmotion.CALM.value, nullable=False
    )
    feedback_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    memory_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_repeated_query: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    hour_of_day: Mapped[int] = mapped_column(Integer, default=12, nullable=False)
    details: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
