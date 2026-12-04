"""Per-User Behavioral, Emotional, and Memory-Response Adaptation Service."""

from __future__ import annotations

import uuid
from collections import Counter
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.adaptation.analyzer import (
    compute_tone_and_rate,
    detect_emotion,
    normalize_query,
    synthesize_profile_summary,
)
from app.domains.memories.authz import authorize_subject_access
from app.models.adaptation import (
    CommunicationTone,
    DetectedEmotion,
    UserAdaptationProfile,
    UserBehaviorSignal,
)
from app.models.memory import AIMessage, AIMessageRole, AIRetrieval, AISession, Memory
from app.models.relationship import PermissionType
from app.models.user import User


class UserAdaptationService:
    """Updates and queries strictly user-isolated personalization profiles."""

    @staticmethod
    async def get_or_create_profile(
        db: AsyncSession, user_id: uuid.UUID
    ) -> UserAdaptationProfile:
        stmt = select(UserAdaptationProfile).where(
            UserAdaptationProfile.user_id == user_id
        )
        profile = (await db.execute(stmt)).scalar_one_or_none()
        if profile is None:
            profile = UserAdaptationProfile(
                user_id=user_id,
                preferred_tone=CommunicationTone.WARM_CONCISE.value,
                preferred_speech_rate=0.92,
                dominant_mood=DetectedEmotion.CALM.value,
                comfort_categories={},
                sensitive_categories={},
                peak_engagement_hours={},
                repeated_query_count=0,
                evening_confusion_count=0,
                total_interactions=0,
                positive_feedback_count=0,
                negative_feedback_count=0,
                profile_summary="Tone: warm and concise. No confusion triggers recorded yet.",
            )
            db.add(profile)
            await db.flush()
        return profile

    @classmethod
    async def record_assistant_turn(
        cls,
        db: AsyncSession,
        *,
        subject_user_id: uuid.UUID,
        ai_session_id: uuid.UUID,
        ai_message_id: uuid.UUID,
        user_message: str,
        cited_memory_ids: list[str],
        action: str,
        exclude_message_id: uuid.UUID | None = None,
        now: datetime | None = None,
    ) -> UserAdaptationProfile:
        """Capture emotional tone, query repetition, and memory category outcome for one user."""
        ts = now or datetime.now(UTC)
        profile = await cls.get_or_create_profile(db, subject_user_id)
        emotion = detect_emotion(user_message)
        norm_current = normalize_query(user_message)

        # Check recent user prompts for repetition across this subject's sessions
        prior_stmt = (
            select(AIMessage.id, AIMessage.content)
            .join(AISession, AISession.id == AIMessage.session_id)
            .where(
                AISession.subject_user_id == subject_user_id,
                AIMessage.role == AIMessageRole.USER.value,
            )
            .order_by(AIMessage.created_at.desc())
            .limit(12)
        )
        prior_rows = (await db.execute(prior_stmt)).all()
        is_repeated = any(
            msg_id != exclude_message_id and normalize_query(content) == norm_current
            for msg_id, content in prior_rows
            if norm_current
        )

        # Resolve memory categories strictly owned by this subject
        cited_uuids: list[uuid.UUID] = []
        for raw_id in cited_memory_ids:
            try:
                cited_uuids.append(uuid.UUID(str(raw_id)))
            except ValueError:
                continue

        cited_memories: list[Memory] = []
        if cited_uuids:
            cited_memories = list(
                (
                    await db.execute(
                        select(Memory).where(
                            Memory.owner_user_id == subject_user_id,
                            Memory.id.in_(cited_uuids),
                        )
                    )
                )
                .scalars()
                .all()
            )

        comfort = dict(profile.comfort_categories or {})
        sensitive = dict(profile.sensitive_categories or {})
        hours = dict(profile.peak_engagement_hours or {})

        hour_key = str(ts.hour)
        hours[hour_key] = int(hours.get(hour_key, 0)) + 1

        primary_category: str | None = (
            cited_memories[0].memory_type if cited_memories else None
        )
        primary_mem_id: uuid.UUID | None = (
            cited_memories[0].id if cited_memories else None
        )

        distressed = emotion in {
            DetectedEmotion.CONFUSED,
            DetectedEmotion.ANXIOUS,
            DetectedEmotion.FRUSTRATED,
        }
        for mem in cited_memories:
            cat = mem.memory_type
            if distressed:
                sensitive[cat] = int(sensitive.get(cat, 0)) + 1
            elif action == "ANSWER_GROUNDED":
                comfort[cat] = int(comfort.get(cat, 0)) + 1

        profile.total_interactions = int(profile.total_interactions) + 1
        if is_repeated:
            profile.repeated_query_count = int(profile.repeated_query_count) + 1
        if 17 <= ts.hour <= 23 and (is_repeated or distressed):
            profile.evening_confusion_count = int(profile.evening_confusion_count) + 1

        profile.comfort_categories = comfort
        profile.sensitive_categories = sensitive
        profile.peak_engagement_hours = hours

        db.add(
            UserBehaviorSignal(
                user_id=subject_user_id,
                ai_session_id=ai_session_id,
                ai_message_id=ai_message_id,
                cited_memory_id=primary_mem_id,
                signal_source="ASSISTANT_TURN",
                detected_emotion=emotion.value,
                feedback_score=None,
                memory_category=primary_category,
                is_repeated_query=is_repeated,
                hour_of_day=ts.hour,
                details={"action": action},
            )
        )
        await db.flush()

        await cls._recompute_profile(db, profile)
        return profile

    @classmethod
    async def record_feedback(
        cls,
        db: AsyncSession,
        *,
        actor: User,
        message_id: uuid.UUID,
        helpful: bool,
        note: str | None = None,
    ) -> UserAdaptationProfile:
        """Record 👍/😕 memory-response feedback and update per-user adaptation state."""
        msg = (
            await db.execute(select(AIMessage).where(AIMessage.id == message_id))
        ).scalar_one_or_none()
        if msg is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Assistant message not found.",
            )
        sess = (
            await db.execute(select(AISession).where(AISession.id == msg.session_id))
        ).scalar_one_or_none()
        if sess is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Assistant session not found.",
            )

        if actor.id != sess.user_id:
            await authorize_subject_access(
                db,
                actor,
                sess.subject_user_id,
                PermissionType.VIEW_PROGRESS,
                allow_self=True,
            )

        subject_user_id = sess.subject_user_id
        profile = await cls.get_or_create_profile(db, subject_user_id)

        # Find cited memories associated with this reply
        ret_rows = (
            await db.execute(
                select(Memory)
                .join(AIRetrieval, AIRetrieval.memory_id == Memory.id)
                .where(
                    AIRetrieval.ai_message_id == msg.id,
                    AIRetrieval.was_used.is_(True),
                    Memory.owner_user_id == subject_user_id,
                )
            )
        ).scalars().all()
        if not ret_rows:
            ret_rows = (
                await db.execute(
                    select(Memory)
                    .join(AIRetrieval, AIRetrieval.memory_id == Memory.id)
                    .where(
                        AIRetrieval.ai_message_id == msg.id,
                        Memory.owner_user_id == subject_user_id,
                    )
                )
            ).scalars().all()

        comfort = dict(profile.comfort_categories or {})
        sensitive = dict(profile.sensitive_categories or {})
        primary_mem_id = ret_rows[0].id if ret_rows else None
        primary_cat = ret_rows[0].memory_type if ret_rows else None

        if helpful:
            profile.positive_feedback_count = int(profile.positive_feedback_count) + 1
            for mem in ret_rows:
                comfort[mem.memory_type] = int(comfort.get(mem.memory_type, 0)) + 2
        else:
            profile.negative_feedback_count = int(profile.negative_feedback_count) + 1
            for mem in ret_rows:
                sensitive[mem.memory_type] = int(sensitive.get(mem.memory_type, 0)) + 2

        profile.comfort_categories = comfort
        profile.sensitive_categories = sensitive

        now = datetime.now(UTC)
        emotion_val = (
            DetectedEmotion.POSITIVE.value if helpful else DetectedEmotion.CONFUSED.value
        )
        db.add(
            UserBehaviorSignal(
                user_id=subject_user_id,
                ai_session_id=sess.id,
                ai_message_id=msg.id,
                cited_memory_id=primary_mem_id,
                signal_source="MEMORY_FEEDBACK",
                detected_emotion=emotion_val,
                feedback_score=1 if helpful else -1,
                memory_category=primary_cat,
                is_repeated_query=False,
                hour_of_day=now.hour,
                details={"has_note": bool(note)},
            )
        )
        await db.flush()

        await cls._recompute_profile(db, profile)
        await db.commit()
        await db.refresh(profile)
        return profile

    @staticmethod
    async def _recompute_profile(
        db: AsyncSession, profile: UserAdaptationProfile
    ) -> None:
        recent_emotions = (
            await db.execute(
                select(UserBehaviorSignal.detected_emotion)
                .where(UserBehaviorSignal.user_id == profile.user_id)
                .order_by(UserBehaviorSignal.created_at.desc())
                .limit(10)
            )
        ).scalars().all()
        if recent_emotions:
            profile.dominant_mood = Counter(recent_emotions).most_common(1)[0][0]

        tone, rate = compute_tone_and_rate(profile)
        profile.preferred_tone = tone
        profile.preferred_speech_rate = rate
        profile.profile_summary = synthesize_profile_summary(profile)

    @classmethod
    async def get_summary(
        cls,
        db: AsyncSession,
        *,
        actor: User,
        subject_user_id: uuid.UUID,
        signal_limit: int = 15,
    ) -> tuple[UserAdaptationProfile, list[UserBehaviorSignal]]:
        await authorize_subject_access(
            db,
            actor,
            subject_user_id,
            PermissionType.VIEW_PROGRESS,
            allow_self=True,
        )
        profile = await cls.get_or_create_profile(db, subject_user_id)
        signals = (
            await db.execute(
                select(UserBehaviorSignal)
                .where(UserBehaviorSignal.user_id == subject_user_id)
                .order_by(UserBehaviorSignal.created_at.desc())
                .limit(signal_limit)
            )
        ).scalars().all()
        return profile, list(signals)
