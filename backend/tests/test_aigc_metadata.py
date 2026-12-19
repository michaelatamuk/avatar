from __future__ import annotations

import array
import hashlib
import io
import json
import math
import sys
import time
import wave
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.aigc import (
    AIGC_LABEL_GENERATED,
    AIGC_REQUIRED_KEYS,
    AIGC_SCHEME,
    PNG_SIGNATURE,
    build_aigc_metadata,
    embed_aigc_in_png,
    embed_aigc_in_wav,
    encode_aigc_metadata,
    extract_aigc_from_png,
    extract_aigc_from_wav,
    parse_aigc_metadata,
    png_bytes_without_aigc,
    verify_aigc_metadata,
    wav_bytes_without_aigc,
)
from avatar.services.provenance import (
    AIGC_MP4_USER_TYPE,
    MP4_USER_TYPE,
    embed_manifest_in_mp4,
    extract_aigc_from_mp4,
    extract_manifest_from_mp4,
    sign_manifest,
    verify_mp4_provenance,
    video_bytes_without_manifest,
)

FAKE_VIDEO = b"\x00\x00\x00\x18ftypmp42video-payload"


def _make_wav(seconds: float = 0.6, rate: int = 16000) -> bytes:
    frames = int(seconds * rate)
    samples = array.array("h")
    for index in range(frames):
        value = 0.4 * math.sin(2 * math.pi * 220 * index / rate) * 16000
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


def _make_png(
    size: tuple[int, int] = (64, 48), color: tuple[int, int, int] = (20, 120, 200)
) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, color).save(out, format="PNG")
    return out.getvalue()


class AigcVoice:
    def __init__(self) -> None:
        self.wav = _make_wav(seconds=2.0)
        self.calls: list[str] = []

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.calls.append(text)
        return self.wav

    def lipsync(self, *args: object, **kwargs: object) -> bytes:
        return FAKE_VIDEO


def _settings(tmp_path: Path, **extra: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "aigc_producer": "Test Producer",
        "_env_file": None,
    }
    values.update(extra)
    return Settings(**values)  # type: ignore[arg-type]


def _client(tmp_path: Path) -> tuple[TestClient, Settings, AigcVoice]:
    settings = _settings(tmp_path)
    voice = AigcVoice()
    app = create_app(settings, voice=voice)  # type: ignore[arg-type]
    return TestClient(app), settings, voice


