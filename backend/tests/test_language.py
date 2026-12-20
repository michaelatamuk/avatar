from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def test_language_deck_phrases_and_flashcard_export(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/language/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["auto_translate_available"] is False
        assert len(body["languages"]) == 10
        assert body["levels"] == ["beginner", "intermediate", "advanced"]

        created = client.post(
            "/api/language/decks",
            json={"title": "Travel Spanish", "language": "es", "level": "beginner"},
        )
        assert created.status_code == 201
        deck = created.json()
        deck_id = deck["id"]
        assert deck_id.startswith("lng-")
        assert deck["language_title"] == "Spanish"
        assert deck["label"] == "Local phrasebook"
        assert deck["phrases"] == []

        first = client.post(
            f"/api/language/decks/{deck_id}/phrases",
            json={"source": "Good morning", "target": "Buenos días", "note": "greeting"},
        )
        assert first.status_code == 201
        phrase = first.json()
        assert phrase["id"].startswith("lnp-")
        assert phrase["order"] == 1
        second = client.post(
            f"/api/language/decks/{deck_id}/phrases",
            json={"source": "Where is the station?", "target": "¿Dónde está la estación?"},
        )
        assert second.status_code == 201
        assert second.json()["order"] == 2
        assert (
            client.post(
                f"/api/language/decks/{deck_id}/phrases",
                json={"source": " ", "target": "x"},
            ).status_code
            == 422
        )
        assert (
            client.post("/api/language/decks", json={"title": "Bad", "language": "xx"}).status_code
            == 422
        )
        assert (
            client.post("/api/language/decks", json={"title": "Bad", "level": "expert"}).status_code
            == 422
        )
        assert client.post("/api/language/decks", json={"title": "  "}).status_code == 422

        page = client.get(deck["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "Travel Spanish" in document
        assert "Buenos días" in document
        assert "Where is the station?" in document
        assert "classList.add('hidden')" in document
        assert "no cloud calls" in document
        exported = client.get(deck["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        assert client.get(f"/api/language/decks/{deck_id}/export?format=pdf").status_code == 422

        listed = client.get("/api/language/decks")
        assert [item["id"] for item in listed.json()["decks"]] == [deck_id]
        assert client.get(f"/api/language/decks/{deck_id}").status_code == 200
        assert client.get("/api/language/decks/lng-missing").status_code == 404
        assert (
            client.post(
                "/api/language/decks/lng-missing/phrases",
                json={"source": "a", "target": "b"},
            ).status_code
            == 404
        )
        assert (
            client.delete(f"/api/language/decks/{deck_id}/phrases/{phrase['id']}").status_code
            == 204
        )
        after = client.get(f"/api/language/decks/{deck_id}").json()
        assert [item["order"] for item in after["phrases"]] == [1]
        assert client.delete(f"/api/language/decks/{deck_id}").status_code == 204
        assert client.get(deck["page_url"]).status_code == 404
