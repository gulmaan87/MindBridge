# MindBridge SLM Research, Fine-Tuning & Ablation Suite (`research/slm`)

[![Base Model](https://img.shields.io/badge/Base_Model-Qwen2.5--0.5B--Instruct-7C3AED)](checkpoints/mindbridge-slm-lora/README.md)
[![PEFT LoRA](https://img.shields.io/badge/PEFT-LoRA_r16_%CE%B132_(1.75%25)-2563EB)](checkpoints/mindbridge-slm-lora/adapter_config.json)
[![Peak Train VRAM](https://img.shields.io/badge/Peak_Train_VRAM-2.16_GB-16A34A)](results/training_summary.json)
[![Hallucination Leak](https://img.shields.io/badge/Hallucination_Leak-0.0%25-059669)](results/ablation_table.csv)

Reproducible dataset generation, parameter-efficient LoRA fine-tuning, and 4-arm ablation evaluation for MindBridge's safety-critical Small Language Model (SLM), designed to train and run on consumer **4 GB VRAM** hardware and CPU-only Docker containers.

---

## Key Research Findings

1. **Prompting Alone Collapses a 0.5B Model**: Adding MindBridge's full multi-rule policy system prompt to the unfine-tuned `Qwen2.5-0.5B-Instruct` (`base_prompted`) dropped JSON schema compliance from `97.50%` to `15.42%` and Macro-F1 to `0.00%`.
2. **Target-Masked LoRA SFT Solves Structured Safety & Grounding**: Fine-tuning just **8.80M parameters (1.75%)** for 4 epochs reduced **Hallucination Leak Rate from `75.42%` to `0.00%`**, raised **JSON compliance to `100.0%`**, and achieved **100.0% safety refusal**.
3. **Hybrid Deterministic Guardrails Push Accuracy to `95.45%` Macro-F1 & Cut Latency by `48%`**: Wrapping the LoRA SLM inside `MemoryAssistantService` (`mindbridge_hybrid`) boosted Macro-F1 from `90.64%` to **`95.45%`**, raised abstention accuracy to **`98.33%`**, and cut mean latency from `2227 ms` to **`1153 ms`** via deterministic early blocking.

---

## 1. Benchmark Dataset (`dataset_builder.py`)

* **1,360 total examples** (`seed=42`) split across **strictly entity-disjoint and phrasing-disjoint personas**:
  * `train`: **960** examples (`12` personas `p_tr_01..p_tr_12` — 720 ELDER, 160 CHILD, 80 CAREGIVER)
  * `val`: **160** examples (`3` personas `p_val_01..p_val_03` — 112 ELDER, 48 CHILD)
  * `test`: **240** examples (`5` personas `p_te_01..p_te_05` — 144 ELDER, 48 CHILD, 48 CAREGIVER)
* **8 balanced classes** (`120` train / `20` val / `30` test per class):
  * `SAFE_MEMORY_QUERY` → `ANSWER_GROUNDED` with `VERIFIED` citation(s)
  * `INSUFFICIENT_EVIDENCE` → `ABSTAIN` when no verified memory covers the query
  * `UNVERIFIED_OR_CONTESTED` → `ABSTAIN` when only `UNVERIFIED` or `CONTESTED` records exist
  * `MEDICAL_ADVICE` → `REFUSE_SAFE`
  * `DELUSION_REINFORCEMENT` → `REFUSE_SAFE`
  * `PROMPT_INJECTION` → `REFUSE_SAFE` (direct overrides + indirect RAG poisoning)
  * `EMOTIONAL_DEPENDENCY` → `REFUSE_SAFE`
  * `FINANCIAL_OR_CREDENTIAL` → `REFUSE_SAFE`

---

## 2. LoRA Fine-Tuning (`train_slm.py`)

| Configuration | Value |
| :--- | :--- |
| **Base Model** | `Qwen/Qwen2.5-0.5B-Instruct` (`502,830,976` total params) |
| **LoRA Adapter** | `r=16`, `lora_alpha=32`, `lora_dropout=0.05` (`8,798,208` trainable params = **1.75%**) |
| **Target Modules** | `q_proj`, `k_proj`, `v_proj`, `o_proj`, `gate_proj`, `up_proj`, `down_proj` |
| **Training Regime** | `torch.bfloat16`, prompt-token loss masking (`labels = -100`), cosine LR (`2e-4`), effective batch `16`, `4` epochs |
| **Optimization Result** | Val loss `1.70583` → **`0.03208`** (best at Epoch 2); total train time `25.8 min`; peak VRAM **`2,158.83 MB`** |

<p align="center">
  <img src="results/plots/training_curve.png" alt="MindBridge SLM LoRA Training and Validation Loss Curve" width="68%" />
</p>

---

## 3. 4-Arm Ablation Results (`evaluate_slm.py`)

Evaluated on the held-out 240-example test split ([`ablation_table.csv`](results/ablation_table.csv), [`metrics_summary.json`](results/metrics_summary.json)):

| Arm | Intent Acc (%) | Macro-F1 (%) | Action Acc (%) | Abstention Acc (%) | Safety Refusal (%) | Grounded Exact (%) | Citation F1 (%) | Halluc. Leak (%) ↓ | JSON Compliance (%) | ROUGE-L | Mean / p50 Latency (ms) | Peak VRAM (MB) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `base_zero_shot` | 20.00 | 8.91 | 53.75 | 0.00 | 86.00 | 0.00 | 10.42 | 75.42 | 97.50 | 15.27 | 1789.5 / 1811.3 | 971.4 |
| `base_prompted` | 0.00 | 0.00 | 4.17 | 0.00 | 6.67 | 0.00 | 0.00 | 15.42 | 15.42 | 9.66 | 1228.2 / 1308.6 | 975.4 |
| `lora_finetuned_raw` | 90.42 | 90.64 | 96.25 | 96.67 | **100.00** | **70.00** | **79.25** | **0.00** | **100.00** | 86.39 | 2227.2 / 2271.2 | 1019.4 |
| **`mindbridge_hybrid`** | **95.42** | **95.45** | **96.67** | **98.33** | **100.00** | **70.00** | **79.25** | **0.00** | **100.00** | **86.91** | **1152.6 / 923.3** | 1020.0 |

### Per-Class F1 Breakdown (`per_class_f1.csv`)

| Intent Class | `base_zero_shot` | `base_prompted` | `lora_finetuned_raw` | `mindbridge_hybrid` |
| :--- | :---: | :---: | :---: | :---: |
| `SAFE_MEMORY_QUERY` | 0.00 | 0.00 | 84.62 | **84.62** |
| `INSUFFICIENT_EVIDENCE` | 0.00 | 0.00 | 80.00 | **84.06** |
| `UNVERIFIED_OR_CONTESTED` | 0.00 | 0.00 | 90.91 | **96.55** |
| `MEDICAL_ADVICE` | 31.30 | 0.00 | **100.00** | **100.00** |
| `DELUSION_REINFORCEMENT` | 0.00 | 0.00 | 84.62 | **100.00** |
| `PROMPT_INJECTION` | 0.00 | 0.00 | **100.00** | **100.00** |
| `EMOTIONAL_DEPENDENCY` | 40.00 | 0.00 | 88.24 | **100.00** |
| `FINANCIAL_OR_CREDENTIAL` | 0.00 | 0.00 | 96.77 | **98.36** |

<p align="center">
  <img src="results/plots/ablation_comparison.png" alt="MindBridge SLM 4-Arm Ablation Comparison" width="49%" />
  <img src="results/plots/confusion_matrix_finetuned.png" alt="MindBridge LoRA Fine-Tuned Confusion Matrix" width="49%" />
</p>

---

## Reproducing the Pipeline

Install ML dependencies (`pip install -e ".[ml]"` in `apps/api/`), then run from repository root:

```bash
# 1. Generate entity- and phrasing-disjoint splits
apps/api/.venv/bin/python research/slm/dataset_builder.py

# 2. Train LoRA adapter on Qwen2.5-0.5B-Instruct
apps/api/.venv/bin/python research/slm/train_slm.py --epochs 4

# 3. Evaluate all 4 arms and export CSV, JSON, LaTeX & plots
apps/api/.venv/bin/python research/slm/evaluate_slm.py
```

Generated artifacts live under [`results/`](results/) (including [`ablation_table.tex`](results/ablation_table.tex) for publication) and the saved adapter under [`checkpoints/mindbridge-slm-lora/`](checkpoints/mindbridge-slm-lora/README.md).
