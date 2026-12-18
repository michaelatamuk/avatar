from __future__ import annotations

import os

from fastapi.testclient import TestClient


def _settings_from(client: TestClient):  # type: ignore[no-untyped-def]
    return client.app.state.settings  # type: ignore[attr-defined]


def test_notes_list_newest_first_and_delete(client: TestClient) -> None:
    settings = _settings_from(client)
    directory = settings.home / "notes"
    directory.mkdir(parents=True, exist_ok=True)
    first = directory / "note-20261219-010000-aaaaaa.md"
    second = directory / "note-20261219-020000-bbbbbb.md"
    first.write_text("First note\n", encoding="utf-8")
    second.write_text("Second note\n", encoding="utf-8")
    os.utime(first, (1_700_000_000, 1_700_000_000))
    os.utime(second, (1_700_000_100, 1_700_000_100))
    (directory / "ignored.txt").write_text("not a note", encoding="utf-8")

    listed = client.get("/api/notes")
    assert listed.status_code == 200
    body = listed.json()
    assert [n["content"] for n in body] == ["Second note", "First note"]
    assert body[0]["id"].endswith(".md")

    deleted = client.delete(f"/api/notes/{body[0]['id']}")
    assert deleted.status_code == 204
    remaining = client.get("/api/notes").json()
    assert [n["content"] for n in remaining] == ["First note"]


def test_notes_delete_rejects_bad_names(client: TestClient) -> None:
    settings = _settings_from(client)
    directory = settings.home / "notes"
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "note-20261219-010000-aaaaaa.md").write_text("Keep me", encoding="utf-8")
    assert client.delete("/api/notes/ignored.txt").status_code == 404
    assert client.delete("/api/notes/..%2Favatar.db").status_code == 404
    assert client.delete("/api/notes/missing.md").status_code == 404
    assert client.get("/api/notes").json()[0]["content"] == "Keep me"
