from __future__ import annotations

import array
import io
import math
import subprocess
import sys
import time
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.brand_kit import find_brand_font, find_ffmpeg
from avatar.services.compliance import (
    NOTICE_TEXTS,
    apply_opening_banner,
    compliance_snapshot,
    concat_wav,
    load_compliance,
    opening_banner_filters,
    save_compliance,
    spoken_notice_text,
    validate_compliance,
)

FAKE_VIDEO = b"\x00\x00\x00\x18ftypmp42compliance"


def _make_wav(seconds: float, rate: int = 16000, freq: float = 220.0) -> bytes:
    samples = array.array("h")
    for index in range(int(seconds * rate)):
        value = 0.4 * math.sin(2 * math.pi * freq * index / rate) * 16000
        samples.append(max(-32768, min(32767, int(value))))
    if sys.byteorder != "little":
        samples.byteswap()
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(samples.tobytes())
    return buffer.getvalue()


NOTICE_WAV = _make_wav(0.3, freq=330.0)
SPEECH_WAV = _make_wav(0.6, freq=220.0)


class ComplianceVoice:
    def __init__(self) -> None:
        self.calls: list[tuple[str, dict[str, object]]] = []
        self.captured_audio: list[bytes] = []
        self.lipsync_kwargs: list[dict[str, object]] = []

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.calls.append((text, dict(kwargs)))
        if text in NOTICE_TEXTS.values():
            return NOTICE_WAV
        return SPEECH_WAV

    def lipsync(self, *args: object, **kwargs: object) -> bytes:
        self.captured_audio.append(bytes(args[3]))
        self.lipsync_kwargs.append(dict(kwargs))
        return FAKE_VIDEO


def _settings(tmp_path: Path) -> Settings:
    return Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        _env_file=None,  # type: ignore[call-arg]
    )


def _client(tmp_path: Path) -> tuple[TestClient, Settings, ComplianceVoice]:
    settings = _settings(tmp_path)
    voice = ComplianceVoice()
    app = create_app(settings, voice=voice)  # type: ignore[arg-type]
    return TestClient(app), settings, voice


def _persona_with_photo(client: TestClient) -> str:
    persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
    uploaded = client.post(
        f"/api/personas/{persona['id']}/photo",
        files={"photo": ("face.png", png, "image/png")},
    )
    assert uploaded.status_code == 200
    return str(persona["id"])


def _wav_frames(data: bytes) -> int:
    with wave.open(io.BytesIO(data), "rb") as handle:
        return handle.getnframes()


