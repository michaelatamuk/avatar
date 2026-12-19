from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_get_single_note_and_reject_bad_ids(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        notes_dir = settings.home / "notes"
        notes_dir.mkdir(parents=True, exist_ok=True)
        (notes_dir / "note-abc123.md").write_text("  Remember this note  ", encoding="utf-8")
        response = client.get("/api/notes/note-abc123.md")
        assert response.status_code == 200
        body = response.json()
        assert body["id"] == "note-abc123.md"
        assert body["content"] == "Remember this note"
        assert body["created_at"]
        assert client.get("/api/notes/note-missing.md").status_code == 404
        assert client.get("/api/notes/avatar.db").status_code == 404
        assert client.get("/api/notes/..%2Favatar.db").status_code == 404
        assert client.get("/api/notes/note-abc123.md/extra").status_code == 404
