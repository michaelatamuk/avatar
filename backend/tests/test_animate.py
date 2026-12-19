from __future__ import annotations

import io
import shutil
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


def _png_bytes(color: tuple[int, int, int] = (200, 40, 80)) -> bytes:
    image = Image.new("RGB", (96, 120), color)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_animate_presets_describe_local_motions(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.get("/api/animate/presets")
        assert response.status_code == 200
        body = response.json()
        assert body["local_only"] is True
        assert body["label"] == "AI-generated"
        assert body["seconds"] == 4
        assert body["fps"] == 12
        assert [item["id"] for item in body["motions"]] == [
            "alive",
            "nod",
            "smile",
            "turn",
            "zoom",
        ]
        assert all(item["description"] for item in body["motions"])
        assert {item["id"] for item in body["aspects"]} == {"1:1", "4:5", "16:9", "9:16"}
        assert body["worker"]["worker_configured"] is False
        assert body["worker"]["worker_animate_available"] is False
        assert "local" in body["note"].lower()


def test_animate_generates_lists_serves_and_deletes_clip(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/animate/videos",
            data={"motion": "smile", "aspect": "16:9"},
            files={"reference": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201
        video = created.json()
        assert video["id"].startswith("ani-")
        assert video["label"] == "AI-generated"
        assert video["motion"] == "smile"
        assert video["motion_title"] == "Smile"
        assert video["aspect"] == "16:9"
        assert video["width"] == 640
        assert video["height"] == 360
        assert video["generator"] == "local-demo"
        assert video["reference_used"] is True
        expected_format = "mp4" if shutil.which("ffmpeg") else "gif"
        assert video["format"] == expected_format
        assert video["video_url"] == f"/api/animate/videos/{video['id']}"

        listed = client.get("/api/animate/videos")
        assert listed.status_code == 200
        assert listed.json()["videos"][0]["id"] == video["id"]

        content = client.get(video["video_url"])
        assert content.status_code == 200
        if video["format"] == "mp4":
            assert content.headers["content-type"] == "video/mp4"
            assert b"ftyp" in content.content[:32]
        else:
            assert content.headers["content-type"] == "image/gif"
            assert content.content.startswith(b"GIF")
        assert len(content.content) > 1000

        stored = tmp_path / "home" / "animate" / "videos" / f"{video['id']}.{video['format']}"
        assert stored.is_file()

        deleted = client.delete(f"/api/animate/videos/{video['id']}")
        assert deleted.status_code == 204
        assert client.get(video["video_url"]).status_code == 404
        assert client.get("/api/animate/videos").json()["videos"] == []
        assert client.delete(f"/api/animate/videos/{video['id']}").status_code == 404


def test_animate_uses_persona_photo_and_validates_inputs(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        persona = client.post("/api/personas", json={"name": "Nova", "mode": "companion"})
        assert persona.status_code == 201
        persona_id = persona.json()["id"]
        without_photo = client.post(
            "/api/animate/videos", data={"motion": "alive", "persona_id": persona_id}
        )
        assert without_photo.status_code == 422

        photo = client.post(
            f"/api/personas/{persona_id}/photo",
            files={"photo": ("nova.png", _png_bytes((30, 120, 220)), "image/png")},
        )
        assert photo.status_code == 200

        with_persona = client.post(
            "/api/animate/videos",
            data={"motion": "nod", "aspect": "1:1", "persona_id": persona_id},
        )
        assert with_persona.status_code == 201
        body = with_persona.json()
        assert body["persona_id"] == persona_id
        assert body["reference_used"] is True

        bad_motion = client.post(
            "/api/animate/videos",
            data={"motion": "dance"},
            files={"reference": ("p.png", _png_bytes(), "image/png")},
        )
        assert bad_motion.status_code == 422
        bad_aspect = client.post(
            "/api/animate/videos",
            data={"aspect": "3:1"},
            files={"reference": ("p.png", _png_bytes(), "image/png")},
        )
        assert bad_aspect.status_code == 422
        bad_type = client.post(
            "/api/animate/videos",
            data={"motion": "alive"},
            files={"reference": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 422
        bad_bytes = client.post(
            "/api/animate/videos",
            data={"motion": "alive"},
            files={"reference": ("broken.png", b"not-an-image", "image/png")},
        )
        assert bad_bytes.status_code == 422


def test_animate_ignores_non_local_worker_url(tmp_path: Path, monkeypatch) -> None:
    def no_network(*args: object, **kwargs: object) -> None:
        raise AssertionError("Animate must not contact a non-local worker")

    monkeypatch.setattr("avatar.services.local_worker.httpx.Client", no_network)
    monkeypatch.setattr("avatar.services.animate.httpx.Client", no_network)
    settings = _settings(tmp_path, worker_url="https://example.com")
    with TestClient(create_app(settings)) as client:
        presets = client.get("/api/animate/presets")
        assert presets.status_code == 200
        body = presets.json()
        assert body["local_only"] is True
        assert body["worker"]["worker_configured"] is True
        assert body["worker"]["worker_local"] is False
        assert body["worker"]["worker_animate_available"] is False
        assert body["worker"]["worker_error"]

        created = client.post(
            "/api/animate/videos",
            data={"motion": "alive", "aspect": "9:16"},
            files={"reference": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201
        assert created.json()["generator"] == "local-demo"
