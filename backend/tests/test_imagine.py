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


def _png_bytes(color: tuple[int, int, int] = (200, 40, 80)) -> bytes:
    image = Image.new("RGB", (64, 64), color)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_imagine_styles_describe_local_only_catalog(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.get("/api/imagine/styles")
        assert response.status_code == 200
        body = response.json()
        assert body["local_only"] is True
        assert body["label"] == "AI-generated"
        assert [style["id"] for style in body["styles"]] == [
            "portrait",
            "poster",
            "neon",
            "watercolor",
            "cinematic",
        ]
        assert {item["id"] for item in body["aspects"]} == {"1:1", "4:5", "16:9", "9:16"}
        assert body["worker"]["worker_configured"] is False
        assert body["worker"]["worker_image_available"] is False
        assert "local" in body["note"].lower()


def test_imagine_generates_lists_serves_and_deletes_image(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/imagine/images",
            data={
                "prompt": "A friendly robot in a flower garden",
                "style": "neon",
                "aspect": "16:9",
            },
        )
        assert created.status_code == 201
        image = created.json()
        assert image["id"].startswith("img-")
        assert image["label"] == "AI-generated"
        assert image["generator"] == "local-demo"
        assert image["style"] == "neon"
        assert image["width"] == 1024
        assert image["height"] == 576
        assert image["reference_used"] is False
        assert image["image_url"] == f"/api/imagine/images/{image['id']}"

        listed = client.get("/api/imagine/images")
        assert listed.status_code == 200
        assert listed.json()["images"][0]["id"] == image["id"]

        content = client.get(image["image_url"])
        assert content.status_code == 200
        assert content.headers["content-type"] == "image/png"
        assert content.content.startswith(b"\x89PNG")
        assert b"AI-generated" in content.content

        stored = tmp_path / "home" / "imagine" / "images" / f"{image['id']}.png"
        assert stored.is_file()

        deleted = client.delete(f"/api/imagine/images/{image['id']}")
        assert deleted.status_code == 204
        assert client.get(image["image_url"]).status_code == 404
        assert client.get("/api/imagine/images").json()["images"] == []
        assert client.delete(f"/api/imagine/images/{image['id']}").status_code == 404


def test_imagine_uses_uploaded_or_persona_photo_as_reference(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        uploaded = client.post(
            "/api/imagine/images",
            data={"prompt": "Paint this portrait as a movie poster", "style": "poster"},
            files={"reference": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert uploaded.status_code == 201
        assert uploaded.json()["reference_used"] is True

        persona = client.post("/api/personas", json={"name": "Nova", "mode": "companion"})
        assert persona.status_code == 201
        persona_id = persona.json()["id"]
        photo = client.post(
            f"/api/personas/{persona_id}/photo",
            files={"photo": ("nova.png", _png_bytes((30, 120, 220)), "image/png")},
        )
        assert photo.status_code == 200

        with_persona = client.post(
            "/api/imagine/images",
            data={
                "prompt": "Nova on a neon city rooftop",
                "style": "cinematic",
                "persona_id": persona_id,
            },
        )
        assert with_persona.status_code == 201
        body = with_persona.json()
        assert body["reference_used"] is True
        assert body["persona_id"] == persona_id


def test_imagine_validates_inputs(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        assert client.post("/api/imagine/images", data={"prompt": "   "}).status_code == 422
        assert client.post("/api/imagine/images", data={}).status_code == 422
        assert (
            client.post("/api/imagine/images", data={"prompt": "ok", "style": "oil"}).status_code
            == 422
        )
        assert (
            client.post("/api/imagine/images", data={"prompt": "ok", "aspect": "3:1"}).status_code
            == 422
        )
        bad_type = client.post(
            "/api/imagine/images",
            data={"prompt": "ok"},
            files={"reference": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 422
        bad_bytes = client.post(
            "/api/imagine/images",
            data={"prompt": "ok"},
            files={"reference": ("broken.png", b"not-an-image", "image/png")},
        )
        assert bad_bytes.status_code == 422


def test_imagine_ignores_non_local_worker_url(tmp_path: Path, monkeypatch) -> None:
    def no_network(*args: object, **kwargs: object) -> None:
        raise AssertionError("Imagine must not contact a non-local worker")

    monkeypatch.setattr("avatar.services.imagine.httpx.Client", no_network)
    settings = _settings(tmp_path, worker_url="https://example.com")
    with TestClient(create_app(settings)) as client:
        styles = client.get("/api/imagine/styles")
        assert styles.status_code == 200
        body = styles.json()
        assert body["local_only"] is True
        assert body["worker"]["worker_configured"] is True
        assert body["worker"]["worker_local"] is False
        assert body["worker"]["worker_image_available"] is False
        assert body["worker"]["worker_error"]

        created = client.post(
            "/api/imagine/images",
            data={"prompt": "A glowing lantern in a quiet forest", "style": "watercolor"},
        )
        assert created.status_code == 201
        assert created.json()["generator"] == "local-demo"
