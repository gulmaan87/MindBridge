"""Local HuggingFace Small Language Model (SLM) Provider with LoRA Support.

Designed for memory-constrained local GPUs (e.g. RTX 3050 4GB VRAM) and
CPU fallback, implementing the provider-agnostic LLMProvider protocol (ADR-009).
"""

from __future__ import annotations

import asyncio
import threading
import time
from pathlib import Path
from typing import Any

from app.integrations.ai.embeddings import (
    DEFAULT_EMBEDDING_DIM,
    DEFAULT_SEMANTIC_MODEL,
    get_semantic_embedder,
)
from app.integrations.ai.models import (
    EmbeddingRequest,
    EmbeddingResponse,
    LLMRequest,
    LLMResponse,
    ProviderHealth,
)


class LocalSLMProvider:
    """Thread-safe lazy-loading local HuggingFace + PEFT LoRA SLM provider."""

    def __init__(
        self,
        base_model_name: str = "Qwen/Qwen2.5-0.5B-Instruct",
        adapter_path: str = "",
        device: str = "auto",
        embedding_model_name: str = DEFAULT_SEMANTIC_MODEL,
        embedding_dim: int = DEFAULT_EMBEDDING_DIM,
    ) -> None:
        self.base_model_name = base_model_name
        raw_adapter = adapter_path.strip()
        if raw_adapter and not Path(raw_adapter).exists():
            repo_candidate = Path(__file__).resolve().parents[5] / raw_adapter
            if repo_candidate.exists():
                raw_adapter = str(repo_candidate)
        self.adapter_path = raw_adapter
        self.requested_device = device
        self._embedder = get_semantic_embedder(
            model_name=embedding_model_name,
            device=device,
            dim=embedding_dim,
        )
        self._lock = threading.Lock()
        self._model: Any = None
        self._tokenizer: Any = None
        self._resolved_device: str = "unloaded"

    @property
    def model_version(self) -> str:
        if self.adapter_path:
            adapter_name = Path(self.adapter_path).name
            return f"{self.base_model_name}+{adapter_name}"
        return self.base_model_name

    def _ensure_loaded(self) -> None:
        if self._model is not None and self._tokenizer is not None:
            return
        with self._lock:
            if self._model is not None and self._tokenizer is not None:
                return

            import torch
            from transformers import AutoModelForCausalLM, AutoTokenizer

            use_cuda = (
                torch.cuda.is_available()
                if self.requested_device == "auto"
                else self.requested_device.startswith("cuda")
            )
            self._resolved_device = "cuda" if use_cuda else "cpu"
            use_bf16 = use_cuda and torch.cuda.is_bf16_supported()
            dtype = torch.bfloat16 if use_bf16 else (torch.float16 if use_cuda else torch.float32)

            tokenizer_source = (
                self.adapter_path
                if self.adapter_path and Path(self.adapter_path).exists()
                else self.base_model_name
            )
            tokenizer = AutoTokenizer.from_pretrained(tokenizer_source)
            if tokenizer.pad_token is None:
                tokenizer.pad_token = tokenizer.eos_token

            model = AutoModelForCausalLM.from_pretrained(
                self.base_model_name,
                dtype=dtype,
                low_cpu_mem_usage=True,
                use_kernels=False,
            )
            if use_cuda:
                model = model.to("cuda")

            if self.adapter_path and Path(self.adapter_path).exists():
                from peft import PeftModel

                model = PeftModel.from_pretrained(model, self.adapter_path)
                if use_cuda:
                    model = model.to("cuda")

            model.eval()
            self._tokenizer = tokenizer
            self._model = model

    def _generate_sync(self, request: LLMRequest) -> LLMResponse:
        import torch

        self._ensure_loaded()
        assert self._model is not None and self._tokenizer is not None

        messages = [{"role": m.role, "content": m.content} for m in request.messages]
        if hasattr(self._tokenizer, "apply_chat_template"):
            prompt_text = self._tokenizer.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=True
            )
        else:
            prompt_text = "\n".join(f"{m['role']}: {m['content']}" for m in messages)

        inputs = self._tokenizer(prompt_text, return_tensors="pt")
        device = next(self._model.parameters()).device
        inputs = {k: v.to(device) for k, v in inputs.items()}
        prompt_tokens = int(inputs["input_ids"].shape[1])

        if device.type == "cuda":
            torch.cuda.reset_peak_memory_stats(device)

        start = time.perf_counter()
        with torch.inference_mode():
            gen_kwargs: dict[str, Any] = {
                "max_new_tokens": request.max_new_tokens,
                "pad_token_id": self._tokenizer.pad_token_id,
                "eos_token_id": self._tokenizer.eos_token_id,
                "do_sample": request.temperature > 0.0,
            }
            if request.temperature > 0.0:
                gen_kwargs["temperature"] = request.temperature
            output_ids = self._model.generate(**inputs, **gen_kwargs)

        elapsed_ms = (time.perf_counter() - start) * 1000.0
        new_tokens = output_ids[0][prompt_tokens:]
        completion_tokens = int(new_tokens.shape[0])
        text = self._tokenizer.decode(new_tokens, skip_special_tokens=True).strip()

        peak_vram_mb = (
            round(torch.cuda.max_memory_allocated(device) / (1024.0 * 1024.0), 2)
            if device.type == "cuda"
            else None
        )

        return LLMResponse(
            text=text,
            model_version=self.model_version,
            provider="slm_local",
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            latency_ms=round(elapsed_ms, 3),
            peak_vram_mb=peak_vram_mb,
        )

    async def generate(self, request: LLMRequest) -> LLMResponse:
        return await asyncio.to_thread(self._generate_sync, request)

    async def embed(self, request: EmbeddingRequest) -> EmbeddingResponse:
        vectors, model_ver = await asyncio.to_thread(
            self._embedder.embed_batch, request.texts
        )
        return EmbeddingResponse(
            embeddings=vectors,
            model_version=model_ver,
            provider="slm_local",
        )

    async def health_check(self) -> ProviderHealth:
        return ProviderHealth(
            provider="slm_local",
            healthy=True,
            model_version=self.model_version,
            device=self._resolved_device,
            detail="Local SLM provider configured",
        )
