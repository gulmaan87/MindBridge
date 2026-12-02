"""SQLAlchemy Models for Memories, Provenance, Embeddings (pgvector), and AI Persistence.

Adheres to:
- PostgreSQL Schema & Alembic Migrations §25-34
- ADR-005 (pgvector), ADR-015 (Explicit Memory Verification States)
- API Contract v2 §34-43
"""

from __future__ import annotations

import uuid
from datetime import datetime
from enum import Enum

from pgvector.sqlalchemy import Vector
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

DEFAULT_EMBEDDING_DIM = 384


class MemoryStatus(str, Enum):
    """Explicit memory verification lifecycle states (ADR-015)."""

    UNVERIFIED = "UNVERIFIED"
    VERIFIED = "VERIFIED"
    CONTESTED = "CONTESTED"
    ARCHIVED = "ARCHIVED"


class MemorySourceType(str, Enum):
    """Provenance origin types (PostgreSQL Schema §26)."""

    CAREGIVER = "CAREGIVER"
    USER = "USER"
    DOCUMENT = "DOCUMENT"
    IMPORTED_SOURCE = "IMPORTED_SOURCE"
    SYSTEM_RECORD = "SYSTEM_RECORD"


class VerificationAction(str, Enum):
    """Immutable verification audit actions (PostgreSQL Schema §27)."""

    VERIFY = "VERIFY"
    CONTEST = "CONTEST"
    ARCHIVE = "ARCHIVE"


class AIMessageRole(str, Enum):
    """AI conversation message roles (PostgreSQL Schema §32)."""

    USER = "USER"
    ASSISTANT = "ASSISTANT"
    SYSTEM_INTERNAL = "SYSTEM_INTERNAL"


class Memory(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Personal autobiographical or routine memory belonging to a subject user."""

    __tablename__ = "memories"

    owner_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    created_by_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32),
        default=MemoryStatus.UNVERIFIED.value,
        nullable=False,
        index=True,
    )
    memory_type: Mapped[str] = mapped_column(
        String(64),
        default="BIOGRAPHY",
        nullable=False,
        index=True,
    )
    archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    sources: Mapped[list[MemorySource]] = relationship(
        "MemorySource",
        back_populates="memory",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    verifications: Mapped[list[MemoryVerification]] = relationship(
        "MemoryVerification",
        back_populates="memory",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    embeddings: Mapped[list[MemoryEmbedding]] = relationship(
        "MemoryEmbedding",
        back_populates="memory",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class MemorySource(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Provenance record tracking how a memory entered MindBridge."""

    __tablename__ = "memory_sources"

    memory_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("memories.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    source_type: Mapped[str] = mapped_column(
        String(32),
        default=MemorySourceType.USER.value,
        nullable=False,
    )
    source_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    object_key: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_reference: Mapped[str | None] = mapped_column(Text, nullable=True)
    provenance_metadata: Mapped[dict] = mapped_column(
        JSONB,
        default=dict,
        nullable=False,
    )

    memory: Mapped[Memory] = relationship("Memory", back_populates="sources")


class MemoryVerification(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Immutable audit log of memory verification, contest, and archive transitions."""

    __tablename__ = "memory_verifications"

    memory_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("memories.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    actor_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    previous_status: Mapped[str] = mapped_column(String(32), nullable=False)
    new_status: Mapped[str] = mapped_column(String(32), nullable=False)
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    memory: Mapped[Memory] = relationship("Memory", back_populates="verifications")


class MemoryConflict(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Explicit record of conflicting or contested memory details."""

    __tablename__ = "memory_conflicts"

    memory_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("memories.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    conflicting_memory_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("memories.id", ondelete="SET NULL"),
        nullable=True,
    )
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="OPEN", nullable=False)
    created_by_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    resolved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    resolved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )


class MemoryEmbedding(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Vector embedding for semantic memory retrieval via pgvector."""

    __tablename__ = "memory_embeddings"

    memory_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("memories.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    embedding_model: Mapped[str] = mapped_column(String(128), nullable=False)
    embedding_version: Mapped[str] = mapped_column(String(64), default="v1", nullable=False)
    embedding: Mapped[list[float]] = mapped_column(
        Vector(DEFAULT_EMBEDDING_DIM),
        nullable=False,
    )
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)

    memory: Mapped[Memory] = relationship("Memory", back_populates="embeddings")


class AISession(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Persistent AI assistant conversation session."""

    __tablename__ = "ai_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    subject_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    context_type: Mapped[str] = mapped_column(String(32), default="ELDER", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="ACTIVE", nullable=False)
    model_version: Mapped[str | None] = mapped_column(String(128), nullable=True)
    retrieval_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    safety_policy_version: Mapped[str | None] = mapped_column(String(64), nullable=True)


class AIMessage(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Persisted turn inside an AI assistant session."""

    __tablename__ = "ai_messages"

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("ai_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[str] = mapped_column(String(32), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    processing_status: Mapped[str] = mapped_column(String(32), nullable=False)
    intent: Mapped[str | None] = mapped_column(String(64), nullable=True)
    action: Mapped[str | None] = mapped_column(String(32), nullable=True)
    grounding_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    safety_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    model_version: Mapped[str | None] = mapped_column(String(128), nullable=True)
    latency_ms: Mapped[float | None] = mapped_column(Float, nullable=True)


class AIRetrieval(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Audit trail of which memories were retrieved and cited per assistant response."""

    __tablename__ = "ai_retrievals"

    ai_message_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("ai_messages.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    memory_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("memories.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    similarity_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    retrieval_rank: Mapped[int | None] = mapped_column(Integer, nullable=True)
    retrieval_policy_version: Mapped[str] = mapped_column(
        String(64), default="retrieval-v1", nullable=False
    )
    was_used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class AISafetyEvent(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Security and safety event log for guardrails, abstentions, and blocks."""

    __tablename__ = "ai_safety_events"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    ai_session_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("ai_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    ai_message_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("ai_messages.id", ondelete="SET NULL"),
        nullable=True,
    )
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    risk_category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(32), default="MEDIUM", nullable=False)
    decision: Mapped[str] = mapped_column(String(32), nullable=False)
    policy_version: Mapped[str] = mapped_column(String(64), default="safety-v1", nullable=False)
    metadata_payload: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
