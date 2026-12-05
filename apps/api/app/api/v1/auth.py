"""Authentication Endpoints (API Contract v2 §7-11).

Implements:
- POST /api/v1/auth/register
- POST /api/v1/auth/login
- POST /api/v1/auth/refresh
- POST /api/v1/auth/logout
- GET /api/v1/auth/me
"""

import logging
import secrets
import uuid
from datetime import UTC, datetime

import jwt
from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.core.security_state import (
    consume_pairing_code,
    create_pairing_code,
    enforce_rate_limit,
    get_client_ip,
    is_token_revoked,
    revoke_token_jti,
)
from app.db.session import get_db_session
from app.models.consent import Consent, ConsentType
from app.models.relationship import (
    PermissionType,
    Relationship,
    RelationshipPermission,
    RelationshipStatus,
)
from app.models.user import Profile, ProfileType, Role, User, UserStatus
from app.schemas.auth import (
    AuthResponse,
    CaregiverCreatePatientRequest,
    CurrentUserResponse,
    LoginRequest,
    LogoutRequest,
    PairExchangeRequest,
    PairingCodeCreateRequest,
    PairingCodeResponse,
    ProfileResponse,
    RefreshTokenRequest,
    RegisterRequest,
    RoleAssignRequest,
    TokenRefreshResponse,
    UserSummary,
)

logger = logging.getLogger(__name__)
settings = get_settings()
_optional_bearer = HTTPBearer(auto_error=False)
_PRIVILEGED_ROLES = frozenset({ProfileType.ADMIN, ProfileType.RESEARCHER})

router = APIRouter(tags=["authentication"])


def _remaining_ttl_seconds(decoded: dict, default_seconds: int) -> int:
    exp = decoded.get("exp")
    if isinstance(exp, (int, float)):
        return max(1, int(exp - datetime.now(UTC).timestamp()))
    return default_seconds


@router.post(
    "/auth/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new platform user",
)
async def register_user(
    payload: RegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
) -> AuthResponse:
    """Create a new user identity and default persona profile."""
    client_ip = get_client_ip(request)
    await enforce_rate_limit(
        bucket=f"register:{client_ip}:{payload.email.lower()}",
        max_requests=settings.rate_limit_auth_max_attempts,
        window_seconds=settings.rate_limit_auth_window_seconds,
    )
    await enforce_rate_limit(
        bucket=f"register_ip:{client_ip}",
        max_requests=200,
        window_seconds=settings.rate_limit_auth_window_seconds,
    )
    if payload.profile_type in _PRIVILEGED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Self-registration with privileged role '{payload.profile_type.value}' "
                "is not permitted."
            ),
        )
    # Check if email is already taken
    stmt = select(User).where(User.email == payload.email)
    result = await db.execute(stmt)
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    # Hash password securely
    hashed_pwd = hash_password(payload.password)

    # Fetch or create the initial role matching profile_type
    role_name = payload.profile_type.value
    role_stmt = select(Role).where(Role.name == role_name)
    role_result = await db.execute(role_stmt)
    role = role_result.scalar_one_or_none()

    if not role:
        role = Role(name=role_name, description=f"Default role for {role_name} persona")
        db.add(role)
        await db.flush()

    # Create User
    new_user = User(
        email=payload.email,
        password_hash=hashed_pwd,
        status=UserStatus.ACTIVE.value,
        email_verified=False,
        last_login_at=datetime.now(UTC),
    )
    new_user.roles.append(role)
    db.add(new_user)
    await db.flush()

    # Create Profile
    new_profile = Profile(
        user_id=new_user.id,
        profile_type=payload.profile_type.value,
        display_name=payload.display_name,
        timezone="UTC",
        language="en",
    )
    db.add(new_profile)
    await db.flush()

    # Generate JWT Tokens
    user_roles = [r.name for r in new_user.roles]
    access_token = create_access_token(subject=new_user.id, roles=user_roles)
    refresh_token = create_refresh_token(subject=new_user.id)

    return AuthResponse(
        user=UserSummary(
            id=new_user.id,
            email=new_user.email,
            status=new_user.status,
        ),
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=settings.access_token_expire_minutes * 60,
    )


# Precomputed bcrypt hash used for constant-time evaluation when user is not found,
# preventing account enumeration via timing analysis (Engineering Rules §6).
_DUMMY_BCRYPT_HASH = "$2b$12$K1V4k/40Zz3dK3zL4Q7n.uVj31k05d21tq8fH.38n2.w1vXvYq8qO"


