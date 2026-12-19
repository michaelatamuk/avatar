from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_create_note_generates_safe_filename_and_audits(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/notes", json={"content": "  First saved note  "})
        assert response.status_code == 201
        body = response.json()
        assert body["id"].startswith("note-") and body["id"].endswith(".md")
        assert body["content"] == "First saved note"
        path = settings.home / "notes" / body["id"]
        assert path.read_text(encoding="utf-8") == "First saved note\n"
        assert not list(path.parent.glob(".*.tmp"))
        listed = client.get("/api/notes").json()
        assert any(item["id"] == body["id"] for item in listed)
        assert client.get(f"/api/notes/{body['id']}").json()["content"] == "First saved note"
        assert client.post("/api/notes", json={"content": "   "}).status_code == 422
        assert client.post("/api/notes", json={"content": "x" * 20001}).status_code == 422
        audit = client.get("/api/audit").json()
        event = next(entry for entry in audit if entry["event"] == "note_created")
        assert event["note_id"] == body["id"]
        assert event["characters"] == len("First saved note")
        assert "content" not in event