def test_aigc_metadata_builder_parse_and_hash_validation(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    manifest = {
        "content": {"id": "clip-1", "sha256": "a" * 64},
        "signature": {"algorithm": "HMAC-SHA256", "value": "b" * 64},
    }
    metadata = build_aigc_metadata(manifest, producer="Acme Studio")
    assert tuple(metadata) == AIGC_REQUIRED_KEYS
    assert metadata["Label"] == AIGC_LABEL_GENERATED == "1"
    assert metadata["ContentProducer"] == "Acme Studio"
    assert metadata["ContentPropagator"] == "Acme Studio"
    assert metadata["ProduceID"] == "clip-1"
    assert metadata["PropagateID"] == "clip-1"
    assert metadata["ReservedCode1"] == "b" * 64
    assert metadata["ReservedCode2"] == ""

    fallback = build_aigc_metadata({"content": {"id": "clip-2", "sha256": "c" * 64}})
    assert fallback["ContentProducer"] == "Avatar self-hosted"
    assert fallback["ReservedCode1"] == "c" * 64

    monkeypatch.setenv("AVATAR_AIGC_PRODUCER", "Env Producer")
    assert build_aigc_metadata({})["ContentProducer"] == "Env Producer"
    monkeypatch.delenv("AVATAR_AIGC_PRODUCER")
    assert (
        build_aigc_metadata({"content": {"id": "x"}}, produce_id="override")["ProduceID"]
        == "override"
    )

    encoded = encode_aigc_metadata(metadata)
    assert parse_aigc_metadata(encoded) == metadata
    wrapped = json.dumps({"AIGC": metadata}, ensure_ascii=False).encode("utf-8")
    assert parse_aigc_metadata(wrapped) == metadata
    assert parse_aigc_metadata(b"not json") is None
    incomplete = dict(metadata)
    incomplete.pop("ProduceID")
    assert parse_aigc_metadata(json.dumps(incomplete).encode("utf-8")) is None

    assert verify_aigc_metadata(metadata, "b" * 64)[0] is True
    not_generated = dict(metadata, Label="2")
    assert verify_aigc_metadata(not_generated, "b" * 64)[0] is False
    assert "AI-generated" in verify_aigc_metadata(not_generated, "b" * 64)[1]
    mismatched = dict(metadata, ReservedCode1="c" * 64)
    ok, reason = verify_aigc_metadata(mismatched, "d" * 64)
    assert ok is False and "hash" in reason.lower()
    assert verify_aigc_metadata(None)[0] is False


def test_png_aigc_metadata_roundtrip_strip_and_verify() -> None:
    base = _make_png()
    assert extract_aigc_from_png(base) is None
    metadata = build_aigc_metadata(
        producer="Studio PNG",
        produce_id="image-1",
        reserved_code=hashlib.sha256(base).hexdigest(),
    )
    embedded = embed_aigc_in_png(base, metadata)
    assert embedded != base
    assert embedded.startswith(PNG_SIGNATURE)
    assert extract_aigc_from_png(embedded) == metadata
    with Image.open(io.BytesIO(embedded)) as image:
        assert image.size == (64, 48)
    stripped = png_bytes_without_aigc(embedded)
    assert stripped == base
    assert verify_aigc_metadata(metadata, hashlib.sha256(stripped).hexdigest())[0] is True

    # Embedding a second label replaces the first (one AIGC field per file).
    replacement = build_aigc_metadata(
        producer="Studio PNG",
        produce_id="image-2",
        reserved_code=hashlib.sha256(base).hexdigest(),
    )
    reembedded = embed_aigc_in_png(embedded, replacement)
    assert extract_aigc_from_png(reembedded) == replacement
    assert reembedded.count(b"iTXtAIGC") == 1
    assert b"image-1" not in reembedded
    assert png_bytes_without_aigc(reembedded) == base

    other = _make_png(color=(1, 2, 3))
    ok, reason = verify_aigc_metadata(metadata, hashlib.sha256(other).hexdigest())
    assert ok is False and "hash" in reason.lower()

    # Non-PNG input is returned unchanged and yields no metadata.
    assert embed_aigc_in_png(b"not a png", metadata) == b"not a png"
    assert extract_aigc_from_png(b"not a png") is None


def test_wav_aigc_metadata_roundtrip_wave_readable_and_verify() -> None:
    base = _make_wav()
    assert extract_aigc_from_wav(base) is None
    metadata = build_aigc_metadata(
        producer="Studio WAV",
        produce_id="speech-1",
        reserved_code=hashlib.sha256(base).hexdigest(),
    )
    embedded = embed_aigc_in_wav(base, metadata)
    assert embedded != base
    assert extract_aigc_from_wav(embedded) == metadata
    with (
        wave.open(io.BytesIO(base), "rb") as original,
        wave.open(io.BytesIO(embedded), "rb") as packed,
    ):
        assert packed.getparams()[:3] == original.getparams()[:3]
        assert packed.readframes(packed.getnframes()) == original.readframes(original.getnframes())
    assert embedded.index(b"aigc") < embedded.index(b"data")
    stripped = wav_bytes_without_aigc(embedded)
    assert stripped == base
    assert verify_aigc_metadata(metadata, hashlib.sha256(stripped).hexdigest())[0] is True

    replacement = dict(metadata, ProduceID="speech-2")
    reembedded = embed_aigc_in_wav(embedded, replacement)
    assert extract_aigc_from_wav(reembedded) == replacement
    assert reembedded.count(b"aigc") == 1
    assert wav_bytes_without_aigc(reembedded) == base

    other = _make_wav(seconds=0.4)
    ok, reason = verify_aigc_metadata(metadata, hashlib.sha256(other).hexdigest())
    assert ok is False and "hash" in reason.lower()

    assert embed_aigc_in_wav(b"not a wav", metadata) == b"not a wav"
    assert extract_aigc_from_wav(b"not a wav") is None


def test_mp4_embedding_includes_aigc_box_and_verifies(tmp_path: Path) -> None:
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
    signed = sign_manifest(manifest, settings)
    packaged = embed_manifest_in_mp4(FAKE_VIDEO, signed, producer="Studio Video")
    extracted = extract_manifest_from_mp4(packaged)
    assert extracted is not None and extracted[0] == signed
    metadata = extract_aigc_from_mp4(packaged)
    assert metadata is not None
    assert metadata["Label"] == "1"
    assert metadata["ContentProducer"] == "Studio Video"
    assert metadata["ProduceID"] == "job-1"
    assert metadata["ReservedCode1"] == signed["signature"]["value"]
    box_marker = b"uuid" + AIGC_MP4_USER_TYPE
    assert box_marker in packaged and b"uuid" + MP4_USER_TYPE in packaged
    assert video_bytes_without_manifest(packaged) == (FAKE_VIDEO, signed)

    verified = verify_mp4_provenance(packaged, settings)
    assert verified["verified"] is True
    assert verified["aigc"] == metadata
    assert verified["aigc_valid"] is True

    tampered = bytearray(packaged)
    tampered[20] ^= 0xFF
    broken = verify_mp4_provenance(bytes(tampered), settings)
    assert broken["verified"] is False
    assert broken["hash_valid"] is False
    assert broken["aigc"] == metadata
    assert extract_aigc_from_mp4(FAKE_VIDEO) is None


def test_api_video_tts_png_thumbnails_and_verify_expose_aigc_metadata(
    tmp_path: Path,
) -> None:
    client, settings, voice = _client(tmp_path)
    try:
        persona = client.get("/api/personas").json()[0]
        persona_id = str(persona["id"])
        uploaded = client.post(
            f"/api/personas/{persona_id}/photo",
            files={"photo": ("face.png", _make_png((240, 320)), "image/png")},
        )
        assert uploaded.status_code == 200

        video = client.post(
            f"/api/personas/{persona_id}/video",
            json={"text": "Hello video", "language": "en"},
        )
        assert video.status_code == 200
        meta = extract_aigc_from_mp4(video.content)
        assert meta is not None
        manifest = extract_manifest_from_mp4(video.content)[0]
        assert meta["ContentProducer"] == "Test Producer"
        assert meta["ProduceID"] == manifest["content"]["id"]
        verified_video = client.post(
            "/api/verify", files={"file": ("reply.mp4", video.content, "video/mp4")}
        ).json()
        assert verified_video["verified"] is True
        assert verified_video["aigc"] == meta
        assert verified_video["aigc_valid"] is True

        tts = client.post("/api/tts", json={"text": "Hello speech", "language": "en"})
        assert tts.status_code == 200
        assert tts.headers["x-avatar-aigc-label"] == AIGC_LABEL_GENERATED
        wav_meta = extract_aigc_from_wav(tts.content)
        assert wav_meta is not None
        assert wav_meta["Label"] == "1"
        assert wav_meta["ContentProducer"] == "Test Producer"
        assert (
            wav_meta["ReservedCode1"]
            == hashlib.sha256(wav_bytes_without_aigc(tts.content)).hexdigest()
        )
        verified_tts = client.post(
            "/api/verify", files={"file": ("reply.wav", tts.content, "audio/wav")}
        ).json()
        assert verified_tts["verified"] is True
        assert verified_tts["aigc"] == wav_meta
        assert verified_tts["aigc_scheme"] == AIGC_SCHEME

        # A WAV carrying only the AIGC metadata chunk is verified by its embedded hash.
        base_wav = _make_wav(seconds=0.5)
        standalone_meta = build_aigc_metadata(
            producer="Test Producer",
            produce_id="standalone-audio",
            reserved_code=hashlib.sha256(base_wav).hexdigest(),
        )
        standalone = embed_aigc_in_wav(base_wav, standalone_meta)
        verified_audio = client.post(
            "/api/verify", files={"file": ("standalone.wav", standalone, "audio/wav")}
        ).json()
        assert verified_audio["verified"] is True
        assert verified_audio["scheme"] == AIGC_SCHEME
        assert verified_audio["content_id"] == "standalone-audio"
        bad_meta = build_aigc_metadata(
            producer="Test Producer",
            produce_id="standalone-audio",
            reserved_code="0" * 64,
        )
        bad_audio = client.post(
            "/api/verify",
            files={
                "file": (
                    "bad.wav",
                    embed_aigc_in_wav(base_wav, bad_meta),
                    "audio/wav",
                )
            },
        ).json()
        assert bad_audio["verified"] is False
        assert "hash" in bad_audio["reasons"][0].lower()

        # PNG thumbnail export carries the Annex E AIGC chunk and verifies as an image.
        created = client.post(
            "/api/presenter/jobs",
            json={
                "persona_id": persona_id,
                "title": "AIGC thumbnail clip",
                "script": "Hello from the thumbnail test.",
                "language": "en",
            },
        )
        assert created.status_code == 201
        job_id = created.json()["id"]
        deadline = time.time() + 5
        job = created.json()
        while job["status"] in {"queued", "rendering"} and time.time() < deadline:
            time.sleep(0.05)
            job = client.get(f"/api/presenter/jobs/{job_id}").json()
        assert job["status"] == "ready"

        jpeg = client.get(f"/api/presenter/jobs/{job_id}/thumbnail")
        assert jpeg.status_code == 200
        assert jpeg.headers["content-type"].startswith("image/jpeg")
        assert jpeg.content.startswith(b"\xff\xd8\xff")

        png = client.get(f"/api/presenter/jobs/{job_id}/thumbnail?format=png")
        assert png.status_code == 200
        assert png.headers["content-type"].startswith("image/png")
        assert png.content.startswith(PNG_SIGNATURE)
        png_meta = extract_aigc_from_png(png.content)
        assert png_meta is not None
        assert png_meta["Label"] == "1"
        assert png_meta["ContentProducer"] == "Test Producer"
        assert png_meta["ProduceID"] == job_id
        assert (
            png_meta["ReservedCode1"]
            == hashlib.sha256(png_bytes_without_aigc(png.content)).hexdigest()
        )
        with Image.open(io.BytesIO(png.content)) as image:
            assert image.format == "PNG"
        verified_png = client.post(
            "/api/verify", files={"file": ("thumb.png", png.content, "image/png")}
        ).json()
        assert verified_png["verified"] is True
        assert verified_png["kind"] == "image"
        assert verified_png["scheme"] == AIGC_SCHEME
        assert verified_png["content_id"] == job_id
        assert verified_png["label"] == "AI-generated content"

        # A PNG with a forged hash in ReservedCode1 fails verification.
        forged_base = _make_png(color=(9, 9, 9))
        forged = embed_aigc_in_png(
            forged_base,
            build_aigc_metadata(
                producer="Test Producer", produce_id="forged", reserved_code="f" * 64
            ),
        )
        forged_result = client.post(
            "/api/verify", files={"file": ("forged.png", forged, "image/png")}
        ).json()
        assert forged_result["verified"] is False
        assert forged_result["kind"] == "image"
        assert "hash" in forged_result["reasons"][0].lower()
        plain_png = client.post(
            "/api/verify", files={"file": ("plain.png", forged_base, "image/png")}
        ).json()
        assert plain_png["verified"] is False
        assert plain_png["kind"] == "image"

        assert (settings.home / "renders" / f"{job_id}.png").is_file()
        assert client.delete(f"/api/presenter/jobs/{job_id}").status_code == 204
        assert not (settings.home / "renders" / f"{job_id}.png").exists()
        assert not (settings.home / "renders" / f"{job_id}.jpg").exists()
    finally:
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]
        client.close()
