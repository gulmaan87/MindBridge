"""Caregiver Dashboard & Safety Event Feed Endpoints (API Contract v2 §60)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db_session
from app.domains.adaptation.service import UserAdaptationService
from app.domains.dashboard.service import DashboardService
from app.models.user import User
from app.schemas.adaptation import BehaviorSignalRead, UserAdaptationSummaryResponse
from app.schemas.dashboard import (
    DashboardOverviewResponse,
    SafetyEventFeedResponse,
    SafetyEventRead,
)

router = APIRouter(prefix="/dashboard", tags=["Dashboard & Safety"])


def get_dashboard_service() -> DashboardService:
    return DashboardService()


@router.get("/overview", response_model=DashboardOverviewResponse)
async def dashboard_overview(
    subject_user_id: uuid.UUID | None = Query(default=None),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: DashboardService = Depends(get_dashboard_service),
) -> DashboardOverviewResponse:
    target_id = subject_user_id or current_user.id
    data = await service.get_overview(
        db, actor=current_user, subject_user_id=target_id
    )
    return DashboardOverviewResponse(**data)


@router.get("/safety-events", response_model=SafetyEventFeedResponse)
async def dashboard_safety_events(
    subject_user_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=30, ge=1, le=100),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: DashboardService = Depends(get_dashboard_service),
) -> SafetyEventFeedResponse:
    target_id = subject_user_id or current_user.id
    events = await service.get_safety_events(
        db, actor=current_user, subject_user_id=target_id, limit=limit
    )
    items = [
        SafetyEventRead(
            id=ev.id,
            event_type=ev.event_type,
            risk_category=ev.risk_category,
            severity=ev.severity,
            decision=ev.decision,
            policy_version=ev.policy_version,
            reason=(ev.metadata_payload or {}).get("reason"),
            safety_status=(ev.metadata_payload or {}).get("safety_status"),
            created_at=ev.created_at,
        )
        for ev in events
    ]
    return SafetyEventFeedResponse(items=items, total=len(items))


@router.get("/adaptation", response_model=UserAdaptationSummaryResponse)
async def dashboard_adaptation_summary(
    subject_user_id: uuid.UUID | None = Query(default=None),
    signal_limit: int = Query(default=15, ge=1, le=50),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
) -> UserAdaptationSummaryResponse:
    """Return strictly user-isolated emotional/behavioral adaptation profile & recent signals."""
    target_id = subject_user_id or current_user.id
    profile, signals = await UserAdaptationService.get_summary(
        db, actor=current_user, subject_user_id=target_id, signal_limit=signal_limit
    )
    return UserAdaptationSummaryResponse(
        user_id=profile.user_id,
        preferred_tone=profile.preferred_tone,
        preferred_speech_rate=profile.preferred_speech_rate,
        dominant_mood=profile.dominant_mood,
        comfort_categories={k: int(v) for k, v in (profile.comfort_categories or {}).items()},
        sensitive_categories={k: int(v) for k, v in (profile.sensitive_categories or {}).items()},
        peak_engagement_hours={k: int(v) for k, v in (profile.peak_engagement_hours or {}).items()},
        repeated_query_count=profile.repeated_query_count,
        evening_confusion_count=profile.evening_confusion_count,
        total_interactions=profile.total_interactions,
        positive_feedback_count=profile.positive_feedback_count,
        negative_feedback_count=profile.negative_feedback_count,
        profile_summary=profile.profile_summary,
        recent_signals=[BehaviorSignalRead.model_validate(s) for s in signals],
    )
