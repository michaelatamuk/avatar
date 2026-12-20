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


def _png_bytes(size: tuple[int, int] = (40, 30), color: tuple[int, int, int] = (120, 90, 200)) -> bytes:
    image = Image.new("RGB", size, color)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def _cutout_png() -> bytes:
    image = Image.new("RGB", (40, 40), (220, 40, 40))
    for x in range(12, 28):
        for y in range(12, 28):
            image.putpixel((x, y), (30, 80, 220))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_enhance_catalog_generate_fetch_and_delete(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        presets = client.get("/api/enhance/presets")
        assert presets.status_code == 200
        body = presets.json()
        assert body["local_only"] is True
        assert [item["id"] for item in body["modes"]] == [
            "upscale2",
            "upscale4",
            "restore",
            "colorize",
        ]
        assert body["worker"]["worker_enhance_available"] is False

        created = client.post(
            "/api/enhance/images",
            data={"mode": "upscale2"},
            files={"image": ("photo.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201
        record = created.json()
        assert record["id"].startswith("enh-")
        assert record["mode"] == "upscale2"
        assert record["width"] == 80
        assert record["height"] == 60
        assert record["original_width"] == 40
        assert record["original_height"] == 30
        assert record["generator"] == "local-demo"
        assert record["label"] == "Local edit"
        assert record["image_url"] == f"/api/enhance/images/{record['id']}"

        result = client.get(record["image_url"])
        assert result.status_code == 200
        assert result.headers["content-type"] == "image/png"
        with Image.open(io.BytesIO(result.content)) as enhanced:
            assert enhanced.size == (80, 60)
        original = client.get(record["original_url"])
        assert original.status_code == 200
        with Image.open(io.BytesIO(original.content)) as source:
            assert source.size == (40, 30)
        assert client.get("/api/enhance/images").json()["images"][0]["id"] == record["id"]

        restored = client.post(
            "/api/enhance/images",
            data={"mode": "restore"},
            files={"image": ("photo.png", _png_bytes(), "image/png")},
        )
        assert restored.status_code == 201
        assert restored.json()["width"] == 40

        assert (
            client.post(
                "/api/enhance/images",
                data={"mode": "oil"},
                files={"image": ("photo.png", _png_bytes(), "image/png")},
            ).status_code
            == 422
        )
        colorize_offline = client.post(
            "/api/enhance/images",
            data={"mode": "colorize"},
            files={"image": ("photo.png", _png_bytes(), "image/png")},
        )
        assert colorize_offline.status_code == 422
        assert "local enhance worker" in colorize_offline.json()["detail"]
        assert (
            client.post(
                "/api/enhance/images",
                data={"mode": "upscale2"},
                files={"image": ("notes.txt", b"hello", "text/plain")},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/enhance/images",
                data={"mode": "upscale2"},
                files={"image": ("bad.png", b"not-an-image", "image/png")},
            ).status_code
            == 422
        )

        assert client.delete(f"/api/enhance/images/{record['id']}").status_code == 204
        assert client.get(record["image_url"]).status_code == 404
        assert client.delete(f"/api/enhance/images/{record['id']}").status_code == 404


def test_cutout_removes_uniform_background_locally(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/cutout/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert [item["id"] for item in body["modes"]] == ["remove"]
        assert body["worker"]["worker_cutout_available"] is False

        created = client.post(
            "/api/cutout/images",
            files={"image": ("photo.png", _cutout_png(), "image/png")},
        )
        assert created.status_code == 201
        record = created.json()
        assert record["id"].startswith("cut-")
        assert record["generator"] == "local-demo"
        assert record["label"] == "Local edit"
        assert record["width"] == 40
        assert record["height"] == 40

        result = client.get(record["image_url"])
        assert result.status_code == 200
        assert result.headers["content-type"] == "image/png"
        with Image.open(io.BytesIO(result.content)) as cut:
            assert cut.mode == "RGBA"
            assert cut.getpixel((0, 0))[3] == 0
            center = cut.getpixel((20, 20))
            assert center[3] == 255
            assert center[2] > 180
        original = client.get(record["original_url"])
        assert original.status_code == 200
        assert client.get("/api/cutout/images").json()["images"][0]["id"] == record["id"]

        assert (
            client.post(
                "/api/cutout/images",
                files={"image": ("notes.txt", b"hello", "text/plain")},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/cutout/images",
                files={"image": ("bad.png", b"not-an-image", "image/png")},
            ).status_code
            == 422
        )

        assert client.delete(f"/api/cutout/images/{record['id']}").status_code == 204
        assert client.get(record["image_url"]).status_code == 404
        assert client.delete(f"/api/cutout/images/{record['id']}").status_code == 404


def test_enhance_and_cutout_ignore_non_local_worker(tmp_path: Path, monkeypatch) -> None:
    def no_network(*args: object, **kwargs: object) -> None:
        raise AssertionError("Tools must not contact a non-local worker")

    monkeypatch.setattr("avatar.services.local_worker.httpx.Client", no_network)
    monkeypatch.setattr("avatar.services.enhance.httpx.Client", no_network)
    monkeypatch.setattr("avatar.services.cutout.httpx.Client", no_network)
    settings = _settings(tmp_path, worker_url="https://example.com")
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/enhance/presets").json()["worker"]["worker_local"] is False
        assert client.get("/api/cutout/info").json()["worker"]["worker_local"] is False
        created = client.post(
            "/api/enhance/images",
            data={"mode": "upscale2"},
            files={"image": ("photo.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201
        assert created.json()["generator"] == "local-demo"
