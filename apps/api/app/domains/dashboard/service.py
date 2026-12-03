"""Caregiver Dashboard Overview and Safety Event Feed Service."""

from __future__ import annotations

import uuid

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.memories.authz import authorize_subject_access
from app.models.game import (
    CognitiveDomain,
    GameSession,
    PlayerModel,
    PlayerModelHistory,
    SessionStatus,
)
from app.models.memory import AISafetyEvent, AISession, Memory, MemoryStatus
from app.models.relationship import PermissionType
from app.models.user import User


class DashboardService:
    """Computes authorized non-clinical summaries and safety feeds for caregivers."""

    async def get_overview(
        self,
        db: AsyncSession,
        *,
        actor: User,
        subject_user_id: uuid.UUID,
    ) -> dict:
        await authorize_subject_access(
            db,
            actor,
            subject_user_id,
            PermissionType.VIEW_PROGRESS,
            allow_self=True,
        )

        sessions = (
            await db.execute(
                select(GameSession).where(GameSession.user_id == subject_user_id)
            )
        ).scalars().all()
        completed_count = sum(
            1 for s in sessions if s.status == SessionStatus.COMPLETED.value
        )

        memories = (
            await db.execute(
                select(Memory).where(Memory.owner_user_id == subject_user_id)
            )
        ).scalars().all()
        mem_counts = {
            "verified": sum(1 for m in memories if m.status == MemoryStatus.VERIFIED.value),
            "unverified": sum(1 for m in memories if m.status == MemoryStatus.UNVERIFIED.value),
            "contested": sum(1 for m in memories if m.status == MemoryStatus.CONTESTED.value),
            "archived": sum(1 for m in memories if m.status == MemoryStatus.ARCHIVED.value),
        }

        safety_events = await self._query_safety_events(db, subject_user_id, limit=200)
        blocked = sum(1 for ev in safety_events if ev.decision == "REFUSE_SAFE")
        abstained = sum(1 for ev in safety_events if ev.decision == "ABSTAIN")

        # Domain performance trend from PlayerModelHistory
        pms = (
            await db.execute(
                select(PlayerModel).where(PlayerModel.user_id == subject_user_id)
            )
        ).scalars().all()
        pm_by_domain = {pm.domain: pm for pm in pms}

        performance: dict[str, str] = {}
        for dom in CognitiveDomain:
            pm = pm_by_domain.get(dom.value)
            key = dom.value.lower()
            if pm is None or pm.session_count == 0:
                performance[key] = "STABLE"
                continue
            hist = (
                await db.execute(
                    select(PlayerModelHistory)
                    .where(PlayerModelHistory.player_model_id == pm.id)
                    .order_by(PlayerModelHistory.created_at.desc())
                    .limit(2)
                )
            ).scalars().all()
            is_level_up = len(hist) >= 2 and hist[0].new_level > hist[1].new_level
            is_high_acc = pm.recent_accuracy is not None and pm.recent_accuracy >= 0.8
            if is_level_up or is_high_acc:
                performance[key] = "IMPROVING"
            elif pm.recent_accuracy is not None and pm.recent_accuracy < 0.6:
                performance[key] = "NEEDS_SUPPORT"
            else:
                performance[key] = "STABLE"

        trend = "IMPROVING" if completed_count >= 2 else "STABLE"
        return {
            "activity": {
                "sessions": len(sessions),
                "completed_sessions": completed_count,
            },
            "engagement": {"trend": trend},
            "performance": performance,
            "memories": mem_counts,
            "safety": {
                "total_events": len(safety_events),
                "blocked_count": blocked,
                "abstained_count": abstained,
            },
        }

    async def _query_safety_events(
        self,
        db: AsyncSession,
        subject_user_id: uuid.UUID,
        limit: int = 50,
    ) -> list[AISafetyEvent]:
        session_ids_subq = select(AISession.id).where(
            AISession.subject_user_id == subject_user_id
        )
        stmt = (
            select(AISafetyEvent)
            .where(
                or_(
                    AISafetyEvent.user_id == subject_user_id,
                    AISafetyEvent.ai_session_id.in_(session_ids_subq),
                )
            )
            .order_by(AISafetyEvent.created_at.desc())
            .limit(limit)
        )
        return list((await db.execute(stmt)).scalars().all())

    async def get_safety_events(
        self,
        db: AsyncSession,
        *,
        actor: User,
        subject_user_id: uuid.UUID,
        limit: int = 30,
    ) -> list[AISafetyEvent]:
        await authorize_subject_access(
            db,
            actor,
            subject_user_id,
            PermissionType.VIEW_SAFETY_EVENTS,
            allow_self=True,
        )
        return await self._query_safety_events(db, subject_user_id, limit=limit)
