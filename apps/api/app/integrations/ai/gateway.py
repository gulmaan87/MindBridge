"""Centralized AI Gateway (ADR-008, ADR-009, API Contract v2 §43)."""

from __future__ import annotations

import asyncio

from app.core.config import Settings, get_settings
from app.integrations.ai.models import (
    EmbeddingRequest,
    EmbeddingResponse,
    LLMRequest,
    LLMResponse,
    ProviderHealth,
)
from app.integrations.ai.providers.base import LLMProvider
from app.integrations.ai.providers.mock import MockSLMProvider
from app.integrations.ai.providers.slm_local import LocalSLMProvider


class AIGatewayError(RuntimeError):
    """Raised when the AI Gateway fails or times out."""


class AIGateway:
    """Centralized AI Gateway controlling provider selection, timeouts, and telemetry."""

    def __init__(
        self,
        provider: LLMProvider,
        timeout_seconds: float = 30.0,
    ) -> None:
        self._provider = provider
        self._timeout_seconds = timeout_seconds

    @classmethod
    def from_settings(cls, settings: Settings | None = None) -> AIGateway:
        cfg = settings or get_settings()
        provider_name = cfg.ai_gateway_provider.lower().strip()
        if provider_name == "slm_local":
            provider: LLMProvider = LocalSLMProvider(
                base_model_name=cfg.slm_base_model,
                adapter_path=cfg.slm_adapter_path,
                device=cfg.slm_device,
                embedding_model_name=cfg.ai_embedding_model,
                embedding_dim=cfg.embedding_dimension,
            )
        elif provider_name == "mock":
            provider = MockSLMProvider()
        else:
            raise ValueError(
                f"Unsupported AI_GATEWAY_PROVIDER '{cfg.ai_gateway_provider}'. "
                "Expected 'mock' or 'slm_local'."
            )
        return cls(provider=provider, timeout_seconds=cfg.slm_timeout_seconds)

    async def generate(self, request: LLMRequest) -> LLMResponse:
        """Execute provider generation with bounded timeout."""
        try:
            return await asyncio.wait_for(
                self._provider.generate(request), timeout=self._timeout_seconds
            )
        except TimeoutError as exc:
            raise AIGatewayError(
                f"AI provider timed out after {self._timeout_seconds}s"
            ) from exc

    async def embed(self, request: EmbeddingRequest) -> EmbeddingResponse:
        return await self._provider.embed(request)

    async def health_check(self) -> ProviderHealth:
        return await self._provider.health_check()
