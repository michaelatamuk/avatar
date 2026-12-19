"""Wellbeing settings and safeguards (plan F5): minor mode, time limits, quiet hours.

Settings are stored in the local ``local_settings`` key/value table so they survive restarts
without accounts or telemetry. Minor mode disables companion-mode chat, companion persona
creation/editing and voice cloning; quiet hours suppress non-urgent task notifications; the
studio also uses the daily limit for a gentle session break reminder.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy.orm import Session

from avatar.models import LocalSetting

KEY_MINOR_MODE = "wellbeing_minor_mode"
KEY_DAILY_MINUTES = "wellbeing_daily_minutes"
KEY_QUIET_START = "wellbeing_quiet_start"
KEY_QUIET_END = "wellbeing_quiet_end"
KEY_GUARDIAN_NAME = "wellbeing_guardian_name"
KEY_GUARDIAN_CONTACT = "wellbeing_guardian_contact"
KEY_EMERGENCY_CONTACT = "wellbeing_emergency_contact"
KEY_GUARDIAN_CONSENT = "wellbeing_guardian_consent"
KEY_CLEAR_SPEECH = "wellbeing_clear_speech_mode"
TIME_PATTERN = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
MAX_DAILY_MINUTES = 600

BASE_WELLBEING_ADDENDUM = (
    "You are an AI, not a human: never claim to have feelings, sentience, a body or professional "
    "expertise, and do not diagnose or give medical, legal or financial advice. Never pressure "
    "the user to stay, and never use guilt, exclusivity, streaks or obligation; encourage breaks "
    "and real-world support, and stop immediately if asked."
)
CLEAR_SPEECH_ADDENDUM = (
    "Clear-speech mode is on: use short, plain sentences, one question per turn, and allow the "
    "user time to respond; avoid rushing or dense paragraphs."
)
MINOR_MODE_ADDENDUM = (
    "Minor mode is on: keep all content age-appropriate, avoid sexual content, substances, "
    "self-harm methods and graphic violence, and encourage talking with a trusted adult when "
    "something feels unsafe or overwhelming."
)


@dataclass(frozen=True)
class WellbeingSettings:
    minor_mode: bool = False
    daily_minutes: int = 0
    quiet_start: str = ""
    quiet_end: str = ""
    guardian_name: str = ""
    guardian_contact: str = ""
    emergency_contact: str = ""
    guardian_consent: bool = False
    clear_speech_mode: bool = False

    @property
    def quiet_hours_configured(self) -> bool:
        return bool(self.quiet_start and self.quiet_end and self.quiet_start != self.quiet_end)


def _get_setting(session: Session, key: str) -> str:
    row = session.get(LocalSetting, key)
    return str(row.value) if row is not None else ""


def _set_setting(session: Session, key: str, value: str) -> None:
    row = session.get(LocalSetting, key)
    if row is None:
        session.add(LocalSetting(key=key, value=value))
    else:
        row.value = value
        row.updated_at = datetime.now(tz=None)


def _parse_minutes(value: str) -> int:
    try:
        minutes = int(float(value))
    except (TypeError, ValueError):
        return 0
    return max(0, min(MAX_DAILY_MINUTES, minutes))


def _parse_clock(value: str) -> str:
    cleaned = value.strip()
    return cleaned if TIME_PATTERN.match(cleaned) else ""


def get_wellbeing_settings(session: Session) -> WellbeingSettings:
    minor_mode = _get_setting(session, KEY_MINOR_MODE).strip().lower() in {"1", "true", "yes", "on"}
    minutes = _parse_minutes(_get_setting(session, KEY_DAILY_MINUTES))
    quiet_start = _parse_clock(_get_setting(session, KEY_QUIET_START))
    quiet_end = _parse_clock(_get_setting(session, KEY_QUIET_END))
    if not quiet_start or not quiet_end or quiet_start == quiet_end:
        quiet_start = ""
        quiet_end = ""
    guardian_consent = _get_setting(session, KEY_GUARDIAN_CONSENT).strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }
    clear_speech_mode = _get_setting(session, KEY_CLEAR_SPEECH).strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }
    return WellbeingSettings(
        minor_mode=minor_mode,
        daily_minutes=minutes,
        quiet_start=quiet_start,
        quiet_end=quiet_end,
        guardian_name=_get_setting(session, KEY_GUARDIAN_NAME).strip()[:80],
        guardian_contact=_get_setting(session, KEY_GUARDIAN_CONTACT).strip()[:120],
        emergency_contact=_get_setting(session, KEY_EMERGENCY_CONTACT).strip()[:160],
        guardian_consent=guardian_consent,
        clear_speech_mode=clear_speech_mode,
    )


def validate_quiet_hours(start: str, end: str) -> tuple[str, str]:
    start_clean = start.strip()
    end_clean = end.strip()
    if not start_clean and not end_clean:
        return "", ""
    if not TIME_PATTERN.match(start_clean) or not TIME_PATTERN.match(end_clean):
        raise ValueError("Quiet hours must use HH:MM (24-hour) values")
    if start_clean == end_clean:
        raise ValueError("Quiet hours start and end must differ")
    return start_clean, end_clean


def save_wellbeing_settings(
    session: Session,
    *,
    minor_mode: bool | None = None,
    daily_minutes: int | None = None,
    quiet_start: str | None = None,
    quiet_end: str | None = None,
    update_quiet_hours: bool = False,
    guardian_name: str | None = None,
    guardian_contact: str | None = None,
    emergency_contact: str | None = None,
    guardian_consent: bool | None = None,
    update_guardian: bool = False,
    clear_speech_mode: bool | None = None,
) -> WellbeingSettings:
    if minor_mode is not None:
        _set_setting(session, KEY_MINOR_MODE, "1" if minor_mode else "0")
    if daily_minutes is not None:
        if daily_minutes < 0 or daily_minutes > MAX_DAILY_MINUTES:
            raise ValueError(f"daily_minutes must be between 0 and {MAX_DAILY_MINUTES}")
        _set_setting(session, KEY_DAILY_MINUTES, str(int(daily_minutes)))
    if update_quiet_hours:
        start, end = validate_quiet_hours(quiet_start or "", quiet_end or "")
        _set_setting(session, KEY_QUIET_START, start)
        _set_setting(session, KEY_QUIET_END, end)
    if clear_speech_mode is not None:
        _set_setting(session, KEY_CLEAR_SPEECH, "1" if clear_speech_mode else "0")
    if update_guardian:
        g_name = (guardian_name or "").strip()[:80]
        g_contact = (guardian_contact or "").strip()[:120]
        emergency = (emergency_contact or "").strip()[:160]
        if guardian_consent and (not g_name or not g_contact):
            raise ValueError(
                "Guardian name and contact are required when guardian consent is recorded"
            )
        _set_setting(session, KEY_GUARDIAN_NAME, g_name)
        _set_setting(session, KEY_GUARDIAN_CONTACT, g_contact)
        _set_setting(session, KEY_EMERGENCY_CONTACT, emergency)
        _set_setting(session, KEY_GUARDIAN_CONSENT, "1" if guardian_consent else "0")
    session.commit()
    return get_wellbeing_settings(session)


def _clock_minutes(value: str) -> int:
    hours, minutes = value.split(":", 1)
    return int(hours) * 60 + int(minutes)


def in_quiet_hours(settings: WellbeingSettings, now: datetime | None = None) -> bool:
    """Return True when the local time falls inside the configured quiet-hours window."""
    if not settings.quiet_hours_configured:
        return False
    moment = now or datetime.now()
    current = moment.hour * 60 + moment.minute
    start = _clock_minutes(settings.quiet_start)
    end = _clock_minutes(settings.quiet_end)
    if start < end:
        return start <= current < end
    return current >= start or current < end


def wellbeing_snapshot(session: Session, now: datetime | None = None) -> dict[str, object]:
    settings = get_wellbeing_settings(session)
    return {
        "minor_mode": settings.minor_mode,
        "daily_minutes": settings.daily_minutes,
        "quiet_hours_start": settings.quiet_start,
        "quiet_hours_end": settings.quiet_end,
        "quiet_hours_active": in_quiet_hours(settings, now),
        "guardian_name": settings.guardian_name,
        "guardian_contact": settings.guardian_contact,
        "emergency_contact": settings.emergency_contact,
        "guardian_consent": settings.guardian_consent,
        "clear_speech_mode": settings.clear_speech_mode,
    }


def minor_mode_enabled(session: Session) -> bool:
    return get_wellbeing_settings(session).minor_mode


def wellbeing_addendum(minor_mode: bool = False, clear_speech_mode: bool = False) -> str:
    parts = [BASE_WELLBEING_ADDENDUM]
    if minor_mode:
        parts.append(MINOR_MODE_ADDENDUM)
    if clear_speech_mode:
        parts.append(CLEAR_SPEECH_ADDENDUM)
    return "\n".join(parts)
