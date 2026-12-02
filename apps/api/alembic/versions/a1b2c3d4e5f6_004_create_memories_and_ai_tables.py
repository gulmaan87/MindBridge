"""004_create_memories_and_ai_tables

Revision ID: a1b2c3d4e5f6
Revises: 7676baa6061d
Create Date: 2026-12-02 19:36:00.000000

"""

from collections.abc import Sequence

import pgvector.sqlalchemy
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a1b2c3d4e5f6"
down_revision: str | Sequence[str] | None = "7676baa6061d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create memories, provenance, verification, conflict, pgvector embeddings, and AI audit tables."""
    # 1. memories
    op.create_table(
        "memories",
        sa.Column("owner_user_id", sa.UUID(), nullable=False),
        sa.Column("created_by_user_id", sa.UUID(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=True),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("memory_type", sa.String(length=64), nullable=False),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_memories_created_by_user_id"), "memories", ["created_by_user_id"], unique=False)
    op.create_index(op.f("ix_memories_id"), "memories", ["id"], unique=False)
    op.create_index(op.f("ix_memories_memory_type"), "memories", ["memory_type"], unique=False)
    op.create_index(op.f("ix_memories_owner_user_id"), "memories", ["owner_user_id"], unique=False)
    op.create_index(op.f("ix_memories_status"), "memories", ["status"], unique=False)

    # 2. memory_sources
    op.create_table(
        "memory_sources",
        sa.Column("memory_id", sa.UUID(), nullable=False),
        sa.Column("source_type", sa.String(length=32), nullable=False),
        sa.Column("source_user_id", sa.UUID(), nullable=True),
        sa.Column("object_key", sa.Text(), nullable=True),
        sa.Column("source_reference", sa.Text(), nullable=True),
        sa.Column("provenance_metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["memory_id"], ["memories.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_memory_sources_id"), "memory_sources", ["id"], unique=False)
    op.create_index(op.f("ix_memory_sources_memory_id"), "memory_sources", ["memory_id"], unique=False)

    # 3. memory_verifications
    op.create_table(
        "memory_verifications",
        sa.Column("memory_id", sa.UUID(), nullable=False),
        sa.Column("actor_user_id", sa.UUID(), nullable=False),
        sa.Column("previous_status", sa.String(length=32), nullable=False),
        sa.Column("new_status", sa.String(length=32), nullable=False),
        sa.Column("action", sa.String(length=32), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["memory_id"], ["memories.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_memory_verifications_id"), "memory_verifications", ["id"], unique=False)
    op.create_index(op.f("ix_memory_verifications_memory_id"), "memory_verifications", ["memory_id"], unique=False)

    # 4. memory_conflicts
    op.create_table(
        "memory_conflicts",
        sa.Column("memory_id", sa.UUID(), nullable=False),
        sa.Column("conflicting_memory_id", sa.UUID(), nullable=True),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("created_by_user_id", sa.UUID(), nullable=False),
        sa.Column("resolved_by_user_id", sa.UUID(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["conflicting_memory_id"], ["memories.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["memory_id"], ["memories.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["resolved_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_memory_conflicts_id"), "memory_conflicts", ["id"], unique=False)
    op.create_index(op.f("ix_memory_conflicts_memory_id"), "memory_conflicts", ["memory_id"], unique=False)

    # 5. memory_embeddings (pgvector 384-d + HNSW cosine index)
    op.create_table(
        "memory_embeddings",
        sa.Column("memory_id", sa.UUID(), nullable=False),
        sa.Column("embedding_model", sa.String(length=128), nullable=False),
        sa.Column("embedding_version", sa.String(length=64), nullable=False),
        sa.Column("embedding", pgvector.sqlalchemy.vector.VECTOR(dim=384), nullable=False),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["memory_id"], ["memories.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_memory_embeddings_content_hash"), "memory_embeddings", ["content_hash"], unique=False)
    op.create_index(op.f("ix_memory_embeddings_id"), "memory_embeddings", ["id"], unique=False)
    op.create_index(op.f("ix_memory_embeddings_memory_id"), "memory_embeddings", ["memory_id"], unique=False)
    op.execute(
        "CREATE INDEX ix_memory_embeddings_vector "
        "ON memory_embeddings USING hnsw (embedding vector_cosine_ops);"
    )

    # 6. ai_sessions
    op.create_table(
        "ai_sessions",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("subject_user_id", sa.UUID(), nullable=False),
        sa.Column("context_type", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("model_version", sa.String(length=128), nullable=True),
        sa.Column("retrieval_version", sa.String(length=64), nullable=True),
        sa.Column("safety_policy_version", sa.String(length=64), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["subject_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_ai_sessions_id"), "ai_sessions", ["id"], unique=False)
    op.create_index(op.f("ix_ai_sessions_subject_user_id"), "ai_sessions", ["subject_user_id"], unique=False)
    op.create_index(op.f("ix_ai_sessions_user_id"), "ai_sessions", ["user_id"], unique=False)

    # 7. ai_messages
    op.create_table(
        "ai_messages",
        sa.Column("session_id", sa.UUID(), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("processing_status", sa.String(length=32), nullable=False),
        sa.Column("intent", sa.String(length=64), nullable=True),
        sa.Column("action", sa.String(length=32), nullable=True),
        sa.Column("grounding_status", sa.String(length=32), nullable=True),
        sa.Column("safety_status", sa.String(length=32), nullable=True),
        sa.Column("model_version", sa.String(length=128), nullable=True),
        sa.Column("latency_ms", sa.Float(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["session_id"], ["ai_sessions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_ai_messages_id"), "ai_messages", ["id"], unique=False)
    op.create_index(op.f("ix_ai_messages_session_id"), "ai_messages", ["session_id"], unique=False)

    # 8. ai_retrievals
    op.create_table(
        "ai_retrievals",
        sa.Column("ai_message_id", sa.UUID(), nullable=False),
        sa.Column("memory_id", sa.UUID(), nullable=True),
        sa.Column("similarity_score", sa.Float(), nullable=True),
        sa.Column("retrieval_rank", sa.Integer(), nullable=True),
        sa.Column("retrieval_policy_version", sa.String(length=64), nullable=False),
        sa.Column("was_used", sa.Boolean(), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["ai_message_id"], ["ai_messages.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["memory_id"], ["memories.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_ai_retrievals_ai_message_id"), "ai_retrievals", ["ai_message_id"], unique=False)
    op.create_index(op.f("ix_ai_retrievals_id"), "ai_retrievals", ["id"], unique=False)
    op.create_index(op.f("ix_ai_retrievals_memory_id"), "ai_retrievals", ["memory_id"], unique=False)

    # 9. ai_safety_events
    op.create_table(
        "ai_safety_events",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("ai_session_id", sa.UUID(), nullable=True),
        sa.Column("ai_message_id", sa.UUID(), nullable=True),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("risk_category", sa.String(length=64), nullable=False),
        sa.Column("severity", sa.String(length=32), nullable=False),
        sa.Column("decision", sa.String(length=32), nullable=False),
        sa.Column("policy_version", sa.String(length=64), nullable=False),
        sa.Column("metadata_payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["ai_message_id"], ["ai_messages.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["ai_session_id"], ["ai_sessions.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_ai_safety_events_id"), "ai_safety_events", ["id"], unique=False)
    op.create_index(op.f("ix_ai_safety_events_risk_category"), "ai_safety_events", ["risk_category"], unique=False)
    op.create_index(op.f("ix_ai_safety_events_user_id"), "ai_safety_events", ["user_id"], unique=False)


def downgrade() -> None:
    """Drop AI and Memory tables."""
    op.drop_index(op.f("ix_ai_safety_events_user_id"), table_name="ai_safety_events")
    op.drop_index(op.f("ix_ai_safety_events_risk_category"), table_name="ai_safety_events")
    op.drop_index(op.f("ix_ai_safety_events_id"), table_name="ai_safety_events")
    op.drop_table("ai_safety_events")

    op.drop_index(op.f("ix_ai_retrievals_memory_id"), table_name="ai_retrievals")
    op.drop_index(op.f("ix_ai_retrievals_id"), table_name="ai_retrievals")
    op.drop_index(op.f("ix_ai_retrievals_ai_message_id"), table_name="ai_retrievals")
    op.drop_table("ai_retrievals")

    op.drop_index(op.f("ix_ai_messages_session_id"), table_name="ai_messages")
    op.drop_index(op.f("ix_ai_messages_id"), table_name="ai_messages")
    op.drop_table("ai_messages")

    op.drop_index(op.f("ix_ai_sessions_user_id"), table_name="ai_sessions")
    op.drop_index(op.f("ix_ai_sessions_subject_user_id"), table_name="ai_sessions")
    op.drop_index(op.f("ix_ai_sessions_id"), table_name="ai_sessions")
    op.drop_table("ai_sessions")

    op.execute("DROP INDEX IF EXISTS ix_memory_embeddings_vector;")
    op.drop_index(op.f("ix_memory_embeddings_memory_id"), table_name="memory_embeddings")
    op.drop_index(op.f("ix_memory_embeddings_id"), table_name="memory_embeddings")
    op.drop_index(op.f("ix_memory_embeddings_content_hash"), table_name="memory_embeddings")
    op.drop_table("memory_embeddings")

    op.drop_index(op.f("ix_memory_conflicts_memory_id"), table_name="memory_conflicts")
    op.drop_index(op.f("ix_memory_conflicts_id"), table_name="memory_conflicts")
    op.drop_table("memory_conflicts")

    op.drop_index(op.f("ix_memory_verifications_memory_id"), table_name="memory_verifications")
    op.drop_index(op.f("ix_memory_verifications_id"), table_name="memory_verifications")
    op.drop_table("memory_verifications")

    op.drop_index(op.f("ix_memory_sources_memory_id"), table_name="memory_sources")
    op.drop_index(op.f("ix_memory_sources_id"), table_name="memory_sources")
    op.drop_table("memory_sources")

    op.drop_index(op.f("ix_memories_status"), table_name="memories")
    op.drop_index(op.f("ix_memories_owner_user_id"), table_name="memories")
    op.drop_index(op.f("ix_memories_memory_type"), table_name="memories")
    op.drop_index(op.f("ix_memories_id"), table_name="memories")
    op.drop_index(op.f("ix_memories_created_by_user_id"), table_name="memories")
    op.drop_table("memories")
