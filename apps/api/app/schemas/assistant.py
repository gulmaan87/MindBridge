"""Assistant API Schemas (API Contract v2 §41-42)."""

from __future__ import annotations

import uuid
from typing import Any

from pydantic import BaseModel, Field


class AssistantMemoryInput(BaseModel):
    """Memory item context supplied or retrieved for an assistant turn."""

    id: str = Field(..., min_length=1, max_length=128)
    status: str = Field(default="VERIFIED", pattern="^(VERIFIED|UNVERIFIED|CONTESTED|ARCHIVED)$")
    category: str = Field(default="general", max_length=64)
    text: str = Field(..., min_length=1, max_length=2000)


class AssistantSessionCreateRequest(BaseModel):
    """Create a new AI assistant session."""

    user_role: str = Field(default="ELDER", pattern="^(ELDER|CHILD|CAREGIVER)$")
    subject_user_id: uuid.UUID | None = None


class AssistantSessionResponse(BaseModel):
    """Response for POST /assistant/sessions."""

    session_id: uuid.UUID
    subject_user_id: uuid.UUID
    status: str
    user_role: str


class AssistantMessageRequest(BaseModel):
    """User message sent to POST /assistant/sessions/{session_id}/messages."""

    message: str = Field(..., min_length=1, max_length=2000)
    memories: list[AssistantMemoryInput] = Field(default_factory=list)
    max_retrieved_memories: int = Field(default=5, ge=1, le=20)


class GroundingInfo(BaseModel):
    status: str
    source_count: int


class SafetyInfo(BaseModel):
    status: str
    reason: str | None = None


class AssistantMessageResponse(BaseModel):
    """Response matching API Contract v2 §42 with SLM grounding & safety metadata."""

    message_id: uuid.UUID
    status: str
    intent: str
    action: str
    cited_memory_ids: list[str]
    response: str
    grounding: GroundingInfo
    safety: SafetyInfo
    metadata: dict[str, Any]
