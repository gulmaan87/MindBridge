"""Deterministic Seeded Cognitive Trial Generator & Server Scorer (ADR-012)."""

from __future__ import annotations

import hashlib
import random
from dataclasses import dataclass
from typing import Any

_MEMORY_TOKENS = [
    "Sun",
    "Tree",
    "Book",
    "Bird",
    "Lake",
    "Star",
    "Leaf",
    "Home",
    "Bell",
    "Moon",
    "Rose",
    "Boat",
]

_ATTENTION_SYMBOLS = ["★", "●", "▲", "■", "◆", "♥"]

_RULE_COLORS = ["Blue", "Amber", "Green", "Coral"]
_RULE_SHAPES = ["Circle", "Square", "Triangle", "Diamond"]


@dataclass(frozen=True)
class GeneratedTrial:
    seed: str
    stimulus: dict[str, Any]
    expected_answer: dict[str, Any]


@dataclass(frozen=True)
class EvaluatedTrial:
    is_correct: bool
    errors: int


def make_trial_seed(session_id: str, trial_number: int, game_code: str) -> str:
    raw = f"{session_id}:{trial_number}:{game_code}:v1"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def generate_trial(
    *,
    game_code: str,
    session_id: str,
    trial_number: int,
    difficulty: int,
) -> GeneratedTrial:
    """Generate a deterministic cognitive trial parameterized by difficulty (1..8)."""
    level = max(1, min(8, difficulty))
    seed = make_trial_seed(session_id, trial_number, game_code)
    rng = random.Random(seed)

    if game_code == "memory_sequence":
        seq_len = min(7, 2 + (level + 1) // 2)  # L1-2:3, L3-4:4, L5-6:5, L7-8:6
        pool_size = min(len(_MEMORY_TOKENS), seq_len + 3)
        pool = rng.sample(_MEMORY_TOKENS, pool_size)
        sequence = rng.sample(pool, seq_len)
        choices = list(pool)
        rng.shuffle(choices)
        return GeneratedTrial(
            seed=seed,
            stimulus={
                "type": "memory_sequence",
                "items": sequence,
                "choices": choices,
                "display_ms": max(1800, 4200 - level * 250),
            },
            expected_answer={"sequence": sequence},
        )

    if game_code == "attention_target":
        grid_size = min(16, 4 + level)  # L1:5 .. L8:12
        target_count = min(max(2, 1 + level // 2), grid_size - 2)
        symbols = rng.sample(_ATTENTION_SYMBOLS, min(len(_ATTENTION_SYMBOLS), 3 + level // 3))
        target = symbols[0]
        distractors = symbols[1:]

        positions = list(range(grid_size))
        target_indices = sorted(rng.sample(positions, target_count))
        target_set = set(target_indices)
        grid = [
            target if idx in target_set else rng.choice(distractors)
            for idx in positions
        ]
        return GeneratedTrial(
            seed=seed,
            stimulus={
                "type": "attention_target",
                "target": target,
                "grid": grid,
                "target_count": target_count,
            },
            expected_answer={"target_indices": target_indices},
        )

    if game_code == "rule_switching":
        active_rule = "COLOR" if (trial_number + rng.randint(0, 1)) % 2 == 0 else "SHAPE"
        n_options = 3 if level <= 4 else 4
        colors = rng.sample(_RULE_COLORS, n_options)
        shapes = rng.sample(_RULE_SHAPES, n_options)
        prompt_color = colors[0]
        prompt_shape = shapes[0]

        # Ensure unambiguous unique match along the active rule and one decoy on the other dimension
        options: list[dict[str, str]] = []
        if active_rule == "COLOR":
            options.append({"color": prompt_color, "shape": shapes[1]})
            for i in range(1, n_options):
                options.append(
                    {
                        "color": colors[i],
                        "shape": prompt_shape if i == 1 else shapes[i],
                    }
                )
        else:
            options.append({"color": colors[1], "shape": prompt_shape})
            for i in range(1, n_options):
                options.append(
                    {
                        "color": prompt_color if i == 1 else colors[i],
                        "shape": shapes[i],
                    }
                )

        # Track correct option through shuffle
        correct_card = options[0]
        rng.shuffle(options)
        correct_index = options.index(correct_card)

        return GeneratedTrial(
            seed=seed,
            stimulus={
                "type": "rule_switching",
                "active_rule": active_rule,
                "prompt_card": {"color": prompt_color, "shape": prompt_shape},
                "options": options,
            },
            expected_answer={"correct_index": correct_index},
        )

    raise ValueError(f"Unsupported game_code: {game_code}")


def evaluate_trial(
    *,
    game_code: str,
    expected_answer: dict[str, Any],
    user_response: dict[str, Any],
) -> EvaluatedTrial:
    """Server-authoritative validation and error counting."""
    if game_code == "memory_sequence":
        expected = [str(x) for x in expected_answer.get("sequence", [])]
        submitted = user_response.get("sequence")
        if not isinstance(submitted, list):
            return EvaluatedTrial(is_correct=False, errors=len(expected))
        sub_norm = [str(x) for x in submitted]
        mismatches = sum(
            1
            for i in range(max(len(expected), len(sub_norm)))
            if i >= len(expected) or i >= len(sub_norm) or expected[i] != sub_norm[i]
        )
        return EvaluatedTrial(is_correct=mismatches == 0, errors=mismatches)

    if game_code == "attention_target":
        expected_set = {int(i) for i in expected_answer.get("target_indices", [])}
        submitted = user_response.get("selected_indices")
        if not isinstance(submitted, list):
            return EvaluatedTrial(is_correct=False, errors=len(expected_set))
        try:
            sub_set = {int(i) for i in submitted}
        except (TypeError, ValueError):
            return EvaluatedTrial(is_correct=False, errors=len(expected_set))
        diff = len(expected_set ^ sub_set)
        return EvaluatedTrial(is_correct=diff == 0, errors=diff)

    if game_code == "rule_switching":
        expected_idx = int(expected_answer.get("correct_index", -1))
        submitted_idx = user_response.get("selected_index")
        try:
            ok = int(submitted_idx) == expected_idx
        except (TypeError, ValueError):
            ok = False
        return EvaluatedTrial(is_correct=ok, errors=0 if ok else 1)

    raise ValueError(f"Unsupported game_code: {game_code}")
