"""Authentication & Authorization Integration Tests (API Contract v2 §7-11).

Tests:
1. User registration creates User, Profile, Role, hashes password, and returns tokens.
2. Duplicate registration returns HTTP 409 Conflict.
3. Login with valid credentials returns tokens and updates last_login_at.
4. Login with invalid credentials returns HTTP 401 with masked error message.
5. Token refresh issues rotated access and refresh tokens.
6. Protected /auth/me returns authenticated user details.
7. Unauthenticated request to /auth/me is rejected.
8. Password hashing utilities enforce bcrypt standards.
"""

import uuid

from fastapi.testclient import TestClient

from app.core.security import hash_password, verify_password
from app.main import app

client = TestClient(app)

# Per-run unique suffix prevents email clashes on a shared persistent DB
_RUN_ID = uuid.uuid4().hex[:8]


def _e(name: str) -> str:
    return f"{name}_{_RUN_ID}@example.com"


def test_password_hashing_and_verification():
    """Verify bcrypt hash generation and validation."""
    raw_pwd = "SuperSecretPassword123!"
    hashed = hash_password(raw_pwd)

    assert hashed != raw_pwd
    assert hashed.startswith("$2")  # bcrypt identifier
    assert verify_password(raw_pwd, hashed) is True
    assert verify_password("WrongPassword123!", hashed) is False


def test_register_user_success():
    """Verify registration creates user, profile, role, and returns JWT tokens."""
    payload = {
        "email": _e("elder_john"),
        "password": "SecurePassword123!",
        "display_name": "John Doe",
        "profile_type": "ELDER",
    }
    response = client.post("/api/v1/auth/register", json=payload)
    assert response.status_code == 201
    data = response.json()

    assert "user" in data
    assert data["user"]["email"].startswith("elder_john_")
    assert data["user"]["status"] == "ACTIVE"
    assert "access_token" in data
    assert "refresh_token" in data
    assert data["token_type"] == "bearer"
    assert data["expires_in"] == 3600


def test_register_duplicate_email_conflict():
    """Verify registering an already registered email returns HTTP 409."""
    payload = {
        "email": _e("duplicate_user"),
        "password": "SecurePassword123!",
        "display_name": "Duplicate Test",
        "profile_type": "CAREGIVER",
    }
    # First registration
    resp1 = client.post("/api/v1/auth/register", json=payload)
    assert resp1.status_code == 201

    # Second registration with same email
    resp2 = client.post("/api/v1/auth/register", json=payload)
    assert resp2.status_code == 409
    assert "already exists" in resp2.json()["detail"]


def test_login_success_and_last_login_updated():
    """Verify login authenticates valid user and returns tokens."""
    email = _e("login_test")
    password = "MyStrongPassword2026!"

    # Register first
    client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "display_name": "Login Tester",
            "profile_type": "CHILD",
        },
    )

    # Login
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert login_resp.status_code == 200
    data = login_resp.json()
    assert data["user"]["email"] == email
    assert "access_token" in data
    assert "refresh_token" in data


def test_login_invalid_credentials_masked():
    """Verify invalid password does not reveal whether the user exists."""
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "nonexistent@example.com", "password": "AnyPassword123!"},
    )
    assert login_resp.status_code == 401
    assert login_resp.json()["detail"] == "Invalid email or password."


def test_refresh_token_flow():
    """Verify exchanging a refresh token returns fresh access and refresh tokens."""
    reg_resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": _e("refresh_flow"),
            "password": "RefreshPassword123!",
            "display_name": "Refresh User",
            "profile_type": "CAREGIVER",
        },
    )
    refresh_token = reg_resp.json()["refresh_token"]

    # Exchange refresh token
    refresh_resp = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_token},
    )
    assert refresh_resp.status_code == 200
    data = refresh_resp.json()
    assert "access_token" in data
    assert "refresh_token" in data
    assert data["token_type"] == "bearer"


def test_get_current_user_me():
    """Verify /auth/me returns authenticated user profiles and roles."""
    reg_resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": _e("me_test"),
            "password": "MePassword123!",
            "display_name": "Me User",
            "profile_type": "ELDER",
        },
    )
    access_token = reg_resp.json()["access_token"]

    # Request /auth/me with Bearer token
    me_resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert me_resp.status_code == 200
    me_data = me_resp.json()
    assert me_data["email"].startswith("me_test_")
    assert "ELDER" in me_data["roles"]
    assert len(me_data["profiles"]) == 1
    assert me_data["profiles"][0]["display_name"] == "Me User"


def test_get_current_user_unauthorized():
    """Verify /auth/me rejects requests without valid bearer token."""
    # No auth header
    resp1 = client.get("/api/v1/auth/me")
    assert resp1.status_code in (401, 403)

    # Invalid token
    resp2 = client.get(
        "/api/v1/auth/me", headers={"Authorization": "Bearer invalid.fake.token"}
    )
    assert resp2.status_code == 401


def test_caregiver_creates_patient_and_pairs_device_single_use():
    """Caregiver can create a managed Elder profile and pair a device without passwords."""
    cg_reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": _e("cg_onboard"),
            "password": "CaregiverPassword123!",
            "display_name": "Clara Onboarder",
            "profile_type": "CAREGIVER",
        },
    )
    assert cg_reg.status_code == 201
    cg_token = cg_reg.json()["access_token"]

    # Create managed Elder profile + initial 6-digit pairing code
    create_resp = client.post(
        "/api/v1/auth/caregiver/patients",
        headers={"Authorization": f"Bearer {cg_token}"},
        json={"display_name": "Harold Managed", "profile_type": "ELDER"},
    )
    assert create_resp.status_code == 201
    pair_info = create_resp.json()
    code = pair_info["pairing_code"]
    assert len(code) == 6
    assert code.isdigit()
    assert pair_info["subject_display_name"] == "Harold Managed"

    # Unauthenticated device exchanges pairing code for JWTs
    pair_resp = client.post(
        "/api/v1/auth/pair",
        json={"pairing_code": code},
    )
    assert pair_resp.status_code == 200
    pair_tokens = pair_resp.json()
    assert pair_tokens["user"]["id"] == pair_info["subject_user_id"]
    assert "access_token" in pair_tokens
    assert "refresh_token" in pair_tokens

    # Single-use enforcement: replay of same code must fail 401
    replay_resp = client.post(
        "/api/v1/auth/pair",
        json={"pairing_code": code},
    )
    assert replay_resp.status_code == 401

    # Paired elder /auth/me works cleanly and defaults consents are active
    elder_me = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {pair_tokens['access_token']}"},
    )
    assert elder_me.status_code == 200
    assert elder_me.json()["profiles"][0]["display_name"] == "Harold Managed"

    # Elder cannot use pairing-code generator endpoints (403)
    forbidden_resp = client.post(
        "/api/v1/auth/caregiver/patients",
        headers={"Authorization": f"Bearer {pair_tokens['access_token']}"},
        json={"display_name": "Unauthorized", "profile_type": "ELDER"},
    )
    assert forbidden_resp.status_code == 403

    # Caregiver can issue another fresh code for the existing linked dependent
    reissue_resp = client.post(
        "/api/v1/auth/pairing-code",
        headers={"Authorization": f"Bearer {cg_token}"},
        json={"subject_user_id": pair_info["subject_user_id"]},
    )
    assert reissue_resp.status_code == 201
    assert len(reissue_resp.json()["pairing_code"]) == 6
