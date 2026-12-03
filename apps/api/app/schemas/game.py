"""Pydantic Schemas for Cognitive Games, Sessions, Trials, Adaptive Engine, and Telemetry."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class GameRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    domain: str
    description: str
    status: str
    version: str


class SessionCreateRequest(BaseModel):
    game_id: uuid.UUID
    requested_duration_minutes: int | None = Field(default=None, ge=1, le=60)


class SessionRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    game_id: uuid.UUID
    game_code: str
    game_name: str
    domain: str
    game_version: str
    status: str
    difficulty: int
    initial_difficulty: int
    final_difficulty: int | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime


class SessionCompleteResponse(BaseModel):
    id: uuid.UUID
    status: str
    total_trials: int
    correct_trials: int
    score: float
    accuracy: float
    mean_response_time_ms: float | None = None
    difficulty_start: int
    difficulty_end: int


class SessionHistoryItem(BaseModel):
    id: uuid.UUID
    game_id: uuid.UUID
    game_code: str
    game_name: str
    domain: str
    status: str
    initial_difficulty: int
    final_difficulty: int | None
    score: float | None = None
    accuracy: float | None = None
    total_trials: int = 0
    created_at: datetime
    completed_at: datetime | None = None


class TrialCreateResponse(BaseModel):
    trial_id: uuid.UUID
    trial_number: int
    difficulty: int
    stimulus: dict[str, Any]


class TrialSubmitRequest(BaseModel):
    response: dict[str, Any]
    client_response_time_ms: int = Field(..., ge=0, le=300000)


class AdaptationSummary(BaseModel):
    decision: str
    previous_difficulty: int
    new_difficulty: int
    reason: str
    algorithm_version: str


class TrialSubmitResponse(BaseModel):
    trial_id: uuid.UUID
    correct: bool
    response_time_ms: int
    errors: int
    next_action: str
    current_difficulty: int
    adaptation: AdaptationSummary | None = None


class PlayerModelResponse(BaseModel):
    model_version: str
    domains: dict[str, float]
    levels: dict[str, int]
    session_count: int
    engagement_score: float
    updated_at: datetime


class TelemetryIngestRequest(BaseModel):
    event_id: uuid.UUID
    event_type: str = Field(..., min_length=3, max_length=128)
    event_version: int = Field(default=1, ge=1)
    occurred_at: datetime
    session_id: uuid.UUID | None = None
    game_id: uuid.UUID | None = None
    game_version: str | None = Field(default=None, max_length=32)
    client_platform: str | None = Field(default="web", max_length=32)
    client_app_version: str | None = Field(default="0.1.0", max_length=32)
    data: dict[str, Any] = Field(default_factory=dict)


class TelemetryIngestResponse(BaseModel):
    event_id: uuid.UUID
    accepted: bool
    deduplicated: bool
