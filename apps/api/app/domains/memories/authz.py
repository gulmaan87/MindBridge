"""Relationship-Based Authorization & Consent Enforcement for Memories and RAG.

Adheres to:
- Engineering Rules §6 (Authorization & Consent)
- ADR-017 (Relationship-Based Authorization + Consent)
- API Contract v2 §40 (Authorization before retrieval)
"""

from __future__ import annotations

import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.consent import Consent, ConsentType
from app.models.relationship import PermissionType, Relationship, RelationshipStatus
from app.models.user import User


async def has_active_consent(
    db: AsyncSession,
    user_id: uuid.UUID,
    consent_type: ConsentType,
) -> bool:
    """Return True if `user_id` currently has an active, granted consent of `consent_type`."""
    stmt = (
        select(Consent)
        .where(
            Consent.user_id == user_id,
            Consent.consent_type == consent_type.value,
            Consent.revoked_at.is_(None),
            Consent.granted.is_(True),
        )
        .limit(1)
    )
    record = (await db.execute(stmt)).scalar_one_or_none()
    return record is not None


async def require_active_consent(
    db: AsyncSession,
    user_id: uuid.UUID,
    consent_type: ConsentType,
) -> None:
    """Raise 403 Forbidden unless active consent is granted."""
    if not await has_active_consent(db, user_id, consent_type):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Active '{consent_type.value}' consent is required for this operation.",
        )


async def authorize_subject_access(
    db: AsyncSession,
    actor: User,
    subject_user_id: uuid.UUID,
    required_permission: PermissionType,
    *,
    allow_self: bool = True,
) -> None:
    """Verify `actor` is authorized to act on `subject_user_id`'s memories.

    - If actor == subject_user_id and allow_self is True, access is permitted.
    - Otherwise requires an ACTIVE Relationship(subject -> actor) with
      `required_permission` granted=True AND active CAREGIVER_ACCESS consent
      (unless no consent check is bypassed; here we check no revoked caregiver consent).
    """
    if actor.id == subject_user_id:
        if allow_self:
            return
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Self-verification of personal memories is not permitted; a caregiver must verify.",
        )

    await require_active_consent(db, subject_user_id, ConsentType.CAREGIVER_ACCESS)

    stmt = select(Relationship).where(
        Relationship.subject_user_id == subject_user_id,
        Relationship.related_user_id == actor.id,
        Relationship.status == RelationshipStatus.ACTIVE.value,
    )
    rel = (await db.execute(stmt)).scalar_one_or_none()
    if rel is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No active caregiver/support relationship exists for this subject.",
        )

    granted_perms = {p.permission for p in rel.permissions if p.granted}
    if required_permission.value not in granted_perms:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Relationship lacks '{required_permission.value}' permission.",
        )
