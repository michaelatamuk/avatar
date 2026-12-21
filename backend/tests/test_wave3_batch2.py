from __future__ import annotations

import io
import math
import wave
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from avatar.api import get_voice
from avatar.app import create_app
from avatar.config import Settings
from avatar.services import erase as erase_service
from avatar.services import sketch as sketch_service


def _settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def _png_bytes(
    color: tuple[int, int, int] = (230, 200, 170),
    size: tuple[int, int] = (64, 48),
) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


def _sketch_png() -> bytes:
    image = Image.new("RGB", (120, 90), (255, 255, 255))
    draw = ImageDraw.Draw(image)
    draw.rectangle((20, 15, 100, 75), outline=(0, 0, 0), width=4)
    draw.line((30, 60, 60, 30, 90, 60), fill=(0, 0, 0), width=4)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def _wav_bytes(seconds: float = 0.4, frequency: float = 330.0, amplitude: float = 0.15) -> bytes:
    rate = 16000
    frames = int(rate * seconds)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        samples = [int(max(-1.0, min(1.0, amplitude * math.sin(2 * math.pi * frequency * index / rate))) * 32767) for index in range(frames)]
        handle.writeframes(b"".join(sample.to_bytes(2, "little", signed=True) for sample in samples))
    return buffer.getvalue()


class FakeVoice:
    configured = True

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, str, str]] = []
        self.audio = _wav_bytes()

    def synthesize(self, text: str, language: str = "en", voice_id: str = "default", instruct: str = "") -> bytes:
        self.calls.append((text, language, voice_id, instruct))
        return self.audio


# ---------------------------------------------------------------- Wave 3 registry batch 2


