"""Assistant API Endpoints (API Contract v2 §41-42, ADR-008)."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.api.deps import get_current_user
from app.domains.ai.assistant import MemoryAssistantService
from app.integrations.ai.gateway import AIGateway
from app.integrations.ai.models import ProviderHealth
from app.models.user import User
from app.schemas.assistant import (
    AssistantMessageRequest,
    AssistantMessageResponse,
    AssistantSessionCreateRequest,
    AssistantSessionResponse,
)

router = APIRouter(prefix="/assistant", tags=["assistant"])

# Lightweight in-memory session registry scoped by user_id for MVP API testing
_SESSIONS: dict[uuid.UUID, dict[str, Any]] = {}
_ASSISTANT_SERVICE: MemoryAssistantService | None = None


def get_assistant_service() -> MemoryAssistantService:
    """Return shared MemoryAssistantService instance."""
    global _ASSISTANT_SERVICE
    if _ASSISTANT_SERVICE is None:
        _ASSISTANT_SERVICE = MemoryAssistantService()
    return _ASSISTANT_SERVICE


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
    current_user: User = Depends(get_current_user),
) -> AssistantSessionResponse:
    """Initialize a new authenticated AI memory assistant session."""
    session_id = uuid.uuid4()
    role = payload.user_role if payload else "ELDER"
    _SESSIONS[session_id] = {
        "user_id": current_user.id,
        "user_role": role,
        "status": "ACTIVE",
    }
    return AssistantSessionResponse(
        session_id=session_id,
        status="ACTIVE",
        user_role=role,
    )


@router.post(
    "/sessions/{session_id}/messages",
    response_model=AssistantMessageResponse,
)
async def send_assistant_message(
    session_id: uuid.UUID,
    payload: AssistantMessageRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    service: MemoryAssistantService = Depends(get_assistant_service),
) -> AssistantMessageResponse:
    """Send a message through the centralized MindBridge AI Gateway & SLM pipeline."""
    session = _SESSIONS.get(session_id)
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assistant session not found.",
        )
    if session["user_id"] != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to access this assistant session.",
        )

    request_id = getattr(request.state, "request_id", None)
    result = await service.process_turn(
        user_role=session["user_role"],
        user_message=payload.message,
        memories=[m.model_dump() for m in payload.memories],
        request_id=request_id,
    )

    return AssistantMessageResponse(
        message_id=uuid.uuid4(),
        status=result["status"],
        intent=result["intent"],
        action=result["action"],
        cited_memory_ids=result["cited_memory_ids"],
        response=result["response"],
        grounding=result["grounding"],
        safety=result["safety"],
        metadata=result["metadata"],
    )