def test_compliance_service_validation_snapshot_concat_and_filters(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    assert load_compliance(settings) == {"profile": "standard"}
    snapshot = compliance_snapshot(settings)
    assert snapshot["active"] is False
    assert snapshot["notice_text"] == ""
    assert snapshot["spoken_notice"]["enabled"] is False
    with pytest.raises(ValueError, match="profile"):
        validate_compliance({"profile": "strict"})
    for profile in ("standard", "cn_gb45438"):
        assert validate_compliance({"profile": profile}) == {"profile": profile}

    saved = save_compliance(settings, {"profile": "cn_gb45438"})
    assert saved == {"profile": "cn_gb45438"}
    assert load_compliance(settings)["profile"] == "cn_gb45438"
    snapshot = compliance_snapshot(settings)
    assert snapshot["active"] is True
    assert snapshot["notice_text"] == NOTICE_TEXTS["zh"]
    assert snapshot["spoken_notice"] == {
        "enabled": True,
        "language": "zh",
        "text": NOTICE_TEXTS["zh"],
    }
    assert snapshot["opening_banner"]["enabled"] is True
    assert snapshot["opening_banner"]["seconds"] == 2
    assert snapshot["opening_banner"]["label"] in {"AI 生成", "AI-generated content"}
    assert spoken_notice_text("cn_gb45438") == NOTICE_TEXTS["zh"]
    assert spoken_notice_text("cn_gb45438", "en") == NOTICE_TEXTS["en"]
    assert spoken_notice_text("standard") == ""

    (settings.home / "compliance.json").write_text("{broken", encoding="utf-8")
    assert load_compliance(settings) == {"profile": "standard"}

    merged = concat_wav(NOTICE_WAV, SPEECH_WAV)
    assert merged is not None
    assert _wav_frames(merged) == _wav_frames(NOTICE_WAV) + _wav_frames(SPEECH_WAV)
    assert concat_wav(NOTICE_WAV, b"not wav") is None
    other = io.BytesIO()
    with wave.open(other, "wb") as handle:
        handle.setnchannels(2)
        handle.setsampwidth(2)
        handle.setframerate(16000)
        handle.writeframes(b"\x00\x00" * 320)
    assert concat_wav(NOTICE_WAV, other.getvalue()) is None

    filters = opening_banner_filters(settings)
    if filters:
        assert "enable='lt(t,2.00)'" in filters[0]
        assert "drawtext" in filters[0]


def test_compliance_profile_api_and_video_preview_notice(tmp_path: Path) -> None:
    client, _settings_value, voice = _client(tmp_path)
    try:
        with client:
            initial = client.get("/api/compliance")
            assert initial.status_code == 200
            assert initial.json()["profile"] == "standard"
            assert initial.json()["active"] is False
            assert (
                client.put("/api/compliance/settings", json={"profile": "strict"}).status_code
                == 422
            )
            enabled = client.put("/api/compliance/settings", json={"profile": "cn_gb45438"})
            assert enabled.status_code == 200
            assert enabled.json()["active"] is True
            assert enabled.json()["notice_text"] == NOTICE_TEXTS["zh"]
            audit = client.get("/api/audit").json()
            assert any(
                entry["event"] == "compliance_profile_updated"
                and entry.get("profile") == "cn_gb45438"
                for entry in audit
            )

            persona_id = _persona_with_photo(client)
            preview = client.post(
                "/api/presenter/preview",
                json={"persona_id": persona_id, "script": "Hello compliance.", "language": "en"},
            )
            assert preview.status_code == 200
            assert preview.headers["x-avatar-spoken-notice"] == "1"
            assert preview.headers["x-avatar-opening-banner"] in {"0", "1"}
            # The notice is synthesized first in Chinese, then the script excerpt.
            assert [call[0] for call in voice.calls] == [
                "Hello compliance.",
                NOTICE_TEXTS["zh"],
            ]
            assert voice.calls[1][1]["language"] == "zh"
            assert voice.calls[0][1]["language"] == "en"
            assert _wav_frames(voice.captured_audio[-1]) == (
                _wav_frames(NOTICE_WAV) + _wav_frames(SPEECH_WAV)
            )

            voice.calls.clear()
            video = client.post(
                f"/api/personas/{persona_id}/video",
                json={"text": "Hello video reply.", "language": "en"},
            )
            assert video.status_code == 200
            assert [call[0] for call in voice.calls] == [
                "Hello video reply.",
                NOTICE_TEXTS["zh"],
            ]
            assert _wav_frames(voice.captured_audio[-1]) == (
                _wav_frames(NOTICE_WAV) + _wav_frames(SPEECH_WAV)
            )

            # Disabling the profile restores standard behaviour (no notice, no banner).
            restored = client.put("/api/compliance/settings", json={"profile": "standard"})
            assert restored.status_code == 200
            assert restored.json()["active"] is False
            voice.calls.clear()
            standard_preview = client.post(
                "/api/presenter/preview",
                json={"persona_id": persona_id, "script": "Hello standard.", "language": "en"},
            )
            assert standard_preview.status_code == 200
            assert standard_preview.headers["x-avatar-spoken-notice"] == "0"
            assert standard_preview.headers["x-avatar-opening-banner"] == "0"
            assert [call[0] for call in voice.calls] == ["Hello standard."]
            assert _wav_frames(voice.captured_audio[-1]) == _wav_frames(SPEECH_WAV)
    finally:
        client.close()


def test_compliance_queue_render_uses_notice_when_enabled(tmp_path: Path) -> None:
    client, _settings_value, voice = _client(tmp_path)
    try:
        with client:
            persona_id = _persona_with_photo(client)
            client.put("/api/compliance/settings", json={"profile": "cn_gb45438"})
            created = client.post(
                "/api/presenter/jobs",
                json={
                    "persona_id": persona_id,
                    "title": "Compliant clip",
                    "script": "Hello compliant queue.",
                    "language": "en",
                },
            )
            assert created.status_code == 201
            job = created.json()
            deadline = time.time() + 8
            while job["status"] in {"queued", "rendering"} and time.time() < deadline:
                time.sleep(0.05)
                job = client.get(f"/api/presenter/jobs/{job['id']}").json()
            assert job["status"] == "ready"
            assert [call[0] for call in voice.calls] == [
                "Hello compliant queue.",
                NOTICE_TEXTS["zh"],
            ]
            assert _wav_frames(voice.captured_audio[-1]) == (
                _wav_frames(NOTICE_WAV) + _wav_frames(SPEECH_WAV)
            )
    finally:
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]
        client.close()


def test_apply_opening_banner_with_ffmpeg_when_available(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    ffmpeg = find_ffmpeg(settings)
    if ffmpeg is None or find_brand_font(settings) is None:
        pytest.skip("ffmpeg or a TrueType font is not available locally")
    if not opening_banner_filters(settings):
        pytest.skip("no usable banner font found")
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
            "color=c=navy:s=320x240:d=1:r=10",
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
    banner = source.parent / "banner.mp4"
    del banner
    overlaid, applied = apply_opening_banner(settings, original)
    assert applied is True
    assert overlaid != original
    assert overlaid[4:8] == b"ftyp"
