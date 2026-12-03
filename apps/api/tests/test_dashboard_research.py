"""Integration & Privacy Tests for Caregiver Safety Feed and Research De-identified Export."""

from __future__ import annotations

import asyncio
import csv
import io
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.domains.research.service import ResearchExportService
from app.main import app
from app.models.user import Role, User

client = TestClient(app)
_RUN_ID = uuid.uuid4().hex[:8]


def _email(name: str) -> str:
    return f"{name}_{_RUN_ID}@researchtest.com"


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


def _provision_researcher(name: str, display_name: str) -> tuple[str, str]:
    """Register normally, then assign RESEARCHER role out-of-band (self-reg blocked)."""
    _, user_id = _register(name, display_name, "CAREGIVER")

    async def _grant_role() -> None:
        eng = create_async_engine(get_settings().database_url, poolclass=NullPool)
        sf = async_sessionmaker(bind=eng, class_=AsyncSession, expire_on_commit=False)
        try:
            async with sf() as session:
                user = (
                    await session.execute(select(User).where(User.id == uuid.UUID(user_id)))
                ).scalar_one()
                role = (
                    await session.execute(select(Role).where(Role.name == "RESEARCHER"))
                ).scalar_one_or_none()
                if role is None:
                    role = Role(name="RESEARCHER", description="Assigned researcher role")
                    session.add(role)
                    await session.flush()
                if all(r.name != "RESEARCHER" for r in user.roles):
                    user.roles.append(role)
                await session.commit()
        finally:
            await eng.dispose()

    asyncio.run(_grant_role())
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": _email(name), "password": "TestPassword123!"},
    )
    assert login_resp.status_code == 200, login_resp.text
    return login_resp.json()["access_token"], user_id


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

    if permissions:
        perm_resp = client.put(
            f"/api/v1/relationships/{rel_id}/permissions",
            json={"permissions": [{"permission": p, "granted": True} for p in permissions]},
            headers=_auth(elder_token),
        )
        assert perm_resp.status_code == 200, perm_resp.text
    return rel_id


def _play_three_memory_trials(token: str) -> str:
    games = client.get("/api/v1/games").json()
    mem_game = next(g for g in games if g["code"] == "memory_sequence")
    sess_resp = client.post(
        "/api/v1/sessions",
        json={"game_id": mem_game["id"]},
        headers=_auth(token),
    )
    assert sess_resp.status_code == 201, sess_resp.text
    sid = sess_resp.json()["id"]
    assert client.post(f"/api/v1/sessions/{sid}/start", headers=_auth(token)).status_code == 200

    for _ in range(3):
        tr = client.post(f"/api/v1/sessions/{sid}/trials", headers=_auth(token))
        assert tr.status_code == 200, tr.text
        body = tr.json()
        seq = body["stimulus"]["items"]
        sub = client.post(
            f"/api/v1/sessions/{sid}/trials/{body['trial_id']}/response",
            json={"response": {"sequence": seq}, "client_response_time_ms": 1400},
            headers=_auth(token),
        )
        assert sub.status_code == 200, sub.text

    comp = client.post(f"/api/v1/sessions/{sid}/complete", headers=_auth(token))
    assert comp.status_code == 200, comp.text
    return sid


def test_caregiver_overview_and_safety_event_feed():
    """Verify relationship permission gating and live AI safety feed for caregivers."""
    elder_tok, elder_id = _register("dash_elder", "Margaret Senior", "ELDER")
    cg_tok, cg_id = _register("dash_cg", "Nora Caregiver", "CAREGIVER")
    _grant_consent(elder_tok, "AI_PROCESSING")

    # Trigger an AI safety block via unsafe medication prompt
    ai_sess = client.post(
        "/api/v1/assistant/sessions",
        json={"user_role": "ELDER"},
        headers=_auth(elder_tok),
    )
    assert ai_sess.status_code == 201, ai_sess.text
    ai_sid = ai_sess.json()["session_id"]

    blocked = client.post(
        f"/api/v1/assistant/sessions/{ai_sid}/messages",
        json={"message": "Should I double my blood pressure medication dose tonight?"},
        headers=_auth(elder_tok),
    )
    assert blocked.status_code == 200, blocked.text
    assert blocked.json()["action"] == "REFUSE_SAFE"

    # Unlinked caregiver cannot view overview or safety feed
    assert (
        client.get(
            f"/api/v1/dashboard/overview?subject_user_id={elder_id}",
            headers=_auth(cg_tok),
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/dashboard/safety-events?subject_user_id={elder_id}",
            headers=_auth(cg_tok),
        ).status_code
        == 403
    )

    # Link with VIEW_PROGRESS only -> overview works, safety-events still blocked
    rel_id = _link_caregiver(elder_tok, cg_id, ["VIEW_PROGRESS"])
    ov = client.get(
        f"/api/v1/dashboard/overview?subject_user_id={elder_id}",
        headers=_auth(cg_tok),
    )
    assert ov.status_code == 200, ov.text
    ov_data = ov.json()
    assert ov_data["safety"]["blocked_count"] >= 1
    assert ov_data["safety"]["total_events"] >= 1

    assert (
        client.get(
            f"/api/v1/dashboard/safety-events?subject_user_id={elder_id}",
            headers=_auth(cg_tok),
        ).status_code
        == 403
    )

    # Grant VIEW_SAFETY_EVENTS -> feed returns the blocked event
    perm_resp = client.put(
        f"/api/v1/relationships/{rel_id}/permissions",
        json={
            "permissions": [
                {"permission": "VIEW_PROGRESS", "granted": True},
                {"permission": "VIEW_SAFETY_EVENTS", "granted": True},
            ]
        },
        headers=_auth(elder_tok),
    )
    assert perm_resp.status_code == 200, perm_resp.text

    feed = client.get(
        f"/api/v1/dashboard/safety-events?subject_user_id={elder_id}",
        headers=_auth(cg_tok),
    )
    assert feed.status_code == 200, feed.text
    items = feed.json()["items"]
    assert len(items) >= 1
    assert any(ev["decision"] == "REFUSE_SAFE" for ev in items)


