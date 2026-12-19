"""Opt-in local journal check-ins and daily recap (A9, N1)."""

from __future__ import annotations

import os
import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from avatar.config import Settings
from avatar.models import BackgroundTask, Conversation, Message

JOURNAL_PREFIX = "note-journal-"


def create_journal_entry(
    settings: Settings, *, content: str, mood: str = "", source: str = "text"
) -> dict[str, Any]:
    """Store a local journal check-in as a note file and return its metadata."""
    cleaned = " ".join(content.split())
    if not cleaned:
        raise ValueError("Journal entry cannot be empty")
    mood_clean = " ".join(mood.split())[:40] or "neutral"
    now = datetime.now(UTC)
    note_id = f"{JOURNAL_PREFIX}{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}.md"
    directory = settings.home / "notes"
    directory.mkdir(parents=True, exist_ok=True)
    body = f"Mood: {mood_clean}\nSource: {source}\n\n{cleaned[:4000]}\n"
    target = directory / note_id
    temp = directory / f".{note_id}.{uuid.uuid4().hex}.tmp"
    try:
        temp.write_text(body, encoding="utf-8")
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    return {
        "id": note_id,
        "mood": mood_clean,
        "source": source,
        "content": cleaned[:4000],
        "created_at": now.isoformat(timespec="seconds"),
    }


def daily_recap(session: Session, settings: Settings, day: str | None = None) -> dict[str, Any]:
    target = date.fromisoformat(day) if day else datetime.now(UTC).date()
    start = datetime.combine(target, time.min, tzinfo=UTC)
    end = start + timedelta(days=1)
    conversations = int(
        session.scalar(
            select(func.count())
            .select_from(Conversation)
            .where(Conversation.created_at >= start, Conversation.created_at < end)
        )
        or 0
    )
    messages = int(
        session.scalar(
            select(func.count())
            .select_from(Message)
            .where(Message.created_at >= start, Message.created_at < end)
        )
        or 0
    )
    tasks = int(
        session.scalar(
            select(func.count())
            .select_from(BackgroundTask)
            .where(BackgroundTask.created_at >= start, BackgroundTask.created_at < end)
        )
        or 0
    )
    entries: list[dict[str, Any]] = []
    notes_dir = settings.home / "notes"
    notes_total = 0
    if notes_dir.is_dir():
        for path in sorted(notes_dir.glob("*.md")):
            if not path.is_file() or not path.name.startswith("note-"):
                continue
            try:
                modified = datetime.fromtimestamp(path.stat().st_mtime, UTC)
                raw = path.read_text(encoding="utf-8")
            except OSError:
                continue
            if not (start <= modified < end):
                continue
            notes_total += 1
            if path.name.startswith(JOURNAL_PREFIX):
                mood = "neutral"
                preview = raw.strip()
                for line in raw.splitlines():
                    if line.startswith("Mood:"):
                        mood = line.split(":", 1)[1].strip() or "neutral"
                parts = [p.strip() for p in raw.split("\n\n") if p.strip()]
                preview = " ".join((parts[-1] if parts else raw).split())[:160]
                entries.append(
                    {
                        "id": path.name,
                        "mood": mood,
                        "preview": preview,
                        "created_at": modified.isoformat(timespec="seconds"),
                    }
                )
    return {
        "date": target.isoformat(),
        "counts": {
            "conversations": conversations,
            "messages": messages,
            "notes": notes_total,
            "tasks": tasks,
            "journal_entries": len(entries),
        },
        "journal_entries": entries,
        "summary": (
            f"{conversations} conversation(s), {messages} message(s), "
            f"{len(entries)} journal check-in(s), {tasks} task(s), {notes_total} note(s)."
        ),
    }
