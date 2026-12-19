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


def test_sound_presets_describe_local_catalog(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.get("/api/sound/presets")
        assert response.status_code == 200
        body = response.json()
        assert body["local_only"] is True
        assert body["label"] == "AI-generated"
        assert body["durations"] == [3, 5, 10]
        assert [item["id"] for item in body["presets"]] == [
            "rain",
            "wind",
            "footsteps",
            "chime",
            "hum",
            "celebration",
        ]
        assert all(item["prompt"] for item in body["presets"])
        assert body["worker"]["worker_configured"] is False
        assert body["worker"]["worker_sound_available"] is False
        assert "local" in body["note"].lower()


def test_sound_creates_lists_serves_and_deletes_clip(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/sound/clips",
            json={"preset": "rain", "duration": 3},
        )
        assert created.status_code == 201
        clip = created.json()
        assert clip["id"].startswith("snd-")
        assert clip["title"] == "Rain on a roof"
        assert clip["preset"] == "rain"
        assert clip["preset_title"] == "Rain on a roof"
        assert clip["duration"] == 3
        assert clip["generator"] == "local-demo"
        assert clip["label"] == "AI-generated"
        assert "rain" in clip["prompt"]
        assert clip["audio_url"] == f"/api/sound/clips/{clip['id']}"

        listed = client.get("/api/sound/clips")
        assert listed.status_code == 200
        assert listed.json()["clips"][0]["id"] == clip["id"]

        audio = client.get(clip["audio_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"] == "audio/wav"
        assert audio.content.startswith(b"RIFF")
        assert len(audio.content) > 20000

        stored = tmp_path / "home" / "sound" / "clips" / f"{clip['id']}.wav"
        assert stored.is_file()

        assert client.delete(f"/api/sound/clips/{clip['id']}").status_code == 204
        assert client.get(clip["audio_url"]).status_code == 404
        assert client.delete(f"/api/sound/clips/{clip['id']}").status_code == 404
        assert client.get("/api/sound/clips").json()["clips"] == []


def test_sound_custom_prompt_and_validation(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/sound/clips",
            json={"prompt": "Light footsteps in a quiet hallway", "duration": 3},
        )
        assert created.status_code == 201
        body = created.json()
        assert body["title"] == "Light footsteps in a quiet hallway"
        assert body["preset"] == "footsteps"
        assert body["preset_title"] == "Footsteps"

        empty = client.post("/api/sound/clips", json={"duration": 3})
        assert empty.status_code == 422
        bad_preset = client.post(
            "/api/sound/clips", json={"preset": "explosion", "duration": 3}
        )
        assert bad_preset.status_code == 422
        too_short = client.post("/api/sound/clips", json={"preset": "rain", "duration": 0})
        assert too_short.status_code == 422
        too_long = client.post("/api/sound/clips", json={"preset": "rain", "duration": 31})
        assert too_long.status_code == 422


def test_sound_ignores_non_local_worker_url(tmp_path: Path, monkeypatch) -> None:
    def no_network(*args: object, **kwargs: object) -> None:
        raise AssertionError("Sound must not contact a non-local worker")

    monkeypatch.setattr("avatar.services.local_worker.httpx.Client", no_network)
    monkeypatch.setattr("avatar.services.sound.httpx.Client", no_network)
    settings = _settings(tmp_path, worker_url="https://example.com")
    with TestClient(create_app(settings)) as client:
        presets = client.get("/api/sound/presets")
        assert presets.status_code == 200
        body = presets.json()
        assert body["local_only"] is True
        assert body["worker"]["worker_configured"] is True
        assert body["worker"]["worker_local"] is False
        assert body["worker"]["worker_sound_available"] is False
        assert body["worker"]["worker_error"]

        created = client.post(
            "/api/sound/clips", json={"preset": "chime", "duration": 3}
        )
        assert created.status_code == 201
        assert created.json()["generator"] == "local-demo"
