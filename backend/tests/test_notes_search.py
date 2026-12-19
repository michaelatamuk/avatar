from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_list_notes_keyword_filter(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        d = settings.home / "notes"
        d.mkdir(parents=True, exist_ok=True)
        (d / "note-a.md").write_text("Buy oat milk", encoding="utf-8")
        (d / "note-b.md").write_text("Call the dentist", encoding="utf-8")
        all_notes = client.get("/api/notes").json()
        assert len(all_notes) == 2
        hit = client.get("/api/notes?q=MILK").json()
        assert [n["id"] for n in hit] == ["note-a.md"]
        assert client.get("/api/notes?q=nomatch").json() == []
        assert len(client.get("/api/notes?q=%20%20").json()) == 2
