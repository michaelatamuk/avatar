from __future__ import annotations

import array
import hashlib
import io
import math
import random
import sys
import time
import wave
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.provenance import (
    embed_manifest_in_mp4,
    extract_manifest_from_mp4,
    verify_manifest_signature,
    video_bytes_without_manifest,
)
from avatar.services.watermark import (
    WATERMARK_SCHEME,
    embed_wav_watermark,
    extract_wav_watermark,
)

FAKE_VIDEO = b"\x00\x00\x00\x18ftypmp42video-payload"


def _make_wav(
    seconds: float = 3.0,
    rate: int = 16000,
    channels: int = 1,
    seed: int = 7,
) -> bytes:
    rng = random.Random(seed)
    frames = int(seconds * rate)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(channels)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        samples = array.array("h")
        for index in range(frames):
            t = index / rate
            base = 0.42 * math.sin(2 * math.pi * 190 * t) + 0.22 * math.sin(
                2 * math.pi * 470 * t + 0.4
            )
            value = (base + 0.05 * (rng.random() * 2 - 1)) * 16000
            for _ in range(channels):
                samples.append(max(-32768, min(32767, int(value))))
        if sys.byteorder != "little":
            samples.byteswap()
        handle.writeframes(samples.tobytes())
    return buffer.getvalue()


def _modify_wav(wav_bytes: bytes, *, scale: float = 1.0, noise: float = 0.0) -> bytes:
    with wave.open(io.BytesIO(wav_bytes), "rb") as handle:
        params = handle.getparams()
        raw = handle.readframes(params.nframes)
    samples = array.array("h")
    samples.frombytes(raw)
    if sys.byteorder != "little":
        samples.byteswap()
    rng = random.Random(99)
    out = array.array("h")
    for value in samples:
        scaled = value * scale + noise * 16000 * (rng.random() * 2 - 1)
        out.append(max(-32768, min(32767, int(scaled))))
    if sys.byteorder != "little":
        out.byteswap()
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(params.nchannels)
        handle.setsampwidth(params.sampwidth)
        handle.setframerate(params.framerate)
        handle.writeframes(out.tobytes())
    return buffer.getvalue()


def test_wav_watermark_roundtrip_robustness_and_limits() -> None:
    source = _make_wav()
    token = "a1b2c3d4"
    marked = embed_wav_watermark(source, token)
    assert marked is not None
    assert extract_wav_watermark(marked) == token

    scaled = _modify_wav(marked, scale=0.5)
    assert extract_wav_watermark(scaled) == token
    noisy = _modify_wav(marked, noise=0.12)
    assert extract_wav_watermark(noisy) == token

    stereo = _make_wav(channels=2, seconds=2.0)
    stereo_marked = embed_wav_watermark(stereo, "0badc0de")
    assert stereo_marked is not None
    assert extract_wav_watermark(stereo_marked) == "0badc0de"

    # A short clip cannot carry the full payload, and unmarked audio is not detected.
    short = _make_wav(seconds=0.1)
    assert embed_wav_watermark(short, token) is None
    assert extract_wav_watermark(source) is None
    assert embed_wav_watermark(b"not-a-wav", token) is None
    assert extract_wav_watermark(b"not-a-wav") is None


class WatermarkVoice:
    def __init__(self) -> None:
        self.wav = _make_wav(seconds=2.0)
        self.captured_audio: list[bytes] = []
        self.calls: list[str] = []

    def transcribe(
        self, data: bytes, filename: str = "", content_type: str = ""
    ) -> dict[str, object]:
        return {"text": "hello", "language": "en"}

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.calls.append(text)
        return self.wav

    def lipsync(
        self,
        photo: bytes,
        photo_filename: str,
        photo_content_type: str,
        audio: bytes,
        audio_filename: str,
        audio_content_type: str,
    ) -> bytes:
        self.captured_audio.append(audio)
        return FAKE_VIDEO


def _settings(tmp_path: Path, **extra: object) -> Settings:
    data: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    data.update(extra)
    return Settings(**data)  # type: ignore[arg-type]


def _client(tmp_path: Path, **extra: object) -> tuple[TestClient, WatermarkVoice]:
    voice = WatermarkVoice()
    app = create_app(_settings(tmp_path, **extra), voice=voice)  # type: ignore[arg-type]
    return TestClient(app), voice


def _persona(client: TestClient) -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"))


def _upload_photo(client: TestClient, persona_id: str) -> None:
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
    response = client.post(
        f"/api/personas/{persona_id}/photo",
        files={"photo": ("face.png", png, "image/png")},
    )
    assert response.status_code == 200