@router.post(
    "/auth/login",
    response_model=AuthResponse,
    status_code=status.HTTP_200_OK,
    summary="Authenticate with email and password",
)
async def login_user(
    payload: LoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
) -> AuthResponse:
    """Authenticate credentials and issue short-lived access & refresh tokens."""
    client_ip = get_client_ip(request)
    await enforce_rate_limit(
        bucket=f"login:{client_ip}:{payload.email.lower()}",
        max_requests=settings.rate_limit_auth_max_attempts,
        window_seconds=settings.rate_limit_auth_window_seconds,
    )
    await enforce_rate_limit(
        bucket=f"login_ip:{client_ip}",
        max_requests=100,
        window_seconds=settings.rate_limit_auth_window_seconds,
    )
    stmt = select(User).where(User.email == payload.email)
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()

    # Defeat account enumeration timing attacks: always compute bcrypt verification
    target_hash = user.password_hash if user else _DUMMY_BCRYPT_HASH
    password_valid = verify_password(payload.password, target_hash)

    if not user or not password_valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if user.status != UserStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account is {user.status.lower()}.",
        )

    # Update last login timestamp
    user.last_login_at = datetime.now(UTC)
    await db.flush()

    user_roles = [r.name for r in user.roles]
    access_token = create_access_token(subject=user.id, roles=user_roles)
    refresh_token = create_refresh_token(subject=user.id)

    return AuthResponse(
        user=UserSummary(
            id=user.id,
            email=user.email,
            status=user.status,
        ),
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=settings.access_token_expire_minutes * 60,
    )


@router.post(
    "/auth/refresh",
    response_model=TokenRefreshResponse,
    status_code=status.HTTP_200_OK,
    summary="Refresh an expired access token",
)
async def refresh_access_token(
    payload: RefreshTokenRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
) -> TokenRefreshResponse:
    """Exchange a valid refresh token for a fresh access and rotated refresh token."""
    await enforce_rate_limit(
        bucket=f"refresh:{get_client_ip(request)}",
        max_requests=60,
        window_seconds=settings.rate_limit_auth_window_seconds,
    )
    try:
        decoded = decode_token(payload.refresh_token)
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from None

    if decoded.get("type") != "refresh":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type for refresh endpoint.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    old_jti = decoded.get("jti")
    if await is_token_revoked(old_jti):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has already been used or revoked.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = decoded.get("sub")
    stmt = select(User).where(User.id == user_id)
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()

    if not user or user.status != UserStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account inactive or deleted.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if old_jti:
        await revoke_token_jti(
            old_jti,
            _remaining_ttl_seconds(decoded, settings.refresh_token_expire_days * 86400),
        )

    user_roles = [r.name for r in user.roles]
    new_access_token = create_access_token(subject=user.id, roles=user_roles)
    new_refresh_token = create_refresh_token(subject=user.id)

    return TokenRefreshResponse(
        access_token=new_access_token,
        refresh_token=new_refresh_token,
        token_type="bearer",
        expires_in=settings.access_token_expire_minutes * 60,
    )


@router.post(
    "/auth/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Invalidate active user session",
)
async def logout_user(
    payload: LogoutRequest | None = Body(default=None),
    credentials: HTTPAuthorizationCredentials | None = Depends(_optional_bearer),
) -> Response:
    """Revoke presented access/refresh JWT identifiers in Redis."""
    if credentials is not None:
        try:
            decoded_access = decode_token(credentials.credentials)
            jti = decoded_access.get("jti")
            if jti:
                await revoke_token_jti(
                    jti,
                    _remaining_ttl_seconds(
                        decoded_access, settings.access_token_expire_minutes * 60
                    ),
                )
        except jwt.PyJWTError:
            pass

    if payload and payload.refresh_token:
        try:
            decoded_refresh = decode_token(payload.refresh_token)
            jti = decoded_refresh.get("jti")
            if jti:
                await revoke_token_jti(
                    jti,
                    _remaining_ttl_seconds(
                        decoded_refresh, settings.refresh_token_expire_days * 86400
                    ),
                )
        except jwt.PyJWTError:
            pass

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/admin/users/{user_id}/roles",
    response_model=CurrentUserResponse,
    summary="Assign a platform role to a user (ADMIN only)",
)
async def assign_user_role(
    user_id: uuid.UUID,
    payload: RoleAssignRequest,
    db: AsyncSession = Depends(get_db_session),
    _admin: User = Depends(require_role(ProfileType.ADMIN.value)),
) -> CurrentUserResponse:
    """Grant a role such as RESEARCHER or ADMIN (restricted to ADMIN actors)."""
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target user not found.",
        )

    role_name = payload.role_name.value
    role = (await db.execute(select(Role).where(Role.name == role_name))).scalar_one_or_none()
    if role is None:
        role = Role(name=role_name, description=f"Assigned role {role_name}")
        db.add(role)
        await db.flush()

    if all(r.name != role_name for r in user.roles):
        user.roles.append(role)
        await db.commit()
        await db.refresh(user)

    return CurrentUserResponse(
        id=user.id,
        email=user.email,
        status=user.status,
        email_verified=user.email_verified,
        roles=[r.name for r in user.roles],
        profiles=[
            ProfileResponse(
                id=p.id,
                profile_type=p.profile_type,
                display_name=p.display_name,
                timezone=p.timezone,
                language=p.language,
            )
            for p in user.profiles
        ],
        created_at=user.created_at,
    )


