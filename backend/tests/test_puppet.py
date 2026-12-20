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


def test_puppet_play_cast_scenes_and_reader_export(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/puppet/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["voice_acting_available"] is False
        assert "no child" in body["note"].lower()
        assert [item["id"] for item in body["puppets"]] == [
            "fox",
            "owl",
            "turtle",
            "rabbit",
            "star",
        ]

        created = client.post(
            "/api/puppet/projects",
            json={
                "title": "The Lost Lantern",
                "moral": "Asking for help is brave.",
                "cast": ["fox", "owl"],
            },
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project_id.startswith("ppt-")
        assert project["label"] == "Illustrated puppet play"
        assert "no child voice or face cloning" in project["note"].lower()
        assert [item["id"] for item in project["cast"]] == ["fox", "owl"]
        assert project["cast"][0]["name"] == "Rusty the Fox"

        scene = client.post(
            f"/api/puppet/projects/{project_id}/scenes",
            json={
                "title": "The dark path",
                "speaker_id": "fox",
                "text": "Oh no, my lantern went out!",
                "sound_effect": "soft wind",
            },
        )
        assert scene.status_code == 201
        scene_body = scene.json()
        assert scene_body["id"].startswith("pps-")
        assert scene_body["order"] == 1
        assert scene_body["speaker_id"] == "fox"
        second = client.post(
            f"/api/puppet/projects/{project_id}/scenes",
            json={
                "title": "A helpful friend",
                "speaker_id": "owl",
                "text": "I can help you find the way home.",
            },
        )
        assert second.status_code == 201
        assert second.json()["order"] == 2
        assert (
            client.post(
                f"/api/puppet/projects/{project_id}/scenes",
                json={"title": "Bad", "speaker_id": "dragon", "text": "Hello"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                f"/api/puppet/projects/{project_id}/scenes",
                json={"title": "Bad", "text": "   "},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/puppet/projects",
                json={"title": "Bad cast", "cast": ["dragon"]},
            ).status_code
            == 422
        )
        assert client.post("/api/puppet/projects", json={"title": " "}).status_code == 422

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "The Lost Lantern" in document
        assert "Asking for help is brave." in document
        assert "Rusty the Fox" in document
        assert "Olive the Owl" in document
        assert "const story =" in document
        assert "Oh no, my lantern went out!" in document
        assert "Sound: soft wind" not in document  # rendered dynamically in JS from payload
        assert "soft wind" in document
        assert "no child voice or face cloning" in document.lower()
        assert "not applied yet" in document
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        pdf = client.get(f"/api/puppet/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/puppet/projects/{project_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == project_id
        assert len(json_body["scenes"]) == 2
        assert (
            client.get(f"/api/puppet/projects/{project_id}/export?format=docx").status_code
            == 422
        )

        updated_play = client.put(
            f"/api/puppet/projects/{project_id}",
            json={"title": "The Lost Lantern (2nd ed.)", "moral": "Helping friends is kind."},
        )
        assert updated_play.status_code == 200
        assert updated_play.json()["title"] == "The Lost Lantern (2nd ed.)"
        assert updated_play.json()["moral"] == "Helping friends is kind."
        refreshed_page = client.get(project["page_url"]).text
        assert "The Lost Lantern (2nd ed.)" in refreshed_page
        assert "Helping friends is kind." in refreshed_page
        assert (
            client.put(f"/api/puppet/projects/{project_id}", json={"title": "   "}).status_code
            == 422
        )
        assert (
            client.put("/api/puppet/projects/ppt-missing", json={"title": "X"}).status_code == 404
        )

        listed = client.get("/api/puppet/projects")
        assert [item["id"] for item in listed.json()["projects"]] == [project_id]
        assert client.get("/api/puppet/projects/ppt-missing").status_code == 404
        assert (
            client.delete(
                f"/api/puppet/projects/{project_id}/scenes/{scene_body['id']}"
            ).status_code
            == 204
        )
        after = client.get(f"/api/puppet/projects/{project_id}").json()
        assert [item["order"] for item in after["scenes"]] == [1]
        assert client.delete(f"/api/puppet/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404


def test_puppet_scene_synthetic_narration_and_reader_embed(tmp_path: Path) -> None:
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
            samples = array.array("h", (1700 for _ in range(1600)))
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
        project = client.post(
            "/api/puppet/projects", json={"title": "Voice Play", "cast": ["fox", "owl"]}
        ).json()
        scene = client.post(
            f"/api/puppet/projects/{project['id']}/scenes",
            json={"title": "Opening", "speaker_id": "fox", "text": "Hello, friends!"},
        ).json()
        assert scene["narration_ready"] is False
        assert (
            client.get(f"/api/puppet/projects/{project['id']}/scenes/{scene['id']}/narration").status_code
            == 404
        )
        narrated = client.post(
            f"/api/puppet/projects/{project['id']}/scenes/{scene['id']}/narration",
            json={"language": "en", "voice_id": "default"},
        )
        assert narrated.status_code == 200
        body = narrated.json()
        assert body["narration_ready"] is True
        assert body["narration_label"] == "Synthetic narration"
        assert body["narration_duration_seconds"] == 0.1
        assert body["narration_url"].endswith(f"/scenes/{scene['id']}/narration")
        assert "no child voice cloning" in body["narration_note"].lower()
        assert voice.calls == [("Rusty the Fox: Hello, friends!", "en", "default")]

        audio = client.get(body["narration_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"] == "audio/wav"
        assert audio.content[:4] == b"RIFF"

        page = client.get(project["page_url"]).text
        assert "data:audio/wav;base64," in page
        assert "Synthetic narration (local TTS)" in page
        assert '"audio":' in page

        sfx_only = client.put(
            f"/api/puppet/projects/{project['id']}/scenes/{scene['id']}",
            json={"sound_effect": "soft chime"},
        )
        assert sfx_only.status_code == 200
        assert sfx_only.json()["sound_effect"] == "soft chime"
        # A sound-effect-only edit keeps existing narration audio.
        assert sfx_only.json()["narration_ready"] is True

        edited = client.put(
            f"/api/puppet/projects/{project['id']}/scenes/{scene['id']}",
            json={"title": "Opening again", "speaker_id": "owl", "text": "Hello again, friends!"},
        )
        assert edited.status_code == 200
        edited_body = edited.json()
        assert edited_body["title"] == "Opening again"
        assert edited_body["speaker_id"] == "owl"
        assert edited_body["text"] == "Hello again, friends!"
        assert edited_body["narration_ready"] is False
        assert edited_body["narration_url"] == ""
        assert edited_body["narration_bytes"] == 0
        assert (
            client.get(f"/api/puppet/projects/{project['id']}/scenes/{scene['id']}/narration").status_code
            == 404
        )
        assert (
            client.put(
                f"/api/puppet/projects/{project['id']}/scenes/{scene['id']}",
                json={"speaker_id": "dragon"},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/puppet/projects/{project['id']}/scenes/{scene['id']}",
                json={"text": "   "},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/puppet/projects/{project['id']}/scenes/pps-missing",
                json={"title": "Missing"},
            ).status_code
            == 404
        )
        assert client.delete(f"/api/puppet/projects/{project['id']}").status_code == 204
        assert client.get(body["narration_url"]).status_code == 404
    app.dependency_overrides.clear()
