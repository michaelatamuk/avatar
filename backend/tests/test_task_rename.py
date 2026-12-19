from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_rename_task_normalizes_and_audits(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        due = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
        created = client.post(
            "/api/tasks",
            json={"title": "Old reminder", "due_at": due, "persona_id": persona["id"]},
        ).json()
        response = client.patch(f"/api/tasks/{created['id']}", json={"title": "  New   reminder  "})
        assert response.status_code == 200
        body = response.json()
        assert body["title"] == "New reminder"
        assert body["status"] == created["status"]
        assert body["due_at"] == created["due_at"]
        assert client.get(f"/api/tasks/{created['id']}").json()["title"] == "New reminder"
        assert client.patch(f"/api/tasks/{created['id']}", json={"title": "  "}).status_code == 422
        assert (
            client.patch(f"/api/tasks/{created['id']}", json={"title": "x" * 301}).status_code
            == 422
        )
        assert client.patch("/api/tasks/missing", json={"title": "x"}).status_code == 404
        audit = client.get("/api/audit?event=task_renamed").json()
        assert audit and audit[0]["task_id"] == created["id"]
        assert audit[0]["characters"] == len("New reminder")
        assert "title" not in audit[0]
