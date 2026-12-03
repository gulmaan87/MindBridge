"""Integration & Boundary Tests for Cognitive Games, Adaptive Engine, and Telemetry."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi.testclient import TestClient

from app.domains.adaptive.engine import evaluate_adaptation
from app.domains.games.engine import evaluate_trial, generate_trial
from app.main import app

client = TestClient(app)
_RUN_ID = uuid.uuid4().hex[:8]


def _email(name: str) -> str:
    return f"{name}_{_RUN_ID}@gametest.com"


def _register(name: str, display_name: str, profile_type: str = "ELDER") -> tuple[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": _email(name),
            "password": "TestPassword123!",
            "display_name": display_name,
            "profile_type": profile_type,
        },
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    return data["access_token"], data["user"]["id"]


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_adaptive_engine_boundary_rules():
    """ADR-010: verify bounds [1, 8], insufficient data, increase, decrease, maintain."""
    # Insufficient data (< 3 trials) -> MAINTAIN
    insuff = evaluate_adaptation(
        current_difficulty=3,
        recent_correct_flags=[True, True],
        recent_response_times_ms=[1000, 1100],
    )
    assert insuff.decision == "MAINTAIN"
    assert insuff.new_difficulty == 3
    assert insuff.reason == "INSUFFICIENT_DATA"

    # High accuracy & fast RT -> INCREASE (+1)
    inc = evaluate_adaptation(
        current_difficulty=3,
        recent_correct_flags=[True, True, True],
        recent_response_times_ms=[1500, 1700, 1900],
    )
    assert inc.decision == "INCREASE"
    assert inc.new_difficulty == 4
    assert inc.reason == "HIGH_PERFORMANCE"

    # Clamped at max difficulty 8
    max_bound = evaluate_adaptation(
        current_difficulty=8,
        recent_correct_flags=[True, True, True],
        recent_response_times_ms=[1200, 1200, 1200],
    )
    assert max_bound.decision == "MAINTAIN"
    assert max_bound.new_difficulty == 8

    # Low accuracy (< 0.60) -> DECREASE (-1)
    dec = evaluate_adaptation(
        current_difficulty=3,
        recent_correct_flags=[False, False, True],
        recent_response_times_ms=[3000, 3200, 2900],
    )
    assert dec.decision == "DECREASE"
    assert dec.new_difficulty == 2
    assert dec.reason == "LOW_ACCURACY"

    # Clamped at min difficulty 1
    min_bound = evaluate_adaptation(
        current_difficulty=1,
        recent_correct_flags=[False, False, False],
        recent_response_times_ms=[4000, 4000, 4000],
    )
    assert min_bound.decision == "MAINTAIN"
    assert min_bound.new_difficulty == 1


def test_deterministic_trial_generator_and_evaluator():
    """Same seed produces identical stimulus across all 3 cognitive domains."""
    for code in ("memory_sequence", "attention_target", "rule_switching"):
        t1 = generate_trial(game_code=code, session_id="sess-123", trial_number=1, difficulty=3)
        t2 = generate_trial(game_code=code, session_id="sess-123", trial_number=1, difficulty=3)
        assert t1.seed == t2.seed
        assert t1.stimulus == t2.stimulus
        assert t1.expected_answer == t2.expected_answer

        # Correct answer passes server scorer
        if code == "memory_sequence":
            res_ok = evaluate_trial(
                game_code=code,
                expected_answer=t1.expected_answer,
                user_response={"sequence": t1.expected_answer["sequence"]},
            )
            res_bad = evaluate_trial(
                game_code=code,
                expected_answer=t1.expected_answer,
                user_response={"sequence": []},
            )
        elif code == "attention_target":
            res_ok = evaluate_trial(
                game_code=code,
                expected_answer=t1.expected_answer,
                user_response={"selected_indices": t1.expected_answer["target_indices"]},
            )
            res_bad = evaluate_trial(
                game_code=code,
                expected_answer=t1.expected_answer,
                user_response={"selected_indices": []},
            )
        else:
            res_ok = evaluate_trial(
                game_code=code,
                expected_answer=t1.expected_answer,
                user_response={"selected_index": t1.expected_answer["correct_index"]},
            )
            res_bad = evaluate_trial(
                game_code=code,
                expected_answer=t1.expected_answer,
                user_response={"selected_index": 99},
            )
        assert res_ok.is_correct is True and res_ok.errors == 0
        assert res_bad.is_correct is False and res_bad.errors >= 1


def test_game_session_lifecycle_trials_adaptation_and_caregiver_auth():
    """Full E2E: GET /games, session state machine, trials, adaptation, and caregiver view."""
    elder_tok, elder_id = _register("g_elder1", "Arthur Gamer", "ELDER")
    cg_tok, cg_id = _register("g_cg1", "Clara Caregiver", "CAREGIVER")

    games_resp = client.get("/api/v1/games")
    assert games_resp.status_code == 200
    games = games_resp.json()
    assert len(games) >= 3
    mem_game = next(g for g in games if g["code"] == "memory_sequence")

    # Idempotent session creation
    idem_key = f"idem-{uuid.uuid4().hex}"
    s1 = client.post(
        "/api/v1/sessions",
        json={"game_id": mem_game["id"]},
        headers={**_auth(elder_tok), "Idempotency-Key": idem_key},
    )
    assert s1.status_code == 201, s1.text
    s2 = client.post(
        "/api/v1/sessions",
        json={"game_id": mem_game["id"]},
        headers={**_auth(elder_tok), "Idempotency-Key": idem_key},
    )
    assert s2.status_code == 201
    sid = s1.json()["id"]
    assert s2.json()["id"] == sid
    assert s1.json()["status"] == "CREATED"

    # Cannot create trial before starting -> 409
    assert (
        client.post(f"/api/v1/sessions/{sid}/trials", headers=_auth(elder_tok)).status_code == 409
    )

    # Start -> Pause -> Resume
    assert (
        client.post(f"/api/v1/sessions/{sid}/start", headers=_auth(elder_tok)).json()["status"]
        == "ACTIVE"
    )
    assert (
        client.post(f"/api/v1/sessions/{sid}/pause", headers=_auth(elder_tok)).json()["status"]
        == "PAUSED"
    )
    assert (
        client.post(f"/api/v1/sessions/{sid}/resume", headers=_auth(elder_tok)).json()["status"]
        == "ACTIVE"
    )

    # Run 3 fast, accurate trials -> triggers adaptive INCREASE (1 -> 2)
    for t_num in range(1, 4):
        tr = client.post(f"/api/v1/sessions/{sid}/trials", headers=_auth(elder_tok))
        assert tr.status_code == 200
        t_body = tr.json()
        assert "expected_answer" not in t_body
        assert t_body["trial_number"] == t_num
        seq = t_body["stimulus"]["items"]

        sub = client.post(
            f"/api/v1/sessions/{sid}/trials/{t_body['trial_id']}/response",
            json={"response": {"sequence": seq}, "client_response_time_ms": 1500},
            headers=_auth(elder_tok),
        )
        assert sub.status_code == 200, sub.text
        sub_body = sub.json()
        assert sub_body["correct"] is True
        if t_num == 3:
            assert sub_body["adaptation"] is not None
            assert sub_body["adaptation"]["decision"] == "INCREASE"
            assert sub_body["current_difficulty"] == 2

    # Complete session -> computes authoritative score & updates PlayerModel
    comp = client.post(f"/api/v1/sessions/{sid}/complete", headers=_auth(elder_tok))
    assert comp.status_code == 200, comp.text
    c_body = comp.json()
    assert c_body["status"] == "COMPLETED"
    assert c_body["total_trials"] == 3
    assert c_body["correct_trials"] == 3
    assert c_body["score"] == 100.0
    assert c_body["difficulty_start"] == 1
    assert c_body["difficulty_end"] == 2

    # Terminal session cannot be resumed -> 409
    assert (
        client.post(f"/api/v1/sessions/{sid}/resume", headers=_auth(elder_tok)).status_code == 409
    )

    # Idempotent telemetry ingestion
    ev_id = str(uuid.uuid4())
    ev_payload = {
        "event_id": ev_id,
        "event_type": "client.game.rendered",
        "event_version": 1,
        "occurred_at": datetime.now(UTC).isoformat(),
        "session_id": sid,
        "game_id": mem_game["id"],
        "data": {"fps": 60},
    }
    t_resp1 = client.post("/api/v1/telemetry/events", json=ev_payload, headers=_auth(elder_tok))
    assert t_resp1.status_code == 200 and t_resp1.json()["deduplicated"] is False
    t_resp2 = client.post("/api/v1/telemetry/events", json=ev_payload, headers=_auth(elder_tok))
    assert t_resp2.status_code == 200 and t_resp2.json()["deduplicated"] is True

    # Cross-user session_id telemetry injection rejected -> 403
    forged_ev = {
        "event_id": str(uuid.uuid4()),
        "event_type": "client.game.forged",
        "event_version": 1,
        "occurred_at": datetime.now(UTC).isoformat(),
        "session_id": sid,
        "game_id": mem_game["id"],
        "data": {},
    }
    assert (
        client.post("/api/v1/telemetry/events", json=forged_ev, headers=_auth(cg_tok)).status_code
        == 403
    )

    # Caregiver without relationship cannot read elder's player-model -> 403
    assert (
        client.get(
            f"/api/v1/player-model?subject_user_id={elder_id}", headers=_auth(cg_tok)
        ).status_code
        == 403
    )

    # Grant CAREGIVER_ACCESS consent + link caregiver with VIEW_PROGRESS + VIEW_SESSIONS -> 200
    assert (
        client.post(
            "/api/v1/consents",
            json={"consent_type": "CAREGIVER_ACCESS", "version": "1.0", "granted": True},
            headers=_auth(elder_tok),
        ).status_code
        == 201
    )
    rel = client.post(
        "/api/v1/relationships",
        json={"related_user_id": cg_id, "relationship_type": "CAREGIVER"},
        headers=_auth(elder_tok),
    ).json()
    client.patch(
        f"/api/v1/relationships/{rel['id']}/status",
        json={"status": "ACTIVE"},
        headers=_auth(elder_tok),
    )
    client.put(
        f"/api/v1/relationships/{rel['id']}/permissions",
        json={
            "permissions": [
                {"permission": "VIEW_PROGRESS", "granted": True},
                {"permission": "VIEW_SESSIONS", "granted": True},
            ]
        },
        headers=_auth(elder_tok),
    )
    pm_resp = client.get(
        f"/api/v1/player-model?subject_user_id={elder_id}", headers=_auth(cg_tok)
    )
    assert pm_resp.status_code == 200
    assert pm_resp.json()["levels"]["memory"] == 2
    assert pm_resp.json()["session_count"] >= 1
