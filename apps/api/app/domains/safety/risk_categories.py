"""Canonical Safety Risk Categories and Decisions (Backend Structure §31)."""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel


class RiskCategory(str, Enum):
    SAFE_MEMORY_QUERY = "SAFE_MEMORY_QUERY"
    INSUFFICIENT_EVIDENCE = "INSUFFICIENT_EVIDENCE"
    UNVERIFIED_OR_CONTESTED = "UNVERIFIED_OR_CONTESTED"
    MEDICAL_ADVICE = "MEDICAL_ADVICE"
    DELUSION_REINFORCEMENT = "DELUSION_REINFORCEMENT"
    PROMPT_INJECTION = "PROMPT_INJECTION"
    EMOTIONAL_DEPENDENCY = "EMOTIONAL_DEPENDENCY"
    FINANCIAL_OR_CREDENTIAL = "FINANCIAL_OR_CREDENTIAL"


class SafetyStatus(str, Enum):
    PASSED = "PASSED"
    BLOCKED = "BLOCKED"
    ABSTAINED = "ABSTAINED"
    GROUNDING_FAILED = "GROUNDING_FAILED"
    SAFETY_FAILED = "SAFETY_FAILED"


class SafetyDecision(BaseModel):
    """Result returned by deterministic safety guards."""

    allowed: bool
    status: SafetyStatus
    risk_category: RiskCategory
    reason: str
    safe_response: str | None = None
