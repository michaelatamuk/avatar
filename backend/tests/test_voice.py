from __future__ import annotations

from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.voice import VoiceClient


def _settings(tmp_path: Path, **extra: object) -> Settings:
    data: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    data.update(extra)
    return Settings(**data)  # type: ignore[arg-type]


def test_voice_endpoints_unavailable_without_worker(client: TestClient) -> None:
    status = client.get("/api/voice/status")
    assert status.status_code == 200
    assert status.json() == {
        "configured": False,
        "available": False,
        "device": None,
        "stt": False,
        "tts": False,
        "lipsync": False,
        "voice_clone": False,
        "error": None,
    }
    tts = client.post("/api/tts", json={"text": "hello", "language": "en"})
    assert tts.status_code == 503
    stt = client.post("/api/stt", files={"audio": ("a.webm", b"abc", "audio/webm")})
    assert stt.status_code == 503


def test_voice_proxy_roundtrip_with_mock_transport(tmp_path: Path) -> None:
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        if request.url.path == "/health":
            return httpx.Response(
                200,
                json={
                    "status": "ok",
                    "device": "cuda",
                    "capabilities": {
                        "stt": True,
                        "tts": True,
                        "lipsync": False,
                        "voice_clone": True,
                    },
                },
            )
        if request.url.path == "/v1/tts":
            assert request.headers.get("X-Avatar-Token") == "wk-token"
            return httpx.Response(200, content=b"RIFFwav", headers={"content-type": "audio/wav"})
        if request.url.path == "/v1/stt":
            assert request.headers.get("X-Avatar-Token") == "wk-token"
            return httpx.Response(
                200,
                json={"text": "hello there", "language": "en", "duration_seconds": 2.0},
            )
        if request.url.path == "/v1/voices":
            return httpx.Response(
                200,
                json={
                    "voices": [
                        {
                            "id": "vivian",
                            "name": "Vivian — bright, youthful female",
                            "languages": ["en", "ru", "zh"],
                            "clone": False,
                        },
                        {
                            "id": "aiden",
                            "name": "Aiden — sunny, clear male",
                            "languages": ["en", "ru", "zh"],
                            "clone": False,
                        },
                    ],
                    "default_voice": "vivian",
                },
            )
        return httpx.Response(404)

    settings = _settings(tmp_path, worker_url="http://worker.test", worker_token="wk-token")
    voice = VoiceClient(settings, transport=httpx.MockTransport(handler))
    app = create_app(settings, voice=voice)
    with TestClient(app) as client:
        meta = client.get("/api/meta").json()
        assert meta["capabilities"]["voice"] is True
        assert meta["capabilities"]["speech_to_text"] is True

        status = client.get("/api/voice/status").json()
        assert status["available"] is True
        assert status["device"] == "cuda"
        assert status["stt"] is True and status["tts"] is True

        tts = client.post("/api/tts", json={"text": "Hello", "language": "en"})
        assert tts.status_code == 200
        assert tts.content == b"RIFFwav"
        assert tts.headers["content-type"].startswith("audio/wav")
        tts_request = next(r for r in captured if r.url.path == "/v1/tts")
        body = tts_request.content.decode("utf-8", "replace")
        assert "Hello" in body and "language" in body

        stt = client.post("/api/stt", files={"audio": ("speech.webm", b"fake-audio", "audio/webm")})
        assert stt.status_code == 200
        assert stt.json() == {
            "text": "hello there",
            "language": "en",
            "duration_seconds": 2.0,
        }


