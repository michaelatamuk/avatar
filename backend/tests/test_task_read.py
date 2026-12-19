from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_get_single_task_and_missing(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        due = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
        created = client.post(
            "/api/tasks",
            json={"title": "Read one task", "due_at": due, "persona_id": persona["id"]},
        )
        assert created.status_code == 201
        task_id = created.json()["id"]
        response = client.get(f"/api/tasks/{task_id}")
        assert response.status_code == 200
        body = response.json()
        assert body["id"] == task_id
        assert body["title"] == "Read one task"
        assert body["status"] in {"scheduled", "done"}
        assert client.get("/api/tasks/missing").status_code == 404
