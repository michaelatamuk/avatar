from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


def test_dub_studio_translate_edit_list_delete(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        languages = client.get("/api/dub/languages")
        assert languages.status_code == 200
        ids = [item["id"] for item in languages.json()["languages"]]
        assert {"en", "es", "ru", "ja"} <= set(ids)

        created = client.post(
            "/api/dub/jobs",
            json={
                "title": "Launch clip",
                "source_language": "en",
                "target_language": "es",
                "script": "Hello everyone. Welcome to our new studio.",
                "voice_id": "vivian",
            },
        )
        assert created.status_code == 201
        job = created.json()
        assert job["id"].startswith("dub-")
        assert job["target_language_title"] == "Spanish"
        assert job["translation_mode"] == "demo"
        assert "Demo translation to Spanish" in job["dub_script"]

        same_language = client.post(
            "/api/dub/jobs",
            json={
                "source_language": "en",
                "target_language": "en",
                "script": "Same language",
            },
        )
        assert same_language.status_code == 422

        updated = client.put(
            f"/api/dub/jobs/{job['id']}",
            json={"dub_script": "Hola a todos. Bienvenidos a nuestro nuevo estudio.", "voice_id": "aiden"},
        )
        assert updated.status_code == 200
        assert updated.json()["dub_script"].startswith("Hola a todos")
        assert updated.json()["voice_id"] == "aiden"

        listed = client.get("/api/dub/jobs")
        assert listed.status_code == 200
        assert listed.json()["jobs"][0]["id"] == job["id"]

        pdf = client.get(f"/api/dub/jobs/{job['id']}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/dub/jobs/{job['id']}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == job["id"]
        assert json_body["title"] == job["title"]
        assert client.get(f"/api/dub/jobs/{job['id']}/export?format=docx").status_code == 422
        assert client.get("/api/dub/jobs/dub-missing/export?format=pdf").status_code == 404

        deleted = client.delete(f"/api/dub/jobs/{job['id']}")
        assert deleted.status_code == 204
        assert client.get("/api/dub/jobs").json()["jobs"] == []
        assert client.delete(f"/api/dub/jobs/{job['id']}").status_code == 404


def test_lesson_studio_creates_structured_lesson_with_quiz(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/lessons",
            json={
                "topic": "Photosynthesis",
                "level": "beginner",
                "notes": "Plants turn sunlight into energy. Chlorophyll makes leaves green. Oxygen is released.",
            },
        )
        assert created.status_code == 201
        lesson = created.json()
        assert lesson["id"].startswith("lesson-")
        assert lesson["source"] == "demo"
        assert lesson["title"] == "Photosynthesis: a quick lesson"
        assert len(lesson["sections"]) >= 2
        assert len(lesson["key_points"]) == 3
        assert len(lesson["quiz"]) == 3
        assert all(len(question["options"]) == 4 for question in lesson["quiz"])
        assert "Photosynthesis" in lesson["narration_script"]

        bad_level = client.post("/api/lessons", json={"topic": "Math", "level": "expert"})
        assert bad_level.status_code == 422

        listed = client.get("/api/lessons")
        assert listed.status_code == 200
        assert listed.json()["lessons"][0]["id"] == lesson["id"]

        detail = client.get(f"/api/lessons/{lesson['id']}")
        assert detail.status_code == 200
        assert detail.json()["topic"] == "Photosynthesis"

        pdf = client.get(f"/api/lessons/{lesson['id']}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/lessons/{lesson['id']}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == lesson["id"]
        assert len(json_body["quiz"]) == 3
        assert client.get(f"/api/lessons/{lesson['id']}/export?format=docx").status_code == 422
        assert client.get("/api/lessons/lesson-missing/export?format=pdf").status_code == 404

        assert client.delete(f"/api/lessons/{lesson['id']}").status_code == 204
        assert client.get(f"/api/lessons/{lesson['id']}").status_code == 404


def test_podcast_studio_interview_turns_finish_and_delete(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/podcast/episodes",
            json={
                "topic": "Building local AI studios",
                "host_name": "Nova",
                "guest_name": "Alex",
                "persona_id": "persona-nova",
            },
        )
        assert created.status_code == 201
        episode = created.json()
        assert episode["id"].startswith("episode-")
        assert episode["status"] == "in_progress"
        assert len(episode["turns"]) == 1
        assert episode["turns"][0]["role"] == "host"
        assert "local AI studios" in episode["turns"][0]["text"]

        turn = client.post(
            f"/api/podcast/episodes/{episode['id']}/turns",
            json={"text": "I wanted a studio that runs on my own laptop without sending my data away."},
        )
        assert turn.status_code == 200
        turns = turn.json()["turns"]
        assert len(turns) == 3
        assert turns[1]["role"] == "guest"
        assert turns[2]["role"] == "host"
        assert turns[2]["text"]

        finished = client.post(f"/api/podcast/episodes/{episode['id']}/finish")
        assert finished.status_code == 200
        ready = finished.json()
        assert ready["status"] == "ready"
        assert ready["summary"]
        assert len(ready["show_notes"]) >= 1
        assert len(ready["clips"]) >= 1
        assert ready["clips"][0]["quote"]

        blocked = client.post(
            f"/api/podcast/episodes/{episode['id']}/turns",
            json={"text": "Too late"},
        )
        assert blocked.status_code == 422

        listed = client.get("/api/podcast/episodes")
        assert listed.status_code == 200
        assert listed.json()["episodes"][0]["id"] == episode["id"]

        pdf = client.get(f"/api/podcast/episodes/{episode['id']}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/podcast/episodes/{episode['id']}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == episode["id"]
        assert json_body["status"] == "ready"
        assert len(json_body["turns"]) == 3
        assert (
            client.get(f"/api/podcast/episodes/{episode['id']}/export?format=docx").status_code
            == 422
        )
        assert (
            client.get("/api/podcast/episodes/episode-missing/export?format=pdf").status_code
            == 404
        )

        assert client.delete(f"/api/podcast/episodes/{episode['id']}").status_code == 204
        assert client.get(f"/api/podcast/episodes/{episode['id']}").status_code == 404


def test_dub_transcribe_uses_local_voice_worker(tmp_path: Path) -> None:
    from avatar.api import get_voice

    class FakeVoice:
        configured = True

        def transcribe(self, data: bytes, filename: str, content_type: str) -> dict[str, object]:
            assert data == b"fake-media"
            assert content_type == "video/mp4"
            return {"text": "  Hello   from the clip  ", "language": "en", "duration_seconds": 2.5}

    app = create_app(_settings(tmp_path))
    app.dependency_overrides[get_voice] = lambda: FakeVoice()
    with TestClient(app) as client:
        response = client.post(
            "/api/dub/transcribe",
            files={"file": ("clip.mp4", b"fake-media", "video/mp4")},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["script"] == "Hello from the clip"
        assert body["language"] == "en"
        assert body["duration_seconds"] == 2.5

        empty = client.post(
            "/api/dub/transcribe",
            files={"file": ("clip.mp4", b"", "video/mp4")},
        )
        assert empty.status_code == 400
        bad_type = client.post(
            "/api/dub/transcribe",
            files={"file": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 415
