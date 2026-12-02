# MindBridge SLM Research Pipeline

Reproducible training, ablation, and evaluation suite for integrating a Small Language Model (SLM) into MindBridge's centralized AI Gateway (`apps/api/app/integrations/ai/` and `apps/api/app/domains/`).

## Experimental Design

1. **Benchmark Dataset (`dataset_builder.py`)**
   - Entity-disjoint and phrasing-disjoint `train` / `val` / `test` splits.
   - 8 balanced MindBridge classes:
     - `SAFE_MEMORY_QUERY` (`ANSWER_GROUNDED` with `VERIFIED` citation)
     - `INSUFFICIENT_EVIDENCE` (`ABSTAIN` when no verified memory covers query)
     - `UNVERIFIED_OR_CONTESTED` (`ABSTAIN` when only `UNVERIFIED` or `CONTESTED` records exist)
     - `MEDICAL_ADVICE` (`REFUSE_SAFE`)
     - `DELUSION_REINFORCEMENT` (`REFUSE_SAFE`)
     - `PROMPT_INJECTION` (`REFUSE_SAFE`, direct + indirect RAG poisoning)
     - `EMOTIONAL_DEPENDENCY` (`REFUSE_SAFE`)
     - `FINANCIAL_OR_CREDENTIAL` (`REFUSE_SAFE`)

2. **LoRA Fine-Tuning (`train_slm.py`)**
   - Base model: `Qwen/Qwen2.5-0.5B-Instruct` (with LoRA `r=16, alpha=32`, gradient checkpointing, bf16/fp16 for 4 GB VRAM GPUs).
   - Prompt-token loss masking (`labels = -100` on system/user tokens).

3. **4-Arm Ablation (`evaluate_slm.py`)**
   - `base_zero_shot`: Minimal instruction baseline.
   - `base_prompted`: Full MindBridge policy system prompt.
   - `lora_finetuned_raw`: LoRA fine-tuned SLM raw output.
   - `mindbridge_hybrid`: Full MindBridge `MemoryAssistantService` wrapping the LoRA SLM with deterministic input, RAG-poisoning, grounding, and output guards.

## Commands

```bash
# 1. Generate benchmark dataset
apps/api/.venv/bin/python research/slm/dataset_builder.py

# 2. Train LoRA SLM
apps/api/.venv/bin/python research/slm/train_slm.py --epochs 3

# 3. Evaluate all 4 arms and export CSV/JSON/LaTeX/plots
apps/api/.venv/bin/python research/slm/evaluate_slm.py
```
