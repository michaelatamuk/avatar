"""Local background task centre: reminder scheduling and a lightweight due-task worker (plan B6)."""

from __future__ import annotations

import contextlib
import threading
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from avatar.config import Settings
from avatar.models import BackgroundTask
from avatar.services.audit import AuditLog
from avatar.services.webhooks import enqueue_event as enqueue_webhook_event

MAX_TITLE_CHARS = 300
MAX_REMINDER_MINUTES = 7 * 24 * 60


def utcnow() -> datetime:
    return datetime.now(UTC)


def as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def create_reminder_task(
    session: Session,
    *,
    title: str,
    due_at: datetime,
    persona_id: str | None = None,
    conversation_id: str | None = None,
) -> BackgroundTask:
    cleaned = " ".join(title.split())[:MAX_TITLE_CHARS]
    if not cleaned:
        raise ValueError("Reminder text cannot be empty")
    task = BackgroundTask(
        persona_id=persona_id,
        conversation_id=conversation_id,
        kind="reminder",
        title=cleaned,
        status="scheduled",
        due_at=as_utc(due_at),
        acknowledged=False,
    )
    session.add(task)
    return task


def reminder_due_at(minutes: float, now: datetime | None = None) -> datetime:
    base = now or utcnow()
    return base + timedelta(minutes=minutes)


class TaskScheduler:
    """Marks due reminders as done and records metadata-only audit events.

    A single daemon thread polls SQLite while there are scheduled tasks. ``process_due`` is also
    callable synchronously (used by tests and when an API request wants to flush due reminders).
    """

    def __init__(
        self,
        session_factory: sessionmaker[Session],
        settings: Settings,
        poll_seconds: float = 1.0,
    ) -> None:
        self._session_factory = session_factory
        self._settings = settings
        self._poll_seconds = max(0.05, poll_seconds)
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self._wake = threading.Event()
        self._lock = threading.Lock()
        self.webhook_transport: Any = None

    def start(self) -> None:
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                return
            self._stop.clear()
            self._thread = threading.Thread(
                target=self._run, name="avatar-task-scheduler", daemon=True
            )
            self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()

    def notify(self) -> None:
        self.start()
        self._wake.set()

    def process_due(self, now: datetime | None = None) -> list[str]:
        moment = as_utc(now or utcnow())
        session = self._session_factory()
        processed: list[str] = []
        try:
            stmt = select(BackgroundTask).where(
                BackgroundTask.status == "scheduled",
                BackgroundTask.due_at <= moment,
            )
            tasks = list(session.scalars(stmt))
            audit = AuditLog(self._settings.home)
            due_events: list[dict[str, Any]] = []
            for task in tasks:
                task.status = "done"
                task.completed_at = moment
                processed.append(task.id)
                payload = {
                    "task_id": task.id,
                    "kind": task.kind,
                    "persona_id": task.persona_id,
                    "conversation_id": task.conversation_id,
                }
                if task.kind == "reminder":
                    audit.record("reminder_due", **payload)
                    due_events.append(
                        {
                            "task_id": task.id,
                            "persona_id": task.persona_id,
                            "conversation_id": task.conversation_id,
                            "title": task.title,
                            "due_at": task.due_at.isoformat(timespec="seconds"),
                        }
                    )
                else:
                    audit.record("task_completed", **payload)
            if tasks:
                session.commit()
            for event_payload in due_events:
                enqueue_webhook_event(
                    self._session_factory,
                    self._settings,
                    "reminder.due",
                    event_payload,
                    transport=self.webhook_transport,
                )
            return processed
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    def has_scheduled(self) -> bool:
        session = self._session_factory()
        try:
            task = session.scalars(
                select(BackgroundTask).where(BackgroundTask.status == "scheduled").limit(1)
            ).first()
            return task is not None
        finally:
            session.close()

    def _run(self) -> None:
        while not self._stop.is_set():
            self._wake.clear()
            with contextlib.suppress(Exception):
                self.process_due()
            self._wake.wait(timeout=self._poll_seconds)
