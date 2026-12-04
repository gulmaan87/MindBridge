"""Pydantic schemas for Per-User Behavioral, Emotional, and Memory-Response Adaptation."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class MessageFeedbackRequest(BaseModel):
    """Elder/caregiver response feedback after an assistant reply."""

    helpful: bool
    note: str | None = Field(default=None, max_length=200)


class MessageFeedbackResponse(BaseModel):
    """Updated user adaptation state after recording response feedback."""

    message_id: uuid.UUID
    helpful: bool
    preferred_tone: str
    preferred_speech_rate: float
    dominant_mood: str


class BehaviorSignalRead(BaseModel):
    """Non-PII per-user emotional/repetition signal for caregiver trend insights."""

    id: uuid.UUID
    signal_source: str
    detected_emotion: str
    feedback_score: int | None = None
    memory_category: str | None = None
    is_repeated_query: bool
    hour_of_day: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UserAdaptationSummaryResponse(BaseModel):
    """Tenant-isolated behavioral & emotional adaptation summary."""

    user_id: uuid.UUID
    preferred_tone: str
    preferred_speech_rate: float
    dominant_mood: str
    comfort_categories: dict[str, int]
    sensitive_categories: dict[str, int]
    peak_engagement_hours: dict[str, int]
    repeated_query_count: int
    evening_confusion_count: int
    total_interactions: int
    positive_feedback_count: int
    negative_feedback_count: int
    profile_summary: str
    recent_signals: list[BehaviorSignalRead] = Field(default_factory=list)
    notice: str = (
        "Non-clinical behavioral and communication-preference signals only; not medical diagnosis."
    )
