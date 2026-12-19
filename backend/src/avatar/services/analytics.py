"""Opt-in local analytics: event recording, summaries, CSV export and deletion.

Everything lives in the local SQLite database and is only recorded when the studio toggle is
explicitly enabled (off by default; events stay in the local database). Questions are stored only for
successful ``embed_message`` events, trimmed and capped, so operators can review top questions
locally.
"""

from __future__ import annotations

import csv
import io
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, sessionmaker

from avatar.models import AnalyticsEvent, LocalSetting, Persona

ANALYTICS_SETTING_KEY = "local_analytics_enabled"
MAX_QUESTION_CHARS = 300
DEFAULT_DAYS = 30
MAX_DAYS = 365
TOP_QUESTION_LIMIT = 10
MUTATING_EVENTS = {"share_view", "embed_open", "embed_message", "live_call"}


def is_enabled(session: Session) -> bool:
    row = session.get(LocalSetting, ANALYTICS_SETTING_KEY)
    if row is None:
        return False
    return str(row.value).strip().lower() in {"1", "true", "yes", "on"}


def set_enabled(session: Session, enabled: bool) -> bool:
    row = session.get(LocalSetting, ANALYTICS_SETTING_KEY)
    if row is None:
        row = LocalSetting(key=ANALYTICS_SETTING_KEY, value="1" if enabled else "0")
        session.add(row)
    else:
        row.value = "1" if enabled else "0"
        row.updated_at = datetime.now(UTC)
    session.commit()
    return enabled


def _normalize_question(value: str) -> str:
    return " ".join(value.split())[:MAX_QUESTION_CHARS]


def record_event(
    session: Session,
    *,
    event: str,
    persona_id: str | None = None,
    resource_type: str = "",
    resource_id: str | None = None,
    channel_id: str | None = None,
    duration_seconds: float = 0.0,
    question: str = "",
) -> AnalyticsEvent | None:
    """Add an event only when local analytics is enabled (caller commits)."""
    if event not in MUTATING_EVENTS:
        return None
    if not is_enabled(session):
        return None
    row = AnalyticsEvent(
        event=event[:32],
        persona_id=persona_id[:36] if persona_id else None,
        resource_type=resource_type[:16],
        resource_id=resource_id[:36] if resource_id else None,
        channel_id=channel_id[:36] if channel_id else None,
        duration_seconds=max(0.0, round(float(duration_seconds), 3)),
        question=_normalize_question(question) if event == "embed_message" else "",
    )
    session.add(row)
    return row


def record_event_isolated(
    session_factory: sessionmaker[Session], **kwargs: Any
) -> AnalyticsEvent | None:
    session = session_factory()
    try:
        row = record_event(session, **kwargs)
        if row is not None:
            session.commit()
        return row
    except Exception:
        session.rollback()
        return None
    finally:
        session.close()


def _cutoff(days: int) -> datetime:
    bounded = max(1, min(MAX_DAYS, days))
    return datetime.now(UTC) - timedelta(days=bounded)


def summary(session: Session, days: int = DEFAULT_DAYS) -> dict[str, Any]:
    cutoff = _cutoff(days)
    base_filter = AnalyticsEvent.ts >= cutoff
    totals_rows = session.execute(
        select(AnalyticsEvent.event, func.count()).where(base_filter).group_by(AnalyticsEvent.event)
    ).all()
    counts = {str(event): int(count) for event, count in totals_rows}
    call_seconds = float(
        session.scalar(
            select(func.coalesce(func.sum(AnalyticsEvent.duration_seconds), 0.0)).where(
                base_filter, AnalyticsEvent.event == "live_call"
            )
        )
        or 0.0
    )
    question_rows = session.execute(
        select(AnalyticsEvent.question, func.count())
        .where(
            base_filter,
            AnalyticsEvent.event == "embed_message",
            AnalyticsEvent.question != "",
        )
        .group_by(AnalyticsEvent.question)
        .order_by(func.count().desc(), AnalyticsEvent.question)
        .limit(TOP_QUESTION_LIMIT)
    ).all()
    persona_rows = session.execute(
        select(
            AnalyticsEvent.persona_id,
            AnalyticsEvent.event,
            func.count(),
            func.coalesce(func.sum(AnalyticsEvent.duration_seconds), 0.0),
        )
        .where(base_filter, AnalyticsEvent.persona_id.is_not(None))
        .group_by(AnalyticsEvent.persona_id, AnalyticsEvent.event)
    ).all()
    persona_names = {persona.id: persona.name for persona in session.scalars(select(Persona)).all()}
    by_persona: dict[str, dict[str, Any]] = {}
    for persona_id, event, count, seconds in persona_rows:
        if persona_id is None:
            continue
        entry = by_persona.setdefault(
            str(persona_id),
            {
                "persona_id": str(persona_id),
                "persona_name": persona_names.get(str(persona_id), "Deleted persona"),
                "share_views": 0,
                "embed_opens": 0,
                "embed_messages": 0,
                "live_calls": 0,
                "call_seconds": 0.0,
            },
        )
        if event == "share_view":
            entry["share_views"] += int(count)
        elif event == "embed_open":
            entry["embed_opens"] += int(count)
        elif event == "embed_message":
            entry["embed_messages"] += int(count)
        elif event == "live_call":
            entry["live_calls"] += int(count)
            entry["call_seconds"] = round(entry["call_seconds"] + float(seconds), 2)
    return {
        "enabled": is_enabled(session),
        "days": max(1, min(MAX_DAYS, days)),
        "total_events": int(sum(counts.values())),
        "share_views": counts.get("share_view", 0),
        "embed_opens": counts.get("embed_open", 0),
        "embed_messages": counts.get("embed_message", 0),
        "live_calls": counts.get("live_call", 0),
        "call_seconds": round(call_seconds, 2),
        "call_minutes": round(call_seconds / 60.0, 2),
        "top_questions": [
            {"question": str(question), "count": int(count)} for question, count in question_rows
        ],
        "by_persona": sorted(by_persona.values(), key=lambda item: item["persona_name"].lower()),
    }


def _csv_safe(value: str) -> str:
    if value[:1] in {"=", "+", "-", "@", "\t", "\r"}:
        return "'" + value
    return value


def export_csv(session: Session, days: int = DEFAULT_DAYS) -> str:
    cutoff = _cutoff(days)
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(
        [
            "timestamp",
            "event",
            "persona_id",
            "resource_type",
            "resource_id",
            "channel_id",
            "duration_seconds",
            "question",
        ]
    )
    stmt = (
        select(AnalyticsEvent)
        .where(AnalyticsEvent.ts >= cutoff)
        .order_by(AnalyticsEvent.ts, AnalyticsEvent.id)
    )
    for row in session.scalars(stmt):
        ts = row.ts
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=UTC)
        writer.writerow(
            [
                ts.isoformat(timespec="seconds"),
                row.event,
                row.persona_id or "",
                row.resource_type or "",
                row.resource_id or "",
                row.channel_id or "",
                f"{row.duration_seconds:.3f}",
                _csv_safe(row.question or ""),
            ]
        )
    return buffer.getvalue()


def clear_events(session: Session) -> int:
    count = int(session.scalar(select(func.count()).select_from(AnalyticsEvent)) or 0)
    session.execute(delete(AnalyticsEvent))
    session.commit()
    return count
