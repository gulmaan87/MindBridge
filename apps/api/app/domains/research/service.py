"""Research De-identification & Privacy-Preserving Export Service (ADR-016).

Enforces strict RBAC (`RESEARCHER` or `ADMIN`), dynamic `RESEARCH_PARTICIPATION`
consent filtering, deterministic HMAC-SHA256 pseudonymization of identifiers,
and removal of all PII and free-text memory/chat content.
"""

from __future__ import annotations

import csv
import hashlib
import hmac
import io
import uuid
from datetime import datetime
from typing import Any, ClassVar

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.consent import Consent, ConsentType
from app.models.game import AdaptiveDecision, Game, GameResult, GameSession, GameTrial
from app.models.memory import AISafetyEvent, AISession
from app.models.user import ProfileType, User

DATASET_SPECS: dict[str, tuple[str, list[str]]] = {
    "trials": (
        "De-identified trial-level cognitive reaction times, difficulty, and accuracy metrics.",
        [
            "participant_id",
            "session_id",
            "game_code",
            "domain",
            "trial_number",
            "difficulty",
            "status",
            "is_correct",
            "response_time_ms",
            "errors",
            "presented_at",
            "submitted_at",
        ],
    ),
    "sessions": (
        "De-identified game session summaries and outcome scores for consented participants.",
        [
            "participant_id",
            "session_id",
            "game_code",
            "domain",
            "status",
            "initial_difficulty",
            "current_difficulty",
            "final_difficulty",
            "duration_ms",
            "total_trials",
            "correct_trials",
            "accuracy",
            "mean_response_time_ms",
            "score",
            "started_at",
            "completed_at",
        ],
    ),
    "adaptive_decisions": (
        "De-identified rule-based adaptive difficulty transition decisions.",
        [
            "participant_id",
            "session_id",
            "game_code",
            "domain",
            "decision",
            "previous_difficulty",
            "new_difficulty",
            "reason",
            "algorithm_version",
            "created_at",
        ],
    ),
    "ai_safety": (
        "De-identified AI safety guardrail outcomes without raw prompt or memory content.",
        [
            "participant_id",
            "ai_session_id",
            "event_type",
            "risk_category",
            "severity",
            "decision",
            "policy_version",
            "created_at",
        ],
    ),
}