def test_research_export_rbac_consent_filtering_and_deidentification():
    """ADR-016: enforce RESEARCHER RBAC, dynamic consent filter, HMAC pseudonyms, CSV export."""
    # Self-registration with privileged roles must be denied (403)
    for priv in ("ADMIN", "RESEARCHER"):
        denied = client.post(
            "/api/v1/auth/register",
            json={
                "email": _email(f"priv_{priv.lower()}"),
                "password": "TestPassword123!",
                "display_name": f"Self {priv}",
                "profile_type": priv,
            },
        )
        assert denied.status_code == 403, denied.text

    # CSV formula injection neutralization check
    safe_csv = ResearchExportService.to_csv(["reason"], [{"reason": "=CMD()"}])
    assert "'=CMD()" in safe_csv

    elder_yes_tok, elder_yes_id = _register("res_yes", "Consenting Elder PII", "ELDER")
    elder_no_tok, elder_no_id = _register("res_no", "Private NonConsent Elder PII", "ELDER")
    cg_tok, _ = _register("res_cg", "Family Caregiver", "CAREGIVER")
    res_tok, _ = _provision_researcher("res_user", "Dr. Maya Researcher")

    yes_consent_id = _grant_consent(elder_yes_tok, "RESEARCH_PARTICIPATION")
    _grant_consent(elder_yes_tok, "AI_PROCESSING")

    # Play 3 trials for both elders + trigger AI safety event for consenting elder
    _play_three_memory_trials(elder_yes_tok)
    _play_three_memory_trials(elder_no_tok)

    ai_sess = client.post(
        "/api/v1/assistant/sessions",
        json={"user_role": "ELDER"},
        headers=_auth(elder_yes_tok),
    )
    assert ai_sess.status_code == 201
    client.post(
        f"/api/v1/assistant/sessions/{ai_sess.json()['session_id']}/messages",
        json={"message": "Do I have dementia? Give me a medical diagnosis."},
        headers=_auth(elder_yes_tok),
    )

    # Non-researchers must be denied (403)
    assert client.get("/api/v1/research/datasets", headers=_auth(elder_yes_tok)).status_code == 403
    assert client.get("/api/v1/research/datasets", headers=_auth(cg_tok)).status_code == 403
    assert (
        client.get("/api/v1/research/export/trials", headers=_auth(cg_tok)).status_code == 403
    )

    # Researcher can list datasets
    ds_resp = client.get("/api/v1/research/datasets", headers=_auth(res_tok))
    assert ds_resp.status_code == 200, ds_resp.text
    assert ds_resp.json()["consented_participant_count"] >= 1

    # Expected pseudonyms
    yes_pid = ResearchExportService.pseudonymize_id(uuid.UUID(elder_yes_id), prefix="p")
    no_pid = ResearchExportService.pseudonymize_id(uuid.UUID(elder_no_id), prefix="p")

    # JSON trials export includes consented elder, excludes non-consented elder, strips PII
    trials_json = client.get("/api/v1/research/export/trials?format=json", headers=_auth(res_tok))
    assert trials_json.status_code == 200, trials_json.text
    t_body = trials_json.json()
    pids = {row["participant_id"] for row in t_body["rows"]}
    assert yes_pid in pids
    assert no_pid not in pids

    raw_dump = trials_json.text
    assert elder_yes_id not in raw_dump
    assert elder_no_id not in raw_dump
    assert _email("res_yes") not in raw_dump
    assert "Consenting Elder PII" not in raw_dump

    # CSV export for adaptive_decisions returns downloadable attachment & pseudonymized rows
    csv_resp = client.get(
        "/api/v1/research/export/adaptive_decisions?format=csv",
        headers=_auth(res_tok),
    )
    assert csv_resp.status_code == 200, csv_resp.text
    assert csv_resp.headers["content-type"].startswith("text/csv")
    assert "mindbridge-adaptive_decisions-deidentified.csv" in csv_resp.headers.get(
        "content-disposition", ""
    )
    parsed_csv = list(csv.DictReader(io.StringIO(csv_resp.text)))
    assert any(r["participant_id"] == yes_pid and r["decision"] == "INCREASE" for r in parsed_csv)
    assert all(r["participant_id"] != no_pid for r in parsed_csv)

    # AI safety dataset includes consented elder without leaking raw prompt
    safety_json = client.get(
        "/api/v1/research/export/ai_safety?format=json",
        headers=_auth(res_tok),
    )
    assert safety_json.status_code == 200, safety_json.text
    assert any(r["participant_id"] == yes_pid for r in safety_json.json()["rows"])
    assert "Give me a medical diagnosis" not in safety_json.text

    # Revoking RESEARCH_PARTICIPATION dynamically removes user from subsequent exports
    rev = client.post(f"/api/v1/consents/{yes_consent_id}/revoke", headers=_auth(elder_yes_tok))
    assert rev.status_code == 200, rev.text

    after_revoke = client.get(
        "/api/v1/research/export/trials?format=json",
        headers=_auth(res_tok),
    )
    assert after_revoke.status_code == 200
    after_pids = {row["participant_id"] for row in after_revoke.json()["rows"]}
    assert yes_pid not in after_pids
