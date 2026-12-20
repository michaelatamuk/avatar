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


def _png_bytes(
    size: tuple[int, int] = (80, 60), color: tuple[int, int, int] = (150, 90, 70)
) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


def test_sculpt_turntable_gif_lifecycle(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/sculpt/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["model_available"] is False
        assert [item["id"] for item in body["modes"]] == ["turntable", "model"]
        assert body["worker"]["worker_sculpt_available"] is False
        assert "not a 3d mesh" in body["note"].lower()

        created = client.post(
            "/api/sculpt/models",
            data={"mode": "turntable"},
            files={"image": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201
        record = created.json()
        assert record["id"].startswith("scl-")
        assert record["mode"] == "turntable"
        assert record["format"] == "gif"
        assert record["media_type"] == "image/gif"
        assert record["generator"] == "local-demo"
        assert record["label"] == "Local demo 2.5D"
        assert "not a real 3d mesh" in record["note"].lower()
        assert record["frames"] == 16
        assert record["width"] == 360
        assert record["height"] == 360
        assert record["download_url"] == f"/api/sculpt/models/{record['id']}/file"
        assert record["original_url"] == f"/api/sculpt/models/{record['id']}/original"

        gif = client.get(record["download_url"])
        assert gif.status_code == 200
        assert gif.headers["content-type"] == "image/gif"
        assert gif.content[:6] in {b"GIF87a", b"GIF89a"}
        original = client.get(record["original_url"])
        assert original.status_code == 200
        assert original.headers["content-type"] == "image/png"
        assert original.content == _png_bytes()

        listed = client.get("/api/sculpt/models")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()["models"]] == [record["id"]]
        assert client.get(f"/api/sculpt/models/{record['id']}").json()["id"] == record["id"]

        model_mode = client.post(
            "/api/sculpt/models",
            data={"mode": "model"},
            files={"image": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert model_mode.status_code == 422
        assert "local sculpt worker" in model_mode.json()["detail"]
        bad_mode = client.post(
            "/api/sculpt/models",
            data={"mode": "origami"},
            files={"image": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert bad_mode.status_code == 422
        bad_type = client.post(
            "/api/sculpt/models",
            files={"image": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 422
        empty = client.post(
            "/api/sculpt/models",
            files={"image": ("empty.png", b"", "image/png")},
        )
        assert empty.status_code == 400

        assert client.delete(f"/api/sculpt/models/{record['id']}").status_code == 204
        assert client.get(record["download_url"]).status_code == 404
        assert client.get(record["original_url"]).status_code == 404
        assert client.get(f"/api/sculpt/models/{record['id']}").status_code == 404


def test_sculpt_glb_mode_uses_local_worker(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(
        "avatar.services.sculpt.worker_status",
        lambda settings: {
            "worker_sculpt_available": True,
            "worker_model": "fake-triposr",
            "worker_configured": True,
            "worker_local": True,
            "worker_error": None,
        },
    )
    monkeypatch.setattr(
        "avatar.services.sculpt._call_worker_sculpt",
        lambda settings, image_bytes: b"glTFfake-glb-bytes",
    )
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/sculpt/models",
            data={"mode": "model"},
            files={"image": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201
        record = created.json()
        assert record["format"] == "glb"
        assert record["media_type"] == "model/gltf-binary"
        assert record["generator"] == "worker-model"
        assert record["model"] == "fake-triposr"
        assert record["label"] == "AI-generated 3D"
        assert record["download_url"] == f"/api/sculpt/models/{record['id']}/file"
        glb = client.get(record["download_url"])
        assert glb.status_code == 200
        assert glb.content == b"glTFfake-glb-bytes"
        assert client.get(record["original_url"]).status_code == 200
        assert client.delete(f"/api/sculpt/models/{record['id']}").status_code == 204
