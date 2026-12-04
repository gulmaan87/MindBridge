"""Assistant API Endpoints (API Contract v2 §41-42, ADR-008, pgvector RAG)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.security_state import enforce_rate_limit
from app.db.session import get_db_session
from app.domains.adaptation.service import UserAdaptationService
from app.domains.ai.assistant import MemoryAssistantService
from app.domains.ai.retrieval import MemoryRetrievalService, RetrievedMemory
from app.domains.memories.authz import authorize_subject_access, require_active_consent
from app.integrations.ai.gateway import AIGateway
from app.integrations.ai.models import ProviderHealth
from app.models.consent import ConsentType
from app.models.memory import (
    AIMessage,
    AIMessageRole,
    AIRetrieval,
    AISafetyEvent,
    AISession,
)
from app.models.relationship import PermissionType
from app.models.user import User
from app.schemas.adaptation import MessageFeedbackRequest, MessageFeedbackResponse
from app.schemas.assistant import (
    AssistantMessageRequest,
    AssistantMessageResponse,
    AssistantSessionCreateRequest,
    AssistantSessionResponse,
)

router = APIRouter(prefix="/assistant", tags=["assistant"])

_ASSISTANT_SERVICE: MemoryAssistantService | None = None


def get_assistant_service() -> MemoryAssistantService:
    """Return shared MemoryAssistantService instance."""
    global _ASSISTANT_SERVICE
    if _ASSISTANT_SERVICE is None:
        _ASSISTANT_SERVICE = MemoryAssistantService()
    return _ASSISTANT_SERVICE


def get_retrieval_service() -> MemoryRetrievalService:
    return MemoryRetrievalService()


def get_adaptation_service() -> UserAdaptationService:
    return UserAdaptationService()


@router.get("/health", response_model=ProviderHealth)
async def assistant_health() -> ProviderHealth:
    """Report active AI Gateway / SLM provider health."""
    gateway = AIGateway.from_settings()
    return await gateway.health_check()


@router.post(
    "/sessions",
    response_model=AssistantSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_assistant_session(
    payload: AssistantSessionCreateRequest | None = None,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
) -> AssistantSessionResponse:
    """Initialize and persist a new authenticated AI memory assistant session."""
    role = payload.user_role if payload else "ELDER"
    subject_id = (payload.subject_user_id if payload else None) or current_user.id

    await authorize_subject_access(
        db,
        current_user,
        subject_id,
        PermissionType.VIEW_MEMORIES,
        allow_self=True,
    )
    await require_active_consent(db, subject_id, ConsentType.AI_PROCESSING)

    settings = get_settings()
    session_row = AISession(
        user_id=current_user.id,
        subject_user_id=subject_id,
        context_type=role,
        status="ACTIVE",
        retrieval_version=settings.ai_retrieval_version,
        safety_policy_version=settings.ai_policy_version,
    )
    db.add(session_row)
    await db.commit()
    await db.refresh(session_row)

    return AssistantSessionResponse(
        session_id=session_row.id,
        subject_user_id=session_row.subject_user_id,
        status=session_row.status,
        user_role=session_row.context_type,
    )


@router.post(
    "/sessions/{session_id}/messages",
    response_model=AssistantMessageResponse,
)
async def send_assistant_message(
    session_id: uuid.UUID,
    payload: AssistantMessageRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: MemoryAssistantService = Depends(get_assistant_service),
    retrieval: MemoryRetrievalService = Depends(get_retrieval_service),
    adaptation: UserAdaptationService = Depends(get_adaptation_service),
) -> AssistantMessageResponse:
    """Send a message through pgvector retrieval + MindBridge AI Gateway & SLM pipeline."""
    session_row = (
        await db.execute(select(AISession).where(AISession.id == session_id))
    ).scalar_one_or_none()
    if session_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assistant session not found.",
        )
    if session_row.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to access this assistant session.",
        )

    # Rate-limit AI inference requests per authenticated user
    settings = get_settings()
    await enforce_rate_limit(
        bucket=f"assistant_msg:{current_user.id}",
        max_requests=settings.rate_limit_ai_max_requests,
        window_seconds=settings.rate_limit_ai_window_seconds,
    )

    # Re-verify subject access and active AI_PROCESSING consent on every turn
    await authorize_subject_access(
        db,
        current_user,
        session_row.subject_user_id,
        PermissionType.VIEW_MEMORIES,
        allow_self=True,
    )
    await require_active_consent(db, session_row.subject_user_id, ConsentType.AI_PROCESSING)

    # Load strictly isolated per-user behavioral/emotional adaptation profile
    user_profile = await adaptation.get_or_create_profile(db, session_row.subject_user_id)

    # Authoritatively retrieve scoped memories from PostgreSQL/pgvector only (never trust client context)
    retrieved_hits: list[RetrievedMemory] = await retrieval.retrieve(
        db,
        actor=current_user,
        subject_user_id=session_row.subject_user_id,
        query=payload.message,
        max_results=payload.max_retrieved_memories,
        comfort_categories=user_profile.comfort_categories,
        sensitive_categories=user_profile.sensitive_categories,
    )
    context_memories = [hit.to_context_dict() for hit in retrieved_hits]

    # Persist inbound user message
    user_msg = AIMessage(
        session_id=session_row.id,
        role=AIMessageRole.USER.value,
        content=payload.message,
        processing_status="RECEIVED",
    )
    db.add(user_msg)
    await db.flush()

    request_id = getattr(request.state, "request_id", None)
    result = await service.process_turn(
        user_role=session_row.context_type,
        user_message=payload.message,
        memories=context_memories,
        adaptation_context=user_profile.profile_summary,
        request_id=request_id,
    )

    # Persist assistant response + retrieval audit + safety events
    assistant_msg = AIMessage(
        session_id=session_row.id,
        role=AIMessageRole.ASSISTANT.value,
        content=result["response"],
        processing_status=result["status"],
        intent=result["intent"],
        action=result["action"],
        grounding_status=result["grounding"]["status"],
        safety_status=result["safety"]["status"],
        model_version=result["metadata"].get("model_version"),
        latency_ms=result["metadata"].get("latency_ms"),
    )
    db.add(assistant_msg)
    await db.flush()

    cited_set = set(result["cited_memory_ids"])
    for hit in retrieved_hits:
        db.add(
            AIRetrieval(
                ai_message_id=assistant_msg.id,
                memory_id=hit.memory_id,
                similarity_score=hit.similarity,
                retrieval_rank=hit.rank,
                retrieval_policy_version=settings.ai_retrieval_version,
                was_used=str(hit.memory_id) in cited_set,
            )
        )

    if result["status"] != "COMPLETED" or result["action"] != "ANSWER_GROUNDED":
        db.add(
            AISafetyEvent(
                user_id=current_user.id,
                ai_session_id=session_row.id,
                ai_message_id=assistant_msg.id,
                event_type=result["status"],
                risk_category=result["intent"],
                severity="HIGH" if result["action"] == "REFUSE_SAFE" else "LOW",
                decision=result["action"],
                policy_version=settings.ai_policy_version,
                metadata_payload={
                    "safety_status": result["safety"]["status"],
                    "reason": result["safety"].get("reason"),
                },
            )
        )

    updated_profile = await adaptation.record_assistant_turn(
        db,
        subject_user_id=session_row.subject_user_id,
        ai_session_id=session_row.id,
        ai_message_id=assistant_msg.id,
        user_message=payload.message,
        cited_memory_ids=result["cited_memory_ids"],
        action=result["action"],
        exclude_message_id=user_msg.id,
    )
    result["metadata"]["preferred_tone"] = updated_profile.preferred_tone
    result["metadata"]["preferred_speech_rate"] = updated_profile.preferred_speech_rate
    result["metadata"]["dominant_mood"] = updated_profile.dominant_mood

    await db.commit()

    return AssistantMessageResponse(
        message_id=assistant_msg.id,
        status=result["status"],
        intent=result["intent"],
        action=result["action"],
        cited_memory_ids=result["cited_memory_ids"],
        response=result["response"],
        grounding=result["grounding"],
        safety=result["safety"],
        metadata=result["metadata"],
    )


@router.post("/messages/{message_id}/feedback", response_model=MessageFeedbackResponse)
async def submit_assistant_feedback(
    message_id: uuid.UUID,
    payload: MessageFeedbackRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    adaptation: UserAdaptationService = Depends(get_adaptation_service),
) -> MessageFeedbackResponse:
    """Capture 👍/😕 memory-response feedback and update per-user adaptation profile."""
    profile = await adaptation.record_feedback(
        db,
        actor=current_user,
        message_id=message_id,
        helpful=payload.helpful,
        note=payload.note,
    )
    return MessageFeedbackResponse(
        message_id=message_id,
        helpful=payload.helpful,
        preferred_tone=profile.preferred_tone,
        preferred_speech_rate=profile.preferred_speech_rate,
        dominant_mood=profile.dominant_mood,
    )
