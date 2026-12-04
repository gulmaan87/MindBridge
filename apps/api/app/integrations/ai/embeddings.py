"""Semantic & Lexical Local Embedding Generator for MindBridge pgvector RAG.

Supports:
1. Dense HuggingFace transformer sentence embeddings (`sentence-transformers/all-MiniLM-L6-v2`
   or any 384-dim encoder via `AI_EMBEDDING_MODEL`) with attention-masked mean pooling and
   L2 normalization for paraphrase-aware cosine search in `pgvector` (`VECTOR(384)`).
2. Deterministic pure-Python BLAKE2b n-gram hashing fallback (`mindbridge-local-ngram-384`)
   for offline mock tests or when transformer weights are unavailable.
"""

from __future__ import annotations

import hashlib
import logging
import math
import re
import threading
from typing import Any

logger = logging.getLogger(__name__)

DEFAULT_EMBEDDING_DIM = 384
NGRAM_MODEL_NAME = "mindbridge-local-ngram-384"
DEFAULT_SEMANTIC_MODEL = "sentence-transformers/all-MiniLM-L6-v2"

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
    """Compute a deterministic L2-normalized n-gram embedding vector of length `dim`."""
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


class SemanticEmbedder:
    """Thread-safe lazy-loading 384-dim dense transformer sentence embedder."""

    def __init__(
        self,
        model_name: str = DEFAULT_SEMANTIC_MODEL,
        device: str = "auto",
        dim: int = DEFAULT_EMBEDDING_DIM,
    ) -> None:
        self.model_name = (model_name or NGRAM_MODEL_NAME).strip()
        self.requested_device = device
        self.dim = dim
        self._lock = threading.Lock()
        self._tokenizer: Any = None
        self._model: Any = None
        self._device_str: str = "cpu"
        self._fallback_only: bool = self.model_name == NGRAM_MODEL_NAME

    @property
    def active_model_name(self) -> str:
        return NGRAM_MODEL_NAME if self._fallback_only else self.model_name

    def _ensure_loaded(self) -> bool:
        if self._fallback_only:
            return False
        if self._model is not None and self._tokenizer is not None:
            return True
        with self._lock:
            if self._fallback_only:
                return False
            if self._model is not None and self._tokenizer is not None:
                return True
            try:
                import torch
                from transformers import AutoModel, AutoTokenizer

                use_cuda = (
                    torch.cuda.is_available()
                    if self.requested_device == "auto"
                    else self.requested_device.startswith("cuda")
                )
                self._device_str = "cuda" if use_cuda else "cpu"
                tokenizer = AutoTokenizer.from_pretrained(self.model_name)
                model = AutoModel.from_pretrained(self.model_name)
                if use_cuda:
                    model = model.to("cuda")
                model.eval()
                self._tokenizer = tokenizer
                self._model = model
                logger.info(
                    "Loaded semantic embedding model '%s' on %s",
                    self.model_name,
                    self._device_str,
                )
                return True
            except (OSError, RuntimeError, ValueError, ImportError) as exc:
                logger.warning(
                    "Could not load semantic embedding model '%s' (%s); falling back to %s.",
                    self.model_name,
                    exc,
                    NGRAM_MODEL_NAME,
                )
                self._fallback_only = True
                return False

    def embed_batch(self, texts: list[str]) -> tuple[list[list[float]], str]:
        """Encode a batch of strings into L2-normalized `dim`-d vectors."""
        if not texts:
            return [], self.active_model_name
        if not self._ensure_loaded():
            return [
                compute_local_embedding(t, dim=self.dim) for t in texts
            ], NGRAM_MODEL_NAME

        import torch
        import torch.nn.functional as F

        assert self._tokenizer is not None and self._model is not None
        encoded = self._tokenizer(
            texts,
            padding=True,
            truncation=True,
            max_length=256,
            return_tensors="pt",
        )
        encoded = {k: v.to(self._device_str) for k, v in encoded.items()}

        with torch.inference_mode():
            outputs = self._model(**encoded)
            token_embeddings = outputs.last_hidden_state
            mask = (
                encoded["attention_mask"]
                .unsqueeze(-1)
                .expand(token_embeddings.size())
                .float()
            )
            summed = torch.sum(token_embeddings * mask, dim=1)
            counts = torch.clamp(mask.sum(dim=1), min=1e-9)
            pooled = summed / counts

            if pooled.shape[1] > self.dim:
                pooled = pooled[:, : self.dim]
            elif pooled.shape[1] < self.dim:
                pad = torch.zeros(
                    (pooled.shape[0], self.dim - pooled.shape[1]),
                    device=pooled.device,
                    dtype=pooled.dtype,
                )
                pooled = torch.cat([pooled, pad], dim=1)

            normalized = F.normalize(pooled, p=2, dim=1).cpu().tolist()

        vectors = [[round(float(x), 6) for x in row] for row in normalized]
        return vectors, self.model_name


_EMBEDDER_CACHE: dict[tuple[str, str, int], SemanticEmbedder] = {}
_CACHE_LOCK = threading.Lock()


def get_semantic_embedder(
    model_name: str = DEFAULT_SEMANTIC_MODEL,
    device: str = "auto",
    dim: int = DEFAULT_EMBEDDING_DIM,
) -> SemanticEmbedder:
    """Return a shared process-wide SemanticEmbedder instance to avoid duplicate weights."""
    key = ((model_name or NGRAM_MODEL_NAME).strip(), device, dim)
    with _CACHE_LOCK:
        inst = _EMBEDDER_CACHE.get(key)
        if inst is None:
            inst = SemanticEmbedder(model_name=key[0], device=device, dim=dim)
            _EMBEDDER_CACHE[key] = inst
        return inst
