"""Game Session Lifecycle, Authoritative Scoring, Adaptive Updates, and Telemetry Service."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.adaptive.engine import ALGORITHM_VERSION, evaluate_adaptation
from app.domains.games.engine import evaluate_trial, generate_trial
from app.domains.memories.authz import authorize_subject_access
from app.models.game import (
    AdaptiveDecision,
    CognitiveDomain,
    Game,
    GameResult,
    GameSession,
    GameTrial,
    GameVersion,
    PlayerModel,
    PlayerModelHistory,
    SessionStatus,
    TelemetryEvent,
    TrialStatus,
)
from app.models.relationship import PermissionType
from app.models.user import User

_VALID_SESSION_TRANSITIONS: dict[str, set[str]] = {
    SessionStatus.CREATED.value: {
        SessionStatus.ACTIVE.value,
        SessionStatus.ABANDONED.value,
    },
    SessionStatus.ACTIVE.value: {
        SessionStatus.PAUSED.value,
        SessionStatus.COMPLETED.value,
        SessionStatus.ABANDONED.value,
    },
    SessionStatus.PAUSED.value: {
        SessionStatus.ACTIVE.value,
        SessionStatus.ABANDONED.value,
    },
    SessionStatus.COMPLETED.value: set(),
    SessionStatus.ABANDONED.value: set(),
}

DEFAULT_TRIALS_PER_SESSION = 6


class GameSessionService:
    """Coordinates server-authoritative cognitive game sessions, trials, and adaptation."""

    async def list_games(self, db: AsyncSession) -> list[tuple[Game, GameVersion]]:
        games = (
            await db.execute(
                select(Game).where(Game.status == "ACTIVE").order_by(Game.name.asc())
            )
        ).scalars().all()
        output: list[tuple[Game, GameVersion]] = []
        for g in games:
            active_ver = next((v for v in g.versions if v.is_active), None)
            if active_ver:
                output.append((g, active_ver))
        return output

    async def _get_game_and_version(
        self, db: AsyncSession, game_id: uuid.UUID
    ) -> tuple[Game, GameVersion]:
        game = (
            await db.execute(select(Game).where(Game.id == game_id))
        ).scalar_one_or_none()
        if not game or game.status != "ACTIVE":
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Game not found or inactive."
            )
        active_ver = next((v for v in game.versions if v.is_active), None)
        if not active_ver:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="No active version configured for this game.",
            )
        return game, active_ver

    async def _get_or_init_player_model(
        self, db: AsyncSession, user_id: uuid.UUID, domain: str
    ) -> PlayerModel:
        pm = (
            await db.execute(
                select(PlayerModel).where(
                    PlayerModel.user_id == user_id,
                    PlayerModel.domain == domain,
                )
            )
        ).scalar_one_or_none()
        if pm is None:
            pm = PlayerModel(
                user_id=user_id,
                domain=domain,
                current_level=1,
                recent_accuracy=None,
                recent_response_time_ms=None,
                confidence=0.5,
                session_count=0,
                algorithm_version=ALGORITHM_VERSION,
            )
            db.add(pm)
            await db.flush()
        return pm

    def _emit_telemetry(
        self,
        db: AsyncSession,
        *,
        event_type: str,
        user_id: uuid.UUID,
        session_id: uuid.UUID | None = None,
        game_id: uuid.UUID | None = None,
        game_version: str | None = None,
        data: dict | None = None,
    ) -> None:
        now = datetime.now(UTC)
        db.add(
            TelemetryEvent(
                event_id=uuid.uuid4(),
                event_type=event_type,
                event_version=1,
                occurred_at=now,
                received_at=now,
                user_id=user_id,
                session_id=session_id,
                game_id=game_id,
                game_version=game_version,
                client_platform="server",
                client_app_version="0.1.0",
                data=data or {},
            )
        )

    async def create_session(
        self,
        db: AsyncSession,
        *,
        user: User,
        game_id: uuid.UUID,
        idempotency_key: str | None = None,
    ) -> tuple[GameSession, Game, GameVersion]:
        game, version = await self._get_game_and_version(db, game_id)

        if idempotency_key:
            existing = (
                await db.execute(
                    select(GameSession).where(
                        GameSession.user_id == user.id,
                        GameSession.game_id == game_id,
                        GameSession.idempotency_key == idempotency_key,
                    )
                )
            ).scalar_one_or_none()
            if existing is not None:
                return existing, game, version

        pm = await self._get_or_init_player_model(db, user.id, game.domain)
        start_level = max(1, min(8, pm.current_level))

        session = GameSession(
            user_id=user.id,
            game_id=game.id,
            game_version_id=version.id,
            status=SessionStatus.CREATED.value,
            initial_difficulty=start_level,
            current_difficulty=start_level,
            idempotency_key=idempotency_key,
        )
        db.add(session)
        await db.flush()

        self._emit_telemetry(
            db,
            event_type="game.session.created",
            user_id=user.id,
            session_id=session.id,
            game_id=game.id,
            game_version=version.version,
            data={"difficulty": start_level, "domain": game.domain},
        )
        await db.commit()
        await db.refresh(session)
        return session, game, version

    async def _load_owned_session(
        self, db: AsyncSession, session_id: uuid.UUID, user: User
    ) -> tuple[GameSession, Game, GameVersion]:
        session = (
            await db.execute(select(GameSession).where(GameSession.id == session_id))
        ).scalar_one_or_none()
        if session is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Game session not found."
            )
        if session.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to access this game session.",
            )
        game = (
            await db.execute(select(Game).where(Game.id == session.game_id))
        ).scalar_one()
        version = (
            await db.execute(select(GameVersion).where(GameVersion.id == session.game_version_id))
        ).scalar_one()
        return session, game, version

    async def transition_session(
        self,
        db: AsyncSession,
        *,
        session_id: uuid.UUID,
        user: User,
        target_status: SessionStatus,
    ) -> tuple[GameSession, Game, GameVersion, GameResult | None]:
        session, game, version = await self._load_owned_session(db, session_id, user)
        allowed = _VALID_SESSION_TRANSITIONS.get(session.status, set())
        if target_status.value not in allowed:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot transition session from '{session.status}' to '{target_status.value}'.",
            )

        now = datetime.now(UTC)
        session.status = target_status.value
        result_row: GameResult | None = None

        if target_status == SessionStatus.ACTIVE and session.started_at is None:
            session.started_at = now
            self._emit_telemetry(
                db,
                event_type="game.session.started",
                user_id=user.id,
                session_id=session.id,
                game_id=game.id,
                game_version=version.version,
                data={"difficulty": session.current_difficulty},
            )
        elif target_status == SessionStatus.ACTIVE:
            self._emit_telemetry(
                db,
                event_type="game.session.resumed",
                user_id=user.id,
                session_id=session.id,
                game_id=game.id,
                game_version=version.version,
            )
        elif target_status == SessionStatus.PAUSED:
            session.paused_at = now
            self._emit_telemetry(
                db,
                event_type="game.session.paused",
                user_id=user.id,
                session_id=session.id,
                game_id=game.id,
                game_version=version.version,
            )
        elif target_status == SessionStatus.ABANDONED:
            session.abandoned_at = now
            session.final_difficulty = session.current_difficulty
            self._emit_telemetry(
                db,
                event_type="game.session.abandoned",
                user_id=user.id,
                session_id=session.id,
                game_id=game.id,
                game_version=version.version,
            )
        elif target_status == SessionStatus.COMPLETED:
            session.completed_at = now
            session.final_difficulty = session.current_difficulty
            if session.started_at:
                session.duration_ms = max(
                    0, int((now - session.started_at).total_seconds() * 1000)
                )

            trials = (
                await db.execute(
                    select(GameTrial)
                    .where(
                        GameTrial.session_id == session.id,
                        GameTrial.status == TrialStatus.RECORDED.value,
                    )
                    .order_by(GameTrial.trial_number.asc())
                )
            ).scalars().all()
            total = len(trials)
            correct = sum(1 for t in trials if t.is_correct)
            accuracy = round(correct / total, 4) if total > 0 else 0.0
            rts = [t.response_time_ms for t in trials if t.response_time_ms is not None]
            mean_rt = round(sum(rts) / len(rts), 2) if rts else None
            score = round(accuracy * 100.0, 2)

            result_row = GameResult(
                session_id=session.id,
                total_trials=total,
                correct_trials=correct,
                accuracy=accuracy,
                mean_response_time_ms=mean_rt,
                score=score,
            )
            db.add(result_row)

            # Update player model longitudinal stats
            pm = await self._get_or_init_player_model(db, user.id, game.domain)
            prev_level = pm.current_level
            prev_acc = pm.recent_accuracy
            prev_rt = pm.recent_response_time_ms
            pm.current_level = session.current_difficulty
            pm.recent_accuracy = accuracy
            pm.recent_response_time_ms = mean_rt
            pm.session_count += 1
            pm.confidence = round(min(0.95, 0.5 + pm.session_count * 0.05), 3)

            db.add(
                PlayerModelHistory(
                    player_model_id=pm.id,
                    previous_level=prev_level,
                    new_level=pm.current_level,
                    previous_accuracy=prev_acc,
                    new_accuracy=accuracy,
                    previous_response_time_ms=prev_rt,
                    new_response_time_ms=mean_rt,
                    algorithm_version=ALGORITHM_VERSION,
                    reason="SESSION_COMPLETED",
                )
            )
            self._emit_telemetry(
                db,
                event_type="game.session.completed",
                user_id=user.id,
                session_id=session.id,
                game_id=game.id,
                game_version=version.version,
                data={
                    "score": score,
                    "accuracy": accuracy,
                    "total_trials": total,
                    "difficulty_end": session.current_difficulty,
                },
            )

        await db.commit()
        await db.refresh(session)
        return session, game, version, result_row

    async def create_trial(
        self,
        db: AsyncSession,
        *,
        session_id: uuid.UUID,
        user: User,
    ) -> GameTrial:
        session, game, _ = await self._load_owned_session(db, session_id, user)
        if session.status != SessionStatus.ACTIVE.value:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Trials can only be created while session status is ACTIVE.",
            )

        existing_trials = (
            await db.execute(
                select(GameTrial)
                .where(GameTrial.session_id == session.id)
                .order_by(GameTrial.trial_number.asc())
            )
        ).scalars().all()

        # Prevent creating a new trial while an unsubmitted trial is awaiting response
        pending = next(
            (t for t in existing_trials if t.status == TrialStatus.PRESENTED.value), None
        )
        if pending is not None:
            return pending

        next_number = len(existing_trials) + 1
        generated = generate_trial(
            game_code=game.code,
            session_id=str(session.id),
            trial_number=next_number,
            difficulty=session.current_difficulty,
        )

        trial = GameTrial(
            session_id=session.id,
            trial_number=next_number,
            difficulty=session.current_difficulty,
            stimulus=generated.stimulus,
            expected_answer=generated.expected_answer,
            stimulus_seed=generated.seed,
            presented_at=datetime.now(UTC),
            status=TrialStatus.PRESENTED.value,
        )
        db.add(trial)
        await db.commit()
        await db.refresh(trial)
        return trial

    async def submit_trial_response(
        self,
        db: AsyncSession,
        *,
        session_id: uuid.UUID,
        trial_id: uuid.UUID,
        user: User,
        user_response: dict,
        client_response_time_ms: int,
    ) -> tuple[GameTrial, GameSession, AdaptiveDecision | None, str]:
        session, game, version = await self._load_owned_session(db, session_id, user)
        if session.status != SessionStatus.ACTIVE.value:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Responses can only be submitted while session status is ACTIVE.",
            )

        trial = (
            await db.execute(
                select(GameTrial).where(
                    GameTrial.id == trial_id,
                    GameTrial.session_id == session.id,
                )
            )
        ).scalar_one_or_none()
        if trial is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Trial not found."
            )
        if trial.status == TrialStatus.RECORDED.value:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Trial response has already been recorded.",
            )

        evaluated = evaluate_trial(
            game_code=game.code,
            expected_answer=trial.expected_answer,
            user_response=user_response,
        )
        trial.response = user_response
        trial.is_correct = evaluated.is_correct
        trial.errors = evaluated.errors
        trial.response_time_ms = client_response_time_ms
        trial.submitted_at = datetime.now(UTC)
        trial.status = TrialStatus.RECORDED.value

        self._emit_telemetry(
            db,
            event_type="game.trial.completed",
            user_id=user.id,
            session_id=session.id,
            game_id=game.id,
            game_version=version.version,
            data={
                "trial_number": trial.trial_number,
                "difficulty": trial.difficulty,
                "correct": evaluated.is_correct,
                "response_time_ms": client_response_time_ms,
                "errors": evaluated.errors,
            },
        )

        # Evaluate rule-based adaptation every 3 completed trials
        recorded_trials = (
            await db.execute(
                select(GameTrial)
                .where(
                    GameTrial.session_id == session.id,
                    GameTrial.status == TrialStatus.RECORDED.value,
                )
                .order_by(GameTrial.trial_number.asc())
            )
        ).scalars().all()
        all_recorded = list(recorded_trials)
        if trial not in all_recorded:
            all_recorded.append(trial)

        adaptation_row: AdaptiveDecision | None = None
        if len(all_recorded) >= 3 and len(all_recorded) % 3 == 0:
            window = all_recorded[-3:]
            outcome = evaluate_adaptation(
                current_difficulty=session.current_difficulty,
                recent_correct_flags=[bool(t.is_correct) for t in window],
                recent_response_times_ms=[int(t.response_time_ms or 0) for t in window],
            )
            session.current_difficulty = outcome.new_difficulty
            adaptation_row = AdaptiveDecision(
                user_id=user.id,
                session_id=session.id,
                game_id=game.id,
                domain=game.domain,
                decision=outcome.decision,
                previous_difficulty=outcome.previous_difficulty,
                new_difficulty=outcome.new_difficulty,
                reason=outcome.reason,
                algorithm_version=outcome.algorithm_version,
                input_snapshot={
                    "accuracy": outcome.accuracy,
                    "mean_response_time_ms": outcome.mean_response_time_ms,
                    "target_response_time_ms": outcome.target_response_time_ms,
                },
            )
            db.add(adaptation_row)
            self._emit_telemetry(
                db,
                event_type="game.adaptive.decision",
                user_id=user.id,
                session_id=session.id,
                game_id=game.id,
                game_version=version.version,
                data={
                    "decision": outcome.decision,
                    "previous_difficulty": outcome.previous_difficulty,
                    "new_difficulty": outcome.new_difficulty,
                    "reason": outcome.reason,
                    "algorithm_version": outcome.algorithm_version,
                },
            )

        max_trials = int(version.configuration.get("trials_per_session", DEFAULT_TRIALS_PER_SESSION))
        next_action = "COMPLETE_SESSION" if len(all_recorded) >= max_trials else "CONTINUE"

        await db.commit()
        await db.refresh(trial)
        await db.refresh(session)
        return trial, session, adaptation_row, next_action

    async def get_player_model(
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
        rows = (
            await db.execute(select(PlayerModel).where(PlayerModel.user_id == subject_user_id))
        ).scalars().all()
        by_domain = {r.domain: r for r in rows}

        domains_acc: dict[str, float] = {}
        levels: dict[str, int] = {}
        total_sessions = 0
        latest_update = datetime.now(UTC)

        for dom in CognitiveDomain:
            pm = by_domain.get(dom.value)
            key = dom.value.lower()
            domains_acc[key] = round(float(pm.recent_accuracy), 4) if (pm and pm.recent_accuracy is not None) else 0.5
            levels[key] = pm.current_level if pm else 1
            if pm:
                total_sessions += pm.session_count
                if pm.updated_at and pm.updated_at > latest_update:
                    latest_update = pm.updated_at

        engagement = round(min(1.0, 0.4 + total_sessions * 0.1), 2)
        return {
            "model_version": ALGORITHM_VERSION,
            "domains": domains_acc,
            "levels": levels,
            "session_count": total_sessions,
            "engagement_score": engagement,
            "updated_at": latest_update,
        }

    async def list_sessions(
        self,
        db: AsyncSession,
        *,
        actor: User,
        subject_user_id: uuid.UUID,
        limit: int = 20,
    ) -> list[dict]:
        await authorize_subject_access(
            db,
            actor,
            subject_user_id,
            PermissionType.VIEW_SESSIONS,
            allow_self=True,
        )
        sessions = (
            await db.execute(
                select(GameSession)
                .where(GameSession.user_id == subject_user_id)
                .order_by(GameSession.created_at.desc())
                .limit(limit)
            )
        ).scalars().all()

        games_map = {
            g.id: g for g in (await db.execute(select(Game))).scalars().all()
        }
        items: list[dict] = []
        for s in sessions:
            res = (
                await db.execute(select(GameResult).where(GameResult.session_id == s.id))
            ).scalar_one_or_none()
            g = games_map.get(s.game_id)
            items.append(
                {
                    "id": s.id,
                    "game_id": s.game_id,
                    "game_code": g.code if g else "unknown",
                    "game_name": g.name if g else "Cognitive Game",
                    "domain": g.domain if g else "MEMORY",
                    "status": s.status,
                    "initial_difficulty": s.initial_difficulty,
                    "final_difficulty": s.final_difficulty,
                    "score": res.score if res else None,
                    "accuracy": res.accuracy if res else None,
                    "total_trials": res.total_trials if res else 0,
                    "created_at": s.created_at,
                    "completed_at": s.completed_at,
                }
            )
        return items

    async def ingest_telemetry(
        self,
        db: AsyncSession,
        *,
        user: User,
        payload: dict,
    ) -> tuple[uuid.UUID, bool]:
        """Idempotently store a telemetry event keyed by event_id."""
        session_id = payload.get("session_id")
        if session_id is not None:
            sess = (
                await db.execute(select(GameSession).where(GameSession.id == session_id))
            ).scalar_one_or_none()
            if sess is None or sess.user_id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Cannot attach telemetry to an unowned or unknown session.",
                )

        event_id = payload["event_id"]
        existing = (
            await db.execute(
                select(TelemetryEvent).where(TelemetryEvent.event_id == event_id)
            )
        ).scalar_one_or_none()
        if existing is not None:
            return event_id, True

        db.add(
            TelemetryEvent(
                event_id=event_id,
                event_type=payload["event_type"],
                event_version=payload["event_version"],
                occurred_at=payload["occurred_at"],
                received_at=datetime.now(UTC),
                user_id=user.id,
                session_id=payload.get("session_id"),
                game_id=payload.get("game_id"),
                game_version=payload.get("game_version"),
                client_platform=payload.get("client_platform"),
                client_app_version=payload.get("client_app_version"),
                data=payload.get("data", {}),
            )
        )
        await db.commit()
        return event_id, False