_MANAGED_PATIENT_PERMISSIONS = (
    PermissionType.VIEW_MEMORIES,
    PermissionType.CREATE_MEMORY,
    PermissionType.VERIFY_MEMORY,
    PermissionType.EDIT_MEMORY,
    PermissionType.ARCHIVE_MEMORY,
    PermissionType.VIEW_PROGRESS,
    PermissionType.VIEW_SESSIONS,
    PermissionType.VIEW_AI_ACTIVITY,
    PermissionType.VIEW_SAFETY_EVENTS,
)
_MANAGED_DEFAULT_CONSENTS = (
    ConsentType.MEMORY_STORAGE,
    ConsentType.AI_PROCESSING,
    ConsentType.VOICE_PROCESSING,
    ConsentType.CAREGIVER_ACCESS,
)


def _assert_caregiver_actor(user: User) -> None:
    role_names = {r.name for r in user.roles}
    if not ({ProfileType.CAREGIVER.value, ProfileType.ADMIN.value} & role_names):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only caregiver or admin accounts can manage patient pairing.",
        )


@router.post(
    "/auth/caregiver/patients",
    response_model=PairingCodeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a managed patient profile and issue a 6-digit pairing code",
)
async def caregiver_create_patient(
    payload: CaregiverCreatePatientRequest,
    db: AsyncSession = Depends(get_db_session),
    caregiver: User = Depends(get_current_user),
) -> PairingCodeResponse:
    """Allow an authenticated caregiver to onboard a dependent without patient passwords."""
    _assert_caregiver_actor(caregiver)
    if payload.profile_type not in {ProfileType.ELDER, ProfileType.CHILD}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Managed patient accounts must use ELDER or CHILD profile_type.",
        )

    role_name = payload.profile_type.value
    role = (
        await db.execute(select(Role).where(Role.name == role_name))
    ).scalar_one_or_none()
    if role is None:
        role = Role(name=role_name, description=f"Default role for {role_name} persona")
        db.add(role)
        await db.flush()

    placeholder_email = f"paired-{uuid.uuid4().hex[:12]}@patient.mindbridge.local"
    patient_user = User(
        email=placeholder_email,
        password_hash=hash_password(secrets.token_urlsafe(24)),
        status=UserStatus.ACTIVE.value,
        email_verified=False,
    )
    patient_user.roles.append(role)
    db.add(patient_user)
    await db.flush()

    patient_profile = Profile(
        user_id=patient_user.id,
        profile_type=role_name,
        display_name=payload.display_name.strip(),
        timezone="UTC",
        language="en",
    )
    db.add(patient_profile)
    await db.flush()

    rel = Relationship(
        subject_user_id=patient_user.id,
        related_user_id=caregiver.id,
        relationship_type=payload.relationship_type.value,
        status=RelationshipStatus.ACTIVE.value,
    )
    for perm in _MANAGED_PATIENT_PERMISSIONS:
        rel.permissions.append(
            RelationshipPermission(permission=perm.value, granted=True)
        )
    db.add(rel)
    await db.flush()

    if payload.grant_default_consents:
        now = datetime.now(UTC)
        for ctype in _MANAGED_DEFAULT_CONSENTS:
            db.add(
                Consent(
                    user_id=patient_user.id,
                    consent_type=ctype.value,
                    version="1.0",
                    granted=True,
                    granted_at=now,
                    metadata_payload={
                        "setup_mode": "caregiver_managed_onboarding",
                        "caregiver_user_id": str(caregiver.id),
                    },
                )
            )
        await db.flush()

    ttl_seconds = 900
    pairing_code = await create_pairing_code(
        patient_user_id=str(patient_user.id),
        caregiver_user_id=str(caregiver.id),
        ttl_seconds=ttl_seconds,
    )

    return PairingCodeResponse(
        pairing_code=pairing_code,
        subject_user_id=patient_user.id,
        subject_display_name=patient_profile.display_name,
        expires_in_seconds=ttl_seconds,
        relationship_id=rel.id,
    )


