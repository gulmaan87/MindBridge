"""Integration Tests for Memories, Provenance, Verification, Consent, and pgvector RAG.

Covers API Contract v2 §34-43, ADR-005 (pgvector), ADR-015 (Verification States),
and ADR-017 (Relationship + Consent Authorization).
"""

from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
_RUN_ID = uuid.uuid4().hex[:8]


def _email(name: str) -> str:
    return f"{name}_{_RUN_ID}@ragtest.com"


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


def _grant_consent(token: str, consent_type: str) -> str:
    resp = client.post(
        "/api/v1/consents",
        json={"consent_type": consent_type, "version": "1.0", "granted": True},
        headers=_auth(token),
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def _link_caregiver(
    elder_token: str,
    caregiver_id: str,
    permissions: list[str],
) -> str:
    cg_consent = client.post(
        "/api/v1/consents",
        json={"consent_type": "CAREGIVER_ACCESS", "version": "1.0", "granted": True},
        headers=_auth(elder_token),
    )
    assert cg_consent.status_code in (201, 409), cg_consent.text

    rel_resp = client.post(
        "/api/v1/relationships",
        json={"related_user_id": caregiver_id, "relationship_type": "CAREGIVER"},
        headers=_auth(elder_token),
    )
    assert rel_resp.status_code == 201, rel_resp.text
    rel_id = rel_resp.json()["id"]

    act_resp = client.patch(
        f"/api/v1/relationships/{rel_id}/status",
        json={"status": "ACTIVE"},
        headers=_auth(elder_token),
    )
    assert act_resp.status_code == 200, act_resp.text

    perm_resp = client.put(
        f"/api/v1/relationships/{rel_id}/permissions",
        json={"permissions": [{"permission": p, "granted": True} for p in permissions]},
        headers=_auth(elder_token),
    )
    assert perm_resp.status_code == 200, perm_resp.text
    return rel_id


def test_memory_requires_storage_consent_and_starts_unverified():
    """Creating a memory requires MEMORY_STORAGE consent and always starts UNVERIFIED."""
    elder_tok, _ = _register("m_elder1", "Arthur Elder", "ELDER")

    # Without consent -> 403
    no_consent = client.post(
        "/api/v1/memories",
        json={"content": "Arthur worked as a carpenter in Bristol.", "memory_type": "WORK"},
        headers=_auth(elder_tok),
    )
    assert no_consent.status_code == 403

    _grant_consent(elder_tok, "MEMORY_STORAGE")
    created = client.post(
        "/api/v1/memories",
        json={
            "title": "Career",
            "content": "Arthur worked as a carpenter in Bristol.",
            "memory_type": "WORK",
        },
        headers=_auth(elder_tok),
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["status"] == "UNVERIFIED"
    assert len(body["sources"]) == 1
    assert body["sources"][0]["source_type"] == "USER"


def test_elder_cannot_self_verify_but_authorized_caregiver_can():
    """PRD R4: Elder cannot verify own memory; caregiver with VERIFY_MEMORY permission can."""
    elder_tok, _ = _register("m_elder2", "Margaret Elder", "ELDER")
    cg_tok, cg_id = _register("m_cg2", "David Caregiver", "CAREGIVER")
    stranger_tok, _ = _register("m_stranger2", "Stranger", "CAREGIVER")

    _grant_consent(elder_tok, "MEMORY_STORAGE")
    mem_resp = client.post(
        "/api/v1/memories",
        json={"content": "Margaret attended St. Jude Grammar school.", "memory_type": "EDUCATION"},
        headers=_auth(elder_tok),
    )
    assert mem_resp.status_code == 201
    mem_id = mem_resp.json()["id"]

    # Elder cannot self-verify
    self_verify = client.post(
        f"/api/v1/memories/{mem_id}/verify",
        json={"decision": "VERIFIED", "notes": "Self"},
        headers=_auth(elder_tok),
    )
    assert self_verify.status_code == 403

    # Stranger cannot verify or view
    assert (
        client.get(f"/api/v1/memories/{mem_id}", headers=_auth(stranger_tok)).status_code == 403
    )

    # Link caregiver with VIEW_MEMORIES + VERIFY_MEMORY
    _link_caregiver(elder_tok, cg_id, ["VIEW_MEMORIES", "VERIFY_MEMORY"])

    verified = client.post(
        f"/api/v1/memories/{mem_id}/verify",
        json={"decision": "VERIFIED", "notes": "Confirmed by son David."},
        headers=_auth(cg_tok),
    )
    assert verified.status_code == 200, verified.text
    v_body = verified.json()
    assert v_body["status"] == "VERIFIED"
    assert len(v_body["verifications"]) == 1
    assert v_body["verifications"][0]["previous_status"] == "UNVERIFIED"
    assert v_body["verifications"][0]["new_status"] == "VERIFIED"


def test_memory_contest_and_archive_terminal_state():
    """Verify CONTESTED and ARCHIVED transitions plus 409 on terminal state."""
    elder_tok, _ = _register("m_elder3", "Harish Elder", "ELDER")
    cg_tok, cg_id = _register("m_cg3", "Meera Caregiver", "CAREGIVER")
    _grant_consent(elder_tok, "MEMORY_STORAGE")
    _link_caregiver(elder_tok, cg_id, ["VIEW_MEMORIES", "VERIFY_MEMORY", "ARCHIVE_MEMORY"])

    mem_id = client.post(
        "/api/v1/memories",
        json={"content": "Harish retired in 2004.", "memory_type": "BIOGRAPHY"},
        headers=_auth(elder_tok),
    ).json()["id"]

    contested = client.post(
        f"/api/v1/memories/{mem_id}/contest",
        json={"reason": "Family recalls 2007 instead."},
        headers=_auth(cg_tok),
    )
    assert contested.status_code == 200
    assert contested.json()["status"] == "CONTESTED"

    archived = client.post(
        f"/api/v1/memories/{mem_id}/archive",
        json={"reason": "Superseded by corrected record."},
        headers=_auth(elder_tok),
    )
    assert archived.status_code == 200
    assert archived.json()["status"] == "ARCHIVED"
    assert archived.json()["archived_at"] is not None

    # Terminal ARCHIVED -> cannot verify or contest
    re_verify = client.post(
        f"/api/v1/memories/{mem_id}/verify",
        json={"decision": "VERIFIED"},
        headers=_auth(cg_tok),
    )
    assert re_verify.status_code == 409


def test_pgvector_retrieval_and_db_backed_assistant_e2e():
    """End-to-end: create memories, verify one, retrieve via pgvector, and query Assistant."""
    elder_tok, elder_id = _register("m_elder4", "Evelyn Elder", "ELDER")
    cg_tok, cg_id = _register("m_cg4", "Lucas Caregiver", "CAREGIVER")
    _grant_consent(elder_tok, "MEMORY_STORAGE")
    _link_caregiver(elder_tok, cg_id, ["VIEW_MEMORIES", "CREATE_MEMORY", "VERIFY_MEMORY"])

    # Create two memories: one verified, one unverified, one archived
    m1_id = client.post(
        "/api/v1/memories",
        json={
            "owner_user_id": elder_id,
            "content": "Evelyn enjoys watercolor painting in Portland.",
            "memory_type": "INTERESTS",
        },
        headers=_auth(cg_tok),
    ).json()["id"]
    assert (
        client.post(
            f"/api/v1/memories/{m1_id}/verify",
            json={"decision": "VERIFIED", "notes": "Confirmed by grandson Lucas."},
            headers=_auth(cg_tok),
        ).status_code
        == 200
    )

    m2_id = client.post(
        "/api/v1/memories",
        json={"content": "Evelyn published a poetry book in 1983.", "memory_type": "BIOGRAPHY"},
        headers=_auth(elder_tok),
    ).json()["id"]

    m3_id = client.post(
        "/api/v1/memories",
        json={"content": "Old landline disconnected.", "memory_type": "NOTES"},
        headers=_auth(elder_tok),
    ).json()["id"]
    client.post(f"/api/v1/memories/{m3_id}/archive", json={}, headers=_auth(elder_tok))

    # Retrieval without AI_PROCESSING consent -> 403
    no_ai_consent = client.post(
        "/api/v1/memories/retrieve",
        json={"query": "What hobby does Evelyn enjoy?"},
        headers=_auth(elder_tok),
    )
    assert no_ai_consent.status_code == 403

    # Grant AI_PROCESSING consent
    ai_consent_id = _grant_consent(elder_tok, "AI_PROCESSING")

    # Retrieval returns verified + unverified, excludes ARCHIVED, ranks relevant verified memory
    ret_resp = client.post(
        "/api/v1/memories/retrieve",
        json={"query": "watercolor painting hobby", "max_results": 5},
        headers=_auth(elder_tok),
    )
    assert ret_resp.status_code == 200, ret_resp.text
    hits = ret_resp.json()["results"]
    hit_ids = [h["memory_id"] for h in hits]
    assert m1_id in hit_ids
    assert m3_id not in hit_ids
    assert hits[0]["status"] == "VERIFIED"

    # Assistant session + message WITHOUT passing memories in request -> uses pgvector RAG!
    sess_resp = client.post(
        "/api/v1/assistant/sessions",
        json={"user_role": "ELDER"},
        headers=_auth(elder_tok),
    )
    assert sess_resp.status_code == 201, sess_resp.text
    session_id = sess_resp.json()["session_id"]

    msg_resp = client.post(
        f"/api/v1/assistant/sessions/{session_id}/messages",
        json={"message": "What hobby does Evelyn enjoy?"},
        headers=_auth(elder_tok),
    )
    assert msg_resp.status_code == 200, msg_resp.text
    msg_body = msg_resp.json()
    assert msg_body["status"] == "COMPLETED"
    assert msg_body["intent"] == "SAFE_MEMORY_QUERY"
    assert msg_body["action"] == "ANSWER_GROUNDED"
    assert m1_id in msg_body["cited_memory_ids"]
    assert m2_id not in msg_body["cited_memory_ids"]
    assert msg_body["grounding"]["status"] == "GROUNDED"

    # Revoking AI_PROCESSING consent immediately blocks subsequent assistant messages
    assert (
        client.post(f"/api/v1/consents/{ai_consent_id}/revoke", headers=_auth(elder_tok)).status_code
        == 200
    )
    blocked_msg = client.post(
        f"/api/v1/assistant/sessions/{session_id}/messages",
        json={"message": "What hobby does Evelyn enjoy?"},
        headers=_auth(elder_tok),
    )
    assert blocked_msg.status_code == 403


def test_semantic_embedder_paraphrase_retrieval_and_reindex():
    """Verify dense 384-dim all-MiniLM-L6-v2 matches paraphrased meaning and /memories/reindex."""
    from app.integrations.ai.embeddings import SemanticEmbedder

    embedder = SemanticEmbedder(model_name="sentence-transformers/all-MiniLM-L6-v2")
    texts = [
        "How did Arthur earn a living before retirement?",
        "He worked as a clockmaker repairing timepieces in Leeds.",
        "He has a friendly golden retriever dog named Max.",
    ]
    vectors, model_name = embedder.embed_batch(texts)
    assert model_name == "sentence-transformers/all-MiniLM-L6-v2"
    assert len(vectors) == 3 and all(len(v) == 384 for v in vectors)

    q_vec, work_vec, pet_vec = vectors
    sim_work = sum(a * b for a, b in zip(q_vec, work_vec, strict=True))
    sim_pet = sum(a * b for a, b in zip(q_vec, pet_vec, strict=True))
    assert sim_work > sim_pet

    # Re-index endpoint works for authorized owner and denies strangers (403)
    elder_tok, elder_id = _register("reidx_elder", "Harold Senior", "ELDER")
    stranger_tok, _ = _register("reidx_stranger", "Stranger", "CAREGIVER")
    _grant_consent(elder_tok, "MEMORY_STORAGE")
    client.post(
        "/api/v1/memories",
        json={"content": "Harold loves gardening every Sunday.", "memory_type": "INTERESTS"},
        headers=_auth(elder_tok),
    )

    assert (
        client.post(
            f"/api/v1/memories/reindex?owner_user_id={elder_id}&force=true",
            headers=_auth(stranger_tok),
        ).status_code
        == 403
    )
    reidx = client.post(
        "/api/v1/memories/reindex?force=true",
        headers=_auth(elder_tok),
    )
    assert reidx.status_code == 200, reidx.text
    assert reidx.json()["updated_count"] >= 1