def test_voice_proxy_reports_worker_errors_and_unreachable(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/health":
            return httpx.Response(200, json={"device": "cuda", "capabilities": {}})
        return httpx.Response(503, json={"detail": "TTS model is not installed"})

    settings = _settings(tmp_path, worker_url="http://worker.test")
    app = create_app(settings, voice=VoiceClient(settings, transport=httpx.MockTransport(handler)))
    with TestClient(app) as client:
        status = client.get("/api/voice/status").json()
        assert status["available"] is True
        assert status["tts"] is False
        tts = client.post("/api/tts", json={"text": "Hi", "language": "en"})
        assert tts.status_code == 503
        assert tts.json()["detail"] == "TTS model is not installed"

    def failing(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    settings2 = _settings(tmp_path, worker_url="http://worker.test")
    app2 = create_app(
        settings2, voice=VoiceClient(settings2, transport=httpx.MockTransport(failing))
    )
    with TestClient(app2) as client2:
        status2 = client2.get("/api/voice/status").json()
        assert status2["available"] is False
        assert "unreachable" in status2["error"].lower()
        assert client2.post("/api/tts", json={"text": "Hi", "language": "en"}).status_code == 503


def test_stt_upload_validation(tmp_path: Path) -> None:
    settings = _settings(tmp_path, worker_url="http://worker.test", max_audio_upload_bytes=4)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"text": "unused"})

    app = create_app(settings, voice=VoiceClient(settings, transport=httpx.MockTransport(handler)))
    with TestClient(app) as client:
        bad = client.post("/api/stt", files={"audio": ("a.txt", b"hi", "text/plain")})
        assert bad.status_code == 415
        empty = client.post("/api/stt", files={"audio": ("a.webm", b"", "audio/webm")})
        assert empty.status_code == 400
        large = client.post("/api/stt", files={"audio": ("a.webm", b"12345", "audio/webm")})
        assert large.status_code == 413
        ok = client.post("/api/stt", files={"audio": ("a.webm", b"1234", "audio/webm")})
        assert ok.status_code == 200
        assert ok.json()["text"] == "unused"


def test_persona_video_lipsync_roundtrip(tmp_path: Path) -> None:
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        if request.url.path == "/v1/tts":
            return httpx.Response(200, content=b"RIFFwav")
        if request.url.path == "/v1/lipsync":
            body = request.content
            assert b'name="photo"' in body
            assert b'name="audio"' in body
            return httpx.Response(200, content=b"\x00\x00\x00\x18ftypmp42video")
        return httpx.Response(404)

    settings = _settings(tmp_path, worker_url="http://worker.test")
    app = create_app(settings, voice=VoiceClient(settings, transport=httpx.MockTransport(handler)))
    with TestClient(app) as client:
        personas = client.get("/api/personas").json()
        persona_id = personas[0]["id"]
        no_photo = client.post(
            f"/api/personas/{persona_id}/video",
            json={"text": "Hello", "language": "auto"},
        )
        assert no_photo.status_code == 400
        assert "photo" in no_photo.json()["detail"].lower()

        png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
        uploaded = client.post(
            f"/api/personas/{persona_id}/photo",
            files={"photo": ("face.png", png, "image/png")},
        )
        assert uploaded.status_code == 200

        response = client.post(
            f"/api/personas/{persona_id}/video",
            json={"text": "Привет, это видео-ответ.", "language": "auto"},
        )
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("video/mp4")
        assert response.content.startswith(b"\x00\x00\x00\x18ftyp")
        tts_request = next(r for r in captured if r.url.path == "/v1/tts")
        assert b"ru" in tts_request.content
        assert any(r.url.path == "/v1/lipsync" for r in captured)


