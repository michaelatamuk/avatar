from __future__ import annotations

import io
import math
import wave
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from avatar.api import get_llm, get_voice
from avatar.app import create_app
from avatar.config import Settings
from avatar.services import duplex as duplex_service
from avatar.services import express as express_service
from avatar.services import gaze as gaze_service
from avatar.services import sense as sense_service
from avatar.services.llm import LLMError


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


def _wav_bytes(seconds: float = 0.3, frequency: float = 330.0, amplitude: float = 0.15) -> bytes:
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


class FailingLLM:
    name = "failing"
    model = "failing"
    is_mock = False

    def complete(self, messages: list[object]) -> str:
        raise LLMError("provider down")


class FakeVoice:
    configured = True

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, str]] = []
        self.transcribe_calls: list[tuple[bytes, str, str]] = []
        self.audio = _wav_bytes()
        self.transcript = "Spoken hello"

    def synthesize(self, text: str, language: str = "en", voice_id: str = "default") -> bytes:
        self.calls.append((text, language, voice_id))
        return self.audio

    def transcribe(self, audio: bytes, filename: str, content_type: str) -> dict[str, object]:
        self.transcribe_calls.append((audio, filename, content_type))
        return {"text": self.transcript, "language": "en", "duration_seconds": 0.3}


# ---------------------------------------------------------------- Wave 3 registry batch 3


