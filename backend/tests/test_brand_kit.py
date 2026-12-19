from __future__ import annotations

import io
import subprocess
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.brand_kit import (
    apply_brand_overlay,
    brand_filters,
    find_brand_font,
    find_ffmpeg,
    load_brand_kit,
    save_brand_kit,
    validate_brand_kit,
)
from avatar.services.provenance import extract_manifest_from_mp4

FAKE_VIDEO = b"\x00\x00\x00\x18ftypmp42preview"


class BrandVideoVoice:
    def __init__(self) -> None:
        self.calls: list[str] = []

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.calls.append(text)
        return b"RIFFwav"

    def lipsync(self, *args: object, **kwargs: object) -> bytes:
        return FAKE_VIDEO


def _settings(tmp_path: Path, **extra: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(extra)
    return Settings(**values)  # type: ignore[arg-type]


def _client(tmp_path: Path) -> tuple[TestClient, Settings]:
    settings = _settings(tmp_path)
    app = create_app(settings, voice=BrandVideoVoice())  # type: ignore[arg-type]
    return TestClient(app), settings


def _persona_with_photo(client: TestClient, color: tuple[int, int, int] = (20, 120, 200)) -> str:
    persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
    out = io.BytesIO()
    Image.new("RGB", (320, 480), color).save(out, format="PNG")
    uploaded = client.post(
        f"/api/personas/{persona['id']}/photo",
        files={"photo": ("face.png", out.getvalue(), "image/png")},
    )
    assert uploaded.status_code == 200
    return str(persona["id"])


def test_brand_kit_validation_save_load_and_filters(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    default = load_brand_kit(settings)
    assert default == {
        "enabled": False,
        "brand_name": "",
        "tagline": "",
        "accent_color": "#8FE3C8",
    }
    with pytest.raises(ValueError, match="Accent color"):
        validate_brand_kit({"accent_color": "red"})
    with pytest.raises(ValueError, match="Accent color"):
        validate_brand_kit({"accent_color": "#12345"})

    saved = save_brand_kit(
        settings,
        {
            "enabled": True,
            "brand_name": "  Acme   Studio ",
            "tagline": " Stories that ship ",
            "accent_color": "#ff5533",
        },
    )
    assert saved["brand_name"] == "Acme Studio"
    assert saved["tagline"] == "Stories that ship"
    assert saved["accent_color"] == "#FF5533"
    assert load_brand_kit(settings) == saved
    assert (settings.home / "brand_kit.json").is_file()

    # Corrupt files fall back to defaults instead of crashing renders.
    (settings.home / "brand_kit.json").write_text("{not json", encoding="utf-8")
    assert load_brand_kit(settings)["enabled"] is False

    disabled_filters = brand_filters(
        {"enabled": False, "brand_name": "Acme", "tagline": "", "accent_color": "#FF5533"},
        "/tmp/font.ttf",
    )
    assert disabled_filters == []
    assert brand_filters({"enabled": True, "brand_name": ""}, "/tmp/font.ttf") == []

    filters = brand_filters(
        {
            "enabled": True,
            "brand_name": "Acme: Studio",
            "tagline": "It's live",
            "accent_color": "#FF5533",
        },
        "C:/fonts/DejaVuSans-Bold.ttf",
    )
    assert len(filters) == 3
    assert filters[0] == "drawbox=x=18:y=18:w=5:h=32:color=0xFF5533@0.95:t=fill"
    assert "Acme\\: Studio" in filters[1]
    assert "It\\'s live" in filters[2]
    assert "fontfile='C\\:/fonts/DejaVuSans-Bold.ttf'" in filters[1]
    only_name = brand_filters(
        {"enabled": True, "brand_name": "Acme", "tagline": "", "accent_color": "#FF5533"},
        "/tmp/font.ttf",
    )
    assert len(only_name) == 2


def test_brand_kit_api_saves_normalized_settings_and_audits(client: TestClient) -> None:
    with client:
        initial = client.get("/api/presenter/brand")
        assert initial.status_code == 200
        assert initial.json()["enabled"] is False
        assert "overlay_available" in initial.json()

        bad = client.put("/api/presenter/brand", json={"accent_color": "blue"})
        assert bad.status_code == 422
        assert "accent" in bad.json()["detail"].lower()

        updated = client.put(
            "/api/presenter/brand",
            json={
                "enabled": True,
                "brand_name": "Acme Studio",
                "tagline": "Stories that ship",
                "accent_color": "#ff5533",
            },
        )
        assert updated.status_code == 200
        body = updated.json()
        assert body["enabled"] is True
        assert body["brand_name"] == "Acme Studio"
        assert body["tagline"] == "Stories that ship"
        assert body["accent_color"] == "#FF5533"
        assert isinstance(body["overlay_available"], bool)
        assert client.get("/api/presenter/brand").json()["brand_name"] == "Acme Studio"

        audit = client.get("/api/audit").json()
        events = [entry for entry in audit if entry["event"] == "presenter_brand_updated"]
        assert events and events[0]["enabled"] is True
        assert events[0]["accent_color"] == "#FF5533"
        assert "brand_name" not in events[0]


def test_brand_kit_draws_on_poster_thumbnail_and_preview_header(tmp_path: Path) -> None:
    client, settings = _client(tmp_path)
    try:
        with client:
            persona_id = _persona_with_photo(client, color=(20, 120, 200))
            created = client.post(
                "/api/presenter/jobs",
                json={"persona_id": persona_id, "script": "Hello brand kit.", "language": "en"},
            )
            assert created.status_code == 201
            job_id = created.json()["id"]
            deadline = time.time() + 8
            job = created.json()
            while job["status"] in {"queued", "rendering"} and time.time() < deadline:
                time.sleep(0.05)
                job = client.get(f"/api/presenter/jobs/{job_id}").json()
            assert job["status"] == "ready"
            plain_png = client.get(f"/api/presenter/jobs/{job_id}/thumbnail?format=png")
            assert plain_png.status_code == 200
            with Image.open(io.BytesIO(plain_png.content)) as image:
                plain_pixel = image.getpixel((18, 30))
                plain_name_pixel = image.getpixel((36, 24))

            saved = client.put(
                "/api/presenter/brand",
                json={
                    "enabled": True,
                    "brand_name": "Acme Studio",
                    "tagline": "Stories that ship",
                    "accent_color": "#ff5533",
                },
            )
            assert saved.status_code == 200
            branded_png = client.get(
                f"/api/presenter/jobs/{job_id}/thumbnail?format=png&refresh=true"
            )
            assert branded_png.status_code == 200
            assert branded_png.content != plain_png.content
            with Image.open(io.BytesIO(branded_png.content)) as image:
                assert image.size == (320, 480)
                accent_pixel = image.getpixel((18, 30))
                brand_name_pixel = image.getpixel((36, 24))
            # The accent bar at the top-left changes the poster colour; the badge differs too.
            assert abs(accent_pixel[0] - 255) <= 30
            assert abs(accent_pixel[1] - 85) <= 30
            assert abs(accent_pixel[2] - 51) <= 30
            assert accent_pixel != plain_pixel
            assert brand_name_pixel != plain_name_pixel

            preview = client.post(
                "/api/presenter/preview",
                json={"persona_id": persona_id, "script": "Hello brand preview."},
            )
            assert preview.status_code == 200
            assert preview.headers["x-avatar-brand-applied"] in {"0", "1"}
            assert preview.content.startswith(FAKE_VIDEO)
            # Fake test video cannot be overlaid, so the brand is skipped gracefully.
            assert preview.headers["x-avatar-brand-applied"] == "0"

            # Queue pipeline still succeeds with the brand kit enabled.
            second = client.post(
                "/api/presenter/jobs",
                json={"persona_id": persona_id, "script": "Branded queue clip.", "language": "en"},
            ).json()
            deadline = time.time() + 8
            current = second
            while current["status"] in {"queued", "rendering"} and time.time() < deadline:
                time.sleep(0.05)
                current = client.get(f"/api/presenter/jobs/{second['id']}").json()
            assert current["status"] == "ready"
            video = client.get(f"/api/presenter/jobs/{second['id']}/video")
            manifest = extract_manifest_from_mp4(video.content)
            assert manifest is not None
            assert manifest[0]["content"]["type"] == "presenter_render"
    finally:
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]
        client.close()


def test_apply_brand_overlay_with_ffmpeg_when_available(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    ffmpeg = find_ffmpeg(settings)
    font = find_brand_font(settings)
    if ffmpeg is None or font is None:
        pytest.skip("ffmpeg or a TrueType font is not available locally")
    source = tmp_path / "source.mp4"
    built = subprocess.run(
        [
            ffmpeg,
            "-y",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=320x240:d=1:r=10",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=r=16000:cl=mono",
            "-shortest",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(source),
        ],
        capture_output=True,
        timeout=60,
        check=False,
    )
    if built.returncode != 0 or not source.is_file():
        pytest.skip("ffmpeg cannot build a synthetic test clip here")
    original = source.read_bytes()
    kit = {
        "enabled": True,
        "brand_name": "Acme Studio",
        "tagline": "Stories that ship",
        "accent_color": "#FF5533",
    }
    branded, applied = apply_brand_overlay(settings, original, kit)
    assert applied is True
    assert branded != original
    assert branded[4:8] == b"ftyp"
    disabled, not_applied = apply_brand_overlay(settings, original, {**kit, "enabled": False})
    assert not_applied is False and disabled == original
