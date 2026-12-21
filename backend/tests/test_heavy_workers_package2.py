from __future__ import annotations

import io
import wave
from pathlib import Path
from typing import Any

import httpx
from fastapi.testclient import TestClient
from PIL import Image

from avatar.api import get_voice
from avatar.app import create_app
from avatar.config import Settings
from avatar.services import avatar3d as avatar3d_service
from avatar.services import capture as capture_service
from avatar.services import dress as dress_service
from avatar.services import duplex as duplex_service
from avatar.services import erase as erase_service
from avatar.services import express as express_service
from avatar.services import gaze as gaze_service
from avatar.services import interpreter as interpreter_service
from avatar.services import local_worker
from avatar.services import relight as relight_service
from avatar.services import restyle as restyle_service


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


def _wav_bytes(seconds: float = 0.3) -> bytes:
    rate = 16000
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(b"\x00\x00" * int(rate * seconds))
    return buffer.getvalue()


class FakeVoice:
    configured = True

    def __init__(self) -> None:
        self.audio = _wav_bytes()

    def transcribe(self, audio_bytes: bytes, filename: str = "speech.webm", content_type: str = "audio/webm") -> dict[str, Any]:
        del audio_bytes, filename, content_type
        return {"text": "hola mundo", "language": "es", "duration_seconds": 0.3}

    def synthesize(self, text: str, language: str = "en", voice_id: str = "default", instruct: str = "") -> bytes:
        del text, language, voice_id, instruct
        return self.audio


class FakeResponse:
    def __init__(self, status_code: int = 200, payload: Any = None, content: bytes = b"") -> None:
        self.status_code = status_code
        self._payload = payload
        self.content = content

    def json(self) -> Any:
        if self._payload is None:
            raise ValueError("no json payload")
        return self._payload


def _patch_httpx(monkeypatch: Any, handler: Any) -> list[tuple[str, dict[str, Any]]]:
    calls: list[tuple[str, dict[str, Any]]] = []

    class FakeClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            del args, kwargs

        def __enter__(self) -> FakeClient:
            return self

        def __exit__(self, *args: Any) -> bool:
            del args
            return False

        def post(self, url: str, **kwargs: Any) -> FakeResponse:
            calls.append((url, kwargs))
            return handler(url, kwargs)

    monkeypatch.setattr(httpx, "Client", FakeClient)
    return calls


def _worker_available(settings: Settings, key: str) -> dict[str, Any]:
    del settings
    return {
        "worker_configured": True,
        "worker_local": True,
        "worker_available": True,
        "worker_model": f"fake-{key}",
        "worker_error": None,
    }


