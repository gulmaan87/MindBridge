"""Cognitive Games, Sessions, Trials, Player Model, and Telemetry API Endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Header, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db_session
from app.domains.games.service import GameSessionService
from app.models.game import SessionStatus
from app.models.user import User
from app.schemas.game import (
    AdaptationSummary,
    GameRead,
    PlayerModelResponse,
    SessionCompleteResponse,
    SessionCreateRequest,
    SessionHistoryItem,
    SessionRead,
    TelemetryIngestRequest,
    TelemetryIngestResponse,
    TrialCreateResponse,
    TrialSubmitRequest,
    TrialSubmitResponse,
)

router = APIRouter(tags=["Cognitive Games & Adaptive"])


def get_game_service() -> GameSessionService:
    return GameSessionService()


@router.get("/games", response_model=list[GameRead])
async def list_games(
    db: AsyncSession = Depends(get_db_session),
    service: GameSessionService = Depends(get_game_service),
) -> list[GameRead]:
    """List active cognitive games and their active versions."""
    pairs = await service.list_games(db)
    return [
        GameRead(
            id=game.id,
            code=game.code,
            name=game.name,
            domain=game.domain,
            description=game.description,
            status=game.status,
            version=version.version,
        )
        for game, version in pairs
    ]


@router.post("/sessions", response_model=SessionRead, status_code=status.HTTP_201_CREATED)
async def create_session(
    payload: SessionCreateRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: GameSessionService = Depends(get_game_service),
) -> SessionRead:
    """Create a new server-authoritative game session (idempotent via Idempotency-Key)."""
    session, game, version = await service.create_session(
        db, user=current_user, game_id=payload.game_id, idempotency_key=idempotency_key
    )
    return SessionRead(
        id=session.id,
        user_id=session.user_id,
        game_id=game.id,
        game_code=game.code,
        game_name=game.name,
        domain=game.domain,
        game_version=version.version,
        status=session.status,
        difficulty=session.current_difficulty,
        initial_difficulty=session.initial_difficulty,
        final_difficulty=session.final_difficulty,
        started_at=session.started_at,
        completed_at=session.completed_at,
        created_at=session.created_at,
    )


@router.get("/sessions", response_model=list[SessionHistoryItem])
async def list_sessions(
    subject_user_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: GameSessionService = Depends(get_game_service),
) -> list[SessionHistoryItem]:
    """List game session history for self or an authorized dependent."""
    target_id = subject_user_id or current_user.id
    rows = await service.list_sessions(
        db, actor=current_user, subject_user_id=target_id, limit=limit
    )
    return [SessionHistoryItem(**r) for r in rows]


def _to_session_read(session, game, version) -> SessionRead:
    return SessionRead(
        id=session.id,
        user_id=session.user_id,
        game_id=game.id,
        game_code=game.code,
        game_name=game.name,
        domain=game.domain,
        game_version=version.version,
        status=session.status,
        difficulty=session.current_difficulty,
        initial_difficulty=session.initial_difficulty,
        final_difficulty=session.final_difficulty,
        started_at=session.started_at,
        completed_at=session.completed_at,
        created_at=session.created_at,
    )


@router.post("/sessions/{session_id}/start", response_model=SessionRead)
async def start_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: GameSessionService = Depends(get_game_service),
) -> SessionRead:
    session, game, version, _ = await service.transition_session(
        db, session_id=session_id, user=current_user, target_status=SessionStatus.ACTIVE
    )
    return _to_session_read(session, game, version)


@router.post("/sessions/{session_id}/pause", response_model=SessionRead)
async def pause_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: GameSessionService = Depends(get_game_service),
) -> SessionRead:
    session, game, version, _ = await service.transition_session(
        db, session_id=session_id, user=current_user, target_status=SessionStatus.PAUSED
    )
    return _to_session_read(session, game, version)


@router.post("/sessions/{session_id}/resume", response_model=SessionRead)
async def resume_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: GameSessionService = Depends(get_game_service),
) -> SessionRead:
    session, game, version, _ = await service.transition_session(
        db, session_id=session_id, user=current_user, target_status=SessionStatus.ACTIVE
    )
    return _to_session_read(session, game, version)


@router.post("/sessions/{session_id}/complete", response_model=SessionCompleteResponse)
async def complete_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: GameSessionService = Depends(get_game_service),
) -> SessionCompleteResponse:
    session, _, _, result = await service.transition_session(
        db, session_id=session_id, user=current_user, target_status=SessionStatus.COMPLETED
    )
    assert result is not None
    return SessionCompleteResponse(
        id=session.id,
        status=session.status,
        total_trials=result.total_trials,
        correct_trials=result.correct_trials,
        score=result.score,
        accuracy=result.accuracy,
        mean_response_time_ms=result.mean_response_time_ms,
        difficulty_start=session.initial_difficulty,
        difficulty_end=session.final_difficulty or session.current_difficulty,
    )


@router.post("/sessions/{session_id}/abandon", response_model=SessionRead)
async def abandon_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: GameSessionService = Depends(get_game_service),
) -> SessionRead:
    session, game, version, _ = await service.transition_session(
        db, session_id=session_id, user=current_user, target_status=SessionStatus.ABANDONED
    )
    return _to_session_read(session, game, version)


@router.post("/sessions/{session_id}/trials", response_model=TrialCreateResponse)
async def create_trial(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: GameSessionService = Depends(get_game_service),
) -> TrialCreateResponse:
    trial = await service.create_trial(db, session_id=session_id, user=current_user)
    return TrialCreateResponse(
        trial_id=trial.id,
        trial_number=trial.trial_number,
        difficulty=trial.difficulty,
        stimulus=trial.stimulus,
    )


@router.post(
    "/sessions/{session_id}/trials/{trial_id}/response",
    response_model=TrialSubmitResponse,
)
async def submit_trial_response(
    session_id: uuid.UUID,
    trial_id: uuid.UUID,
    payload: TrialSubmitRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: GameSessionService = Depends(get_game_service),
) -> TrialSubmitResponse:
    trial, session, adaptation, next_action = await service.submit_trial_response(
        db,
        session_id=session_id,
        trial_id=trial_id,
        user=current_user,
        user_response=payload.response,
        client_response_time_ms=payload.client_response_time_ms,
    )
    adapt_summary = (
        AdaptationSummary(
            decision=adaptation.decision,
            previous_difficulty=adaptation.previous_difficulty,
            new_difficulty=adaptation.new_difficulty,
            reason=adaptation.reason,
            algorithm_version=adaptation.algorithm_version,
        )
        if adaptation
        else None
    )
    return TrialSubmitResponse(
        trial_id=trial.id,
        correct=bool(trial.is_correct),
        response_time_ms=trial.response_time_ms or payload.client_response_time_ms,
        errors=trial.errors,
        next_action=next_action,
        current_difficulty=session.current_difficulty,
        adaptation=adapt_summary,
    )


@router.get("/player-model", response_model=PlayerModelResponse)
async def get_player_model(
    subject_user_id: uuid.UUID | None = Query(default=None),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: GameSessionService = Depends(get_game_service),
) -> PlayerModelResponse:
    target_id = subject_user_id or current_user.id
    data = await service.get_player_model(
        db, actor=current_user, subject_user_id=target_id
    )
    return PlayerModelResponse(**data)


@router.post("/telemetry/events", response_model=TelemetryIngestResponse)
async def ingest_telemetry_event(
    payload: TelemetryIngestRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: GameSessionService = Depends(get_game_service),
) -> TelemetryIngestResponse:
    event_id, deduplicated = await service.ingest_telemetry(
        db, user=current_user, payload=payload.model_dump()
    )
    return TelemetryIngestResponse(
        event_id=event_id,
        accepted=True,
        deduplicated=deduplicated,
    )
