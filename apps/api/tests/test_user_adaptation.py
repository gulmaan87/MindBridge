"""Multi-User Behavioral, Emotional, and Memory-Response Adaptation Tests."""

from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
_RUN_ID = uuid.uuid4().hex[:8]


def _email(name: str) -> str:
    return f"{name}_{_RUN_ID}@adapttest.com"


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


def _grant(token: str, consent_type: str) -> None:
    r = client.post(
        "/api/v1/consents",
        json={"consent_type": consent_type, "version": "1.0", "granted": True},
        headers=_auth(token),
    )
    assert r.status_code in (201, 409), r.text


def _link_caregiver(elder_token: str, cg_id: str, permissions: list[str]) -> None:
    _grant(elder_token, "CAREGIVER_ACCESS")
    rel = client.post(
        "/api/v1/relationships",
        json={"related_user_id": cg_id, "relationship_type": "CAREGIVER"},
        headers=_auth(elder_token),
    )
    assert rel.status_code == 201, rel.text
    rid = rel.json()["id"]
    assert (
        client.patch(
            f"/api/v1/relationships/{rid}/status",
            json={"status": "ACTIVE"},
            headers=_auth(elder_token),
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/api/v1/relationships/{rid}/permissions",
            json={"permissions": [{"permission": p, "granted": True} for p in permissions]},
            headers=_auth(elder_token),
        ).status_code
        == 200
    )


def test_per_user_emotional_and_memory_adaptation_isolation():
    """Verify two elders adapt independently with zero cross-tenant leakage."""
    elder_a_tok, elder_a_id = _register("adapt_a", "Elder Arthur", "ELDER")
    elder_b_tok, elder_b_id = _register("adapt_b", "Elder Beatrice", "ELDER")
    cg_tok, cg_id = _register("adapt_cg", "Nina Caregiver", "CAREGIVER")

    for tok in (elder_a_tok, elder_b_tok):
        _grant(tok, "MEMORY_STORAGE")
        _grant(tok, "AI_PROCESSING")

    # Link caregiver ONLY to Elder A + verify verified memory for both A and B
    _link_caregiver(elder_a_tok, cg_id, ["VIEW_MEMORIES", "VERIFY_MEMORY", "VIEW_PROGRESS"])

    mem_a = client.post(
        "/api/v1/memories",
        json={"content": "Arthur worked as a clockmaker in Leeds.", "memory_type": "WORK"},
        headers=_auth(elder_a_tok),
    ).json()["id"]
    assert (
        client.post(
            f"/api/v1/memories/{mem_a}/verify",
            json={"decision": "VERIFIED", "notes": "Confirmed."},
            headers=_auth(cg_tok),
        ).status_code
        == 200
    )

    # Elder B also gets a verified memory via Elder B's own caregiver
    _, cg_b_id = _register("adapt_cg_b", "Sam Caregiver", "CAREGIVER")
    # Re-use Sam's token by registering Sam
    cg_b_tok, cg_b_id = _register("adapt_cg_b2", "Sam Caregiver 2", "CAREGIVER")
    _link_caregiver(elder_b_tok, cg_b_id, ["VIEW_MEMORIES", "VERIFY_MEMORY", "VIEW_PROGRESS"])
    mem_b = client.post(
        "/api/v1/memories",
        json={"content": "Beatrice enjoys painting roses.", "memory_type": "INTERESTS"},
        headers=_auth(elder_b_tok),
    ).json()["id"]
    assert (
        client.post(
            f"/api/v1/memories/{mem_b}/verify",
            json={"decision": "VERIFIED", "notes": "Confirmed."},
            headers=_auth(cg_b_tok),
        ).status_code
        == 200
    )

    # Elder A repeats a confused question + submits negative (Confused) feedback
    sess_a = client.post(
        "/api/v1/assistant/sessions", json={"user_role": "ELDER"}, headers=_auth(elder_a_tok)
    ).json()["session_id"]

    msg_a1 = client.post(
        f"/api/v1/assistant/sessions/{sess_a}/messages",
        json={"message": "I am confused, did I work as a clockmaker?"},
        headers=_auth(elder_a_tok),
    )
    assert msg_a1.status_code == 200, msg_a1.text
    m_a1_id = msg_a1.json()["message_id"]

    # Repeat same question -> repeated_query_count increments and tone becomes GENTLE_SHORT
    msg_a2 = client.post(
        f"/api/v1/assistant/sessions/{sess_a}/messages",
        json={"message": "I am confused did I work as a clockmaker"},
        headers=_auth(elder_a_tok),
    )
    assert msg_a2.status_code == 200
    assert msg_a2.json()["metadata"]["preferred_tone"] == "GENTLE_SHORT"
    assert msg_a2.json()["metadata"]["preferred_speech_rate"] == 0.85

    fb_a = client.post(
        f"/api/v1/assistant/messages/{m_a1_id}/feedback",
        json={"helpful": False},
        headers=_auth(elder_a_tok),
    )
    assert fb_a.status_code == 200
    assert fb_a.json()["preferred_tone"] == "GENTLE_SHORT"

    # Elder B expresses joy and gives positive feedback twice -> CALM_DETAILED (0.94x)
    sess_b = client.post(
        "/api/v1/assistant/sessions", json={"user_role": "ELDER"}, headers=_auth(elder_b_tok)
    ).json()["session_id"]
    for q in (
        "Thank you, what wonderful hobby do I enjoy?",
        "I love hearing what hobby I enjoy!",
    ):
        r_b = client.post(
            f"/api/v1/assistant/sessions/{sess_b}/messages",
            json={"message": q},
            headers=_auth(elder_b_tok),
        )
        assert r_b.status_code == 200
        fb_b = client.post(
            f"/api/v1/assistant/messages/{r_b.json()['message_id']}/feedback",
            json={"helpful": True},
            headers=_auth(elder_b_tok),
        )
        assert fb_b.status_code == 200

    # Verify caregiver authorization & tenant isolation on /dashboard/adaptation
    assert (
        client.get(
            f"/api/v1/dashboard/adaptation?subject_user_id={elder_b_id}",
            headers=_auth(cg_tok),
        ).status_code
        == 403
    )

    sum_a = client.get(
        f"/api/v1/dashboard/adaptation?subject_user_id={elder_a_id}",
        headers=_auth(cg_tok),
    )
    assert sum_a.status_code == 200, sum_a.text
    body_a = sum_a.json()
    assert body_a["preferred_tone"] == "GENTLE_SHORT"
    assert body_a["repeated_query_count"] >= 1
    assert body_a["negative_feedback_count"] >= 1
    assert body_a["sensitive_categories"].get("WORK", 0) >= 1
    assert "INTERESTS" not in body_a["comfort_categories"]

    sum_b = client.get(
        f"/api/v1/dashboard/adaptation?subject_user_id={elder_b_id}",
        headers=_auth(cg_b_tok),
    )
    assert sum_b.status_code == 200, sum_b.text
    body_b = sum_b.json()
    assert body_b["preferred_tone"] == "CALM_DETAILED"
    assert body_b["preferred_speech_rate"] == 0.94
    assert body_b["positive_feedback_count"] >= 2
    assert body_b["comfort_categories"].get("INTERESTS", 0) >= 2
    assert "WORK" not in body_b["sensitive_categories"]
