"""Authorized Semantic RAG Retrieval via pgvector (ADR-005, ADR-015, API Contract §40)."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.memories.authz import authorize_subject_access, require_active_consent
from app.integrations.ai.gateway import AIGateway
from app.integrations.ai.models import EmbeddingRequest
from app.models.consent import ConsentType
from app.models.memory import Memory, MemoryEmbedding, MemoryStatus
from app.models.relationship import PermissionType
from app.models.user import User


@dataclass(frozen=True)
class RetrievedMemory:
    """Single memory item retrieved via pgvector with similarity score."""

    memory_id: uuid.UUID
    status: str
    category: str
    text: str
    similarity: float
    rank: int

    def to_context_dict(self) -> dict:
        return {
            "id": str(self.memory_id),
            "status": self.status,
            "category": self.category,
            "text": self.text,
        }


class MemoryRetrievalService:
    """Retrieves consent- and permission-scoped memories via pgvector cosine distance."""

    def __init__(self, gateway: AIGateway | None = None) -> None:
        self._gateway = gateway or AIGateway.from_settings()

    async def retrieve(
        self,
        db: AsyncSession,
        *,
        actor: User,
        subject_user_id: uuid.UUID,
        query: str,
        max_results: int = 5,
        allowed_statuses: list[str] | None = None,
        comfort_categories: dict[str, int] | None = None,
        sensitive_categories: dict[str, int] | None = None,
    ) -> list[RetrievedMemory]:
        """Authorize access + AI_PROCESSING consent, then rank memories via pgvector cosine similarity."""
        await authorize_subject_access(
            db,
            actor,
            subject_user_id,
            PermissionType.VIEW_MEMORIES,
            allow_self=True,
        )
        await require_active_consent(db, subject_user_id, ConsentType.AI_PROCESSING)

        statuses = [
            s.upper()
            for s in (
                allowed_statuses
                or [
                    MemoryStatus.VERIFIED.value,
                    MemoryStatus.UNVERIFIED.value,
                    MemoryStatus.CONTESTED.value,
                ]
            )
            if s.upper() != MemoryStatus.ARCHIVED.value
        ]
        if not statuses:
            return []

        embed_resp = await self._gateway.embed(EmbeddingRequest(texts=[query]))
        query_vec = embed_resp.embeddings[0]

        distance_expr = MemoryEmbedding.embedding.cosine_distance(query_vec).label("distance")
        stmt = (
            select(Memory, distance_expr)
            .join(MemoryEmbedding, MemoryEmbedding.memory_id == Memory.id)
            .where(
                Memory.owner_user_id == subject_user_id,
                Memory.status.in_(statuses),
            )
            .order_by(distance_expr.asc())
            .limit(max_results)
        )
        rows = (await db.execute(stmt)).all()

        results: list[RetrievedMemory] = []
        # Prioritize VERIFIED memories first, then boost comforting categories and gently demote sensitive ones for this user
        comfort = comfort_categories or {}
        sensitive = sensitive_categories or {}

        def _affinity_boost(mem: Memory) -> float:
            pos = min(3, int(comfort.get(mem.memory_type, 0))) * 0.03
            neg = min(3, int(sensitive.get(mem.memory_type, 0))) * 0.02
            return pos - neg

        scored = [
            (
                mem,
                max(0.0, min(1.0, round(1.0 - float(dist), 4))),
            )
            for mem, dist in rows
        ]
        scored.sort(
            key=lambda item: (
                0 if item[0].status == MemoryStatus.VERIFIED.value else 1,
                -(item[1] + _affinity_boost(item[0])),
            )
        )

        for rank, (mem, sim) in enumerate(scored, start=1):
            text = f"{mem.title}: {mem.content}" if mem.title else mem.content
            results.append(
                RetrievedMemory(
                    memory_id=mem.id,
                    status=mem.status,
                    category=mem.memory_type.lower(),
                    text=text,
                    similarity=sim,
                    rank=rank,
                )
            )
        return results
