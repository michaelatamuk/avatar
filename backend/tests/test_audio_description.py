from __future__ import annotations

import array
import io
import wave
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


def _tone_wav(seconds: float = 0.5, rate: int = 16000) -> bytes:
    samples = array.array("h", (2000 for _ in range(int(seconds * rate))))
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(samples.tobytes())
    return buffer.getvalue()


class FakeVoice:
    configured = True

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, str]] = []

    def synthesize(
        self, text: str, language: str = "en", voice_id: str = "default"
    ) -> bytes:
        self.calls.append((text, language, voice_id))
        return _tone_wav(0.5)


def test_audio_description_project_cues_srt_and_narration(tmp_path: Path) -> None:
    from avatar.api import get_voice

    fake_voice = FakeVoice()
    app = create_app(_settings(tmp_path))
    app.dependency_overrides[get_voice] = lambda: fake_voice
    with TestClient(app) as client:
        info = client.get("/api/audio-description/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert "not muxed" in body["note"]

        created = client.post(
            "/api/audio-description/projects",
            data={"title": "Garden film", "duration_seconds": "12"},
            files={"video": ("garden.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project["id"].startswith("ad-")
        assert project["title"] == "Garden film"
        assert project["duration_seconds"] == 12
        assert project["cues"] == []
        assert project["narration_ready"] is False
        assert project["label"] == "Synthetic narration"
        assert "not muxed" in project["note"]

        video = client.get(project["video_url"])
        assert video.status_code == 200
        assert video.headers["content-type"] == "video/mp4"
        assert video.content == b"fake-mp4-bytes"
        assert client.get(project["video_url"].replace("/video", "/narration")).status_code == 404

        bad_type = client.post(
            "/api/audio-description/projects",
            files={"video": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 415
        empty = client.post(
            "/api/audio-description/projects",
            files={"video": ("empty.mp4", b"", "video/mp4")},
        )
        assert empty.status_code == 400
        no_cues = client.post(
            f"/api/audio-description/projects/{project_id}/narration", json={}
        )
        assert no_cues.status_code == 422

        second = client.post(
            f"/api/audio-description/projects/{project_id}/cues",
            json={"start_seconds": 5, "end_seconds": 8, "text": "Mara opens the gate."},
        )
        assert second.status_code == 201
        first = client.post(
            f"/api/audio-description/projects/{project_id}/cues",
            json={"start_seconds": 1, "end_seconds": 3.5, "text": "Morning light over the garden."},
        )
        assert first.status_code == 201
        assert first.json()["order"] == 1
        after_cues = client.get(f"/api/audio-description/projects/{project_id}").json()
        assert [cue["text"] for cue in after_cues["cues"]] == [
            "Morning light over the garden.",
            "Mara opens the gate.",
        ]

        bad_times = client.post(
            f"/api/audio-description/projects/{project_id}/cues",
            json={"start_seconds": 5, "end_seconds": 4, "text": "Bad"},
        )
        assert bad_times.status_code == 422
        empty_text = client.post(
            f"/api/audio-description/projects/{project_id}/cues",
            json={"start_seconds": 1, "end_seconds": 2, "text": "   "},
        )
        assert empty_text.status_code == 422

        first_cue_id = first.json()["id"]
        updated = client.put(
            f"/api/audio-description/projects/{project_id}/cues/{first_cue_id}",
            json={"end_seconds": 4, "text": "Morning light over the quiet garden."},
        )
        assert updated.status_code == 200
        assert updated.json()["end_seconds"] == 4
        assert updated.json()["text"] == "Morning light over the quiet garden."
        assert (
            client.put(
                f"/api/audio-description/projects/{project_id}/cues/{first_cue_id}",
                json={"text": " "},
            ).status_code
            == 422
        )

        srt = client.get(project["srt_url"])
        assert srt.status_code == 200
        assert "attachment" in srt.headers["content-disposition"]
        text = srt.text
        assert "1\n00:00:01,000 --> 00:00:04,000" in text
        assert "Morning light over the quiet garden." in text
        assert "2\n00:00:05,000 --> 00:00:08,000" in text

        narrated = client.post(
            f"/api/audio-description/projects/{project_id}/narration",
            json={"language": "en", "voice_id": "default"},
        )
        assert narrated.status_code == 200
        body = narrated.json()
        assert body["narration_ready"] is True
        assert body["narration_bytes"] > 1000
        assert body["narration_duration_seconds"] >= 8
        assert body["narration_rendered_at"]
        assert "not muxed" in body["narration_note"]
        assert len(fake_voice.calls) == 2
        assert fake_voice.calls[0] == ("Morning light over the quiet garden.", "en", "default")

        narration_file = client.get(body["narration_url"])
        assert narration_file.status_code == 200
        assert narration_file.headers["content-type"] == "audio/wav"
        with wave.open(io.BytesIO(narration_file.content), "rb") as reader:
            assert reader.getnchannels() == 1
            assert reader.getframerate() == 16000
            assert reader.getnframes() / 16000 >= 8

        assert (
            client.delete(f"/api/audio-description/projects/{project_id}/cues/{first_cue_id}")
            .status_code
            == 204
        )
        remaining = client.get(f"/api/audio-description/projects/{project_id}").json()
        assert len(remaining["cues"]) == 1
        assert remaining["cues"][0]["order"] == 1
        assert (
            client.delete(
                f"/api/audio-description/projects/{project_id}/cues/adc-missing"
            ).status_code
            == 404
        )

        assert client.delete(f"/api/audio-description/projects/{project_id}").status_code == 204
        assert client.get(project["video_url"]).status_code == 404
        assert client.get(body["narration_url"]).status_code == 404
        assert client.get(f"/api/audio-description/projects/{project_id}").status_code == 404

    app.dependency_overrides.clear()


def test_audio_description_project_list_and_missing(tmp_path: Path) -> None:
    app = create_app(_settings(tmp_path))
    with TestClient(app) as client:
        created = client.post(
            "/api/audio-description/projects",
            data={"title": "Clip"},
            files={"video": ("clip.webm", b"fake-webm", "video/webm")},
        )
        assert created.status_code == 201
        project = created.json()
        assert project["video_url"].endswith("/video")
        listed = client.get("/api/audio-description/projects")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()["projects"]] == [project["id"]]
        assert client.get("/api/audio-description/projects/ad-missing").status_code == 404
        assert client.get("/api/audio-description/projects/ad-missing/srt").status_code == 404
        assert (
            client.post(
                "/api/audio-description/projects/ad-missing/cues",
                json={"start_seconds": 1, "end_seconds": 2, "text": "x"},
            ).status_code
            == 404
        )
        assert (
            client.post("/api/audio-description/projects/ad-missing/narration", json={}).status_code
            == 404
        )
