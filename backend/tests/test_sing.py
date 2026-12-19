from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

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


def _png_bytes() -> bytes:
    image = Image.new("RGB", (64, 64), (120, 80, 200))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_sing_presets_describe_local_styles_and_voices(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.get("/api/sing/presets")
        assert response.status_code == 200
        body = response.json()
        assert body["local_only"] is True
        assert body["label"] == "AI-generated"
        assert [item["id"] for item in body["styles"]] == [
            "pop",
            "ballad",
            "anthem",
            "lullaby",
            "folk",
            "synthwave",
        ]
        assert all(item["description"] for item in body["styles"])
        assert [item["id"] for item in body["voices"]] == ["any", "female", "male"]
        assert body["worker"]["worker_configured"] is False
        assert body["worker"]["worker_sing_available"] is False
        assert "local" in body["note"].lower()


def test_sing_creates_lists_serves_and_deletes_song(tmp_path: Path) -> None:
    lyrics = "Rooftop lights are calling\nCity hums a tune\nWe keep on singing"
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/sing/songs",
            json={
                "title": "Rooftop lights",
                "style": "synthwave",
                "voice": "female",
                "lyrics": lyrics,
            },
        )
        assert created.status_code == 201
        song = created.json()
        assert song["id"].startswith("sing-")
        assert song["title"] == "Rooftop lights"
        assert song["style"] == "synthwave"
        assert song["style_title"] == "Synthwave"
        assert song["voice"] == "female"
        assert song["voice_title"] == "Female vocals"
        assert song["lyrics"] == lyrics
        assert song["label"] == "AI-generated"
        assert song["generator"] == "local-demo"
        assert song["seconds"] > 5
        assert song["audio_url"] == f"/api/sing/songs/{song['id']}"

        listed = client.get("/api/sing/songs")
        assert listed.status_code == 200
        assert listed.json()["songs"][0]["id"] == song["id"]

        audio = client.get(song["audio_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"] == "audio/wav"
        assert audio.content.startswith(b"RIFF")
        assert len(audio.content) > 20000

        stored = tmp_path / "home" / "sing" / "songs" / f"{song['id']}.wav"
        assert stored.is_file()

        deleted = client.delete(f"/api/sing/songs/{song['id']}")
        assert deleted.status_code == 204
        assert client.get(song["audio_url"]).status_code == 404
        assert client.get("/api/sing/songs").json()["songs"] == []
        assert client.delete(f"/api/sing/songs/{song['id']}").status_code == 404


def test_sing_derives_title_and_validates_inputs(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/sing/songs",
            json={
                "title": "",
                "style": "lullaby",
                "voice": "any",
                "lyrics": "Sleepy moon above the hill\nClose your eyes",
            },
        )
        assert created.status_code == 201
        assert created.json()["title"] == "Sleepy moon above the hill"

        assert (
            client.post(
                "/api/sing/songs", json={"style": "pop", "lyrics": "   "}
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/sing/songs", json={"style": "opera", "lyrics": "La la"}
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/sing/songs", json={"style": "pop", "voice": "robot", "lyrics": "La la"}
            ).status_code
            == 422
        )
        assert client.post("/api/sing/songs", json={"style": "pop"}).status_code == 422


def test_sing_clip_validation_paths(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        song = client.post(
            "/api/sing/songs",
            json={"title": "Clip test", "style": "pop", "voice": "any", "lyrics": "La la la"},
        ).json()
        missing = client.post("/api/sing/songs/sing-missing/clip", data={"persona_id": "x"})
        assert missing.status_code == 404

        persona = client.post("/api/personas", json={"name": "Nova", "mode": "companion"}).json()
        no_photo = client.post(
            f"/api/sing/songs/{song['id']}/clip", data={"persona_id": persona["id"]}
        )
        assert no_photo.status_code == 400

        photo = client.post(
            f"/api/personas/{persona['id']}/photo",
            files={"photo": ("nova.png", _png_bytes(), "image/png")},
        )
        assert photo.status_code == 200
        no_worker = client.post(
            f"/api/sing/songs/{song['id']}/clip", data={"persona_id": persona["id"]}
        )
        assert no_worker.status_code == 503
        assert "worker" in no_worker.json()["detail"].lower()


def test_sing_ignores_non_local_worker_url(tmp_path: Path, monkeypatch) -> None:
    def no_network(*args: object, **kwargs: object) -> None:
        raise AssertionError("Sing must not contact a non-local worker")

    monkeypatch.setattr("avatar.services.local_worker.httpx.Client", no_network)
    monkeypatch.setattr("avatar.services.sing.httpx.Client", no_network)
    settings = _settings(tmp_path, worker_url="https://example.com")
    with TestClient(create_app(settings)) as client:
        presets = client.get("/api/sing/presets")
        assert presets.status_code == 200
        body = presets.json()
        assert body["local_only"] is True
        assert body["worker"]["worker_configured"] is True
        assert body["worker"]["worker_local"] is False
        assert body["worker"]["worker_sing_available"] is False
        assert body["worker"]["worker_error"]

        created = client.post(
            "/api/sing/songs",
            json={"style": "folk", "voice": "male", "lyrics": "Morning road, rising sun"},
        )
        assert created.status_code == 201
        assert created.json()["generator"] == "local-demo"
