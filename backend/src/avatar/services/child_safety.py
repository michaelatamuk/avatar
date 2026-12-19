"""Child-mode guardian dashboard and child-clone guard (F13)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from avatar.config import Settings
from avatar.models import Conversation, Message
from avatar.services.wellbeing import get_wellbeing_settings

POLICY: dict[str, Any] = {
    "mode": "child-education",
    "child_face_clone_allowed": False,
    "child_voice_clone_allowed": False,
    "parent_consent_required": True,
    "guardian_consent_under_14_required": True,
    "read_along_storybook_only": True,
    "open_ended_companion_for_minors": False,
    "short_retention_default": True,
    "guardian_dashboard": True,
    "session_break_reminders": True,
    "daily_minutes_limit_supported": True,
    "no_persistent_memory_or_push_defaults": True,
    "rules": [
        "Children are never voice-cloned or face-cloned.",
        "A parent or guardian must consent before read-along or storybook use.",
        "Under-14 use requires a stored guardian-consent note.",
        "No open-ended companion chat in minor mode; learning activities only.",
        "Keep retention short and show controls on the guardian dashboard.",
        "No streaks, guilt, exclusivity or emotional-retention mechanics.",
    ],
}


class ChildCloneBlocked(PermissionError):
    """Child face/voice cloning is prohibited."""


def policy() -> dict[str, Any]:
    return {**POLICY, "generated_at": datetime.now(UTC).isoformat(timespec="seconds")}


def check_clone_request(
    *,
    kind: str,
    subject_is_child: bool,
    subject_age: int | None = None,
    guardian_consent: bool = False,
) -> dict[str, Any]:
    """Guard child face/voice cloning and under-14 consent requirements."""
    clean_kind = kind.strip().lower()
    if clean_kind not in {"face", "voice", "read_along", "storybook"}:
        raise ValueError("kind must be one of face, voice, read_along, storybook")
    age = subject_age
    if age is not None and (age < 0 or age > 120):
        raise ValueError("subject_age must be between 0 and 120")
    child = bool(subject_is_child or (age is not None and age < 18))
    under_14 = bool(age is not None and age < 14)
    if clean_kind in {"face", "voice"} and child:
        return {
            "allowed": False,
            "kind": clean_kind,
            "reason": "child_face_or_voice_clone_prohibited",
            "detail": (
                "Never clone a child's face or voice; use the illustrated avatar "
                "and a parent's consented voice."
            ),
            "guardian_consent_required": True,
        }
    if under_14 and not guardian_consent:
        return {
            "allowed": False,
            "kind": clean_kind,
            "reason": "guardian_consent_required_under_14",
            "detail": "A stored guardian-consent note is required before use for a child under 14.",
            "guardian_consent_required": True,
        }
    return {
        "allowed": True,
        "kind": clean_kind,
        "reason": "allowed",
        "detail": "Allowed under the child education rules.",
        "guardian_consent_required": under_14,
    }


def guardian_dashboard(
    session: Session, settings: Settings, persona_id: str | None = None
) -> dict[str, Any]:
    """Aggregate guardian-facing controls, consent notes and today's usage."""
    wellbeing = get_wellbeing_settings(session)
    start = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    conversations_query = (
        select(func.count()).select_from(Conversation).where(Conversation.created_at >= start)
    )
    messages_query = select(func.count()).select_from(Message).where(Message.created_at >= start)
    if persona_id:
        conversations_query = conversations_query.where(Conversation.persona_id == persona_id)
        messages_query = messages_query.join(
            Conversation, Message.conversation_id == Conversation.id
        ).where(Conversation.persona_id == persona_id)
    conversations_today = int(session.scalar(conversations_query) or 0)
    messages_today = int(session.scalar(messages_query) or 0)
    return {
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "persona_id": persona_id,
        "minor_mode": wellbeing.minor_mode,
        "daily_minutes": wellbeing.daily_minutes,
        "quiet_start": wellbeing.quiet_start,
        "quiet_end": wellbeing.quiet_end,
        "guardian_name": wellbeing.guardian_name,
        "guardian_contact": wellbeing.guardian_contact,
        "emergency_contact": wellbeing.emergency_contact,
        "guardian_consent": bool(wellbeing.guardian_consent),
        "clear_speech_mode": wellbeing.clear_speech_mode,
        "today": {"conversations": conversations_today, "messages": messages_today},
        "policy": policy(),
        "controls": {
            "minor_mode_toggle": "PUT /api/wellbeing/settings",
            "daily_minutes": wellbeing.daily_minutes,
            "quiet_hours": [wellbeing.quiet_start, wellbeing.quiet_end],
            "break_reminders": True,
            "voice_clone_allowed": not wellbeing.minor_mode,
            "child_face_clone_allowed": False,
        },
        "alerts": [
            alert
            for alert in (
                "minor_mode is off; enable it for child use" if not wellbeing.minor_mode else "",
                "guardian consent note is missing" if not wellbeing.guardian_consent else "",
                "emergency contact is missing" if not wellbeing.emergency_contact else "",
            )
            if alert
        ],
    }
