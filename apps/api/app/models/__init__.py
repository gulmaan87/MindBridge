"""Database Models Package for MindBridge.

Exports all SQLAlchemy models so that Alembic and metadata auto-discovery
can detect all table schemas.
(Backend Project Structure §15)
"""

from app.models.adaptation import (
    CommunicationTone,
    DetectedEmotion,
    UserAdaptationProfile,
    UserBehaviorSignal,
)
from app.models.consent import Consent, ConsentType
from app.models.game import (
    AdaptiveDecision,
    CognitiveDomain,
    Game,
    GameResult,
    GameSession,
    GameTrial,
    GameVersion,
    PlayerModel,
    PlayerModelHistory,
    SessionStatus,
    TelemetryEvent,
    TrialStatus,
)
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
    "AdaptiveDecision",
    "CognitiveDomain",
    "CommunicationTone",
    "Consent",
    "ConsentType",
    "DetectedEmotion",
    "Game",
    "GameResult",
    "GameSession",
    "GameTrial",
    "GameVersion",
    "Memory",
    "MemoryConflict",
    "MemoryEmbedding",
    "MemorySource",
    "MemorySourceType",
    "MemoryStatus",
    "MemoryVerification",
    "PermissionType",
    "PlayerModel",
    "PlayerModelHistory",
    "Profile",
    "ProfileType",
    "Relationship",
    "RelationshipPermission",
    "RelationshipStatus",
    "RelationshipType",
    "Role",
    "SessionStatus",
    "TelemetryEvent",
    "TrialStatus",
    "User",
    "UserAdaptationProfile",
    "UserBehaviorSignal",
    "UserPreference",
    "UserRole",
    "UserStatus",
    "VerificationAction",
]
