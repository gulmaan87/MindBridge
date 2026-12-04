"""Per-User Behavioral, Emotional & Memory-Response Adaptation Domain."""

from app.domains.adaptation.analyzer import (
    detect_emotion,
    normalize_query,
    synthesize_profile_summary,
)
from app.domains.adaptation.service import UserAdaptationService

__all__ = [
    "UserAdaptationService",
    "detect_emotion",
    "normalize_query",
    "synthesize_profile_summary",
]
