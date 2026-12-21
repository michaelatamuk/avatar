from __future__ import annotations

import io
import math
import wave
from pathlib import Path
from typing import Any

import httpx
from fastapi.testclient import TestClient
from PIL import Image

from avatar.app import create_app
from avatar.config import Settings
from avatar.services import erase as erase_service
from avatar.services import local_worker
from avatar.services import mirror as mirror_service
from avatar.services import sense as sense_service
from avatar.services import sketch as sketch_service


def _settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def _png_bytes(color: tuple[int, int, int] = (230, 200, 170), size: tuple[int, int] = (64, 48)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


def _wav_bytes(seconds: float = 0.3, frequency: float = 330.0) -> bytes:
    rate = 16000
    frames = int(rate * seconds)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(b"".join(int(12000 * math.sin(2 * math.pi * frequency * i / rate)).to_bytes(2, "little", signed=True) for i in range(frames)))
    return buffer.getvalue()


class FakeResponse:
    def __init__(self, status_code: int = 200, payload: Any = None, content: bytes = b"") -> None:
        self.status_code = status_code
        self._payload = payload
        self.content = content

    def json(self) -> Any:
        if self._payload is None:
            raise ValueError("no json payload")
        return self._payload


def _patch_httpx(monkeypatch: Any, handler: Any) -> None:
    class FakeClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            del args, kwargs

        def __enter__(self) -> FakeClient:
            return self

        def __exit__(self, *args: Any) -> bool:
            del args
            return False

        def post(self, url: str, **kwargs: Any) -> FakeResponse:
            return handler(url, kwargs)

    monkeypatch.setattr(httpx, "Client", FakeClient)


def _worker_available(settings: Settings, key: str) -> dict[str, Any]:
    del settings
    return {
        "worker_configured": True,
        "worker_local": True,
        "worker_available": True,
        "worker_model": f"fake-{key}",
        "worker_error": None,
    }


def test_scan_document_uses_local_worker_ocr_and_reports_errors(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    calls: list[str] = []

    def handler(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        calls.append(url)
        assert kwargs["headers"] == {"X-Avatar-Token": "t"}
        return FakeResponse(
            200,
            payload={
                "text": "Invoice 42\nTotal 10",
                "pages": [{"page": 1, "text": "Invoice 42\nTotal 10", "lines": [{"text": "Invoice 42", "confidence": 0.97}]}],
                "page_count": 1,
                "source": "ocr",
                "engine": "RapidOCR",
            },
        )

    monkeypatch.setattr(local_worker, "worker_capability", _worker_available)
    monkeypatch.setattr(local_worker, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    monkeypatch.setattr(local_worker, "worker_headers", lambda _settings: {"X-Avatar-Token": "t"})
    _patch_httpx(monkeypatch, handler)

    with TestClient(create_app(settings)) as client:
        response = client.post("/api/provenance/scan", files={"file": ("receipt.png", _png_bytes(), "image/png")})
        assert response.status_code == 200, response.text
        body = response.json()
        scan = body["scan"]
        assert scan["ocr_used"] is True
        assert scan["source"] == "ocr"
        assert scan["label"] == "Local OCR scan"
        assert scan["ocr"] == {"engine": "RapidOCR", "page_count": 1}
        assert "Invoice 42" in scan["text"]
        assert "Invoice 42" in body["notes"]
        assert calls == ["http://127.0.0.1:8793/v1/ocr"]

    def failing(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        del url, kwargs
        return FakeResponse(503, payload={"detail": "OCR failed: EngineError"})

    _patch_httpx(monkeypatch, failing)
    with TestClient(create_app(settings)) as client:
        failed = client.post("/api/provenance/scan", files={"file": ("receipt.png", _png_bytes(), "image/png")})
        assert failed.status_code == 422
        assert "ocr failed" in failed.json()["detail"].lower()

    monkeypatch.setattr(
        local_worker,
        "worker_capability",
        lambda _settings, _key: {
            "worker_configured": False,
            "worker_local": False,
            "worker_available": False,
            "worker_model": "",
            "worker_error": None,
        },
    )
    offline = _settings(tmp_path / "offline")
    with TestClient(create_app(offline)) as client:
        unavailable = client.post("/api/provenance/scan", files={"file": ("receipt.png", _png_bytes(), "image/png")})
        assert unavailable.status_code == 422
        detail = unavailable.json()["detail"].lower()
        assert "needs a local ocr worker" in detail


def test_erase_image_uses_worker_stores_png_and_requires_mask(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    result_png = _png_bytes((10, 20, 30))
    calls: list[tuple[str, dict[str, Any]]] = []

    monkeypatch.setattr(
        erase_service,
        "worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_erase_available": True,
            "worker_model": "LaMa",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(erase_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")

    def handler(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        calls.append((url, kwargs))
        return FakeResponse(200, content=result_png)

    _patch_httpx(monkeypatch, handler)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/erase/info").json()
        assert info["available"] is True
        assert info["image_available"] is True
        assert info["video_available"] is False

        missing_mask = client.post("/api/erase/images", files={"image": ("photo.png", _png_bytes(), "image/png")})
        assert missing_mask.status_code == 422
        assert "mask image is required" in missing_mask.json()["detail"].lower()
        assert calls == []

        response = client.post(
            "/api/erase/images",
            files={
                "image": ("photo.png", _png_bytes(), "image/png"),
                "mask": ("mask.png", _png_bytes((255, 255, 255)), "image/png"),
            },
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["id"].startswith("ers-")
        assert body["label"] == "Local LaMa inpainting"
        assert body["image_url"] == f"/api/erase/images/{body['id']}"
        assert body["download_url"] == f"/api/erase/images/{body['id']}/download"
        assert len(calls) == 1
        assert calls[0][0] == "http://127.0.0.1:8793/v1/erase"
        assert set(calls[0][1]["files"]) == {"image", "mask"}
        file_response = client.get(body["image_url"])
        assert file_response.status_code == 200
        assert file_response.content == result_png
        download = client.get(body["download_url"])
        assert download.status_code == 200
        assert download.content == result_png
        listing = client.get("/api/erase/images").json()["images"]
        assert [item["id"] for item in listing] == [body["id"]]
        assert client.get("/api/erase/images/ers-missing").status_code == 404

    def failing(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        del url, kwargs
        return FakeResponse(503, payload={"detail": "Erase failed: EngineError"})

    _patch_httpx(monkeypatch, failing)
    with TestClient(create_app(settings)) as client:
        failed = client.post(
            "/api/erase/images",
            files={
                "image": ("photo.png", _png_bytes(), "image/png"),
                "mask": ("mask.png", _png_bytes((255, 255, 255)), "image/png"),
            },
        )
        assert failed.status_code == 422
        assert "erase failed" in failed.json()["detail"].lower()


def test_sketch_render_uses_worker_and_serves_png(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    result_png = _png_bytes((40, 80, 120), (80, 80))
    calls: list[tuple[str, dict[str, Any]]] = []

    monkeypatch.setattr(
        sketch_service,
        "worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_sketch_available": True,
            "worker_model": "stable-diffusion-v1-5/stable-diffusion-v1-5",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(sketch_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")

    def handler(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        calls.append((url, kwargs))
        return FakeResponse(200, content=result_png)

    _patch_httpx(monkeypatch, handler)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/sketch/info").json()
        assert info["available"] is True
        assert "ready" in info["render_note"].lower()
        response = client.post(
            "/api/sketch/render",
            data={"prompt": "  a lantern cabin in snow  "},
            files={"sketch": ("drawing.png", _png_bytes(), "image/png")},
        )
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["id"].startswith("skr-")
        assert body["prompt"] == "a lantern cabin in snow"
        assert body["label"] == "Local sketch render (ControlNet)"
        assert body["image_url"] == f"/api/sketch/renders/{body['id']}"
        assert body["download_url"] == f"/api/sketch/renders/{body['id']}/download"
        assert calls[0][0] == "http://127.0.0.1:8793/v1/sketch"
        assert calls[0][1]["data"]["prompt"] == "a lantern cabin in snow"
        file_response = client.get(body["image_url"])
        assert file_response.status_code == 200
        assert file_response.content == result_png
        assert client.get(body["download_url"]).content == result_png
        assert client.get("/api/sketch/renders/skr-missing").status_code == 404

    def failing(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        del url, kwargs
        return FakeResponse(503, payload={"detail": "Sketch generation failed: EngineError"})

    _patch_httpx(monkeypatch, failing)
    with TestClient(create_app(settings)) as client:
        failed = client.post(
            "/api/sketch/render",
            data={"prompt": "a cabin"},
            files={"sketch": ("drawing.png", _png_bytes(), "image/png")},
        )
        assert failed.status_code == 422
        assert "sketch generation failed" in failed.json()["detail"].lower()


def test_sense_audio_and_face_use_local_worker(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    calls: list[tuple[str, dict[str, Any]]] = []

    def handler(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        calls.append((url, kwargs))
        if url.endswith("/v1/sense/audio"):
            return FakeResponse(
                200,
                payload={
                    "label": "Local audio emotion/prosody",
                    "method": "transformers audio-classification + numpy prosody",
                    "note": "Local wav2vec2 emotion classifier plus simple numpy energy/pitch prosody.",
                    "local_only": True,
                    "model": "superb/wav2vec2-base-superb-er",
                    "audio_model_used": True,
                    "emotion": {"top": "neutral", "top_score": 0.82, "labels": [{"label": "neutral", "raw_label": "neu", "score": 0.82}]},
                    "prosody": {"duration_s": 0.3, "pitch_hz": 165.0, "silence_ratio": 0.1, "energy_variation": 0.2},
                },
            )
        return FakeResponse(
            200,
            payload={
                "label": "Local MediaPipe face signals",
                "method": "mediapipe face_landmarker",
                "note": "MediaPipe FaceLandmarker landmarks and blendshapes with simple geometric heuristics.",
                "local_only": True,
                "model": "MediaPipe FaceLandmarker",
                "frames_analyzed": 1,
                "frames_with_face": 1,
                "face_detected": True,
                "face_presence_ratio": 1.0,
                "eye_contact_ratio": 0.9,
                "smile_score": 0.35,
                "head": {"yaw": 0.05, "pitch": -0.02, "roll": 1.5},
            },
        )

    monkeypatch.setattr(sense_service, "audio_worker_status", lambda _settings: {"worker_sense_audio_available": True, "worker_model": "fake-audio"})
    monkeypatch.setattr(sense_service, "face_worker_status", lambda _settings: {"worker_sense_face_available": True, "worker_model": "fake-face"})
    monkeypatch.setattr(sense_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    _patch_httpx(monkeypatch, handler)

    with TestClient(create_app(settings)) as client:
        info = client.get("/api/sense/info").json()
        assert info["capabilities"]["audio_emotion"]["available"] is True
        assert info["capabilities"]["face_signals"]["available"] is True
        assert "wav2vec2" in info["capabilities"]["audio_emotion"]["note"].lower()
        assert "mediapipe" in info["capabilities"]["face_signals"]["note"].lower()

        audio = client.post("/api/sense/analyze-audio", files={"audio": ("speech.wav", _wav_bytes(), "audio/wav")})
        assert audio.status_code == 200, audio.text
        audio_body = audio.json()
        assert audio_body["emotion"]["top"] == "neutral"
        assert audio_body["prosody"]["pitch_hz"] == 165.0
        assert audio_body["worker_required"] is True
        assert calls[-1][0] == "http://127.0.0.1:8793/v1/sense/audio"
        assert calls[-1][1]["files"]["audio"][0] == "speech.wav"

        face = client.post("/api/sense/analyze-face", files={"media": ("face.png", _png_bytes(), "image/png")})
        assert face.status_code == 200, face.text
        face_body = face.json()
        assert face_body["face_detected"] is True
        assert face_body["media_type"] == "image"
        assert face_body["worker_required"] is True
        assert calls[-1][0] == "http://127.0.0.1:8793/v1/sense/face"
        assert calls[-1][1]["files"]["media"][0] == "face.png"

        video = client.post("/api/sense/analyze-face", files={"media": ("clip.mp4", b"fake-mp4", "video/mp4")})
        assert video.status_code == 200
        assert video.json()["media_type"] == "video"

    def failing(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        del url, kwargs
        return FakeResponse(503, payload={"detail": "Audio emotion failed: EngineError"})

    _patch_httpx(monkeypatch, failing)
    with TestClient(create_app(settings)) as client:
        failed = client.post("/api/sense/analyze-audio", files={"audio": ("speech.wav", _wav_bytes(), "audio/wav")})
        assert failed.status_code == 422
        assert "audio emotion failed" in failed.json()["detail"].lower()


def test_mirror_adds_local_mediapipe_tracking_when_worker_available(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    calls: list[str] = []

    monkeypatch.setattr(mirror_service, "worker_capability", _worker_available)
    monkeypatch.setattr(mirror_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")

    def handler(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        calls.append(url)
        assert kwargs["files"]["media"][0] == "face.png"
        return FakeResponse(
            200,
            payload={
                "label": "Local MediaPipe face signals",
                "method": "mediapipe face_landmarker",
                "note": "heuristics only",
                "local_only": True,
                "model": "MediaPipe FaceLandmarker",
                "frames_analyzed": 1,
                "frames_with_face": 1,
                "face_detected": True,
                "face_presence_ratio": 1.0,
                "eye_contact_ratio": 0.9,
                "smile_score": 0.4,
            },
        )

    _patch_httpx(monkeypatch, handler)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/mirror/info").json()
        assert info["tracking_available"] is True
        assert "mediapipe" in info["note"].lower()
        response = client.post("/api/mirror/analyze", files={"file": ("face.png", _png_bytes(), "image/png")})
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["tracking"]["available"] is True
        assert body["tracking"]["face_detected"] is True
        assert body["tracking"]["eye_contact_ratio"] == 0.9
        assert body["label"] == "Local frame-difference motion check"
        assert calls == ["http://127.0.0.1:8793/v1/sense/face"]

    def failing(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        del url, kwargs
        return FakeResponse(503, payload={"detail": "Face signals failed"})

    _patch_httpx(monkeypatch, failing)
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/mirror/analyze", files={"file": ("face.png", _png_bytes(), "image/png")})
        assert response.status_code == 200
        tracking = response.json()["tracking"]
        assert tracking["available"] is False
        assert "503" in tracking["error"]