def test_wave3_registry_includes_batch2_capabilities(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        response = client.get("/api/wave3/info")
        assert response.status_code == 200, response.text
        body = response.json()
    capabilities = {item["id"]: item for item in body["capabilities"]}
    assert {
        "diagram",
        "vector",
        "mix_master",
        "sketch",
        "erase",
        "relight",
        "voice_design",
        "sense",
        "express",
        "gaze",
        "duplex",
        "interpreter",
        "avatar3d",
    } == set(capabilities)
    assert capabilities["sketch"]["worker_required"] is True
    assert capabilities["sketch"]["available"] is False
    assert "sketch" in capabilities["sketch"]["note"].lower()
    assert capabilities["erase"]["worker_required"] is True
    assert capabilities["erase"]["available"] is False
    assert "inpaint/removal worker" in capabilities["erase"]["note"].lower()
    assert capabilities["relight"]["worker_required"] is False
    assert capabilities["relight"]["available"] is True
    assert capabilities["voice_design"]["available"] is True
    assert capabilities["sense"]["available"] is True
    for item in capabilities.values():
        assert item["local_only"] is True


# ---------------------------------------------------------------- Sketch


def test_sketch_info_preview_and_honest_render_gate(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/sketch/info")
        assert info.status_code == 200, info.text
        info_body = info.json()
        assert info_body["available"] is False
        assert info_body["worker_required"] is True
        assert info_body["needs_local_sketch_worker"] is True
        assert info_body["local_only"] is True
        assert "sketch preview only" in info_body["note"].lower()
        assert "needs local sketch/controlnet worker" in info_body["note"].lower()

        preview = client.post(
            "/api/sketch/preview",
            files={"image": ("drawing.png", _sketch_png(), "image/png")},
        )
        assert preview.status_code == 200, preview.text
        preview_body = preview.json()
        assert preview_body["id"].startswith("skp-")
        assert preview_body["format"] == "png"
        assert preview_body["label"] == "Sketch preview only"
        assert preview_body["note"] == "Sketch preview only; generated image needs local sketch/ControlNet worker"
        assert preview_body["width"] == 120 and preview_body["height"] == 90
        assert preview_body["preview_url"] == f"/api/sketch/previews/{preview_body['id']}"
        assert preview_body["download_url"] == f"/api/sketch/previews/{preview_body['id']}/download"
        stored = settings.home / "sketch" / "previews" / f"{preview_body['id']}.png"
        assert stored.is_file()

        served = client.get(preview_body["preview_url"])
        assert served.status_code == 200
        assert served.headers["content-type"].startswith("image/png")
        with Image.open(io.BytesIO(served.content)) as image:
            assert image.size == (120, 90)
            histogram = image.convert("L").histogram()
            assert histogram[0] > 0 and histogram[255] > 0
        downloaded = client.get(preview_body["download_url"])
        assert downloaded.status_code == 200
        assert "attachment" in downloaded.headers["content-disposition"].lower()
        assert client.get("/api/sketch/previews/skp-missing").status_code == 404

        render = client.post(
            "/api/sketch/render",
            data={"prompt": "a lantern cabin"},
            files={"sketch": ("drawing.png", _sketch_png(), "image/png")},
        )
        assert render.status_code == 422
        detail = render.json()["detail"].lower()
        assert "needs local sketch/controlnet worker" in detail
        assert "no fake generated image" in detail

        empty_prompt = client.post(
            "/api/sketch/render",
            data={"prompt": "  "},
            files={"sketch": ("drawing.png", _sketch_png(), "image/png")},
        )
        assert empty_prompt.status_code == 422
        assert "prompt cannot be empty" in empty_prompt.json()["detail"].lower()

        bad_image = client.post(
            "/api/sketch/preview",
            files={"image": ("notes.txt", b"not an image", "text/plain")},
        )
        assert bad_image.status_code == 422
        assert "readable image" in bad_image.json()["detail"].lower()
        empty = client.post(
            "/api/sketch/preview",
            files={"image": ("empty.png", b"", "image/png")},
        )
        assert empty.status_code == 422


def test_sketch_render_stays_honest_even_if_worker_capability_is_advertised(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    monkeypatch.setattr(
        sketch_service,
        "worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_sketch_available": True,
            "worker_model": "fake-sketch",
            "worker_error": None,
        },
    )
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/sketch/info").json()
        assert info["available"] is True
        render = client.post(
            "/api/sketch/render",
            data={"prompt": "mountain lake"},
            files={"sketch": ("drawing.png", _sketch_png(), "image/png")},
        )
        assert render.status_code == 422
        detail = render.json()["detail"].lower()
        assert "needs local sketch/controlnet worker" in detail
        assert "no fake generated image" in detail
        assert not (settings.home / "sketch" / "renders").exists()


# ---------------------------------------------------------------- Erase


def test_erase_info_and_honest_422_without_worker(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/erase/info")
        assert info.status_code == 200, info.text
        body = info.json()
        assert body["available"] is False
        assert body["worker_required"] is True
        assert body["needs_local_erase_worker"] is True
        assert "needs local inpaint/removal worker (lama/propainter)" in body["note"].lower()
        assert body["local_only"] is True

        image = client.post(
            "/api/erase/images",
            files={"image": ("photo.png", _png_bytes(), "image/png")},
            data={"prompt": "remove the sign"},
        )
        assert image.status_code == 422
        detail = image.json()["detail"].lower()
        assert "needs local inpaint/removal worker (lama/propainter)" in detail
        assert "no fake erased image" in detail

        with_mask = client.post(
            "/api/erase/images",
            files={
                "image": ("photo.png", _png_bytes(), "image/png"),
                "mask": ("mask.png", _png_bytes((255, 255, 255)), "image/png"),
            },
        )
        assert with_mask.status_code == 422
        assert "no fake erased image" in with_mask.json()["detail"].lower()

        video = client.post(
            "/api/erase/videos",
            files={"video": ("clip.mp4", b"fake-mp4-video-bytes", "video/mp4")},
        )
        assert video.status_code == 422
        video_detail = video.json()["detail"].lower()
        assert "needs local inpaint/removal worker (lama/propainter)" in video_detail
        assert "no fake erased video" in video_detail
        assert not (settings.home / "erase").exists()

        bad_image = client.post(
            "/api/erase/images",
            files={"image": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_image.status_code == 422
        assert "readable image" in bad_image.json()["detail"].lower()
        empty_image = client.post(
            "/api/erase/images",
            files={"image": ("empty.png", b"", "image/png")},
        )
        assert empty_image.status_code == 422
        bad_mask = client.post(
            "/api/erase/images",
            files={
                "image": ("photo.png", _png_bytes(), "image/png"),
                "mask": ("mask.png", b"bad", "image/png"),
            },
        )
        assert bad_mask.status_code == 422
        assert "mask" in bad_mask.json()["detail"].lower()
        bad_video = client.post(
            "/api/erase/videos",
            files={"video": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_video.status_code == 422
        assert "mp4" in bad_video.json()["detail"].lower()
        empty_video = client.post(
            "/api/erase/videos",
            files={"video": ("clip.mp4", b"", "video/mp4")},
        )
        assert empty_video.status_code == 422
        assert "upload a video" in empty_video.json()["detail"].lower()

        monkeypatch.setattr(
            erase_service,
            "worker_status",
            lambda _settings: {
                "worker_configured": True,
                "worker_local": True,
                "worker_erase_available": True,
                "worker_model": "fake-erase",
                "worker_error": None,
            },
        )
        still_honest = client.post(
            "/api/erase/images",
            files={
                "image": ("photo.png", _png_bytes(), "image/png"),
                "mask": ("mask.png", _png_bytes((255, 255, 255)), "image/png"),
            },
        )
        assert still_honest.status_code == 422
        assert "no fake erased image" in still_honest.json()["detail"].lower()
        mask_required = client.post(
            "/api/erase/images",
            files={"image": ("photo.png", _png_bytes(), "image/png")},
        )
        assert mask_required.status_code == 422
        assert "mask image is required" in mask_required.json()["detail"].lower()
        assert not (settings.home / "erase").exists()


# ---------------------------------------------------------------- Relight


def test_relight_presets_and_local_pillow_grade(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        presets_response = client.get("/api/relight/presets")
        assert presets_response.status_code == 200, presets_response.text
        presets_body = presets_response.json()
        assert [preset["id"] for preset in presets_body["presets"]] == [
            "warm",
            "cool",
            "golden",
            "soft-studio",
            "noir",
        ]
        assert presets_body["label"] == "Local relight (basic grade)"
        assert presets_body["local_only"] is True
        assert presets_body["worker_required"] is False
        assert presets_body["available"] is True
        assert "pillow colour grade" in presets_body["note"].lower()
        assert "ic-light/switchlight" in presets_body["note"].lower()

        response = client.post(
            "/api/relight/images",
            data={"preset": "warm"},
            files={"image": ("portrait.png", _png_bytes((120, 150, 200)), "image/png")},
        )
        assert response.status_code == 201, response.text
        record = response.json()
        assert record["id"].startswith("rlt-")
        assert record["preset"] == "warm"
        assert record["preset_title"] == "Warm"
        assert record["label"] == "Local relight (basic grade)"
        assert record["note"] == "Pillow colour grade; real relighting needs local IC-Light/SwitchLight worker"
        assert record["format"] == "png"
        assert record["width"] == 64 and record["height"] == 48
        assert record["image_url"] == f"/api/relight/images/{record['id']}"
        assert record["download_url"] == f"/api/relight/images/{record['id']}/download"
        stored = settings.home / "relight" / "images" / f"{record['id']}.png"
        assert stored.is_file()

        served = client.get(record["image_url"])
        assert served.status_code == 200
        assert served.headers["content-type"].startswith("image/png")
        with Image.open(io.BytesIO(served.content)) as graded:
            assert graded.size == (64, 48)
            pixel = graded.convert("RGB").getpixel((10, 10))
            assert pixel != (120, 150, 200)
        downloaded = client.get(record["download_url"])
        assert downloaded.status_code == 200
        assert "attachment" in downloaded.headers["content-disposition"].lower()

        listing = client.get("/api/relight/images").json()["images"]
        assert listing[0]["id"] == record["id"]

        noir_response = client.post(
            "/api/relight/images",
            data={"preset": "noir"},
            files={"image": ("portrait.png", _png_bytes((120, 150, 200)), "image/png")},
        )
        assert noir_response.status_code == 201, noir_response.text
        noir = noir_response.json()
        with Image.open(io.BytesIO(client.get(noir["image_url"]).content)) as image:
            red, green, blue = image.convert("RGB").getpixel((10, 10))
            assert red == green == blue

        bad_preset = client.post(
            "/api/relight/images",
            data={"preset": "vaporwave"},
            files={"image": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert bad_preset.status_code == 422
        assert "preset must be one of" in bad_preset.json()["detail"]
        bad_image = client.post(
            "/api/relight/images",
            data={"preset": "warm"},
            files={"image": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_image.status_code == 422
        assert "readable image" in bad_image.json()["detail"].lower()
        empty = client.post(
            "/api/relight/images",
            data={"preset": "warm"},
            files={"image": ("empty.png", b"", "image/png")},
        )
        assert empty.status_code == 422
        assert client.get("/api/relight/images/rlt-missing").status_code == 404


# ---------------------------------------------------------------- Voice Design / Direct


def test_voice_design_info_voices_validation_and_render(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    fake_voice = FakeVoice()
    app = create_app(settings)
    app.dependency_overrides[get_voice] = lambda: fake_voice
    with TestClient(app) as client:
        info = client.get("/api/voice-design/info")
        assert info.status_code == 200, info.text
        info_body = info.json()
        preset_ids = [preset["id"] for preset in info_body["presets"]]
        assert {"calm-narrator", "warm-storyteller", "bright-host", "deep-documentary"} <= set(preset_ids)
        assert [direction["id"] for direction in info_body["directions"]] == [
            "calm",
            "warm",
            "excited",
            "whisper",
            "dramatic",
        ]
        assert info_body["model_weights_required"] is False
        assert info_body["direction_applied"] is True
        assert "no model weights" in info_body["note"].lower()
        assert "style instruction" in info_body["note"].lower()
        assert "style instruction" in info_body["direction_note"].lower()
        assert info_body["local_only"] is True

        listed = client.get("/api/voice-design/voices")
        assert listed.status_code == 200
        assert listed.json()["voices"] == []

        created = client.post(
            "/api/voice-design/voices",
            json={
                "name": "Bedtime narrator",
                "preset": "warm-storyteller",
                "direction": "whisper",
                "description": "Soft evening reading",
            },
        )
        assert created.status_code == 201, created.text
        design = created.json()
        assert design["id"].startswith("vd-")
        assert design["name"] == "Bedtime narrator"
        assert design["preset"] == "warm-storyteller"
        assert design["direction"] == "whisper"
        assert design["description"] == "Soft evening reading"
        assert design["label"] == "Saved local voice design"
        assert (settings.home / "voice-design" / "voices.json").is_file()
        listed_after = client.get("/api/voice-design/voices").json()["voices"]
        assert [item["id"] for item in listed_after] == [design["id"]]

        for bad in (
            {"name": "  ", "preset": "warm-storyteller", "direction": "calm"},
            {"name": "Bad preset", "preset": "robot", "direction": "calm"},
            {"name": "Bad direction", "preset": "warm-storyteller", "direction": "shout"},
        ):
            response = client.post("/api/voice-design/voices", json=bad)
            assert response.status_code == 422, response.text

        # Render with a preset maps to the preset voice_id and passes direction as TTS instruct.
        rendered = client.post(
            "/api/voice-design/render",
            json={"text": "  Hello from the studio.  ", "preset": "bright-host", "direction": "excited"},
        )
        assert rendered.status_code == 200, rendered.text
        record = rendered.json()
        assert record["id"].startswith("vdr-")
        assert record["text"] == "Hello from the studio."
        assert record["preset"] == "bright-host"
        assert record["voice_id"] == "aiden"
        assert record["direction"] == "excited"
        assert record["direction_applied"] is True
        assert record["style_instruction"] == "Speak with bright excited energy and a quicker lively pace."
        assert record["audio_url"] == f"/api/voice-design/renders/{record['id']}"
        assert record["download_url"] == f"/api/voice-design/renders/{record['id']}/download"
        assert "style instruction" in record["note"].lower()
        assert "no cloud" in record["note"].lower()
        assert fake_voice.calls[0] == (
            "Hello from the studio.",
            "en",
            "aiden",
            "Speak with bright excited energy and a quicker lively pace.",
        )
        wav_path = settings.home / "voice-design" / "audio" / f"{record['id']}.wav"
        assert wav_path.is_file()
        audio = client.get(record["audio_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"].startswith("audio/wav")
        assert audio.content[:4] == b"RIFF"
        download = client.get(record["download_url"])
        assert download.status_code == 200
        assert "attachment" in download.headers["content-disposition"].lower()
        assert client.get("/api/voice-design/renders/vdr-missing").status_code == 404

        # Render with a saved voice design uses the design's preset/direction metadata.
        by_design = client.post(
            "/api/voice-design/render",
            json={"text": "Once upon a time.", "voice_design_id": design["id"]},
        )
        assert by_design.status_code == 200, by_design.text
        design_render = by_design.json()
        assert design_render["voice_design_id"] == design["id"]
        assert design_render["voice_design_name"] == "Bedtime narrator"
        assert design_render["preset"] == "warm-storyteller"
        assert design_render["voice_id"] == "vivian"
        assert design_render["direction"] == "whisper"
        assert design_render["direction_applied"] is True
        assert design_render["style_instruction"] == "Speak in a quiet hushed whisper, intimate and gentle."
        assert fake_voice.calls[1] == (
            "Once upon a time.",
            "en",
            "vivian",
            "Speak in a quiet hushed whisper, intimate and gentle.",
        )

        unknown_design = client.post(
            "/api/voice-design/render",
            json={"text": "Hello", "voice_design_id": "vd-missing"},
        )
        assert unknown_design.status_code == 404
        no_preset = client.post("/api/voice-design/render", json={"text": "Hello"})
        assert no_preset.status_code == 422
        empty_text = client.post(
            "/api/voice-design/render",
            json={"text": "   ", "preset": "bright-host", "direction": "calm"},
        )
        assert empty_text.status_code == 422
        bad_direction = client.post(
            "/api/voice-design/render",
            json={"text": "Hello", "preset": "bright-host", "direction": "shout"},
        )
        assert bad_direction.status_code == 422
        bad_preset = client.post(
            "/api/voice-design/render",
            json={"text": "Hello", "preset": "robot"},
        )
        assert bad_preset.status_code == 422


def test_voice_design_render_returns_503_without_voice_worker(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        response = client.post(
            "/api/voice-design/render",
            json={"text": "Hello", "preset": "calm-narrator", "direction": "calm"},
        )
        assert response.status_code == 503
        assert "Voice worker is not configured" in response.json()["detail"]
        assert not (settings.home / "voice-design" / "audio").exists()


# ---------------------------------------------------------------- Sense


def test_sense_analyze_deterministic_transcript_heuristics(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/sense/info")
        assert info.status_code == 200
        assert info.json()["label"] == "Basic transcript heuristics"
        assert "no audio/face model" in info.json()["note"].lower()

        payload = {
            "text": "Um, I think this is a good and clear plan. You know, it is great and I love it!",
            "duration_s": 12,
        }
        first = client.post("/api/sense/analyze", json=payload)
        assert first.status_code == 200, first.text
        body = first.json()
        assert body["label"] == "Basic transcript heuristics"
        assert "basic transcript heuristics" in body["method"].lower()
        assert "no audio/face model" in body["note"].lower()
        assert "emotion/prosody worker" in body["note"].lower()
        assert body["local_only"] is True
        assert body["worker_required"] is False
        assert body["audio_model_used"] is False
        assert body["word_count"] > 10
        assert body["filler_count"] >= 2
        assert body["filler_ratio"] > 0
        filler_words = {item["word"] for item in body["fillers"]}
        assert "um" in filler_words
        assert "you know" in filler_words
        assert body["tone"] == "positive"
        assert body["tone_label"] == "positive"
        assert body["tone_detail"]["positive"] > 0
        assert body["tone_detail"]["negative"] == 0
        assert {"good", "clear", "great"}.issubset(set(body["positive_words"]))
        assert body["engagement_score"] == int(body["engagement_score"])
        assert 0 <= body["engagement_score"] <= 100
        assert body["words_per_minute"] == round(body["word_count"] / 12 * 60, 1)
        assert body["pace_wpm"] == body["words_per_minute"]
        assert body["pace_label"] in {"slow", "steady", "fast"}

        second = client.post("/api/sense/analyze", json=payload)
        assert second.status_code == 200
        assert second.json() == body

        negative = client.post(
            "/api/sense/analyze",
            json={"text": "This was a terrible and confusing failure. I hate the boring problem."},
        )
        assert negative.status_code == 200
        negative_body = negative.json()
        assert negative_body["tone"] == "negative"
        assert negative_body["words_per_minute"] is None
        assert negative_body["pace_label"] is None

        neutral = client.post(
            "/api/sense/analyze",
            json={"text": "The table sits beside the window."},
        )
        assert neutral.status_code == 200
        assert neutral.json()["tone"] == "neutral"

        transcript_alias = client.post(
            "/api/sense/analyze",
            json={"text": "", "transcript": "A calm, clear and warm greeting."},
        )
        assert transcript_alias.status_code == 200, transcript_alias.text
        assert transcript_alias.json()["word_count"] == 6
        assert transcript_alias.json()["tone"] == "positive"

        empty = client.post("/api/sense/analyze", json={"text": "   "})
        assert empty.status_code == 422
        zero_duration = client.post(
            "/api/sense/analyze",
            json={"text": "Hello there", "duration_s": 0},
        )
        assert zero_duration.status_code == 422
        negative_duration = client.post(
            "/api/sense/analyze",
            json={"text": "Hello there", "duration_s": -2},
        )
        assert negative_duration.status_code == 422
