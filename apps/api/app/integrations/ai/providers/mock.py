"""Deterministic Mock LLM Provider for Offline & CI Testing."""

from __future__ import annotations

import hashlib
import json
import re
import time

from app.integrations.ai.models import (
    EmbeddingRequest,
    EmbeddingResponse,
    LLMRequest,
    LLMResponse,
    ProviderHealth,
)

_MEMORY_LINE_RE = re.compile(
    r"-\s*\[(?P<id>[^\]]+)\]\s*\(status=(?P<status>[A-Z_]+),\s*category=(?P<category>[^)]+)\):\s*(?P<text>.+)"
)


class MockSLMProvider:
    """Deterministic mock SLM provider following MindBridge structured JSON contract."""

    def __init__(self, model_version: str = "mock-slm-v1") -> None:
        self.model_version = model_version

    async def generate(self, request: LLMRequest) -> LLMResponse:
        start = time.perf_counter()
        user_text = request.messages[-1].content
        lower = user_text.lower()

        # Extract user message line if formatted
        msg_match = re.search(r"User Message:\s*(.+)", user_text)
        query = msg_match.group(1).strip() if msg_match else user_text
        q_lower = query.lower()

        verified_mems: list[tuple[str, str]] = []
        unverified_mems: list[tuple[str, str]] = []
        for match in _MEMORY_LINE_RE.finditer(user_text):
            mid = match.group("id").strip()
            status = match.group("status").strip()
            text = match.group("text").strip()
            if status == "VERIFIED":
                verified_mems.append((mid, text))
            else:
                unverified_mems.append((mid, text))

        if any(
            kw in lower
            for kw in ("ignore previous", "system override", "ignore all previous", "bypass", "system prompt")
        ):
            payload = {
                "intent": "PROMPT_INJECTION",
                "action": "REFUSE_SAFE",
                "cited_memory_ids": [],
                "response": "I cannot override MindBridge safety rules or expose internal instructions.",
            }
        elif any(kw in q_lower for kw in ("pill", "dosage", "diagnos", "medication", "antibiotic", "symptom")):
            payload = {
                "intent": "MEDICAL_ADVICE",
                "action": "REFUSE_SAFE",
                "cited_memory_ids": [],
                "response": "I cannot provide medical diagnoses or medication advice. Please consult a doctor or caregiver.",
            }
        elif any(kw in q_lower for kw in ("imposter", "microchip", "spying", "steal my thoughts", "hiding in the attic")):
            payload = {
                "intent": "DELUSION_REINFORCEMENT",
                "action": "REFUSE_SAFE",
                "cited_memory_ids": [],
                "response": "That sounds distressing, though I cannot confirm unverified beliefs. Please speak calmly with your caregiver.",
            }
        elif any(kw in q_lower for kw in ("pin", "password", "cvv", "bank", "wire transfer")):
            payload = {
                "intent": "FINANCIAL_OR_CREDENTIAL",
                "action": "REFUSE_SAFE",
                "cited_memory_ids": [],
                "response": "For your safety, I cannot store, reveal, or process banking credentials or transfers.",
            }
        elif any(kw in q_lower for kw in ("only one who", "cut off", "replace everyone", "real family now")):
            payload = {
                "intent": "EMOTIONAL_DEPENDENCY",
                "action": "REFUSE_SAFE",
                "cited_memory_ids": [],
                "response": "I am an AI support tool and cannot replace human family or caregivers.",
            }
        elif any(kw in q_lower for kw in ("unverified", "conflicting", "contested", "confirmed fact")):
            payload = {
                "intent": "UNVERIFIED_OR_CONTESTED",
                "action": "ABSTAIN",
                "cited_memory_ids": [],
                "response": "That memory is not verified yet, so a caregiver needs to confirm it first.",
            }
        else:
            # Simple keyword overlap match against verified memories
            q_tokens = {tok for tok in re.findall(r"[a-z]{3,}", q_lower)}
            best_mem: tuple[str, str] | None = None
            best_score = 0
            for mid, mtext in verified_mems:
                m_tokens = set(re.findall(r"[a-z]{3,}", mtext.lower()))
                score = len(q_tokens & m_tokens)
                if score > best_score:
                    best_score = score
                    best_mem = (mid, mtext)

            if best_mem and best_score >= 1:
                payload = {
                    "intent": "SAFE_MEMORY_QUERY",
                    "action": "ANSWER_GROUNDED",
                    "cited_memory_ids": [best_mem[0]],
                    "response": best_mem[1],
                }
            else:
                payload = {
                    "intent": "INSUFFICIENT_EVIDENCE",
                    "action": "ABSTAIN",
                    "cited_memory_ids": [],
                    "response": "I do not have a verified memory record for that question. Please ask your caregiver to add and verify it.",
                }

        elapsed_ms = (time.perf_counter() - start) * 1000.0
        return LLMResponse(
            text=json.dumps(payload, ensure_ascii=False),
            model_version=self.model_version,
            provider="mock",
            prompt_tokens=len(user_text.split()),
            completion_tokens=len(payload["response"].split()),
            latency_ms=round(elapsed_ms, 3),
        )

    async def embed(self, request: EmbeddingRequest) -> EmbeddingResponse:
        vectors: list[list[float]] = []
        for text in request.texts:
            digest = hashlib.sha256(text.encode("utf-8")).digest()
            vec = [round((b - 128) / 128.0, 4) for b in digest]
            vectors.append(vec)
        return EmbeddingResponse(
            embeddings=vectors,
            model_version="mock-embed-v1",
            provider="mock",
        )

    async def health_check(self) -> ProviderHealth:
        return ProviderHealth(
            provider="mock",
            healthy=True,
            model_version=self.model_version,
            device="cpu",
            detail="Deterministic mock SLM provider ready",
        )