def test_tts_watermark_and_public_verify_audio(tmp_path: Path) -> None:
    client, _voice = _client(tmp_path)
    with client:
        persona_id = _persona(client)
        tts = client.post(
            "/api/tts",
            json={"text": "Hello from Avatar", "language": "en", "persona_id": persona_id},
        )
        assert tts.status_code == 200
        assert tts.headers["content-type"].startswith("audio/wav")
        token = extract_wav_watermark(tts.content)
        assert token is not None

        verified = client.post(
            "/api/verify",
            files={"file": ("reply.wav", tts.content, "audio/wav")},
        )
        assert verified.status_code == 200
        body = verified.json()
        assert body["verified"] is True
        assert body["kind"] == "audio"
        assert body["label"] == "AI-generated content"
        assert body["scheme"] == WATERMARK_SCHEME
        assert body["content_type"] == "speech"
        assert body["watermark_token"] == token

        unmarked = client.post(
            "/api/verify",
            files={"file": ("plain.wav", _make_wav(seconds=2.0, seed=11), "audio/wav")},
        )
        assert unmarked.status_code == 200
        assert unmarked.json()["verified"] is False
        assert unmarked.json()["kind"] == "audio"

        unknown = client.post(
            "/api/verify",
            files={"file": ("notes.txt", b"hello", "text/plain")},
        )
        assert unknown.status_code == 200
        assert unknown.json()["verified"] is False
        assert unknown.json()["kind"] == "unknown"

        empty = client.post("/api/verify", files={"file": ("empty.wav", b"", "audio/wav")})
        assert empty.status_code == 400


def test_persona_video_embeds_signed_manifest_and_verifies(tmp_path: Path) -> None:
    client, voice = _client(tmp_path)
    with client:
        persona_id = _persona(client)
        _upload_photo(client, persona_id)
        video = client.post(
            f"/api/personas/{persona_id}/video",
            json={"text": "Hello video", "language": "en"},
        )
        assert video.status_code == 200
        content = video.content
        extracted = extract_manifest_from_mp4(content)
        assert extracted is not None
        manifest, _start, _end = extracted
        assert manifest["format"] == "avatar-provenance-manifest-v1"
        assert manifest["label"] == "AI-generated content"
        assert manifest["content"]["type"] == "video_reply"
        assert manifest["layers"]["visible_mark"]["burned_in"] is True
        token = manifest["layers"]["audio_watermark"]["token"]
        assert token and manifest["layers"]["audio_watermark"]["embedded"] is True
        assert extract_wav_watermark(voice.captured_audio[-1]) == token
        stripped, _manifest = video_bytes_without_manifest(content)
        assert stripped == FAKE_VIDEO
        assert manifest["content"]["sha256"] == hashlib.sha256(FAKE_VIDEO).hexdigest()
        by_label = {item["label"] for item in manifest["assertions"]}
        assert {
            "c2pa.actions",
            "avatar.ai_disclosure",
            "avatar.consent",
            "avatar.audit",
        } <= by_label
        assert verify_manifest_signature(manifest, _settings(tmp_path))[0] is True

        verified = client.post(
            "/api/verify", files={"file": ("reply.mp4", content, "video/mp4")}
        ).json()
        assert verified["verified"] is True
        assert verified["kind"] == "video"
        assert verified["signature_valid"] is True
        assert verified["hash_valid"] is True
        assert verified["manifest"]["content"]["type"] == "video_reply"

        # Tampering with the video payload breaks the content hash.
        tampered = bytearray(content)
        tampered[20] ^= 0xFF
        tampered_result = client.post(
            "/api/verify", files={"file": ("tampered.mp4", bytes(tampered), "video/mp4")}
        ).json()
        assert tampered_result["verified"] is False
        assert tampered_result["hash_valid"] is False
        assert tampered_result["signature_valid"] is True

        # A random MP4 without our box is not verified.
        plain = client.post(
            "/api/verify",
            files={"file": ("plain.mp4", b"\x00\x00\x00\x18ftypisomdata", "video/mp4")},
        ).json()
        assert plain["verified"] is False
        assert plain["kind"] == "video"


