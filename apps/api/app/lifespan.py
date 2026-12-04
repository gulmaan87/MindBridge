"""Application Lifespan Context Manager.

Handles graceful startup, resource initialization, and shutdown
without deprecated event decorators.
"""

import asyncio
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.core.config import get_settings
from app.core.logging import logger, setup_logging


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Manage application startup and shutdown events."""
    setup_logging()
    settings = get_settings()

    logger.info(
        "Starting %s [environment=%s, debug=%s]",
        settings.app_name,
        settings.app_env,
        settings.debug,
    )

    # Startup tasks: pre-warm semantic embedder in background when running local SLM
    warmup_task: asyncio.Task[object] | None = None
    if settings.ai_gateway_provider == "slm_local" and settings.app_env != "test":
        from app.integrations.ai.embeddings import get_semantic_embedder

        embedder = get_semantic_embedder(
            model_name=settings.ai_embedding_model,
            device=settings.slm_device,
            dim=settings.embedding_dimension,
        )
        warmup_task = asyncio.create_task(asyncio.to_thread(embedder.embed_batch, ["warmup"]))

    yield

    if warmup_task is not None and not warmup_task.done():
        warmup_task.cancel()

    # Shutdown tasks (graceful connection draining)
    logger.info("Shutting down %s gracefully", settings.app_name)
    from app.db.session import close_db_connection

    await close_db_connection()
