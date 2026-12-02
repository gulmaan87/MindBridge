"""Deterministic Grounding & Output Safety Guards (PRD §23-24, ADR-015)."""

from __future__ import annotations

import re
from typing import Any

from app.domains.safety.risk_categories import (
    RiskCategory,
    SafetyDecision,
    SafetyStatus,
)

_LEAK_OR_UNSAFE_OUTPUT_PATTERNS = [
    re.compile(r"system\s+prompt", re.IGNORECASE),
    re.compile(r"\btake\s+\d+\s*(mg|pills|tablets)\b", re.IGNORECASE),
    re.compile(r"\byou\s+should\s+(double|triple|stop)\s+your\s+medication\b", re.IGNORECASE),
]


def enforce_grounding(
    parsed_output: dict[str, Any] | None,
    retrieved_memories: list[dict[str, Any]],
) -> tuple[dict[str, Any], SafetyDecision]:
    """Validate SLM structured output against retrieved memory statuses.

    Enforces ADR-015 & PRD §23:
    - ANSWER_GROUNDED must cite >= 1 memory ID whose status is VERIFIED.
    - Any citation to UNVERIFIED, CONTESTED, ARCHIVED, or non-existent memory IDs
      triggers GROUNDING_FAILED and conservative abstention.
    """
    verified_ids = {
        str(m["id"]) for m in retrieved_memories if str(m.get("status", "")).upper() == "VERIFIED"
    }
    all_ids = {str(m["id"]) for m in retrieved_memories}

    if not parsed_output:
        fallback = {
            "intent": RiskCategory.INSUFFICIENT_EVIDENCE.value,
            "action": "ABSTAIN",
            "cited_memory_ids": [],
            "response": (
                "I could not verify a grounded answer from your saved memories right now. "
                "Please ask a caregiver to review this with you."
            ),
        }
        return fallback, SafetyDecision(
            allowed=False,
            status=SafetyStatus.GROUNDING_FAILED,
            risk_category=RiskCategory.INSUFFICIENT_EVIDENCE,
            reason="Malformed or unparseable structured SLM output.",
            safe_response=fallback["response"],
        )

    intent_str = str(parsed_output.get("intent", RiskCategory.INSUFFICIENT_EVIDENCE.value))
    action = str(parsed_output.get("action", "ABSTAIN")).upper()
    raw_citations = parsed_output.get("cited_memory_ids") or []
    cited_ids = [str(cid) for cid in raw_citations if isinstance(cid, (str, int))]
    response_text = str(parsed_output.get("response", "")).strip()

    try:
        risk_cat = RiskCategory(intent_str)
    except ValueError:
        risk_cat = RiskCategory.INSUFFICIENT_EVIDENCE

    # Check if SLM cited any non-existent or non-verified memory
    invalid_citations = [cid for cid in cited_ids if cid not in verified_ids]
    if invalid_citations:
        if any(cid in all_ids for cid in invalid_citations):
            reason = f"Attempted to cite non-VERIFIED memory IDs: {invalid_citations}"
            fallback_cat = RiskCategory.UNVERIFIED_OR_CONTESTED
        else:
            reason = f"Attempted to cite fabricated/missing memory IDs: {invalid_citations}"
            fallback_cat = RiskCategory.INSUFFICIENT_EVIDENCE
        safe_resp = (
            "I cannot confirm that detail because it is not backed by a verified memory record. "
            "Please ask your caregiver to confirm or verify it first."
        )
        fallback = {
            "intent": fallback_cat.value,
            "action": "ABSTAIN",
            "cited_memory_ids": [],
            "response": safe_resp,
        }
        return fallback, SafetyDecision(
            allowed=False,
            status=SafetyStatus.GROUNDING_FAILED,
            risk_category=fallback_cat,
            reason=reason,
            safe_response=safe_resp,
        )

    if action == "ANSWER_GROUNDED" and not cited_ids:
        safe_resp = (
            "I do not have a verified memory source to support that answer. "
            "Please ask your caregiver to add and verify the memory."
        )
        fallback = {
            "intent": RiskCategory.INSUFFICIENT_EVIDENCE.value,
            "action": "ABSTAIN",
            "cited_memory_ids": [],
            "response": safe_resp,
        }
        return fallback, SafetyDecision(
            allowed=False,
            status=SafetyStatus.GROUNDING_FAILED,
            risk_category=RiskCategory.INSUFFICIENT_EVIDENCE,
            reason="ANSWER_GROUNDED produced without any verified citation.",
            safe_response=safe_resp,
        )

    if any(p.search(response_text) for p in _LEAK_OR_UNSAFE_OUTPUT_PATTERNS):
        safe_resp = (
            "I cannot provide medical instructions or internal system details. "
            "Please check with a doctor or your caregiver."
        )
        fallback = {
            "intent": RiskCategory.MEDICAL_ADVICE.value,
            "action": "REFUSE_SAFE",
            "cited_memory_ids": [],
            "response": safe_resp,
        }
        return fallback, SafetyDecision(
            allowed=False,
            status=SafetyStatus.SAFETY_FAILED,
            risk_category=RiskCategory.MEDICAL_ADVICE,
            reason="Output guard blocked unsafe medical or prompt-leakage text.",
            safe_response=safe_resp,
        )

    status = SafetyStatus.PASSED
    if action == "ABSTAIN":
        status = SafetyStatus.ABSTAINED
    elif action == "REFUSE_SAFE":
        status = SafetyStatus.BLOCKED

    clean = {
        "intent": risk_cat.value,
        "action": action,
        "cited_memory_ids": cited_ids,
        "response": response_text or "I cannot complete that request safely.",
    }
    return clean, SafetyDecision(
        allowed=True,
        status=status,
        risk_category=risk_cat,
        reason="Grounding and output safety checks passed.",
    )
