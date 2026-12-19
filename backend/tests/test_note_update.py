from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_update_note_atomically_and_validate(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        notes_dir = settings.home / "notes"
        notes_dir.mkdir(parents=True, exist_ok=True)
        path = notes_dir / "note-edit1.md"
        path.write_text("old content\n", encoding="utf-8")
        response = client.put("/api/notes/note-edit1.md", json={"content": "  New\ncontent  "})
        assert response.status_code == 200
        body = response.json()
        assert body["id"] == "note-edit1.md"
        assert body["content"] == "New\ncontent"
        assert path.read_text(encoding="utf-8") == "New\ncontent\n"
        assert not list(notes_dir.glob(".*.tmp"))
        assert client.get("/api/notes/note-edit1.md").json()["content"] == "New\ncontent"
        assert client.put("/api/notes/note-edit1.md", json={"content": "   "}).status_code == 422
        assert (
            client.put("/api/notes/note-edit1.md", json={"content": "x" * 20001}).status_code == 422
        )
        assert client.put("/api/notes/note-missing.md", json={"content": "x"}).status_code == 404
        assert client.put("/api/notes/avatar.db", json={"content": "x"}).status_code == 404
        audit = client.get("/api/audit").json()
        event = next(entry for entry in audit if entry["event"] == "note_updated")
        assert event["note_id"] == "note-edit1.md"
        assert event["characters"] == len("New\ncontent")
        assert "content" not in event
