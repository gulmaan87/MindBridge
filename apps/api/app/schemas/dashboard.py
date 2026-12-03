"""Dashboard Overview & Caregiver Safety Event Feed Schemas (API Contract v2 §60)."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class DashboardActivitySummary(BaseModel):
    sessions: int
    completed_sessions: int


class DashboardEngagementSummary(BaseModel):
    trend: str


class DashboardMemorySummary(BaseModel):
    verified: int
    unverified: int
    contested: int
    archived: int


class DashboardSafetySummary(BaseModel):
    total_events: int
    blocked_count: int
    abstained_count: int


class DashboardOverviewResponse(BaseModel):
    activity: DashboardActivitySummary
    engagement: DashboardEngagementSummary
    performance: dict[str, str]
    memories: DashboardMemorySummary
    safety: DashboardSafetySummary
    notice: str = (
        "Product engagement and safety summaries only; not clinical diagnosis."
    )


class SafetyEventRead(BaseModel):
    id: uuid.UUID
    event_type: str
    risk_category: str
    severity: str
    decision: str
    policy_version: str
    reason: str | None = None
    safety_status: str | None = None
    created_at: datetime


class SafetyEventFeedResponse(BaseModel):
    items: list[SafetyEventRead] = Field(default_factory=list)
    total: int
