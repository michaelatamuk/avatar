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
        assert 'id="reveal-all"' in document
        assert 'id="hide-all"' in document
        assert 'id="shuffle"' in document
        assert "setAll(true)" in document
        assert "grid.appendChild(item)" in document
        exported = client.get(deck["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        pdf = client.get(f"/api/language/decks/{deck_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        csv_export = client.get(f"/api/language/decks/{deck_id}/export?format=csv")
        assert csv_export.status_code == 200
        assert csv_export.headers["content-type"].startswith("text/csv")
        assert "attachment" in csv_export.headers["content-disposition"]
        csv_lines = csv_export.text.strip().splitlines()
        assert csv_lines[0] == "source,target,note"
        assert len(csv_lines) == 3
        assert csv_lines[1].startswith("Good morning,")
        assert csv_lines[1].endswith(",greeting")
        json_export = client.get(f"/api/language/decks/{deck_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == deck_id
        assert [item["source"] for item in json_body["phrases"]] == [
            "Good morning",
            "Where is the station?",
        ]
        assert (
            client.get("/api/language/decks/lng-missing/export?format=json").status_code == 404
        )
        assert (
            client.get(f"/api/language/decks/{deck_id}/export?format=docx").status_code == 422
        )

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


def test_language_phrase_pronunciation_audio_and_flashcard_embed(tmp_path: Path) -> None:
    import array
    import io
    import wave

    from avatar.api import get_voice

    class FakeVoice:
        configured = True

        def __init__(self) -> None:
            self.calls: list[tuple[str, str, str]] = []

        def synthesize(self, text: str, language: str = "en", voice_id: str = "default") -> bytes:
            self.calls.append((text, language, voice_id))
            samples = array.array("h", (1600 for _ in range(1600)))
            buffer = io.BytesIO()
            with wave.open(buffer, "wb") as writer:
                writer.setnchannels(1)
                writer.setsampwidth(2)
                writer.setframerate(16000)
                writer.writeframes(samples.tobytes())
            return buffer.getvalue()

    voice = FakeVoice()
    app = create_app(_settings(tmp_path))
    app.dependency_overrides[get_voice] = lambda: voice
    with TestClient(app) as client:
        deck = client.post(
            "/api/language/decks", json={"title": "Travel Spanish", "language": "es"}
        ).json()
        phrase = client.post(
            f"/api/language/decks/{deck['id']}/phrases",
            json={"source": "Good morning", "target": "Buenos días"},
        ).json()
        assert phrase["narration_ready"] is False
        assert (
            client.get(
                f"/api/language/decks/{deck['id']}/phrases/{phrase['id']}/narration"
            ).status_code
            == 404
        )
        narrated = client.post(
            f"/api/language/decks/{deck['id']}/phrases/{phrase['id']}/narration",
            json={"voice_id": "default"},
        )
        assert narrated.status_code == 200
        body = narrated.json()
        assert body["narration_ready"] is True
        assert body["narration_label"] == "Synthetic speech"
        assert body["narration_duration_seconds"] == 0.1
        assert body["narration_note"].startswith("Synthetic speech generated locally")
        assert body["narration_url"].endswith(f"/phrases/{phrase['id']}/narration")
        assert voice.calls == [("Buenos días", "es", "default")]

        audio = client.get(body["narration_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"] == "audio/wav"
        assert audio.content[:4] == b"RIFF"

        page = client.get(deck["page_url"]).text
        assert "data:audio/wav;base64," in page
        assert "Synthetic speech (local TTS)" in page
        assert "event.stopPropagation()" in page

        assert (
            client.delete(
                f"/api/language/decks/{deck['id']}/phrases/{phrase['id']}"
            ).status_code
            == 204
        )
        assert client.get(body["narration_url"]).status_code == 404
    app.dependency_overrides.clear()


def test_language_update_phrase_and_invalidate_stale_narration(tmp_path: Path) -> None:
    import array
    import io
    import wave

    from avatar.api import get_voice

    class FakeVoice:
        configured = True

        def synthesize(self, text: str, language: str = "en", voice_id: str = "default") -> bytes:
            buffer = io.BytesIO()
            samples = array.array("h", [100] * 800)
            with wave.open(buffer, "wb") as writer:
                writer.setnchannels(1)
                writer.setsampwidth(2)
                writer.setframerate(8000)
                writer.writeframes(samples.tobytes())
            return buffer.getvalue()

    app = create_app(_settings(tmp_path))
    app.dependency_overrides[get_voice] = lambda: FakeVoice()
    with TestClient(app) as client:
        deck = client.post(
            "/api/language/decks", json={"title": "Edit deck", "language": "es"}
        ).json()
        deck_id = deck["id"]
        phrase = client.post(
            f"/api/language/decks/{deck_id}/phrases",
            json={"source": "Good morning", "target": "Buenos dias", "note": "greeting"},
        ).json()
        phrase_id = phrase["id"]
        narrated = client.post(
            f"/api/language/decks/{deck_id}/phrases/{phrase_id}/narration",
            json={"voice_id": "default"},
        )
        assert narrated.status_code == 200
        assert narrated.json()["narration_ready"] is True
        audio_dir = tmp_path / "home" / "language" / "audio"
        assert len(list(audio_dir.glob("*.wav"))) == 1

        noted = client.put(
            f"/api/language/decks/{deck_id}/phrases/{phrase_id}",
            json={"note": "morning greeting"},
        )
        assert noted.status_code == 200
        assert noted.json()["note"] == "morning greeting"
        assert noted.json()["target"] == "Buenos dias"
        # A note-only edit keeps the existing pronunciation audio.
        assert noted.json()["narration_ready"] is True

        renamed = client.put(
            f"/api/language/decks/{deck_id}", json={"title": "Edit deck (renamed)"}
        )
        assert renamed.status_code == 200
        assert renamed.json()["title"] == "Edit deck (renamed)"
        # Renaming keeps narration audio; changing the target language resets it.
        assert renamed.json()["phrases"][0]["narration_ready"] is True
        relanguaged = client.put(
            f"/api/language/decks/{deck_id}", json={"language": "fr"}
        )
        assert relanguaged.status_code == 200
        assert relanguaged.json()["language_title"] == "French"
        assert relanguaged.json()["phrases"][0]["narration_ready"] is False
        assert relanguaged.json()["phrases"][0]["narration_url"] == ""
        assert list(audio_dir.glob("*.wav")) == []

        edited = client.put(
            f"/api/language/decks/{deck_id}/phrases/{phrase_id}",
            json={"source": "Hello", "target": "Hola"},
        )
        assert edited.status_code == 200
        body = edited.json()
        assert body["source"] == "Hello"
        assert body["target"] == "Hola"
        assert body["note"] == "morning greeting"
        # Changing the target invalidates the old TTS track and removes its file.
        assert body["narration_ready"] is False
        assert body["narration_url"] == ""
        assert list(audio_dir.glob("*.wav")) == []
        assert (
            client.put(
                f"/api/language/decks/{deck_id}/phrases/{phrase_id}",
                json={"target": "  "},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/language/decks/{deck_id}/phrases/lnp-missing",
                json={"source": "Hi"},
            ).status_code
            == 404
        )

        updated_deck = client.put(
            f"/api/language/decks/{deck_id}",
            json={"title": "Evening Spanish", "language": "pt", "level": "advanced"},
        )
        assert updated_deck.status_code == 200
        deck_body = updated_deck.json()
        assert deck_body["title"] == "Evening Spanish"
        assert deck_body["language"] == "pt"
        assert deck_body["language_title"] == "Portuguese"
        assert deck_body["level"] == "advanced"
        assert len(deck_body["phrases"]) == 1
        assert client.put(f"/api/language/decks/{deck_id}", json={"title": " "}).status_code == 422
        assert (
            client.put(f"/api/language/decks/{deck_id}", json={"language": "xx"}).status_code
            == 422
        )
        assert (
            client.put(f"/api/language/decks/{deck_id}", json={"level": "expert"}).status_code
            == 422
        )
        assert client.put("/api/language/decks/lng-missing", json={"title": "X"}).status_code == 404
    app.dependency_overrides.clear()


def test_language_import_phrases_csv_appends_and_validates(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        deck = client.post(
            "/api/language/decks", json={"title": "CSV deck", "language": "es"}
        ).json()
        deck_id = deck["id"]
        client.post(
            f"/api/language/decks/{deck_id}/phrases",
            json={"source": "Hello", "target": "Hola", "note": "basic"},
        )
        csv_text = (
            "source,target,note\n"
            "Good morning,Buenos dias,greeting\n"
            "\"Good night\",\"Buenas noches\",\"evening, polite\"\n"
        )
        imported = client.post(
            f"/api/language/decks/{deck_id}/phrases/import-csv",
            json={"csv_text": csv_text},
        )
        assert imported.status_code == 200
        body = imported.json()
        assert [item["order"] for item in body["phrases"]] == [1, 2, 3]
        assert [item["source"] for item in body["phrases"]] == [
            "Hello",
            "Good morning",
            "Good night",
        ]
        assert body["phrases"][2]["target"] == "Buenas noches"
        assert body["phrases"][2]["note"] == "evening, polite"
        assert body["phrases"][2]["id"].startswith("lnp-")

        appended = client.post(
            f"/api/language/decks/{deck_id}/phrases/import-csv",
            json={"csv_text": "Where is the station?,Donde esta la estacion?"},
        )
        assert appended.status_code == 200
        assert len(appended.json()["phrases"]) == 4
        assert appended.json()["phrases"][3]["order"] == 4
        assert (
            client.post(
                f"/api/language/decks/{deck_id}/phrases/import-csv",
                json={"csv_text": "Only source without target"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                f"/api/language/decks/{deck_id}/phrases/import-csv",
                json={"csv_text": "source,target\n"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/language/decks/lng-missing/phrases/import-csv",
                json={"csv_text": "Hello,Hola"},
            ).status_code
            == 404
        )
