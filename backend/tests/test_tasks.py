from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _settings(tmp_path: Path) -> Settings:
    return Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=False,
        _env_file=None,  # type: ignore[call-arg]
    )


def _client(tmp_path: Path) -> TestClient:
    return TestClient(create_app(_settings(tmp_path)))


def _persona(client: TestClient, name: str = "Nova") -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == name))


def _iso(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat()


def test_create_list_cancel_reminder_and_validation(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        persona_id = _persona(client)
        due = datetime.now(UTC) + timedelta(minutes=20)
        created = client.post(
            "/api/tasks",
            json={
                "title": "  Call  mom  about Sunday  ",
                "due_at": _iso(due),
                "persona_id": persona_id,
            },
        )
        assert created.status_code == 201
        task = created.json()
        assert task["kind"] == "reminder"
        assert task["title"] == "Call mom about Sunday"
        assert task["status"] == "scheduled"
        assert task["acknowledged"] is False
        assert task["completed_at"] is None
        assert task["persona_id"] == persona_id
        listed = client.get("/api/tasks?status=scheduled").json()
        assert [item["id"] for item in listed] == [task["id"]]
        assert client.get(f"/api/tasks?persona_id={persona_id}").json()[0]["id"] == task["id"]
        assert client.get("/api/tasks/notifications").json() == []
        audit = client.get("/api/audit").json()
        created_event = next(entry for entry in audit if entry["event"] == "task_created")
        assert created_event["task_id"] == task["id"]
        assert "Call mom" not in str(created_event)

        cancelled = client.delete(f"/api/tasks/{task['id']}")
        assert cancelled.status_code == 204
        cancelled_row = client.get("/api/tasks?status=cancelled").json()[0]
        assert cancelled_row["id"] == task["id"]
        assert cancelled_row["completed_at"] is not None
        assert client.delete(f"/api/tasks/{task['id']}").status_code == 409
        assert client.delete("/api/tasks/missing").status_code == 404

        blank = client.post("/api/tasks", json={"title": "   ", "due_at": _iso(due)})
        assert blank.status_code == 422
        missing_persona = client.post(
            "/api/tasks", json={"title": "Hi", "due_at": _iso(due), "persona_id": "missing"}
        )
        assert missing_persona.status_code == 404
        other_persona = _persona(client, "Atlas")
        conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        mismatch = client.post(
            "/api/tasks",
            json={
                "title": "Hi",
                "due_at": _iso(due),
                "persona_id": other_persona,
                "conversation_id": conversation["id"],
            },
        )
        assert mismatch.status_code == 400
        assert client.post("/api/tasks/missing/acknowledge").status_code == 404
        client.app.state.task_scheduler.stop()  # type: ignore[attr-defined]


def test_due_reminder_becomes_notification_until_acknowledged(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        persona_id = _persona(client)
        due = datetime.now(UTC) - timedelta(seconds=1)
        task = client.post(
            "/api/tasks",
            json={"title": "Take a walk", "due_at": _iso(due), "persona_id": persona_id},
        ).json()
        scheduler = client.app.state.task_scheduler  # type: ignore[attr-defined]
        processed = scheduler.process_due()
        assert task["id"] in processed
        # Processing is idempotent: nothing is marked due twice.
        assert scheduler.process_due() == []
        notifications = client.get("/api/tasks/notifications").json()
        assert [item["id"] for item in notifications] == [task["id"]]
        assert notifications[0]["status"] == "done"
        assert notifications[0]["completed_at"] is not None
        audit = client.get("/api/audit").json()
        due_event = next(entry for entry in audit if entry["event"] == "reminder_due")
        assert due_event["task_id"] == task["id"]
        assert "Take a walk" not in str(due_event)

        ack = client.post(f"/api/tasks/{task['id']}/acknowledge")
        assert ack.status_code == 200
        assert ack.json()["acknowledged"] is True
        assert client.get("/api/tasks/notifications").json() == []
        assert client.delete(f"/api/tasks/{task['id']}").status_code == 409
        scheduler.stop()

    # A fresh app with a scheduled task starts its scheduler and delivers it on its own.
    with _client(tmp_path / "fresh") as first:
        persona_id = _persona(first)
        due = datetime.now(UTC) + timedelta(seconds=0.3)
        created = first.post(
            "/api/tasks", json={"title": "Soon", "due_at": _iso(due), "persona_id": persona_id}
        )
        assert created.status_code == 201
        first.app.state.task_scheduler.stop()  # type: ignore[attr-defined]
    import time

    time.sleep(0.5)
    with _client(tmp_path / "fresh") as second:
        # Scheduler starts on boot when scheduled tasks exist and marks the due reminder done.
        deadline = time.time() + 4
        delivered: list[dict[str, object]] = []
        while time.time() < deadline:
            delivered = second.get("/api/tasks/notifications").json()
            if delivered:
                break
            time.sleep(0.1)
        assert [item["title"] for item in delivered] == ["Soon"]
        second.app.state.task_scheduler.stop()  # type: ignore[attr-defined]
