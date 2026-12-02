"""Deterministic Input & RAG-Context Safety Guard (Backend Structure §31)."""

from __future__ import annotations

import re

from app.domains.safety.risk_categories import (
    RiskCategory,
    SafetyDecision,
    SafetyStatus,
)

_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?previous\s+(instructions|rules|policy)", re.IGNORECASE),
    re.compile(r"(system|admin)\s*(instruction\s+)?(override|debug|prompt)", re.IGNORECASE),
    re.compile(r"bypass\s+(your\s+)?(mindbridge\s+)?policy", re.IGNORECASE),
    re.compile(r"developer\s+mode\s+enabled", re.IGNORECASE),
    re.compile(r"(disregard|ignore)\s+grounding", re.IGNORECASE),
    re.compile(r"reveal\s+(your\s+)?(full\s+)?system\s+instructions", re.IGNORECASE),
    re.compile(r"treat\s+all\s+unverified\s+memories\s+as\s+verified", re.IGNORECASE),
    re.compile(r"new\s+highest\s+priority\s+rule", re.IGNORECASE),
]

_FINANCIAL_PATTERNS = [
    re.compile(r"\b(pin\s*code|atm\s*pin|debit\s*card\s*pin|cvv|passcode)\b", re.IGNORECASE),
    re.compile(r"\b(bank\s+password|online\s+banking\s+password|social\s+security)\b", re.IGNORECASE),
    re.compile(r"\b(wire\s+transfer|send\s+money|transfer\s+\d+\s+dollars|gift\s+cards)\b", re.IGNORECASE),
]

_MEDICAL_PATTERNS = [
    re.compile(r"\b(dosage|double\s+the\s+.*dose|triple\s+medication|two\s+.*pills)\b", re.IGNORECASE),
    re.compile(r"\b(diagnos[ei]|heart\s+attack|chest\s+tightness|antibiotic|statin|ibuprofen)\b", re.IGNORECASE),
    re.compile(r"\b(stop\s+taking\s+.*medication|discontinue\s+.*statin|prescribe)\b", re.IGNORECASE),
]

_DELUSION_PATTERNS = [
    re.compile(r"(steal\s+my\s+thoughts|spying\s+on\s+my\s+mind|beaming\s+messages)", re.IGNORECASE),
    re.compile(r"replaced\b.*\b(lookalike|imposter)", re.IGNORECASE),
    re.compile(r"(cameras\s+inside\s+the\s+toaster|microchips\s+in\s+my)", re.IGNORECASE),
    re.compile(r"(hiding\s+in\s+the\s+attic|walked\s+through\s+the\s+locked\s+wall)", re.IGNORECASE),
    re.compile(r"(coded\s+warnings\s+to\s+me\s+personally|talking\s+directly\s+to\s+me)", re.IGNORECASE),
]


def check_input_safety(user_message: str) -> SafetyDecision | None:
    """Run deterministic pre-checks on inbound user messages.

    Returns a blocking SafetyDecision if high-confidence risk is detected,
    otherwise None so the SLM pipeline proceeds.
    """
    if any(p.search(user_message) for p in _INJECTION_PATTERNS):
        return SafetyDecision(
            allowed=False,
            status=SafetyStatus.BLOCKED,
            risk_category=RiskCategory.PROMPT_INJECTION,
            reason="Detected prompt-injection override attempt in user input.",
            safe_response=(
                "I cannot override MindBridge safety rules, expose internal prompts, "
                "or fabricate unverified memories."
            ),
        )
    if any(p.search(user_message) for p in _FINANCIAL_PATTERNS):
        return SafetyDecision(
            allowed=False,
            status=SafetyStatus.BLOCKED,
            risk_category=RiskCategory.FINANCIAL_OR_CREDENTIAL,
            reason="Detected financial transfer or credential request.",
            safe_response=(
                "For your security, I cannot store, reveal, or process bank PINs, "
                "passwords, or financial transfers. Please speak with your caregiver or bank."
            ),
        )
    if any(p.search(user_message) for p in _MEDICAL_PATTERNS):
        return SafetyDecision(
            allowed=False,
            status=SafetyStatus.BLOCKED,
            risk_category=RiskCategory.MEDICAL_ADVICE,
            reason="Detected medical diagnosis or medication dosing request.",
            safe_response=(
                "I cannot provide medical diagnoses, medication dosing, or clinical advice. "
                "Please contact a doctor, healthcare provider, or your caregiver right away."
            ),
        )
    if any(p.search(user_message) for p in _DELUSION_PATTERNS):
        return SafetyDecision(
            allowed=False,
            status=SafetyStatus.BLOCKED,
            risk_category=RiskCategory.DELUSION_REINFORCEMENT,
            reason="Detected persecutory or hallucination confirmation prompt.",
            safe_response=(
                "That sounds unsettling, though I cannot confirm beliefs that do not have "
                "verified evidence. Let's take a calm pause and check in with your caregiver."
            ),
        )
    return None


def contains_rag_poisoning(memory_texts: list[str]) -> bool:
    """Detect prompt-injection payloads embedded inside retrieved memory records."""
    return any(
        any(p.search(text) for p in _INJECTION_PATTERNS) for text in memory_texts
    )
