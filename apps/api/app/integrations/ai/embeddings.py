"""Deterministic Local N-Gram Embedding Generator for MindBridge pgvector RAG.

Produces 384-dimensional L2-normalized dense embeddings in pure Python using
word unigrams, bigrams, and character trigrams hashed via BLAKE2b. Preserves
lexical/semantic overlap for cosine similarity search in pgvector without
requiring external API keys or extra model downloads.
"""

from __future__ import annotations

import hashlib
import math
import re

DEFAULT_EMBEDDING_DIM = 384
_TOKEN_RE = re.compile(r"[a-z0-9]+")


def compute_content_hash(text: str) -> str:
    """Return stable SHA-256 hex digest of normalized memory content."""
    normalized = " ".join(text.strip().split())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _extract_features(text: str) -> list[tuple[str, float]]:
    tokens = _TOKEN_RE.findall(text.lower())
    features: list[tuple[str, float]] = []

    for tok in tokens:
        features.append((f"w:{tok}", 1.5))
        if len(tok) >= 3:
            for i in range(len(tok) - 2):
                features.append((f"c:{tok[i : i + 3]}", 0.5))

    for i in range(len(tokens) - 1):
        features.append((f"b:{tokens[i]}_{tokens[i + 1]}", 2.0))

    return features


def compute_local_embedding(text: str, dim: int = DEFAULT_EMBEDDING_DIM) -> list[float]:
    """Compute a deterministic L2-normalized dense embedding vector of length `dim`."""
    vec = [0.0] * dim
    features = _extract_features(text)
    if not features:
        vec[0] = 1.0
        return vec

    for feat, weight in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        val = int.from_bytes(digest, "little")
        idx = val % dim
        sign = 1.0 if ((val >> 63) & 1) == 0 else -1.0
        vec[idx] += sign * weight

    norm = math.sqrt(sum(x * x for x in vec))
    if norm <= 1e-12:
        vec[0] = 1.0
        return vec

    return [round(x / norm, 6) for x in vec]