def test_verify_media_uses_local_ai_detector_when_worker_available(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    monkeypatch.setattr(local_worker, "worker_capability", _worker_available)
    monkeypatch.setattr(local_worker, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    monkeypatch.setattr(local_worker, "worker_headers", lambda _settings: {"X-Avatar-Token": "t"})
    payload = {
        "label": "Local AI-image detector (classifier)",
        "method": "transformers image-classification",
        "note": "heuristic",
        "local_only": True,
        "model": "Organika/sdxl-detector",
        "ai_generated_probability": 0.87,
        "verdict": "likely_ai_generated",
        "labels": [{"label": "artificial", "score": 0.87}, {"label": "human", "score": 0.13}],
    }
    calls = _patch_httpx(monkeypatch, lambda url, kwargs: FakeResponse(200, payload=payload))
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/verify/media", files={"file": ("photo.png", _png_bytes(), "image/png")})
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["ai_detector"]["ai_generated_probability"] == 0.87
        assert any(check["id"] == "ai_detector" and check["status"] == "warn" for check in body["checks"])
        assert "local ai-image classifier" in body["note"].lower()
        assert calls and calls[0][0] == "http://127.0.0.1:8793/v1/verify/image"
        assert calls[0][1]["files"]["image"][0] == "photo.png"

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
    monkeypatch.setattr(
        local_worker,
        "worker_capability",
        lambda _settings, key: {**_worker_available(_settings, key), "worker_available": True},
    )
    video_payload = {
        "label": "Local AI-image detector (video frames)",
        "method": "transformers image-classification on sampled frames",
        "note": "Sampled video frames were classified locally.",
        "local_only": True,
        "model": "Organika/sdxl-detector",
        "ai_generated_probability": 0.55,
        "max_frame_probability": 0.8,
        "frames_analyzed": 2,
        "verdict": "likely_ai_generated",
    }
    _patch_httpx(monkeypatch, lambda url, kwargs: FakeResponse(200, payload=video_payload))
    with TestClient(create_app(settings)) as client:
        video = client.post("/api/verify/media", files={"file": ("clip.mp4", b"fake-mp4", "video/mp4")})
        assert video.status_code == 200, video.text
        body = video.json()
        assert body["ai_detector"]["frames_analyzed"] == 2
        assert any(check["id"] == "ai_detector" and check["status"] == "warn" for check in body["checks"])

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
        plain = client.post("/api/verify/media", files={"file": ("photo.png", _png_bytes(), "image/png")})
        assert plain.status_code == 200
        assert "ai_detector" not in plain.json()


def test_language_pronunciation_audio_uses_phoneme_worker(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    fake_voice = FakeVoice()
    app = create_app(settings)
    app.dependency_overrides[get_voice] = lambda: fake_voice
    monkeypatch.setattr(local_worker, "worker_capability", _worker_available)
    monkeypatch.setattr(local_worker, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    monkeypatch.setattr(local_worker, "worker_headers", lambda _settings: {"X-Avatar-Token": "t"})
    payload = {
        "label": "Local phoneme pronunciation score",
        "method": "wav2vec2 phoneme recognition (espeak inventory) + edit distance",
        "note": "Acoustic phoneme recognition compared with dictionary phonemes.",
        "local_only": True,
        "model": "facebook/wav2vec2-lv-60-espeak-cv-ft",
        "expected_text": "hola mundo",
        "expected_phonemes": "o l a m u n d o",
        "recognized_phonemes": "o l a m u n d",
        "phoneme_distance": 1,
        "phoneme_accuracy": 0.8875,
        "score": 89,
    }
    calls = _patch_httpx(monkeypatch, lambda url, kwargs: FakeResponse(200, payload=payload))
    with TestClient(app) as client:
        created_deck = client.post(
            "/api/language/decks",
            json={"title": "Spanish basics", "language": "es", "level": "beginner"},
        )
        assert created_deck.status_code == 201, created_deck.text
        deck = created_deck.json()
        created_phrase = client.post(
            f"/api/language/decks/{deck['id']}/phrases",
            json={"source": "hello world", "target": "hola mundo"},
        )
        assert created_phrase.status_code == 201, created_phrase.text
        phrase = created_phrase.json()
        response = client.post(
            f"/api/language/decks/{deck['id']}/phrases/{phrase['id']}/pronunciation-audio",
            files={"audio": ("speech.wav", _wav_bytes(), "audio/wav")},
        )
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["score"] == 89
        assert body["method"] == "local-phoneme-acoustic-scoring"
        assert body["label"] == "Local phoneme pronunciation score"
        assert body["expected_phonemes"] == "o l a m u n d o"
        assert body["recognized_phonemes"] == "o l a m u n d"
        assert calls and calls[0][0] == "http://127.0.0.1:8793/v1/pronounce"
        assert calls[0][1]["data"]["expected_text"] == "hola mundo"


def test_scribe_audio_diarization_uses_worker_and_gates_honestly(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    payload = {
        "label": "Local acoustic diarization (segments + speaker embeddings)",
        "method": "faster-whisper segments + speechbrain ECAPA embeddings + cosine clustering",
        "note": "Acoustic speaker labels from local ECAPA embeddings.",
        "local_only": True,
        "model": "large-v3 + speechbrain/spkrec-ecapa-voxceleb",
        "language": "en",
        "duration_s": 3.2,
        "speakers": ["Speaker 1", "Speaker 2"],
        "speaker_count": 2,
        "turns": [
            {"index": 1, "start_s": 0.0, "end_s": 1.2, "speaker": "Speaker 1", "text": "Hello there"},
            {"index": 2, "start_s": 1.3, "end_s": 2.4, "speaker": "Speaker 2", "text": "Hi, how are you"},
            {"index": 3, "start_s": 2.5, "end_s": 3.1, "speaker": "Speaker 1", "text": "Doing well"},
        ],
    }
    monkeypatch.setattr(local_worker, "worker_capability", _worker_available)
    monkeypatch.setattr(local_worker, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    monkeypatch.setattr(local_worker, "worker_headers", lambda _settings: {"X-Avatar-Token": "t"})
    calls = _patch_httpx(monkeypatch, lambda url, kwargs: FakeResponse(200, payload=payload))
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/scribe/audio", files={"audio": ("meeting.wav", _wav_bytes(), "audio/wav")})
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["acoustic"] is True
        assert body["speaker_count"] == 2
        assert body["speakers"] == ["Speaker 1", "Speaker 2"]
        assert [turn["speaker"] for turn in body["turns"]] == ["Speaker 1", "Speaker 2", "Speaker 1"]
        assert body["turns"][0]["start_s"] == 0.0
        assert len(body["chapters"]) == 1
        assert calls and calls[0][0] == "http://127.0.0.1:8793/v1/diarize"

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
        unavailable = client.post("/api/scribe/audio", files={"audio": ("meeting.wav", _wav_bytes(), "audio/wav")})
        assert unavailable.status_code == 422
        detail = unavailable.json()["detail"].lower()
        assert "needs a local diarization worker" in detail
        assert "no fake diarization" in detail


def test_restyle_ai_clip_uses_worker_and_stores_mp4(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    mp4 = b"\x00\x00\x00\x18ftypmp42" + b"x" * 200
    monkeypatch.setattr(
        restyle_service,
        "ai_worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_restyle_available": True,
            "worker_model": "stabilityai/sd-turbo",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(restyle_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    monkeypatch.setattr(restyle_service, "worker_headers", lambda _settings: {"X-Avatar-Token": "t"})
    calls = _patch_httpx(monkeypatch, lambda url, kwargs: FakeResponse(200, content=mp4))
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/restyle/presets").json()
        assert info["ai_available"] is True
        response = client.post(
            "/api/restyle/clips/ai",
            data={"prompt": "  soft watercolor painting  ", "strength": "0.4", "seed": "7"},
            files={"file": ("clip.mp4", b"fake-mp4", "video/mp4")},
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["id"].startswith("rst-")
        assert body["mode"] == "ai"
        assert body["prompt"] == "soft watercolor painting"
        assert body["label"] == "Local AI video restyle (frame-wise img2img)"
        assert "no cloud" in body["note"].lower()
        assert calls[0][0] == "http://127.0.0.1:8793/v1/restyle"
        assert calls[0][1]["data"]["prompt"] == "soft watercolor painting"
        assert calls[0][1]["data"]["strength"] == "0.4"
        assert calls[0][1]["data"]["seed"] == "7"
        video = client.get(body["video_url"])
        assert video.status_code == 200
        assert video.content == mp4

    monkeypatch.setattr(
        restyle_service,
        "ai_worker_status",
        lambda _settings: {
            "worker_configured": False,
            "worker_local": False,
            "worker_restyle_available": False,
            "worker_model": "",
            "worker_error": None,
        },
    )
    offline = _settings(tmp_path / "offline")
    with TestClient(create_app(offline)) as client:
        unavailable = client.post(
            "/api/restyle/clips/ai",
            data={"prompt": "watercolor"},
            files={"file": ("clip.mp4", b"fake-mp4", "video/mp4")},
        )
        assert unavailable.status_code == 422
        detail = unavailable.json()["detail"].lower()
        assert "needs local restyle worker" in detail
        assert "no fake ai restyle" in detail


def test_interpreter_translate_uses_worker_seamless_model_when_available(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    monkeypatch.setattr(
        interpreter_service,
        "worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_interpreter_available": True,
            "worker_model": "facebook/seamless-m4t-v2-large",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(local_worker, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    monkeypatch.setattr(local_worker, "worker_headers", lambda _settings: {"X-Avatar-Token": "t"})
    calls = _patch_httpx(
        monkeypatch,
        lambda url, kwargs: FakeResponse(
            200,
            payload={
                "text": "Hola, amigo",
                "source_language": "en",
                "target_language": "es",
                "model": "facebook/seamless-m4t-v2-large",
                "generator": "worker-model",
                "label": "AI-generated",
                "streaming": False,
            },
        ),
    )
    with TestClient(create_app(settings)) as client:
        session = client.post("/api/interpreter/sessions", json={"source_language": "en", "target_language": "es"}).json()
        response = client.post(
            f"/api/interpreter/sessions/{session['id']}/translate",
            json={"text": "Hello friend"},
        )
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["translation"] == "Hola, amigo"
        assert body["translated_text"] == "Hola, amigo"
        assert body["provider"] == "worker-model"
        assert body["provider_label"] == "Local SeamlessM4T translation (utterance-level)"
        assert body["fallback"] is False
        assert body["fallback_kind"] == ""
        assert "utterance-level" in body["note"].lower()
        assert body["streaming_worker_available"] is True
        assert calls and calls[0][0] == "http://127.0.0.1:8793/v1/interpreter"
        assert calls[0][1]["data"] == {"text": "Hello friend", "source_language": "en", "target_language": "es"}


def test_express_clip_uses_worker_and_serves_mp4(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    mp4 = b"\x00\x00\x00\x18ftypmp42" + b"x" * 200
    monkeypatch.setattr(
        express_service,
        "worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_express_available": True,
            "worker_model": "Local landmark expression warp (MediaPipe + OpenCV)",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(express_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    calls = _patch_httpx(monkeypatch, lambda url, kwargs: FakeResponse(200, content=mp4))
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/express/info").json()
        assert info["available"] is True
        assert "landmark" in info["label"].lower()
        response = client.post(
            "/api/express/clips",
            data={"prompt": "  warm smile  "},
            files={
                "media": ("photo.png", _png_bytes(), "image/png"),
                "audio": ("line.wav", _wav_bytes(), "audio/wav"),
            },
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["id"].startswith("exp-")
        assert body["video_url"] == f"/api/express/clips/{body['id']}"
        assert body["download_url"] == f"/api/express/clips/{body['id']}?download=1"
        assert "heuristic" in body["note"].lower()
        assert body["audio_muxed"] is True
        assert calls[0][0] == "http://127.0.0.1:8793/v1/express"
        assert set(calls[0][1]["files"]) == {"media", "audio"}
        assert calls[0][1]["data"]["prompt"] == "warm smile"
        video = client.get(body["video_url"])
        assert video.status_code == 200
        assert video.content == mp4
        listing = client.get("/api/express/clips").json()["clips"]
        assert [item["id"] for item in listing] == [body["id"]]
        assert client.get("/api/express/clips/exp-missing").status_code == 404

    def failing(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        del url, kwargs
        return FakeResponse(503, payload={"detail": "No face was detected"})

    _patch_httpx(monkeypatch, failing)
    with TestClient(create_app(settings)) as client:
        failed = client.post(
            "/api/express/clips",
            files={"media": ("photo.png", _png_bytes(), "image/png")},
        )
        assert failed.status_code == 422
        assert "no face" in failed.json()["detail"].lower()


def test_gaze_clip_uses_worker_for_image_and_video(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    png = _png_bytes((20, 30, 40))
    mp4 = b"\x00\x00\x00\x18ftypmp42" + b"x" * 200

    class GazeResponse(FakeResponse):
        def __init__(self, status_code: int = 200, payload: Any = None, content: bytes = b"", content_type: str = "") -> None:
            super().__init__(status_code, payload, content)
            self.headers = {"content-type": content_type}

    def gaze_handler(url: str, kwargs: dict[str, Any]) -> GazeResponse:
        del url
        if kwargs["files"]["media"][0].endswith(".mp4"):
            return GazeResponse(200, content=mp4, content_type="video/mp4")
        return GazeResponse(200, content=png, content_type="image/png")

    monkeypatch.setattr(
        gaze_service,
        "worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_gaze_available": True,
            "worker_model": "Local geometric gaze warp (MediaPipe iris + OpenCV)",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(gaze_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    calls = _patch_httpx(monkeypatch, gaze_handler)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/gaze/info").json()
        assert info["available"] is True
        assert "directions" in info and "camera" in info["directions"]
        image = client.post(
            "/api/gaze/clips",
            data={"direction": "camera"},
            files={"media": ("presenter.png", _png_bytes(), "image/png")},
        )
        assert image.status_code == 201, image.text
        image_body = image.json()
        assert image_body["id"].startswith("gzc-")
        assert image_body["kind"] == "image"
        assert image_body["image_url"] == f"/api/gaze/clips/{image_body['id']}"
        assert calls[0][0] == "http://127.0.0.1:8793/v1/gaze"
        assert calls[0][1]["data"]["direction"] == "camera"
        served = client.get(image_body["image_url"])
        assert served.status_code == 200
        assert served.headers["content-type"].startswith("image/png")
        assert served.content == png

        video = client.post(
            "/api/gaze/clips",
            data={"direction": "left"},
            files={"media": ("clip.mp4", b"fake-mp4", "video/mp4")},
        )
        assert video.status_code == 201, video.text
        video_body = video.json()
        assert video_body["kind"] == "video"
        assert video_body["video_url"] == f"/api/gaze/clips/{video_body['id']}"
        served_video = client.get(video_body["video_url"])
        assert served_video.status_code == 200
        assert served_video.headers["content-type"].startswith("video/mp4")
        assert served_video.content == mp4
        bad_direction = client.post(
            "/api/gaze/clips",
            data={"direction": "sideways"},
            files={"media": ("presenter.png", _png_bytes(), "image/png")},
        )
        assert bad_direction.status_code == 422
        assert client.get("/api/gaze/clips/gzc-missing").status_code == 404


def test_erase_video_endpoint_uses_worker_and_stores_mp4(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    mp4 = b"\x00\x00\x00\x18ftypmp42" + b"x" * 200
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
    monkeypatch.setattr(erase_service, "worker_headers", lambda _settings: {"X-Avatar-Token": "t"})
    calls = _patch_httpx(monkeypatch, lambda url, kwargs: FakeResponse(200, content=mp4))
    with TestClient(create_app(settings)) as client:
        missing_mask = client.post(
            "/api/erase/videos",
            files={"video": ("clip.mp4", b"fake-video", "video/mp4")},
        )
        assert missing_mask.status_code == 422
        assert "mask image is required" in missing_mask.json()["detail"].lower()
        assert calls == []
        response = client.post(
            "/api/erase/videos",
            files={
                "video": ("clip.mp4", b"fake-video", "video/mp4"),
                "mask": ("mask.png", _png_bytes((255, 255, 255)), "image/png"),
            },
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["id"].startswith("erv-")
        assert body["video_url"] == f"/api/erase/videos/{body['id']}"
        assert body["download_url"] == f"/api/erase/videos/{body['id']}/download"
        assert "per-frame" in body["label"].lower()
        assert "static mask" in body["note"].lower()
        assert calls[0][0] == "http://127.0.0.1:8793/v1/erase/video"
        assert set(calls[0][1]["files"]) == {"video", "mask"}
        video = client.get(body["video_url"])
        assert video.status_code == 200
        assert video.content == mp4
        listing = client.get("/api/erase/videos").json()["videos"]
        assert [item["id"] for item in listing] == [body["id"]]
        assert client.get("/api/erase/videos/erv-missing").status_code == 404


def test_capture_reconstruction_uses_worker_and_stores_glb(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)

    class BinaryResponse(FakeResponse):
        def __init__(self, status_code: int = 200, payload: Any = None, content: bytes = b"", headers: dict[str, str] | None = None) -> None:
            super().__init__(status_code, payload, content)
            self.headers = headers or {}

    glb = b"glTF" + b"x" * 200
    monkeypatch.setattr(
        capture_service,
        "reconstruct_worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_capture_available": True,
            "worker_model": "depth-anything/Depth-Anything-V2-Small-hf",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(capture_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    monkeypatch.setattr(capture_service, "worker_headers", lambda _settings: {"X-Avatar-Token": "t"})
    calls = _patch_httpx(
        monkeypatch,
        lambda url, kwargs: BinaryResponse(200, content=glb, headers={"x-capture-points": "4096", "x-capture-views": "2"}),
    )
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/capture/info").json()
        assert info["reconstruction_available"] is True
        assert "depth" in info["reconstruction_note"].lower()
        space = client.post(
            "/api/capture/spaces",
            data={"title": "Garden"},
            files=[
                ("photos", ("a.png", _png_bytes(), "image/png")),
                ("photos", ("b.png", _png_bytes((10, 20, 30)), "image/png")),
            ],
        )
        assert space.status_code == 201, space.text
        space_id = space.json()["id"]
        response = client.post(f"/api/capture/spaces/{space_id}/reconstruct")
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["space_id"] == space_id
        assert body["format"] == "glb"
        assert body["point_count"] == 4096
        assert body["view_count"] == 2
        assert "depth" in body["note"].lower()
        assert "not colmap" in body["note"].lower() or "not colmap/sfm" in body["note"].lower()
        assert calls[0][0] == "http://127.0.0.1:8793/v1/capture/reconstruct"
        assert len(calls[0][1]["files"]) == 2
        glb_response = client.get(body["url"])
        assert glb_response.status_code == 200
        assert glb_response.content == glb
        assert glb_response.headers["content-type"].startswith("model/gltf-binary")
        download = client.get(body["download_url"])
        assert download.status_code == 200
        assert download.content == glb
        assert client.post("/api/capture/spaces/cap-missing/reconstruct").status_code == 404

    monkeypatch.setattr(
        capture_service,
        "reconstruct_worker_status",
        lambda _settings: {
            "worker_configured": False,
            "worker_local": False,
            "worker_capture_available": False,
            "worker_model": "",
            "worker_error": None,
        },
    )
    offline = _settings(tmp_path / "offline")
    with TestClient(create_app(offline)) as client:
        space = client.post("/api/capture/spaces", files=[("photos", ("a.png", _png_bytes(), "image/png"))]).json()
        failed = client.post(f"/api/capture/spaces/{space['id']}/reconstruct")
        assert failed.status_code == 422
        assert "needs a local capture worker" in failed.json()["detail"].lower()


def test_avatar3d_clip_uses_heuristic_worker_and_serves_mp4(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    mp4 = b"\x00\x00\x00\x18ftypmp42" + b"x" * 200
    monkeypatch.setattr(
        avatar3d_service,
        "rigged_worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_avatar3d_available": True,
            "worker_model": "Local 2.5D avatar animation (landmark warp heuristic)",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(avatar3d_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    monkeypatch.setattr(avatar3d_service, "worker_headers", lambda _settings: {"X-Avatar-Token": "t"})
    calls = _patch_httpx(monkeypatch, lambda url, kwargs: FakeResponse(200, content=mp4))
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/avatar-3d/info").json()
        assert info["rigged_avatar_available"] is True
        assert info["viewer"]["rigged_animation"] is True
        assert info["viewer"]["rigged_animation_kind"] == "2.5d-heuristic"
        assert "2.5d" in info["rigged_note"].lower()
        response = client.post(
            "/api/avatar-3d/clips",
            data={"prompt": "gentle nod"},
            files={"image": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["id"].startswith("avc-")
        assert body["video_url"] == f"/api/avatar-3d/clips/{body['id']}"
        assert body["download_url"] == f"/api/avatar-3d/clips/{body['id']}?download=1"
        assert "2.5d" in body["label"].lower()
        assert "not a rigged 3d mesh" in body["note"].lower()
        assert calls[0][0] == "http://127.0.0.1:8793/v1/avatar3d"
        assert calls[0][1]["data"]["prompt"] == "gentle nod"
        clip = client.get(body["video_url"])
        assert clip.status_code == 200
        assert clip.content == mp4
        listing = client.get("/api/avatar-3d/clips").json()["clips"]
        assert [item["id"] for item in listing] == [body["id"]]
        assert client.get("/api/avatar-3d/clips/avc-missing").status_code == 404

    monkeypatch.setattr(
        avatar3d_service,
        "rigged_worker_status",
        lambda _settings: {
            "worker_configured": False,
            "worker_local": False,
            "worker_avatar3d_available": False,
            "worker_model": "",
            "worker_error": None,
        },
    )
    offline = _settings(tmp_path / "offline")
    with TestClient(create_app(offline)) as client:
        failed = client.post(
            "/api/avatar-3d/clips",
            files={"image": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert failed.status_code == 422
        assert "needs local avatar-3d worker" in failed.json()["detail"].lower()


def test_duplex_turn_uses_local_omni_worker_when_available(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    monkeypatch.setattr(
        duplex_service,
        "worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_omni_available": True,
            "worker_model": "Qwen/Qwen2.5-Omni-7B",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(duplex_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    monkeypatch.setattr(duplex_service, "worker_headers", lambda _settings: {"X-Avatar-Token": "t"})
    calls = _patch_httpx(
        monkeypatch,
        lambda url, kwargs: FakeResponse(
            200,
            payload={
                "reply": "Omni says hello back",
                "text": "Omni says hello back",
                "label": "AI-generated",
                "generator": "worker-model",
                "model": "Qwen/Qwen2.5-Omni-7B",
                "mode": "turn-based-omni",
                "streaming": False,
                "local_only": True,
                "note": "Local Qwen2.5-Omni reply in turn-based mode.",
            },
        ),
    )
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/duplex/info").json()
        assert info["full_duplex_available"] is True
        assert "qwen2.5-omni" in info["note"].lower()
        session = client.post("/api/duplex/sessions", json={"persona_name": "Mira", "language": "en"}).json()
        response = client.post(f"/api/duplex/sessions/{session['id']}/turn", data={"text": "Hello Omni"})
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["reply"] == "Omni says hello back"
        assert body["provider"] == "worker-omni"
        assert body["full_duplex_available"] is True
        assert "not full-duplex streaming" in body["note"].lower()
        assert calls and calls[0][0] == "http://127.0.0.1:8793/v1/omni"
        assert calls[0][1]["data"]["text"] == "Hello Omni"
        assert "Mira" in calls[0][1]["data"]["system_prompt"]
        assert calls[0][1]["files"] is None


def test_dress_tryon_uses_worker_and_serves_png(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    result_png = _png_bytes((10, 20, 30))
    monkeypatch.setattr(
        dress_service,
        "worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_dress_available": True,
            "worker_model": "Local cutout overlay try-on + MediaPipe pose",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(dress_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    calls = _patch_httpx(monkeypatch, lambda url, kwargs: FakeResponse(200, content=result_png))
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/dress/info").json()
        assert info["available"] is True
        response = client.post(
            "/api/dress/tryons",
            files={
                "person": ("person.png", _png_bytes(), "image/png"),
                "garment": ("shirt.png", _png_bytes((10, 120, 220)), "image/png"),
            },
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["id"].startswith("drt-")
        assert body["image_url"] == f"/api/dress/tryons/{body['id']}"
        assert "geometric" in body["label"].lower()
        assert calls and calls[0][0] == "http://127.0.0.1:8793/v1/dress"
        assert set(calls[0][1]["files"]) == {"person", "garment"}
        image = client.get(body["image_url"])
        assert image.status_code == 200
        assert image.content == result_png
        listing = client.get("/api/dress/tryons").json()["tryons"]
        assert [item["id"] for item in listing] == [body["id"]]
        assert client.get("/api/dress/tryons/drt-missing").status_code == 404

    def failing(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        del url, kwargs
        return FakeResponse(503, payload={"detail": "Try-on failed: EngineError"})

    _patch_httpx(monkeypatch, failing)
    with TestClient(create_app(settings)) as client:
        failed = client.post(
            "/api/dress/tryons",
            files={
                "person": ("person.png", _png_bytes(), "image/png"),
                "garment": ("shirt.png", _png_bytes((10, 120, 220)), "image/png"),
            },
        )
        assert failed.status_code == 422
        assert "try-on failed" in failed.json()["detail"].lower()


def test_relight_uses_local_iclight_worker_when_available(tmp_path: Path, monkeypatch: Any) -> None:
    settings = _settings(tmp_path)
    relit_png = _png_bytes((240, 190, 120), (32, 24))
    monkeypatch.setattr(
        relight_service,
        "worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_relight_available": True,
            "worker_model": "IC-Light SD1.5 fc",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(relight_service, "worker_base_url", lambda _settings: "http://127.0.0.1:8793")
    monkeypatch.setattr(relight_service, "worker_headers", lambda _settings: {"X-Avatar-Token": "t"})
    calls = _patch_httpx(monkeypatch, lambda url, kwargs: FakeResponse(200, content=relit_png))
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/relight/presets").json()
        assert info["neural_available"] is True
        assert info["label"] == relight_service.NEURAL_LABEL
        response = client.post(
            "/api/relight/images",
            data={"preset": "golden", "prompt": "warm sunset rim light"},
            files={"image": ("room.png", _png_bytes(), "image/png")},
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["method"] == "iclight"
        assert body["label"] == relight_service.NEURAL_LABEL
        assert body["prompt"] == "warm sunset rim light"
        assert calls and calls[0][0] == "http://127.0.0.1:8793/v1/relight"
        assert set(calls[0][1]["files"]) == {"image"}
        stored = settings.home / "relight" / "images" / f"{body['id']}.png"
        assert stored.read_bytes() == relit_png

    def failing(url: str, kwargs: dict[str, Any]) -> FakeResponse:
        del url, kwargs
        return FakeResponse(503, payload={"detail": "IC-Light failed"})

    _patch_httpx(monkeypatch, failing)
    with TestClient(create_app(settings)) as client:
        fallback = client.post(
            "/api/relight/images",
            data={"preset": "warm"},
            files={"image": ("room.png", _png_bytes(), "image/png")},
        )
        assert fallback.status_code == 201, fallback.text
        body = fallback.json()
        assert body["method"] == "pillow-grade"
        assert "ic-light worker fallback" in body["note"].lower()
