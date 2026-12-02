"""Pydantic Schemas for Memories, Provenance, Verification, and Retrieval (API Contract v2 §34-40)."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class MemoryCreate(BaseModel):
    """Create a new memory (always starts UNVERIFIED per ADR-015)."""

    content: str = Field(..., min_length=1, max_length=4000)
    memory_type: str = Field(default="BIOGRAPHY", min_length=1, max_length=64)
    title: str | None = Field(default=None, max_length=200)
    owner_user_id: uuid.UUID | None = None
    source_type: str | None = Field(
        default=None,
        pattern="^(CAREGIVER|USER|DOCUMENT|IMPORTED_SOURCE|SYSTEM_RECORD)$",
    )
    source_reference: str | None = Field(default=None, max_length=256)
    provenance_metadata: dict | None = None


class MemoryVerifyRequest(BaseModel):
    """Verify a memory (API Contract v2 §37)."""

    decision: str = Field(default="VERIFIED", pattern="^VERIFIED$")
    notes: str | None = Field(default=None, max_length=1000)


class MemoryContestRequest(BaseModel):
    """Mark a memory as contested (API Contract v2 §38)."""

    reason: str = Field(..., min_length=1, max_length=1000)
    conflicting_memory_id: uuid.UUID | None = None


class MemoryArchiveRequest(BaseModel):
    """Archive a memory (terminal state)."""

    reason: str | None = Field(default=None, max_length=1000)


class MemorySourceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source_type: str
    source_user_id: uuid.UUID | None
    source_reference: str | None
    provenance_metadata: dict
    created_at: datetime


class MemoryVerificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    actor_user_id: uuid.UUID
    previous_status: str
    new_status: str
    action: str
    reason: str | None
    created_at: datetime


class MemoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    owner_user_id: uuid.UUID
    created_by_user_id: uuid.UUID
    title: str | None
    content: str
    status: str
    memory_type: str
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime
    sources: list[MemorySourceRead] = Field(default_factory=list)
    verifications: list[MemoryVerificationRead] = Field(default_factory=list)


class MemoryListResponse(BaseModel):
    items: list[MemoryRead]
    total: int
    page: int
    page_size: int


class MemoryRetrieveRequest(BaseModel):
    """Semantic pgvector retrieval request (API Contract v2 §40)."""

    subject_user_id: uuid.UUID | None = None
    query: str = Field(..., min_length=1, max_length=1000)
    max_results: int = Field(default=5, ge=1, le=20)
    allowed_statuses: list[str] = Field(
        default_factory=lambda: ["VERIFIED", "UNVERIFIED", "CONTESTED"]
    )


class MemoryRetrieveItem(BaseModel):
    memory_id: uuid.UUID
    content: str
    similarity: float
    status: str
    category: str
    rank: int


class MemoryRetrieveResponse(BaseModel):
    results: list[MemoryRetrieveItem]