def _iso_or_none(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt is not None else None


class ResearchExportService:
    """Builds pseudonymized research datasets filtered to active research consent."""

    ALLOWED_ROLES: ClassVar[frozenset[str]] = frozenset(
        {ProfileType.RESEARCHER.value, ProfileType.ADMIN.value}
    )

    @classmethod
    def require_researcher_role(cls, actor: User) -> None:
        """Verify that actor holds RESEARCHER or ADMIN RBAC role."""
        role_names = {r.name for r in (actor.roles or [])}
        if not role_names.intersection(cls.ALLOWED_ROLES):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "RESEARCH_ROLE_REQUIRED",
                    "message": "Research exports require RESEARCHER or ADMIN role.",
                },
            )

    @staticmethod
    def pseudonymize_id(raw_id: uuid.UUID | None, *, prefix: str) -> str | None:
        """Generate a deterministic HMAC-SHA256 pseudonym without exposing raw UUIDs."""
        if raw_id is None:
            return None
        salt = get_settings().research_anonymization_salt.encode()
        digest = hmac.new(salt, f"{prefix}:{raw_id}".encode(), hashlib.sha256).hexdigest()
        return f"MB-{prefix.upper()}-{digest[:12]}"

    @classmethod
    async def get_consented_user_ids(cls, db: AsyncSession) -> list[uuid.UUID]:
        """Return all user IDs with an active, non-revoked RESEARCH_PARTICIPATION consent."""
        stmt = select(Consent.user_id).where(
            Consent.consent_type == ConsentType.RESEARCH_PARTICIPATION.value,
            Consent.granted.is_(True),
            Consent.revoked_at.is_(None),
        )
        rows = (await db.execute(stmt)).scalars().all()
        return list(dict.fromkeys(rows))

    @classmethod
    async def list_datasets(cls, db: AsyncSession, *, actor: User) -> dict[str, Any]:
        """Return dataset descriptors with live counts restricted to consented participants."""
        cls.require_researcher_role(actor)
        consented_ids = await cls.get_consented_user_ids(db)

        if not consented_ids:
            counts = {k: 0 for k in DATASET_SPECS}
        else:
            trial_count = (
                await db.execute(
                    select(func.count(GameTrial.id))
                    .select_from(GameTrial)
                    .join(GameSession, GameSession.id == GameTrial.session_id)
                    .where(GameSession.user_id.in_(consented_ids))
                )
            ).scalar_one()
            session_count = (
                await db.execute(
                    select(func.count(GameSession.id)).where(
                        GameSession.user_id.in_(consented_ids)
                    )
                )
            ).scalar_one()
            decision_count = (
                await db.execute(
                    select(func.count(AdaptiveDecision.id)).where(
                        AdaptiveDecision.user_id.in_(consented_ids)
                    )
                )
            ).scalar_one()
            safety_count = (
                await db.execute(
                    select(func.count(AISafetyEvent.id))
                    .select_from(AISafetyEvent)
                    .outerjoin(AISession, AISession.id == AISafetyEvent.ai_session_id)
                    .where(
                        (
                            AISession.subject_user_id.in_(consented_ids)
                        )
                        | (
                            AISafetyEvent.ai_session_id.is_(None)
                            & AISafetyEvent.user_id.in_(consented_ids)
                        )
                    )
                )
            ).scalar_one()
            counts = {
                "trials": int(trial_count),
                "sessions": int(session_count),
                "adaptive_decisions": int(decision_count),
                "ai_safety": int(safety_count),
            }

        descriptors = [
            {
                "dataset": name,
                "description": desc,
                "columns": cols,
                "record_count": counts[name],
            }
            for name, (desc, cols) in DATASET_SPECS.items()
        ]
        return {
            "consented_participant_count": len(consented_ids),
            "anonymization_scheme": "HMAC-SHA256-v1",
            "datasets": descriptors,
        }

    @classmethod
    async def export_dataset(
        cls,
        db: AsyncSession,
        *,
        actor: User,
        dataset: str,
        limit: int = 500,
    ) -> dict[str, Any]:
        """Extract de-identified rows for the requested dataset."""
        cls.require_researcher_role(actor)
        if dataset not in DATASET_SPECS:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={
                    "code": "UNKNOWN_DATASET",
                    "message": f"Unknown dataset '{dataset}'.",
                },
            )

        _, columns = DATASET_SPECS[dataset]
        consented_ids = await cls.get_consented_user_ids(db)
        if not consented_ids:
            return {
                "dataset": dataset,
                "consented_participant_count": 0,
                "record_count": 0,
                "anonymization_scheme": "HMAC-SHA256-v1",
                "columns": columns,
                "rows": [],
            }

        if dataset == "trials":
            rows = await cls._export_trials(db, consented_ids, limit)
        elif dataset == "sessions":
            rows = await cls._export_sessions(db, consented_ids, limit)
        elif dataset == "adaptive_decisions":
            rows = await cls._export_adaptive_decisions(db, consented_ids, limit)
        else:
            rows = await cls._export_ai_safety(db, consented_ids, limit)

        return {
            "dataset": dataset,
            "consented_participant_count": len(consented_ids),
            "record_count": len(rows),
            "anonymization_scheme": "HMAC-SHA256-v1",
            "columns": columns,
            "rows": rows,
        }

    @classmethod
    async def _export_trials(
        cls, db: AsyncSession, consented_ids: list[uuid.UUID], limit: int
    ) -> list[dict[str, Any]]:
        stmt = (
            select(GameTrial, GameSession.user_id, Game.code, Game.domain)
            .join(GameSession, GameSession.id == GameTrial.session_id)
            .join(Game, Game.id == GameSession.game_id)
            .where(GameSession.user_id.in_(consented_ids))
            .order_by(GameTrial.created_at.desc(), GameTrial.trial_number.asc())
            .limit(limit)
        )
        results = (await db.execute(stmt)).all()
        return [
            {
                "participant_id": cls.pseudonymize_id(user_id, prefix="p"),
                "session_id": cls.pseudonymize_id(trial.session_id, prefix="s"),
                "game_code": game_code,
                "domain": domain,
                "trial_number": trial.trial_number,
                "difficulty": trial.difficulty,
                "status": trial.status,
                "is_correct": trial.is_correct,
                "response_time_ms": trial.response_time_ms,
                "errors": trial.errors,
                "presented_at": _iso_or_none(trial.presented_at),
                "submitted_at": _iso_or_none(trial.submitted_at),
            }
            for trial, user_id, game_code, domain in results
        ]

    @classmethod
    async def _export_sessions(
        cls, db: AsyncSession, consented_ids: list[uuid.UUID], limit: int
    ) -> list[dict[str, Any]]:
        stmt = (
            select(GameSession, Game.code, Game.domain, GameResult)
            .join(Game, Game.id == GameSession.game_id)
            .outerjoin(GameResult, GameResult.session_id == GameSession.id)
            .where(GameSession.user_id.in_(consented_ids))
            .order_by(GameSession.created_at.desc())
            .limit(limit)
        )
        results = (await db.execute(stmt)).all()
        return [
            {
                "participant_id": cls.pseudonymize_id(sess.user_id, prefix="p"),
                "session_id": cls.pseudonymize_id(sess.id, prefix="s"),
                "game_code": game_code,
                "domain": domain,
                "status": sess.status,
                "initial_difficulty": sess.initial_difficulty,
                "current_difficulty": sess.current_difficulty,
                "final_difficulty": sess.final_difficulty,
                "duration_ms": sess.duration_ms,
                "total_trials": result.total_trials if result else None,
                "correct_trials": result.correct_trials if result else None,
                "accuracy": result.accuracy if result else None,
                "mean_response_time_ms": result.mean_response_time_ms if result else None,
                "score": result.score if result else None,
                "started_at": _iso_or_none(sess.started_at),
                "completed_at": _iso_or_none(sess.completed_at),
            }
            for sess, game_code, domain, result in results
        ]

    @classmethod
    async def _export_adaptive_decisions(
        cls, db: AsyncSession, consented_ids: list[uuid.UUID], limit: int
    ) -> list[dict[str, Any]]:
        stmt = (
            select(AdaptiveDecision, Game.code)
            .join(Game, Game.id == AdaptiveDecision.game_id)
            .where(AdaptiveDecision.user_id.in_(consented_ids))
            .order_by(AdaptiveDecision.created_at.desc())
            .limit(limit)
        )
        results = (await db.execute(stmt)).all()
        return [
            {
                "participant_id": cls.pseudonymize_id(dec.user_id, prefix="p"),
                "session_id": cls.pseudonymize_id(dec.session_id, prefix="s"),
                "game_code": game_code,
                "domain": dec.domain,
                "decision": dec.decision,
                "previous_difficulty": dec.previous_difficulty,
                "new_difficulty": dec.new_difficulty,
                "reason": dec.reason,
                "algorithm_version": dec.algorithm_version,
                "created_at": _iso_or_none(dec.created_at),
            }
            for dec, game_code in results
        ]

    @classmethod
    async def _export_ai_safety(
        cls, db: AsyncSession, consented_ids: list[uuid.UUID], limit: int
    ) -> list[dict[str, Any]]:
        stmt = (
            select(AISafetyEvent, AISession.subject_user_id)
            .outerjoin(AISession, AISession.id == AISafetyEvent.ai_session_id)
            .where(
                (AISession.subject_user_id.in_(consented_ids))
                | (
                    AISafetyEvent.ai_session_id.is_(None)
                    & AISafetyEvent.user_id.in_(consented_ids)
                )
            )
            .order_by(AISafetyEvent.created_at.desc())
            .limit(limit)
        )
        results = (await db.execute(stmt)).all()
        rows: list[dict[str, Any]] = []
        for event, subject_user_id in results:
            pid_source = subject_user_id or event.user_id
            rows.append(
                {
                    "participant_id": cls.pseudonymize_id(pid_source, prefix="p"),
                    "ai_session_id": cls.pseudonymize_id(event.ai_session_id, prefix="a"),
                    "event_type": event.event_type,
                    "risk_category": event.risk_category,
                    "severity": event.severity,
                    "decision": event.decision,
                    "policy_version": event.policy_version,
                    "created_at": _iso_or_none(event.created_at),
                }
            )
        return rows

    @staticmethod
    def _sanitize_csv_cell(value: Any) -> Any:
        """Neutralize leading spreadsheet formula characters against CSV injection."""
        if isinstance(value, str) and value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
            return f"'{value}"
        return value

    @classmethod
    def to_csv(cls, columns: list[str], rows: list[dict[str, Any]]) -> str:
        """Serialize de-identified rows cleanly to RFC 4180 CSV."""
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow(
                {
                    k: ("" if row.get(k) is None else cls._sanitize_csv_cell(row.get(k)))
                    for k in columns
                }
            )
        return buf.getvalue()
