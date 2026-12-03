"""Deterministic Rule-Based Adaptive Engine (ADR-010, rules-v1).

Bounded, explainable, and reproducible difficulty adaptation:
  - Difficulty is strictly clamped to [1, 8].
  - Requires >= 3 completed trials in the recent window before adapting.
  - High accuracy (>= 85%) and fast response time -> INCREASE (+1).
  - Low accuracy (< 60%) -> DECREASE (-1).
  - Otherwise -> MAINTAIN (0).
"""

from __future__ import annotations

from dataclasses import dataclass

ALGORITHM_VERSION = "rules-v1"
MIN_DIFFICULTY = 1
MAX_DIFFICULTY = 8
MIN_TRIALS_FOR_ADAPTATION = 3


@dataclass(frozen=True)
class AdaptationOutcome:
    decision: str  # INCREASE | DECREASE | MAINTAIN
    previous_difficulty: int
    new_difficulty: int
    reason: str
    algorithm_version: str
    accuracy: float
    mean_response_time_ms: float
    target_response_time_ms: float


def target_response_time_ms(difficulty: int) -> float:
    """Target response time budget scales calmly with cognitive load."""
    clamped = max(MIN_DIFFICULTY, min(MAX_DIFFICULTY, difficulty))
    return float(5500 + clamped * 500)


def evaluate_adaptation(
    *,
    current_difficulty: int,
    recent_correct_flags: list[bool],
    recent_response_times_ms: list[int],
) -> AdaptationOutcome:
    """Compute a deterministic, bounded difficulty decision."""
    prev = max(MIN_DIFFICULTY, min(MAX_DIFFICULTY, current_difficulty))
    n = len(recent_correct_flags)
    if n == 0:
        return AdaptationOutcome(
            decision="MAINTAIN",
            previous_difficulty=prev,
            new_difficulty=prev,
            reason="INSUFFICIENT_DATA",
            algorithm_version=ALGORITHM_VERSION,
            accuracy=0.0,
            mean_response_time_ms=0.0,
            target_response_time_ms=target_response_time_ms(prev),
        )

    accuracy = sum(1 for ok in recent_correct_flags if ok) / n
    valid_rts = [max(0, rt) for rt in recent_response_times_ms]
    mean_rt = sum(valid_rts) / max(1, len(valid_rts))
    rt_budget = target_response_time_ms(prev)

    if n < MIN_TRIALS_FOR_ADAPTATION:
        return AdaptationOutcome(
            decision="MAINTAIN",
            previous_difficulty=prev,
            new_difficulty=prev,
            reason="INSUFFICIENT_DATA",
            algorithm_version=ALGORITHM_VERSION,
            accuracy=round(accuracy, 4),
            mean_response_time_ms=round(mean_rt, 2),
            target_response_time_ms=rt_budget,
        )

    if accuracy >= 0.85 and mean_rt <= rt_budget:
        new_diff = min(MAX_DIFFICULTY, prev + 1)
        decision = "INCREASE" if new_diff > prev else "MAINTAIN"
        reason = "HIGH_PERFORMANCE" if new_diff > prev else "AT_MAX_DIFFICULTY"
    elif accuracy < 0.60:
        new_diff = max(MIN_DIFFICULTY, prev - 1)
        decision = "DECREASE" if new_diff < prev else "MAINTAIN"
        reason = "LOW_ACCURACY" if new_diff < prev else "AT_MIN_DIFFICULTY"
    else:
        new_diff = prev
        decision = "MAINTAIN"
        reason = "BALANCED_PERFORMANCE"

    return AdaptationOutcome(
        decision=decision,
        previous_difficulty=prev,
        new_difficulty=new_diff,
        reason=reason,
        algorithm_version=ALGORITHM_VERSION,
        accuracy=round(accuracy, 4),
        mean_response_time_ms=round(mean_rt, 2),
        target_response_time_ms=rt_budget,
    )
