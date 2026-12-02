"""Database Models Package for MindBridge.

Exports all SQLAlchemy models so that Alembic and metadata auto-discovery
can detect all table schemas.
(Backend Project Structure §15)
"""

from app.models.consent import Consent, ConsentType
from app.models.memory import (
    AIMessage,
    AIMessageRole,
    AIRetrieval,
    AISafetyEvent,
    AISession,
    Memory,
    MemoryConflict,
    MemoryEmbedding,
    MemorySource,
    MemorySourceType,
    MemoryStatus,
    MemoryVerification,
    VerificationAction,
)
from app.models.relationship import (
    PermissionType,
    Relationship,
    RelationshipPermission,
    RelationshipStatus,
    RelationshipType,
    UserPreference,
)
from app.models.user import Profile, ProfileType, Role, User, UserRole, UserStatus

__all__ = [
    "AIMessage",
    "AIMessageRole",
    "AIRetrieval",
    "AISafetyEvent",
    "AISession",
    "Consent",
    "ConsentType",
    "Memory",
    "MemoryConflict",
    "MemoryEmbedding",
    "MemorySource",
    "MemorySourceType",
    "MemoryStatus",
    "MemoryVerification",
    "PermissionType",
    "Profile",
    "ProfileType",
    "Relationship",
    "RelationshipPermission",
    "RelationshipStatus",
    "RelationshipType",
    "Role",
    "User",
    "UserPreference",
    "UserRole",
    "UserStatus",
    "VerificationAction",
]
