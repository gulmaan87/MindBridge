"""Provider-Agnostic LLM Interface Protocol (ADR-009)."""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from app.integrations.ai.models import (
    EmbeddingRequest,
    EmbeddingResponse,
    LLMRequest,
    LLMResponse,
    ProviderHealth,
)


@runtime_checkable
class LLMProvider(Protocol):
    """Protocol implemented by all MindBridge LLM/SLM providers."""

    async def generate(self, request: LLMRequest) -> LLMResponse:
        """Generate a completion from structured chat messages."""
        ...

    async def embed(self, request: EmbeddingRequest) -> EmbeddingResponse:
        """Generate dense vector embeddings for retrieval."""
        ...

    async def health_check(self) -> ProviderHealth:
        """Report provider readiness and loaded model version."""
        ...
