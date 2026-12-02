"""Provider-agnostic AI Gateway Request and Response Models (ADR-009)."""

from __future__ import annotations

from pydantic import BaseModel, Field


class LLMMessage(BaseModel):
    """Single chat message passed to an LLM/SLM provider."""

    role: str = Field(..., pattern="^(system|user|assistant)$")
    content: str = Field(..., min_length=1)


class LLMRequest(BaseModel):
    """Normalized generation request accepted by all LLMProvider implementations."""

    messages: list[LLMMessage] = Field(..., min_length=1)
    max_new_tokens: int = Field(default=256, ge=1, le=2048)
    temperature: float = Field(default=0.0, ge=0.0, le=2.0)
    request_id: str | None = None


class LLMResponse(BaseModel):
    """Normalized generation response returned by an LLMProvider."""

    text: str
    model_version: str
    provider: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    latency_ms: float = 0.0
    peak_vram_mb: float | None = None


class EmbeddingRequest(BaseModel):
    """Normalized embedding request."""

    texts: list[str] = Field(..., min_length=1)


class EmbeddingResponse(BaseModel):
    """Normalized embedding response."""

    embeddings: list[list[float]]
    model_version: str
    provider: str


class ProviderHealth(BaseModel):
    """Health report from an AI provider."""

    provider: str
    healthy: bool
    model_version: str
    device: str = "cpu"
    detail: str = "ok"
