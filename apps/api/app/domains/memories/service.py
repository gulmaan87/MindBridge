"""Memory Lifecycle, Provenance, Verification, and Embedding Service."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.domains.memories.authz import authorize_subject_access, require_active_consent
from app.integrations.ai.embeddings import compute_content_hash
from app.integrations.ai.gateway import AIGateway
from app.integrations.ai.models import EmbeddingRequest
from app.models.consent import ConsentType
from app.models.memory import (
    Memory,
    MemoryConflict,
    MemoryEmbedding,
    MemorySource,
    MemorySourceType,
    MemoryStatus,
    MemoryVerification,
    VerificationAction,
)
from app.models.relationship import PermissionType
from app.models.user import User

_VALID_MEMORY_TRANSITIONS: dict[str, set[str]] = {
    MemoryStatus.UNVERIFIED.value: {
        MemoryStatus.VERIFIED.value,
        MemoryStatus.CONTESTED.value,
        MemoryStatus.ARCHIVED.value,
    },
    MemoryStatus.VERIFIED.value: {
        MemoryStatus.CONTESTED.value,
        MemoryStatus.ARCHIVED.value,
    },
    MemoryStatus.CONTESTED.value: {
        MemoryStatus.VERIFIED.value,
        MemoryStatus.ARCHIVED.value,
    },
    MemoryStatus.ARCHIVED.value: set(),
}


class MemoryService:
    """Coordinates memory creation, lifecycle transitions, provenance, and pgvector indexing."""

    def __init__(
        self,
        gateway: AIGateway | None = None,
        settings: Settings | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._gateway = gateway or AIGateway.from_settings(self._settings)

    async def create_memory(
        self,
        db: AsyncSession,
        *,
        actor: User,
        owner_user_id: uuid.UUID,
        content: str,
        memory_type: str,
        title: str | None = None,
        source_type: str | None = None,
        source_reference: str | None = None,
        provenance_metadata: dict | None = None,
    ) -> Memory:
        """Create a new memory (always starting UNVERIFIED), provenance, and pgvector embedding."""
        await authorize_subject_access(
            db,
            actor,
            owner_user_id,
            PermissionType.CREATE_MEMORY,
            allow_self=True,
        )
        await require_active_consent(db, owner_user_id, ConsentType.MEMORY_STORAGE)

        resolved_source = source_type or (
            MemorySourceType.USER.value
            if actor.id == owner_user_id
            else MemorySourceType.CAREGIVER.value
        )

        # ADR-015 / PRD R4: patient/self statements always start UNVERIFIED
        memory = Memory(
            owner_user_id=owner_user_id,
            created_by_user_id=actor.id,
            title=title,
            content=content,
            status=MemoryStatus.UNVERIFIED.value,
            memory_type=memory_type.upper(),
        )
        db.add(memory)
        await db.flush()

        source = MemorySource(
            memory_id=memory.id,
            source_type=resolved_source,
            source_user_id=actor.id,
            source_reference=source_reference,
            provenance_metadata=provenance_metadata or {"method": "api_create"},
        )
        db.add(source)

        embed_text = f"{title + ': ' if title else ''}{content}"
        embed_resp = await self._gateway.embed(EmbeddingRequest(texts=[embed_text]))
        embedding_row = MemoryEmbedding(
            memory_id=memory.id,
            embedding_model=embed_resp.model_version,
            embedding_version="v1",
            embedding=embed_resp.embeddings[0],
            content_hash=compute_content_hash(embed_text),
        )
        db.add(embedding_row)

        await db.commit()
        await db.refresh(memory)
        return memory

    async def get_memory(
        self,
        db: AsyncSession,
        *,
        actor: User,
        memory_id: uuid.UUID,
    ) -> Memory:
        """Fetch a single memory after checking ownership or caregiver VIEW_MEMORIES permission."""
        memory = (
            await db.execute(select(Memory).where(Memory.id == memory_id))
        ).scalar_one_or_none()
        if memory is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Memory not found.",
            )
        await authorize_subject_access(
            db,
            actor,
            memory.owner_user_id,
            PermissionType.VIEW_MEMORIES,
            allow_self=True,
        )
        return memory

    async def list_memories(
        self,
        db: AsyncSession,
        *,
        actor: User,
        owner_user_id: uuid.UUID,
        status_filter: str | None = None,
        memory_type: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[Memory], int]:
        """List memories for `owner_user_id` with pagination and status filtering."""
        await authorize_subject_access(
            db,
            actor,
            owner_user_id,
            PermissionType.VIEW_MEMORIES,
            allow_self=True,
        )
        stmt = select(Memory).where(Memory.owner_user_id == owner_user_id)
        if status_filter:
            stmt = stmt.where(Memory.status == status_filter.upper())
        if memory_type:
            stmt = stmt.where(Memory.memory_type == memory_type.upper())
        stmt = stmt.order_by(Memory.created_at.desc())

        all_rows = (await db.execute(stmt)).scalars().all()
        total = len(all_rows)
        offset = (page - 1) * page_size
        return list(all_rows[offset : offset + page_size]), total

    async def transition_status(
        self,
        db: AsyncSession,
        *,
        actor: User,
        memory_id: uuid.UUID,
        new_status: MemoryStatus,
        action: VerificationAction,
        reason: str | None = None,
        conflicting_memory_id: uuid.UUID | None = None,
    ) -> Memory:
        """Transition memory lifecycle state and append an immutable verification record."""
        memory = (
            await db.execute(select(Memory).where(Memory.id == memory_id))
        ).scalar_one_or_none()
        if memory is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Memory not found.",
            )

        required_perm = (
            PermissionType.ARCHIVE_MEMORY
            if action == VerificationAction.ARCHIVE
            else PermissionType.VERIFY_MEMORY
        )
        # Only a caregiver (or CAREGIVER-role user) may VERIFY; subject can archive own memory
        actor_roles = {r.name for r in actor.roles}
        allow_self = (
            action == VerificationAction.ARCHIVE
            or (action == VerificationAction.VERIFY and "CAREGIVER" in actor_roles)
            or action == VerificationAction.CONTEST
        )
        await authorize_subject_access(
            db,
            actor,
            memory.owner_user_id,
            required_perm,
            allow_self=allow_self,
        )

        allowed_next = _VALID_MEMORY_TRANSITIONS.get(memory.status, set())
        if new_status.value not in allowed_next:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot transition memory from '{memory.status}' to '{new_status.value}'.",
            )

        prev_status = memory.status
        memory.status = new_status.value
        if new_status == MemoryStatus.ARCHIVED:
            memory.archived_at = datetime.now(UTC)

        verification = MemoryVerification(
            memory_id=memory.id,
            actor_user_id=actor.id,
            previous_status=prev_status,
            new_status=new_status.value,
            action=action.value,
            reason=reason,
        )
        db.add(verification)

        if action == VerificationAction.CONTEST:
            conflict = MemoryConflict(
                memory_id=memory.id,
                conflicting_memory_id=conflicting_memory_id,
                description=reason or "Marked as contested pending caregiver review.",
                status="OPEN",
                created_by_user_id=actor.id,
            )
            db.add(conflict)

        await db.commit()
        await db.refresh(memory)
        return memory

    async def reindex_user_embeddings(
        self,
        db: AsyncSession,
        *,
        actor: User,
        owner_user_id: uuid.UUID,
        force: bool = False,
    ) -> dict[str, str | int]:
        """Upgrade stale or missing pgvector embeddings for a user's active memories."""
        await authorize_subject_access(
            db,
            actor,
            owner_user_id,
            PermissionType.VIEW_MEMORIES,
            allow_self=True,
        )
        await require_active_consent(db, owner_user_id, ConsentType.MEMORY_STORAGE)

        memories = (
            await db.execute(
                select(Memory).where(
                    Memory.owner_user_id == owner_user_id,
                    Memory.status != MemoryStatus.ARCHIVED.value,
                )
            )
        ).scalars().all()

        target_model = self._settings.ai_embedding_model
        to_update: list[Memory] = []
        for mem in memories:
            emb = mem.embeddings[0] if mem.embeddings else None
            if force or emb is None or emb.embedding_model != target_model:
                to_update.append(mem)

        if not to_update:
            return {"updated_count": 0, "embedding_model": target_model}

        texts = [f"{m.title + ': ' if m.title else ''}{m.content}" for m in to_update]
        embed_resp = await self._gateway.embed(EmbeddingRequest(texts=texts))
        for mem, text, vec in zip(to_update, texts, embed_resp.embeddings, strict=True):
            c_hash = compute_content_hash(text)
            if mem.embeddings:
                emb_row = mem.embeddings[0]
                emb_row.embedding_model = embed_resp.model_version
                emb_row.embedding = vec
                emb_row.content_hash = c_hash
            else:
                db.add(
                    MemoryEmbedding(
                        memory_id=mem.id,
                        embedding_model=embed_resp.model_version,
                        embedding_version="v1",
                        content_hash=c_hash,
                        embedding=vec,
                    )
                )

        await db.commit()
        return {"updated_count": len(to_update), "embedding_model": embed_resp.model_version}
