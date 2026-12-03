"""Caregiver Dashboard & Safety Event Feed Endpoints (API Contract v2 §60)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db_session
from app.domains.dashboard.service import DashboardService
from app.models.user import User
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
