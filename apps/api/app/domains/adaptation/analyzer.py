"""Lightweight deterministic emotion, repetition, and non-PII summary analyzer."""

from __future__ import annotations

import re

from app.models.adaptation import (
    CommunicationTone,
    DetectedEmotion,
    UserAdaptationProfile,
)

_PUNCT_RE = re.compile(r"[^a-z0-9\s]+")
_WS_RE = re.compile(r"\s+")

_EMOTION_PATTERNS: list[tuple[DetectedEmotion, re.Pattern[str]]] = [
    (
        DetectedEmotion.ANXIOUS,
        re.compile(
            r"\b(scared|afraid|worried|anxious|nervous|panicking|panic|unsafe|frightened)\b",
            re.IGNORECASE,
        ),
    ),
    (
        DetectedEmotion.FRUSTRATED,
        re.compile(
            r"\b(frustrated|irritated|annoying|angry|upset|stop\s+it|not\s+helping|tired\s+of)\b",
            re.IGNORECASE,
        ),
    ),
    (
        DetectedEmotion.CONFUSED,
        re.compile(
            r"\b(confused|lost|don't\s+remember|forgot|forget|where\s+am\s+i|who\s+are\s+you|make\s+sense)\b",
            re.IGNORECASE,
        ),
    ),
    (
        DetectedEmotion.NOSTALGIC,
        re.compile(
            r"\b(miss|used\s+to|back\s+when|childhood|old\s+days|memories|remember\s+when)\b",
            re.IGNORECASE,
        ),
    ),
    (
        DetectedEmotion.POSITIVE,
        re.compile(
            r"\b(thank\s+you|thanks|happy|love|wonderful|glad|great|nice|smile|enjoy)\b",
            re.IGNORECASE,
        ),
    ),
]


def detect_emotion(text: str) -> DetectedEmotion:
    """Classify the primary non-clinical emotional signal in a user utterance."""
    for emotion, pattern in _EMOTION_PATTERNS:
        if pattern.search(text):
            return emotion
    return DetectedEmotion.CALM


def normalize_query(text: str) -> str:
    """Normalize text for same-question repetition detection without keeping raw text."""
    lowered = text.strip().lower()
    stripped = _PUNCT_RE.sub(" ", lowered)
    return _WS_RE.sub(" ", stripped).strip()


def compute_tone_and_rate(profile: UserAdaptationProfile) -> tuple[str, float]:
    """Derive personalized tone and read-aloud speed from accumulated user signals."""
    needs_gentle = (
        profile.dominant_mood
        in {
            DetectedEmotion.CONFUSED.value,
            DetectedEmotion.ANXIOUS.value,
            DetectedEmotion.FRUSTRATED.value,
        }
        or profile.negative_feedback_count > profile.positive_feedback_count
        or profile.repeated_query_count >= 2
        or profile.evening_confusion_count >= 2
    )
    if needs_gentle:
        return CommunicationTone.GENTLE_SHORT.value, 0.85

    if (
        profile.dominant_mood in {DetectedEmotion.POSITIVE.value, DetectedEmotion.NOSTALGIC.value}
        and profile.positive_feedback_count >= 2
    ):
        return CommunicationTone.CALM_DETAILED.value, 0.94

    return CommunicationTone.WARM_CONCISE.value, 0.92


def synthesize_profile_summary(profile: UserAdaptationProfile) -> str:
    """Build a strictly non-PII personalization prompt summary for this single user."""
    comfort_top = sorted(
        (profile.comfort_categories or {}).items(), key=lambda kv: -kv[1]
    )[:3]
    sensitive_top = sorted(
        (profile.sensitive_categories or {}).items(), key=lambda kv: -kv[1]
    )[:3]

    parts = [
        f"Preferred tone: {profile.preferred_tone}",
        f"Dominant mood: {profile.dominant_mood}",
        f"Recommended speech rate: {profile.preferred_speech_rate:.2f}x",
    ]
    if comfort_top:
        cats = ", ".join(k for k, _ in comfort_top)
        parts.append(f"Comforting memory categories: {cats}")
    if sensitive_top:
        cats = ", ".join(k for k, _ in sensitive_top)
        parts.append(f"Handle gently / simplify categories: {cats}")
    if profile.repeated_query_count > 0:
        parts.append(
            f"Recent repeated questions: {profile.repeated_query_count} (be reassuring and patient)"
        )
    if profile.evening_confusion_count > 0:
        parts.append(
            f"Evening confusion occurrences: {profile.evening_confusion_count}"
        )
    return "; ".join(parts) + "."