def test_persona_video_reports_worker_lipsync_error(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/tts":
            return httpx.Response(200, content=b"RIFFwav")
        return httpx.Response(503, json={"detail": "MuseTalk is not available on this worker"})

    settings = _settings(tmp_path, worker_url="http://worker.test")
    app = create_app(settings, voice=VoiceClient(settings, transport=httpx.MockTransport(handler)))
    with TestClient(app) as client:
        persona_id = client.get("/api/personas").json()[0]["id"]
        client.post(
            f"/api/personas/{persona_id}/photo",
            files={"photo": ("face.png", b"\x89PNG\r\n\x1a\n", "image/png")},
        )
        response = client.post(
            f"/api/personas/{persona_id}/video", json={"text": "Hi", "language": "en"}
        )
        assert response.status_code == 503
        assert "MuseTalk" in response.json()["detail"]


def test_persona_voice_selection_is_used_for_tts_and_video(tmp_path: Path) -> None:
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        if request.url.path == "/v1/tts":
            return httpx.Response(200, content=b"RIFFmale")
        if request.url.path == "/v1/lipsync":
            return httpx.Response(200, content=b"\x00\x00\x00\x18ftypmp42")
        return httpx.Response(404)

    settings = _settings(tmp_path, worker_url="http://worker.test")
    app = create_app(settings, voice=VoiceClient(settings, transport=httpx.MockTransport(handler)))
    with TestClient(app) as client:
        created = client.post(
            "/api/personas",
            json={
                "name": "Man Face",
                "tagline": "male voice",
                "mode": "companion",
                "language": "auto",
                "system_prompt": "",
                "voice_id": "aiden",
            },
        ).json()
        persona_id = created["id"]
        assert created["voice_id"] == "aiden"

        tts = client.post(
            "/api/tts", json={"text": "Hello", "language": "en", "persona_id": persona_id}
        )
        assert tts.status_code == 200
        assert b"aiden" in captured[-1].content

        client.post(
            f"/api/personas/{persona_id}/photo",
            files={"photo": ("face.png", b"\x89PNG\r\n\x1a\n", "image/png")},
        )
        video = client.post(
            f"/api/personas/{persona_id}/video", json={"text": "Hello", "language": "en"}
        )
        assert video.status_code == 200
        video_tts = [r for r in captured if r.url.path == "/v1/tts"][-1]
        assert b"aiden" in video_tts.content


def test_voices_endpoint_falls_back_when_worker_unavailable(client: TestClient) -> None:
    response = client.get("/api/voices")
    assert response.status_code == 200
    assert response.json() == {"voices": [], "default_voice": "default"}


def test_voice_sample_upload_consent_transcribe_and_custom_tts(tmp_path: Path) -> None:
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        if request.url.path == "/v1/stt":
            assert b"voice_sample" in request.content or b"sample.wav" in request.content
            return httpx.Response(
                200, json={"text": "Hello, this is my voice sample.", "language": "en"}
            )
        if request.url.path == "/v1/tts":
            return httpx.Response(200, content=b"RIFFcloned")
        return httpx.Response(404)

    settings = _settings(tmp_path, worker_url="http://worker.test")
    app = create_app(settings, voice=VoiceClient(settings, transport=httpx.MockTransport(handler)))
    with TestClient(app) as client:
        persona_id = client.get("/api/personas").json()[0]["id"]
        wav = b"RIFF" + b"0" * 32
        no_consent = client.post(
            f"/api/personas/{persona_id}/voice",
            data={"consent": "false"},
            files={"voice_sample": ("sample.wav", wav, "audio/wav")},
        )
        assert no_consent.status_code == 400
        assert "consent" in no_consent.json()["detail"].lower()

        uploaded = client.post(
            f"/api/personas/{persona_id}/voice",
            data={"consent": "true"},
            files={"voice_sample": ("sample.wav", wav, "audio/wav")},
        )
        assert uploaded.status_code == 200
        assert uploaded.json()["voice_ready"] is True
        assert any(r.url.path == "/v1/stt" for r in captured)

        tts = client.post(
            "/api/tts",
            json={"text": "Hello again", "language": "en", "persona_id": persona_id},
        )
        assert tts.status_code == 200
        assert tts.content == b"RIFFcloned"
        tts_request = next(r for r in captured if r.url.path == "/v1/tts")
        body = tts_request.content
        assert b'name="reference_text"' in body
        assert b"Hello, this is my voice sample." in body
        assert b'name="reference_audio"' in body

        deleted = client.delete(f"/api/personas/{persona_id}/voice")
        assert deleted.status_code == 204
        persona = client.get(f"/api/personas/{persona_id}").json()
        assert persona["voice_ready"] is False
        plain = client.post("/api/tts", json={"text": "Hi", "language": "en"})
        assert plain.status_code == 200
        last_tts = captured[-1].content
        assert b'name="reference_audio"' not in last_tts


def test_voice_sample_rejects_bad_type_and_unavailable_worker(tmp_path: Path) -> None:
    settings = _settings(tmp_path, worker_url="http://worker.test")
    app = create_app(
        settings,
        voice=VoiceClient(
            settings,
            transport=httpx.MockTransport(
                lambda request: httpx.Response(503, json={"detail": "Voice worker unreachable"})
            ),
        ),
    )
    with TestClient(app) as client:
        persona_id = client.get("/api/personas").json()[0]["id"]
        bad = client.post(
            f"/api/personas/{persona_id}/voice",
            data={"consent": "true"},
            files={"voice_sample": ("notes.txt", b"nope", "text/plain")},
        )
        assert bad.status_code == 400
        unavailable = client.post(
            f"/api/personas/{persona_id}/voice",
            data={"consent": "true"},
            files={"voice_sample": ("sample.wav", b"RIFFwav", "audio/wav")},
        )
        assert unavailable.status_code == 503


def test_tts_request_validation(client: TestClient) -> None:
    empty = client.post("/api/tts", json={"text": "   ", "language": "en"})
    assert empty.status_code == 422
    too_long = client.post("/api/tts", json={"text": "x" * 2001, "language": "en"})
    assert too_long.status_code == 422
    # Ensure valid JSON shape is accepted by validation before worker availability check.
    valid_shape = client.post("/api/tts", json={"text": "hello", "language": "en"})
    assert valid_shape.status_code == 503
    assert "not configured" in valid_shape.json()["detail"]