def test_manifest_tamper_fails_signature_and_box_roundtrip(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    manifest = {
        "format": "avatar-provenance-manifest-v1",
        "label": "AI-generated content",
        "content": {
            "type": "presenter_render",
            "id": "job-1",
            "sha256": hashlib.sha256(FAKE_VIDEO).hexdigest(),
        },
    }
    from avatar.services.provenance import sign_manifest

    signed = sign_manifest(manifest, settings)
    valid, _reason = verify_manifest_signature(signed, settings)
    assert valid is True
    forged = dict(signed)
    forged["label"] = "Human-made"
    invalid, reason = verify_manifest_signature(forged, settings)
    assert invalid is False and "signature" in reason.lower()
    unsigned, reason_missing = verify_manifest_signature(manifest, settings)
    assert unsigned is False and "no signature" in reason_missing.lower()

    packaged = embed_manifest_in_mp4(FAKE_VIDEO, signed)
    extracted = extract_manifest_from_mp4(packaged)
    assert extracted is not None and extracted[0] == signed
    assert video_bytes_without_manifest(packaged) == (FAKE_VIDEO, signed)


def test_presenter_job_renders_layer_kit_and_provenance(tmp_path: Path) -> None:
    client, voice = _client(tmp_path)
    try:
        persona_id = _persona(client)
        _upload_photo(client, persona_id)
        created = client.post(
            "/api/presenter/jobs",
            json={
                "persona_id": persona_id,
                "title": "Provenance clip",
                "script": "Hello from the signed presenter clip.",
                "language": "en",
            },
        )
        assert created.status_code == 201
        job_id = created.json()["id"]
        deadline = time.time() + 5
        current = created.json()
        while current["status"] in {"queued", "rendering"} and time.time() < deadline:
            time.sleep(0.05)
            current = client.get(f"/api/presenter/jobs/{job_id}").json()
        assert current["status"] == "ready", current

        video = client.get(current["video_url"])
        assert video.status_code == 200
        extracted = extract_manifest_from_mp4(video.content)
        assert extracted is not None
        manifest = extracted[0]
        assert manifest["content"]["type"] == "presenter_render"
        assert manifest["content"]["id"] == job_id
        assert manifest["render"]["job_id"] == job_id
        assert manifest["render"]["video_sha256"] == manifest["content"]["sha256"]
        assert (
            manifest["render"]["watermark_token"] == manifest["layers"]["audio_watermark"]["token"]
        )
        assert manifest["layers"]["visible_mark"]["burned_in"] is True
        assert manifest["content"]["sha256"] == hashlib.sha256(FAKE_VIDEO).hexdigest()
        token = manifest["layers"]["audio_watermark"]["token"]
        assert token and extract_wav_watermark(voice.captured_audio[-1]) == token

        verified = client.post(
            "/api/verify", files={"file": ("clip.mp4", video.content, "video/mp4")}
        ).json()
        assert verified["verified"] is True and verified["hash_valid"] is True
        assert verified["manifest"]["render"]["job_id"] == job_id

        provenance = client.get(f"/api/presenter/jobs/{job_id}/provenance")
        assert provenance.status_code == 200
        body = provenance.json()
        assert verify_manifest_signature(body, _settings(tmp_path))[0] is True
        assert body["content"]["type"] == "presenter_render"
        assert body["content"]["sha256"] == hashlib.sha256(FAKE_VIDEO).hexdigest()
        assert body["layers"]["audio_watermark"]["token"] == token
        assert body["signature"]["alg"] == "HMAC-SHA256"
        assert len(body["signature"]["value"]) == 64

        assert client.delete(f"/api/presenter/jobs/{job_id}").status_code == 204
        # Deleting the job removes its watermark registry row too.
        after_delete = client.post(
            "/api/verify", files={"file": ("clip.mp4", video.content, "video/mp4")}
        ).json()
        assert after_delete["verified"] is True  # manifest signature+hash still valid
    finally:
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]
        client.close()


def test_verify_endpoint_is_public_in_accounts_mode(tmp_path: Path) -> None:
    client, _voice = _client(tmp_path, auth_mode="accounts", registration_open=False)
    with client:
        response = client.post(
            "/api/verify",
            files={"file": ("plain.wav", _make_wav(seconds=0.5, seed=5), "audio/wav")},
        )
        assert response.status_code == 200
        assert response.json()["verified"] is False


def test_verify_spa_route_serves_index(tmp_path: Path) -> None:
    web = tmp_path / "web"
    web.mkdir()
    (web / "index.html").write_text(
        "<!doctype html><div id='root'>verifier ui</div>", encoding="utf-8"
    )
    settings = _settings(tmp_path, web_dist=web)
    app = create_app(settings, voice=WatermarkVoice())  # type: ignore[arg-type]
    with TestClient(app) as client:
        for path in ("/verify", "/verify/"):
            response = client.get(path)
            assert response.status_code == 200
            assert "verifier ui" in response.text
