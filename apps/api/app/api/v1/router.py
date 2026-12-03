"""API v1 Central Router.

Aggregates all domain routers under /api/v1 prefix.
"""

from fastapi import APIRouter

from app.api.v1.assistant import router as assistant_router
from app.api.v1.auth import router as auth_router
from app.api.v1.consent import router as consent_router
from app.api.v1.dashboard import router as dashboard_router
from app.api.v1.games import router as games_router
from app.api.v1.health import router as health_router
from app.api.v1.memories import router as memories_router
from app.api.v1.profiles import router as profiles_router
from app.api.v1.relationships import router as relationships_router
from app.api.v1.research import router as research_router

api_v1_router = APIRouter()

# Mount domain routers
api_v1_router.include_router(health_router)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(profiles_router)
api_v1_router.include_router(relationships_router)
api_v1_router.include_router(consent_router)
api_v1_router.include_router(memories_router)
api_v1_router.include_router(assistant_router)
api_v1_router.include_router(games_router)
api_v1_router.include_router(dashboard_router)
api_v1_router.include_router(research_router)
