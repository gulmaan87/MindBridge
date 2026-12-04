"""Memories API — lifecycle, provenance, verification, and pgvector retrieval.

Adheres to API Contract v2 §34-40 and ADR-015.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db_session
from app.domains.ai.retrieval import MemoryRetrievalService
from app.domains.memories.service import MemoryService
from app.models.memory import MemoryStatus, VerificationAction
from app.models.user import User
from app.schemas.memory import (
    MemoryArchiveRequest,
    MemoryContestRequest,
    MemoryCreate,
    MemoryListResponse,
    MemoryRead,
    MemoryRetrieveItem,
    MemoryRetrieveRequest,
    MemoryRetrieveResponse,
    MemoryVerifyRequest,
)

router = APIRouter(prefix="/memories", tags=["Memories"])


def get_memory_service() -> MemoryService:
    return MemoryService()


def get_retrieval_service() -> MemoryRetrievalService:
    return MemoryRetrievalService()


@router.post(
    "",
    response_model=MemoryRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new memory (starts UNVERIFIED with provenance & pgvector embedding)",
)
async def create_memory(
    payload: MemoryCreate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: MemoryService = Depends(get_memory_service),
) -> MemoryRead:
    owner_id = payload.owner_user_id or current_user.id
    memory = await service.create_memory(
        db,
        actor=current_user,
        owner_user_id=owner_id,
        content=payload.content,
        memory_type=payload.memory_type,
        title=payload.title,
        source_type=payload.source_type,
        source_reference=payload.source_reference,
        provenance_metadata=payload.provenance_metadata,
    )
    return MemoryRead.model_validate(memory)


@router.post(
    "/reindex",
    summary="Re-index non-archived memories with the active semantic embedding model",
)
async def reindex_memory_embeddings(
    owner_user_id: uuid.UUID | None = Query(default=None),
    force: bool = Query(default=False),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: MemoryService = Depends(get_memory_service),
) -> dict[str, str | int]:
    target_owner = owner_user_id or current_user.id
    return await service.reindex_user_embeddings(
        db, actor=current_user, owner_user_id=target_owner, force=force
    )


@router.get(
    "",
    response_model=MemoryListResponse,
    summary="List memories for the current user or an authorized dependent",
)
async def list_memories(
    owner_user_id: uuid.UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    memory_type: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: MemoryService = Depends(get_memory_service),
) -> MemoryListResponse:
    target_owner = owner_user_id or current_user.id
    items, total = await service.list_memories(
        db,
        actor=current_user,
        owner_user_id=target_owner,
        status_filter=status_filter,
        memory_type=memory_type,
        page=page,
        page_size=page_size,
    )
    return MemoryListResponse(
        items=[MemoryRead.model_validate(m) for m in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/retrieve",
    response_model=MemoryRetrieveResponse,
    summary="Authorized semantic memory retrieval via pgvector",
)
async def retrieve_memories(
    payload: MemoryRetrieveRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    retrieval: MemoryRetrievalService = Depends(get_retrieval_service),
) -> MemoryRetrieveResponse:
    subject_id = payload.subject_user_id or current_user.id
    hits = await retrieval.retrieve(
        db,
        actor=current_user,
        subject_user_id=subject_id,
        query=payload.query,
        max_results=payload.max_results,
        allowed_statuses=payload.allowed_statuses,
    )
    return MemoryRetrieveResponse(
        results=[
            MemoryRetrieveItem(
                memory_id=h.memory_id,
                content=h.text,
                similarity=h.similarity,
                status=h.status,
                category=h.category,
                rank=h.rank,
            )
            for h in hits
        ]
    )


@router.get(
    "/{memory_id}",
    response_model=MemoryRead,
    summary="Get a single memory with provenance and verification history",
)
async def get_memory(
    memory_id: uuid.UUID,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: MemoryService = Depends(get_memory_service),
) -> MemoryRead:
    memory = await service.get_memory(db, actor=current_user, memory_id=memory_id)
    return MemoryRead.model_validate(memory)


@router.post(
    "/{memory_id}/verify",
    response_model=MemoryRead,
    summary="Verify a memory (caregiver / authorized verifier)",
)
async def verify_memory(
    memory_id: uuid.UUID,
    payload: MemoryVerifyRequest = MemoryVerifyRequest(),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: MemoryService = Depends(get_memory_service),
) -> MemoryRead:
    memory = await service.transition_status(
        db,
        actor=current_user,
        memory_id=memory_id,
        new_status=MemoryStatus.VERIFIED,
        action=VerificationAction.VERIFY,
        reason=payload.notes,
    )
    return MemoryRead.model_validate(memory)


@router.post(
    "/{memory_id}/contest",
    response_model=MemoryRead,
    summary="Contest a memory and log an open conflict",
)
async def contest_memory(
    memory_id: uuid.UUID,
    payload: MemoryContestRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: MemoryService = Depends(get_memory_service),
) -> MemoryRead:
    memory = await service.transition_status(
        db,
        actor=current_user,
        memory_id=memory_id,
        new_status=MemoryStatus.CONTESTED,
        action=VerificationAction.CONTEST,
        reason=payload.reason,
        conflicting_memory_id=payload.conflicting_memory_id,
    )
    return MemoryRead.model_validate(memory)


@router.post(
    "/{memory_id}/archive",
    response_model=MemoryRead,
    summary="Archive a memory (terminal state for normal retrieval)",
)
async def archive_memory(
    memory_id: uuid.UUID,
    payload: MemoryArchiveRequest = MemoryArchiveRequest(),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    service: MemoryService = Depends(get_memory_service),
) -> MemoryRead:
    memory = await service.transition_status(
        db,
        actor=current_user,
        memory_id=memory_id,
        new_status=MemoryStatus.ARCHIVED,
        action=VerificationAction.ARCHIVE,
        reason=payload.reason,
    )
    return MemoryRead.model_validate(memory)
