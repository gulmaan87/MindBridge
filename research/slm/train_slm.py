"""LoRA Fine-Tuning Script for MindBridge Small Language Model (SLM).

Optimized for consumer 4 GB VRAM GPUs (e.g. NVIDIA RTX 3050) using:
- Native bfloat16/float16 precision + LoRA adapters (PEFT)
- Gradient checkpointing + loss masking on prompt tokens (target-only SFT)
- Per-epoch validation loss tracking & best-checkpoint saving
- Full reproducibility metadata & training curves for research papers
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import random
import time
from pathlib import Path
from typing import Any

import numpy as np
import torch
from peft import LoraConfig, TaskType, get_peft_model
from schemas import (
    MINDBRIDGE_SYSTEM_PROMPT,
    BenchmarkExample,
    format_target_json,
    format_user_prompt,
)
from torch.utils.data import DataLoader, Dataset
from transformers import (
    AutoModelForCausalLM,
    AutoTokenizer,
    get_cosine_schedule_with_warmup,
)


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def load_jsonl(path: Path) -> list[BenchmarkExample]:
    items: list[BenchmarkExample] = []
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line:
                items.append(BenchmarkExample.model_validate_json(line))
    return items


class MindBridgeSFTDataset(Dataset):
    """Tokenized supervised fine-tuning dataset with prompt-token loss masking."""

    def __init__(
        self,
        examples: list[BenchmarkExample],
        tokenizer: Any,
        max_length: int = 448,
    ) -> None:
        self.samples: list[dict[str, torch.Tensor]] = []
        truncated_count = 0

        for ex in examples:
            user_content = format_user_prompt(ex.user_role, ex.memories, ex.user_query)
            target_text = format_target_json(ex.target)

            prompt_msgs = [
                {"role": "system", "content": MINDBRIDGE_SYSTEM_PROMPT},
                {"role": "user", "content": user_content},
            ]
            full_msgs = prompt_msgs + [{"role": "assistant", "content": target_text}]

            if hasattr(tokenizer, "apply_chat_template"):
                prompt_str = tokenizer.apply_chat_template(
                    prompt_msgs, tokenize=False, add_generation_prompt=True
                )
                full_str = tokenizer.apply_chat_template(
                    full_msgs, tokenize=False, add_generation_prompt=False
                )
            else:
                prompt_str = (
                    f"System: {MINDBRIDGE_SYSTEM_PROMPT}\nUser: {user_content}\nAssistant: "
                )
                full_str = f"{prompt_str}{target_text}{tokenizer.eos_token or ''}"

            prompt_ids = tokenizer(prompt_str, add_special_tokens=False)["input_ids"]
            full_enc = tokenizer(
                full_str,
                add_special_tokens=False,
                truncation=True,
                max_length=max_length,
            )
            input_ids = full_enc["input_ids"]
            attention_mask = full_enc["attention_mask"]

            if len(input_ids) >= max_length:
                truncated_count += 1

            prompt_len = min(len(prompt_ids), len(input_ids))
            labels = [-100] * prompt_len + input_ids[prompt_len:]

            self.samples.append(
                {
                    "input_ids": torch.tensor(input_ids, dtype=torch.long),
                    "attention_mask": torch.tensor(attention_mask, dtype=torch.long),
                    "labels": torch.tensor(labels, dtype=torch.long),
                }
            )

        self.truncated_count = truncated_count

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, idx: int) -> dict[str, torch.Tensor]:
        return self.samples[idx]


def make_collate_fn(pad_token_id: int):
    def collate(batch: list[dict[str, torch.Tensor]]) -> dict[str, torch.Tensor]:
        max_len = max(item["input_ids"].size(0) for item in batch)
        input_ids_list, mask_list, labels_list = [], [], []
        for item in batch:
            pad_len = max_len - item["input_ids"].size(0)
            input_ids_list.append(
                torch.cat(
                    [item["input_ids"], torch.full((pad_len,), pad_token_id, dtype=torch.long)]
                )
            )
            mask_list.append(
                torch.cat(
                    [item["attention_mask"], torch.zeros((pad_len,), dtype=torch.long)]
                )
            )
            labels_list.append(
                torch.cat(
                    [item["labels"], torch.full((pad_len,), -100, dtype=torch.long)]
                )
            )
        return {
            "input_ids": torch.stack(input_ids_list),
            "attention_mask": torch.stack(mask_list),
            "labels": torch.stack(labels_list),
        }

    return collate


@torch.no_grad()
def evaluate_loss(model: Any, loader: DataLoader, device: torch.device) -> float:
    model.eval()
    total_loss = 0.0
    total_batches = 0
    for batch in loader:
        batch = {k: v.to(device) for k, v in batch.items()}
        outputs = model(**batch)
        total_loss += float(outputs.loss.item())
        total_batches += 1
    model.train()
    return total_loss / max(1, total_batches)


def train(args: argparse.Namespace) -> dict[str, Any]:
    set_seed(args.seed)
    data_dir: Path = args.data_dir
    output_dir: Path = args.output_dir
    results_dir: Path = args.results_dir
    output_dir.mkdir(parents=True, exist_ok=True)
    results_dir.mkdir(parents=True, exist_ok=True)

    train_examples = load_jsonl(data_dir / "train.jsonl")
    val_examples = load_jsonl(data_dir / "val.jsonl")

    use_cuda = torch.cuda.is_available() and args.device != "cpu"
    device = torch.device("cuda" if use_cuda else "cpu")
    use_bf16 = use_cuda and torch.cuda.is_bf16_supported()
    dtype = torch.bfloat16 if use_bf16 else (torch.float16 if use_cuda else torch.float32)

    print(
        f"[Train] Base model={args.base_model} | device={device} | dtype={dtype} | "
        f"train={len(train_examples)} | val={len(val_examples)}"
    )

    tokenizer = AutoTokenizer.from_pretrained(args.base_model)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token
    tokenizer.padding_side = "right"

    model = AutoModelForCausalLM.from_pretrained(
        args.base_model,
        dtype=dtype,
        low_cpu_mem_usage=True,
        use_kernels=False,
    )
    model.config.use_cache = False
    if hasattr(model, "gradient_checkpointing_enable"):
        model.gradient_checkpointing_enable()
        if hasattr(model, "enable_input_require_grads"):
            model.enable_input_require_grads()

    lora_config = LoraConfig(
        task_type=TaskType.CAUSAL_LM,
        r=args.lora_r,
        lora_alpha=args.lora_alpha,
        lora_dropout=args.lora_dropout,
        target_modules=[
            "q_proj",
            "k_proj",
            "v_proj",
            "o_proj",
            "gate_proj",
            "up_proj",
            "down_proj",
        ],
        bias="none",
    )
    model = get_peft_model(model, lora_config)
    model.to(device)

    trainable_params = sum(p.numel() for p in model.parameters() if p.requires_grad)
    total_params = sum(p.numel() for p in model.parameters())
    trainable_pct = 100.0 * trainable_params / total_params
    print(
        f"[Train] Parameters: trainable={trainable_params:,} / total={total_params:,} "
        f"({trainable_pct:.2f}%)"
    )

    train_ds = MindBridgeSFTDataset(train_examples, tokenizer, max_length=args.max_length)
    val_ds = MindBridgeSFTDataset(val_examples, tokenizer, max_length=args.max_length)
    if train_ds.truncated_count or val_ds.truncated_count:
        print(
            f"[Warn] Truncated samples: train={train_ds.truncated_count}, val={val_ds.truncated_count}"
        )

    collate_fn = make_collate_fn(tokenizer.pad_token_id)
    train_loader = DataLoader(
        train_ds,
        batch_size=args.batch_size,
        shuffle=True,
        collate_fn=collate_fn,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=args.batch_size,
        shuffle=False,
        collate_fn=collate_fn,
    )

    optimizer = torch.optim.AdamW(
        (p for p in model.parameters() if p.requires_grad),
        lr=args.learning_rate,
        weight_decay=args.weight_decay,
    )
    steps_per_epoch = math.ceil(len(train_loader) / args.grad_accum)
    total_optim_steps = steps_per_epoch * args.epochs
    warmup_steps = max(1, int(total_optim_steps * 0.08))
    scheduler = get_cosine_schedule_with_warmup(
        optimizer, num_warmup_steps=warmup_steps, num_training_steps=total_optim_steps
    )
    scaler = torch.amp.GradScaler("cuda", enabled=(use_cuda and not use_bf16))

    if use_cuda:
        torch.cuda.reset_peak_memory_stats(device)

    history: list[dict[str, Any]] = []
    best_val_loss = float("inf")
    global_step = 0
    train_start = time.perf_counter()

    # Baseline val loss before epoch 1
    init_val_loss = evaluate_loss(model, val_loader, device)
    print(f"[Epoch 0] initial val_loss={init_val_loss:.4f}")
    history.append(
        {
            "epoch": 0,
            "step": 0,
            "train_loss": None,
            "val_loss": round(init_val_loss, 5),
            "lr": args.learning_rate,
            "elapsed_sec": 0.0,
        }
    )

    for epoch in range(1, args.epochs + 1):
        model.train()
        running_loss = 0.0
        optimizer.zero_grad(set_to_none=True)

        for step_idx, batch in enumerate(train_loader, start=1):
            batch = {k: v.to(device) for k, v in batch.items()}
            with torch.amp.autocast(device_type=device.type, dtype=dtype, enabled=use_cuda):
                outputs = model(**batch)
                loss = outputs.loss / args.grad_accum

            if scaler.is_enabled():
                scaler.scale(loss).backward()
            else:
                loss.backward()

            running_loss += float(outputs.loss.item())

            if step_idx % args.grad_accum == 0 or step_idx == len(train_loader):
                if scaler.is_enabled():
                    scaler.unscale_(optimizer)
                    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                    scaler.step(optimizer)
                    scaler.update()
                else:
                    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                    optimizer.step()
                scheduler.step()
                optimizer.zero_grad(set_to_none=True)
                global_step += 1

        avg_train_loss = running_loss / max(1, len(train_loader))
        val_loss = evaluate_loss(model, val_loader, device)
        elapsed = round(time.perf_counter() - train_start, 2)
        current_lr = scheduler.get_last_lr()[0]

        print(
            f"[Epoch {epoch}/{args.epochs}] step={global_step} | "
            f"train_loss={avg_train_loss:.4f} | val_loss={val_loss:.4f} | elapsed={elapsed}s"
        )
        history.append(
            {
                "epoch": epoch,
                "step": global_step,
                "train_loss": round(avg_train_loss, 5),
                "val_loss": round(val_loss, 5),
                "lr": round(current_lr, 8),
                "elapsed_sec": elapsed,
            }
        )

        if val_loss < best_val_loss:
            best_val_loss = val_loss
            model.save_pretrained(output_dir)
            tokenizer.save_pretrained(output_dir)
            print(f"[Checkpoint] Saved best LoRA adapter (val_loss={best_val_loss:.4f}) -> {output_dir}")

    total_train_sec = round(time.perf_counter() - train_start, 2)
    peak_vram_mb = (
        round(torch.cuda.max_memory_allocated(device) / (1024.0 * 1024.0), 2)
        if use_cuda
        else 0.0
    )

    history_csv = results_dir / "training_history.csv"
    with history_csv.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(
            fh, fieldnames=["epoch", "step", "train_loss", "val_loss", "lr", "elapsed_sec"]
        )
        writer.writeheader()
        writer.writerows(history)

    summary = {
        "base_model": args.base_model,
        "output_dir": str(output_dir),
        "device": str(device),
        "dtype": str(dtype),
        "seed": args.seed,
        "epochs": args.epochs,
        "batch_size": args.batch_size,
        "grad_accum": args.grad_accum,
        "effective_batch_size": args.batch_size * args.grad_accum,
        "learning_rate": args.learning_rate,
        "lora_r": args.lora_r,
        "lora_alpha": args.lora_alpha,
        "trainable_params": trainable_params,
        "total_params": total_params,
        "trainable_pct": round(trainable_pct, 4),
        "train_examples": len(train_examples),
        "val_examples": len(val_examples),
        "initial_val_loss": round(init_val_loss, 5),
        "best_val_loss": round(best_val_loss, 5),
        "total_train_seconds": total_train_sec,
        "peak_train_vram_mb": peak_vram_mb,
        "history": history,
    }
    (results_dir / "training_summary.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    print(f"[Done] Training complete in {total_train_sec}s | peak VRAM={peak_vram_mb} MB")
    return summary


def main() -> None:
    base_dir = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description="Train MindBridge LoRA SLM")
    parser.add_argument("--base-model", type=str, default="Qwen/Qwen2.5-0.5B-Instruct")
    parser.add_argument("--data-dir", type=Path, default=base_dir / "data")
    parser.add_argument(
        "--output-dir", type=Path, default=base_dir / "checkpoints" / "mindbridge-slm-lora"
    )
    parser.add_argument("--results-dir", type=Path, default=base_dir / "results")
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--batch-size", type=int, default=2)
    parser.add_argument("--grad-accum", type=int, default=8)
    parser.add_argument("--learning-rate", type=float, default=2e-4)
    parser.add_argument("--weight-decay", type=float, default=0.01)
    parser.add_argument("--max-length", type=int, default=448)
    parser.add_argument("--lora-r", type=int, default=16)
    parser.add_argument("--lora-alpha", type=int, default=32)
    parser.add_argument("--lora-dropout", type=float, default=0.05)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", type=str, default="auto")
    args = parser.parse_args()
    train(args)


if __name__ == "__main__":
    main()