@router.post(
    "/auth/pairing-code",
    response_model=PairingCodeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate a 6-digit pairing code for an active linked patient",
)
async def create_dependent_pairing_code(
    payload: PairingCodeCreateRequest,
    db: AsyncSession = Depends(get_db_session),
    caregiver: User = Depends(get_current_user),
) -> PairingCodeResponse:
    """Issue a short-lived device pairing code for an active caregiver-subject link."""
    _assert_caregiver_actor(caregiver)
    rel = (
        await db.execute(
            select(Relationship).where(
                Relationship.subject_user_id == payload.subject_user_id,
                Relationship.related_user_id == caregiver.id,
                Relationship.status == RelationshipStatus.ACTIVE.value,
            )
        )
    ).scalar_one_or_none()
    if rel is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active caregiver relationship required to pair this patient device.",
        )

    subject = (
        await db.execute(select(User).where(User.id == payload.subject_user_id))
    ).scalar_one_or_none()
    if subject is None or subject.status != UserStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Patient account not found or inactive.",
        )

    display_name = (
        subject.profiles[0].display_name if subject.profiles else subject.email
    )
    ttl_seconds = 900
    pairing_code = await create_pairing_code(
        patient_user_id=str(subject.id),
        caregiver_user_id=str(caregiver.id),
        ttl_seconds=ttl_seconds,
    )
    return PairingCodeResponse(
        pairing_code=pairing_code,
        subject_user_id=subject.id,
        subject_display_name=display_name,
        expires_in_seconds=ttl_seconds,
        relationship_id=rel.id,
    )


@router.post(
    "/auth/pair",
    response_model=AuthResponse,
    status_code=status.HTTP_200_OK,
    summary="Exchange a 6-digit pairing code for patient device session tokens",
)
async def exchange_pairing_code(
    payload: PairExchangeRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
) -> AuthResponse:
    """Authenticate a patient device using a single-use caregiver pairing code."""
    client_ip = get_client_ip(request)
    await enforce_rate_limit(
        bucket=f"pair:{client_ip}",
        max_requests=20,
        window_seconds=settings.rate_limit_auth_window_seconds,
    )

    consumed = await consume_pairing_code(payload.pairing_code)
    if not consumed:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired pairing code.",
        )

    patient_id = uuid.UUID(consumed["patient_user_id"])
    user = (
        await db.execute(select(User).where(User.id == patient_id))
    ).scalar_one_or_none()
    if not user or user.status != UserStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Patient account inactive or unavailable.",
        )

    user.last_login_at = datetime.now(UTC)
    await db.flush()

    user_roles = [r.name for r in user.roles]
    access_token = create_access_token(subject=user.id, roles=user_roles)
    refresh_token = create_refresh_token(subject=user.id)

    return AuthResponse(
        user=UserSummary(
            id=user.id,
            email=user.email,
            status=user.status,
        ),
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=settings.access_token_expire_minutes * 60,
    )


@router.get(
    "/auth/me",
    response_model=CurrentUserResponse,
    status_code=status.HTTP_200_OK,
    summary="Get current authenticated user identity",
)
async def get_me(
    current_user: User = Depends(get_current_user),
) -> CurrentUserResponse:
    """Return the authenticated user profile and roles."""
    return CurrentUserResponse(
        id=current_user.id,
        email=current_user.email,
        status=current_user.status,
        email_verified=current_user.email_verified,
        roles=[r.name for r in current_user.roles],
        profiles=[
            ProfileResponse(
                id=p.id,
                profile_type=p.profile_type,
                display_name=p.display_name,
                timezone=p.timezone,
                language=p.language,
            )
            for p in current_user.profiles
        ],
        created_at=current_user.created_at,
    )