def test_wave3_registry_includes_batch3_capabilities(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        response = client.get("/api/wave3/info")
        assert response.status_code == 200, response.text
        body = response.json()
    capabilities = {item["id"]: item for item in body["capabilities"]}
    assert {"express", "gaze", "duplex"}.issubset(set(capabilities))
    assert capabilities["express"]["worker_required"] is True
    assert capabilities["express"]["available"] is False
    assert "expression/emo-style worker" in capabilities["express"]["note"].lower()
    assert capabilities["express"]["endpoints"] == [
        "GET /api/express/info",
        "POST /api/express/clips",
        "GET /api/express/clips",
        "GET /api/express/clips/{clip_id}",
    ]
    assert capabilities["gaze"]["worker_required"] is True
    assert capabilities["gaze"]["available"] is False
    assert "gaze/deepvog-style worker" in capabilities["gaze"]["note"].lower()
    assert capabilities["gaze"]["endpoints"] == [
        "GET /api/gaze/info",
        "POST /api/gaze/clips",
        "GET /api/gaze/clips",
        "GET /api/gaze/clips/{clip_id}",
    ]
    assert capabilities["duplex"]["worker_required"] is True
    assert capabilities["duplex"]["available"] is False
    assert capabilities["duplex"]["fallback_available"] is True
    assert "turn-based" in capabilities["duplex"]["note"].lower()
    assert "omni" in capabilities["duplex"]["note"].lower()
    assert "POST /api/duplex/sessions" in capabilities["duplex"]["endpoints"]
    assert "POST /api/sense/analyze-audio" in capabilities["sense"]["endpoints"]
    assert "POST /api/sense/analyze-face" in capabilities["sense"]["endpoints"]
    for item in capabilities.values():
        assert item["local_only"] is True


# ---------------------------------------------------------------- Express


def test_express_info_and_honest_422_without_worker(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/express/info")
        assert info.status_code == 200, info.text
        body = info.json()
        assert body["available"] is False
        assert body["worker_required"] is True
        assert body["needs_local_express_worker"] is True
        assert body["local_only"] is True
        assert body["media_types"] == ["video", "image"]
        assert "needs local expression/emo-style worker" in body["note"].lower()

        image = client.post(
            "/api/express/clips",
            files={"media": ("portrait.png", _png_bytes(), "image/png")},
            data={"prompt": "smile"},
        )
        assert image.status_code == 422
        detail = image.json()["detail"].lower()
        assert "needs local expression/emo-style worker" in detail
        assert "no fake expression clip" in detail

        video = client.post(
            "/api/express/clips",
            files={"media": ("clip.mp4", b"fake-mp4-video-bytes", "video/mp4")},
        )
        assert video.status_code == 422
        video_detail = video.json()["detail"].lower()
        assert "needs local expression/emo-style worker" in video_detail
        assert "no fake expression clip" in video_detail
        assert not (settings.home / "express").exists()

        bad = client.post(
            "/api/express/clips",
            files={"media": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad.status_code == 422
        assert "readable image or video" in bad.json()["detail"].lower()
        empty = client.post(
            "/api/express/clips",
            files={"media": ("empty.png", b"", "image/png")},
        )
        assert empty.status_code == 422
        assert "upload a video or image" in empty.json()["detail"].lower()
        bad_video = client.post(
            "/api/express/clips",
            files={"media": ("clip.avi", b"fake-avi", "video/mp4")},
        )
        assert bad_video.status_code == 422
        assert "mp4" in bad_video.json()["detail"].lower()

        monkeypatch.setattr(
            express_service,
            "worker_status",
            lambda _settings: {
                "worker_configured": True,
                "worker_local": True,
                "worker_express_available": True,
                "worker_model": "fake-express",
                "worker_error": None,
            },
        )
        advertised = client.get("/api/express/info").json()
        assert advertised["available"] is True
        still_honest = client.post(
            "/api/express/clips",
            files={"media": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert still_honest.status_code == 422
        assert "needs local expression/emo-style worker" in still_honest.json()["detail"].lower()
        assert "no fake expression clip" in still_honest.json()["detail"].lower()
        assert not (settings.home / "express").exists()


# ---------------------------------------------------------------- Gaze


def test_gaze_info_and_honest_422_without_worker(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/gaze/info")
        assert info.status_code == 200, info.text
        body = info.json()
        assert body["available"] is False
        assert body["worker_required"] is True
        assert body["needs_local_gaze_worker"] is True
        assert body["local_only"] is True
        assert "needs local gaze/deepvog-style worker" in body["note"].lower()

        image = client.post(
            "/api/gaze/clips",
            files={"media": ("presenter.png", _png_bytes(), "image/png")},
        )
        assert image.status_code == 422
        detail = image.json()["detail"].lower()
        assert "needs local gaze/deepvog-style worker" in detail
        assert "no fake gaze-corrected clip" in detail

        video = client.post(
            "/api/gaze/clips",
            files={"media": ("clip.webm", b"fake-webm-video", "video/webm")},
        )
        assert video.status_code == 422
        assert "no fake gaze-corrected clip" in video.json()["detail"].lower()
        assert not (settings.home / "gaze").exists()

        bad = client.post(
            "/api/gaze/clips",
            files={"media": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad.status_code == 422
        assert "readable image or video" in bad.json()["detail"].lower()
        empty = client.post(
            "/api/gaze/clips",
            files={"media": ("empty.png", b"", "image/png")},
        )
        assert empty.status_code == 422
        assert "upload a video or image" in empty.json()["detail"].lower()

        monkeypatch.setattr(
            gaze_service,
            "worker_status",
            lambda _settings: {
                "worker_configured": True,
                "worker_local": True,
                "worker_gaze_available": True,
                "worker_model": "fake-gaze",
                "worker_error": None,
            },
        )
        assert client.get("/api/gaze/info").json()["available"] is True
        still_honest = client.post(
            "/api/gaze/clips",
            files={"media": ("presenter.png", _png_bytes(), "image/png")},
        )
        assert still_honest.status_code == 422
        assert "needs local gaze/deepvog-style worker" in still_honest.json()["detail"].lower()
        assert "no fake gaze-corrected clip" in still_honest.json()["detail"].lower()
        assert not (settings.home / "gaze").exists()


# ---------------------------------------------------------------- Sense audio/face gates


def test_sense_info_and_audio_face_honest_gates(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/sense/info")
        assert info.status_code == 200, info.text
        body = info.json()
        assert body["label"] == "Basic transcript heuristics"
        assert body["local_only"] is True
        assert body["worker_required"] is False
        assert "no audio/face model" in body["note"].lower()
        capabilities = body["capabilities"]
        assert capabilities["transcript"]["available"] is True
        assert capabilities["transcript"]["worker_required"] is False
        assert capabilities["audio_emotion"]["available"] is False
        assert capabilities["audio_emotion"]["worker_required"] is True
        assert capabilities["audio_emotion"]["needs_local_audio_worker"] is True
        assert "local audio emotion/prosody worker" in capabilities["audio_emotion"]["note"].lower()
        assert capabilities["face_signals"]["available"] is False
        assert capabilities["face_signals"]["worker_required"] is True
        assert capabilities["face_signals"]["needs_local_face_worker"] is True
        assert "local face-signals worker" in capabilities["face_signals"]["note"].lower()
        assert "POST /api/sense/analyze-audio" in body["endpoints"]
        assert "POST /api/sense/analyze-face" in body["endpoints"]

        audio = client.post(
            "/api/sense/analyze-audio",
            files={"audio": ("speech.wav", _wav_bytes(), "audio/wav")},
        )
        assert audio.status_code == 422
        audio_detail = audio.json()["detail"].lower()
        assert "needs local audio emotion/prosody worker" in audio_detail
        assert "no fake scores" in audio_detail
        bad_audio = client.post(
            "/api/sense/analyze-audio",
            files={"audio": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_audio.status_code == 422
        assert "audio must be" in bad_audio.json()["detail"].lower()
        empty_audio = client.post(
            "/api/sense/analyze-audio",
            files={"audio": ("empty.wav", b"", "audio/wav")},
        )
        assert empty_audio.status_code == 422
        assert "upload an audio clip" in empty_audio.json()["detail"].lower()

        face_image = client.post(
            "/api/sense/analyze-face",
            files={"media": ("face.png", _png_bytes(), "image/png")},
        )
        assert face_image.status_code == 422
        face_detail = face_image.json()["detail"].lower()
        assert "needs local face-signals worker" in face_detail
        assert "no fake face signals" in face_detail
        face_video = client.post(
            "/api/sense/analyze-face",
            files={"media": ("clip.mp4", b"fake-mp4-video", "video/mp4")},
        )
        assert face_video.status_code == 422
        assert "no fake face signals" in face_video.json()["detail"].lower()
        bad_face = client.post(
            "/api/sense/analyze-face",
            files={"media": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_face.status_code == 422
        assert "readable image or video" in bad_face.json()["detail"].lower()
        empty_face = client.post(
            "/api/sense/analyze-face",
            files={"media": ("empty.png", b"", "image/png")},
        )
        assert empty_face.status_code == 422
        assert "upload an image or video" in empty_face.json()["detail"].lower()

        monkeypatch.setattr(
            sense_service,
            "audio_worker_status",
            lambda _settings: {"worker_sense_audio_available": True, "worker_model": "fake-audio"},
        )
        monkeypatch.setattr(
            sense_service,
            "face_worker_status",
            lambda _settings: {"worker_sense_face_available": True, "worker_model": "fake-face"},
        )
        updated = client.get("/api/sense/info").json()
        assert updated["capabilities"]["audio_emotion"]["available"] is True
        assert updated["capabilities"]["face_signals"]["available"] is True
        still_audio = client.post(
            "/api/sense/analyze-audio",
            files={"audio": ("speech.wav", _wav_bytes(), "audio/wav")},
        )
        assert still_audio.status_code == 422
        assert "no fake scores" in still_audio.json()["detail"].lower()
        still_face = client.post(
            "/api/sense/analyze-face",
            files={"media": ("face.png", _png_bytes(), "image/png")},
        )
        assert still_face.status_code == 422
        assert "no fake face signals" in still_face.json()["detail"].lower()


# ---------------------------------------------------------------- Duplex / Omni


def test_duplex_info_reports_turn_based_fallback_honestly(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/duplex/info")
        assert info.status_code == 200, info.text
        body = info.json()
        assert body["local_only"] is True
        assert body["worker_required"] is True
        assert body["full_duplex_available"] is False
        assert body["needs_local_omni_worker"] is True
        assert body["fallback_available"] is True
        assert body["mode"] == "turn-based"
        assert "needs a local omni worker" in body["note"].lower()
        assert "turn-based" in body["note"].lower()
        assert "barge-in" in body["latency_note"].lower()
        assert "POST /api/duplex/sessions" in body["endpoints"]

        monkeypatch.setattr(
            duplex_service,
            "worker_status",
            lambda _settings: {
                "worker_configured": True,
                "worker_local": True,
                "worker_omni_available": True,
                "worker_model": "fake-omni",
                "worker_error": None,
            },
        )
        advertised = client.get("/api/duplex/info").json()
        assert advertised["full_duplex_available"] is True
        assert advertised["needs_local_omni_worker"] is False
        assert advertised["mode"] == "full-duplex"
        assert "turn-based" in advertised["note"].lower()
        assert "not full-duplex streaming" in advertised["note"].lower()


def test_duplex_text_and_audio_turns_use_local_pipeline(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    fake_voice = FakeVoice()
    app = create_app(settings)
    app.dependency_overrides[get_voice] = lambda: fake_voice
    with TestClient(app) as client:
        created = client.post("/api/duplex/sessions", json={"persona_name": "Mira", "language": "en", "voice_id": "aiden"})
        assert created.status_code == 201, created.text
        session = created.json()
        session_id = session["id"]
        assert session_id.startswith("dx-")
        assert session["persona_name"] == "Mira"
        assert session["voice_id"] == "aiden"
        assert session["turn_count"] == 0
        assert session["label"] == duplex_service.LABEL
        assert session["local_only"] is True
        assert "turn-based" in session["note"].lower()
        stored_path = settings.home / "duplex" / f"{session_id}.json"
        assert stored_path.is_file()

        turn = client.post(f"/api/duplex/sessions/{session_id}/turn", data={"text": "  Hello there  "})
        assert turn.status_code == 200, turn.text
        result = turn.json()
        assert result["session_id"] == session_id
        assert result["turn_id"].startswith("dt-")
        assert result["mode"] == "turn-based"
        assert result["full_duplex_available"] is False
        assert result["input_source"] == "text"
        assert result["transcript"] == "Hello there"
        assert result["text"] == "Hello there"
        assert "Hello there" in result["reply"]
        assert result["audio_available"] is True
        assert result["audio_url"] == f"/api/duplex/sessions/{session_id}/audio/{result['turn_id']}"
        assert "barge-in" in result["latency_note"].lower()
        assert "turn-based" in result["note"].lower()
        assert "needs a local omni worker" in result["note"].lower()
        assert isinstance(result["latency_ms"], int)
        assert result["turn_count"] == 1
        assert fake_voice.calls and fake_voice.calls[0][1] == "en" and fake_voice.calls[0][2] == "aiden"

        audio = client.get(result["audio_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"].startswith("audio/wav")
        assert audio.content[:4] == b"RIFF"
        wav_path = settings.home / "duplex" / "audio" / f"{result['turn_id']}.wav"
        assert wav_path.is_file()

        audio_turn = client.post(
            f"/api/duplex/sessions/{session_id}/turn",
            files={"audio": ("speech.wav", _wav_bytes(), "audio/wav")},
        )
        assert audio_turn.status_code == 200, audio_turn.text
        audio_body = audio_turn.json()
        assert audio_body["input_source"] == "audio"
        assert audio_body["transcript"] == "Spoken hello"
        assert "Spoken hello" in audio_body["reply"]
        assert audio_body["turn_count"] == 2
        assert fake_voice.transcribe_calls and fake_voice.transcribe_calls[0][1] == "speech.wav"

        saved = duplex_service.get_session(settings, session_id)
        assert saved["turn_count"] == 2
        assert [item["transcript"] for item in saved["turns"]] == ["Hello there", "Spoken hello"]

        empty = client.post(f"/api/duplex/sessions/{session_id}/turn", data={"text": "   "})
        assert empty.status_code == 422
        too_long = client.post(f"/api/duplex/sessions/{session_id}/turn", data={"text": "a" * 4001})
        assert too_long.status_code == 422
        empty_audio = client.post(
            f"/api/duplex/sessions/{session_id}/turn",
            files={"audio": ("speech.wav", b"", "audio/wav")},
        )
        assert empty_audio.status_code == 422
        missing_session = client.post("/api/duplex/sessions/dx-000000000000/turn", data={"text": "Hi"})
        assert missing_session.status_code == 404
        bad_id = client.post("/api/duplex/sessions/not-a-session/turn", data={"text": "Hi"})
        assert bad_id.status_code == 404
        assert client.get(f"/api/duplex/sessions/{session_id}/audio/dt-000000000000").status_code == 404
        assert client.get("/api/duplex/sessions/dx-000000000000/audio/dt-000000000000").status_code == 404


def test_duplex_turn_without_voice_worker_returns_text_with_honest_note(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        created = client.post("/api/duplex/sessions", json={})
        assert created.status_code == 201, created.text
        session_id = created.json()["id"]

        turn = client.post(f"/api/duplex/sessions/{session_id}/turn", data={"text": "Hello offline"})
        assert turn.status_code == 200, turn.text
        body = turn.json()
        assert "Hello offline" in body["reply"]
        assert body["audio_url"] is None
        assert body["audio_available"] is False
        assert "voice worker is not configured" in body["note"].lower()
        assert "text reply only" in body["note"].lower()
        assert not (settings.home / "duplex" / "audio").exists()

        audio_turn = client.post(
            f"/api/duplex/sessions/{session_id}/turn",
            files={"audio": ("speech.wav", _wav_bytes(), "audio/wav")},
        )
        assert audio_turn.status_code == 503
        assert "voice worker" in audio_turn.json()["detail"].lower()


def test_duplex_turn_returns_honest_503_when_llm_unavailable(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    app = create_app(settings)
    app.dependency_overrides[get_llm] = lambda: FailingLLM()
    with TestClient(app) as client:
        session_id = client.post("/api/duplex/sessions", json={}).json()["id"]
        response = client.post(f"/api/duplex/sessions/{session_id}/turn", data={"text": "Hello"})
        assert response.status_code == 503
        assert "llm reply unavailable: provider down" in response.json()["detail"].lower()
        assert not (settings.home / "duplex" / "audio").exists()


def test_duplex_turn_keeps_short_session_cap(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    fake_voice = FakeVoice()
    app = create_app(settings)
    app.dependency_overrides[get_voice] = lambda: fake_voice
    with TestClient(app) as client:
        session_id = client.post("/api/duplex/sessions", json={}).json()["id"]
        first_audio: str | None = None
        for index in range(duplex_service.MAX_TURNS + 2):
            response = client.post(f"/api/duplex/sessions/{session_id}/turn", data={"text": f"Turn {index}"})
            assert response.status_code == 200, response.text
            if index == 0:
                first_audio = response.json()["audio_url"]
        saved = duplex_service.get_session(settings, session_id)
        assert saved["turn_count"] == duplex_service.MAX_TURNS
        assert saved["turns"][0]["transcript"] == "Turn 2"
        assert saved["turns"][-1]["transcript"] == f"Turn {duplex_service.MAX_TURNS + 1}"
        assert first_audio is not None
        assert client.get(first_audio).status_code == 404
