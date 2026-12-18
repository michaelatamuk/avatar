from __future__ import annotations

from pathlib import Path

from conftest import FakeTTS, make_client
from fastapi.testclient import TestClient


def test_health_and_capabilities(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["version"] == "0.1.0"
    assert body["capabilities"]["stt"] is True
    assert body["capabilities"]["tts"] is True
    assert body["capabilities"]["lipsync"] is False
    assert body["capabilities"]["voice_clone"] is False
    assert body["models"]["stt"]["state"] == "ready"
    assert body["models"]["tts"]["state"] == "ready"


def test_voices_lists_qwen3_presets(client: TestClient) -> None:
    response = client.get("/v1/voices")
    assert response.status_code == 200
    body = response.json()
    assert body["default_voice"] == "vivian"
    voice_ids = {voice["id"] for voice in body["voices"]}
    assert {"vivian", "serena", "aiden", "ryan"}.issubset(voice_ids)
    languages = body["voices"][0]["languages"]
    assert {"en", "ru", "zh"}.issubset(set(languages))
    assert all(voice["clone"] is False for voice in body["voices"])


def test_tts_returns_wav_and_passes_language_and_voice() -> None:
    client, _, fake_tts = make_client()
    response = client.post(
        "/v1/tts", data={"text": "  Hello Avatar  ", "language": "en", "voice_id": "aiden"}
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("audio/wav")
    assert response.content == b"RIFFfake-wav-bytes"
    assert fake_tts.calls[0][0] == "Hello Avatar"
    assert fake_tts.calls[0][1] == "en"
    assert fake_tts.calls[0][2] == "aiden"
    assert fake_tts.calls[0][3] is None


def test_tts_reference_audio_is_temporary() -> None:
    client, _, fake_tts = make_client()
    response = client.post(
        "/v1/tts",
        data={"text": "Hi", "language": "ru"},
        files={"reference_audio": ("voice.wav", b"RIFFsample", "audio/wav")},
    )
    assert response.status_code == 200
    _, language, _, reference_path = fake_tts.calls[0]
    assert language == "ru"
    assert reference_path is not None
    assert not reference_path.exists()


def test_tts_validation_and_size_limits() -> None:
    client, _, _ = make_client(max_audio_bytes=8, max_tts_chars=10)
    empty = client.post("/v1/tts", data={"text": "   ", "language": "en"})
    assert empty.status_code == 422
    too_long = client.post("/v1/tts", data={"text": "x" * 11, "language": "en"})
    assert too_long.status_code == 422
    big_ref = client.post(
        "/v1/tts",
        data={"text": "Hi", "language": "en"},
        files={"reference_audio": ("voice.wav", b"0123456789", "audio/wav")},
    )
    assert big_ref.status_code == 413


def test_stt_transcribes_upload(client: TestClient) -> None:
    response = client.post("/v1/stt", files={"audio": ("speech.webm", b"fake-audio", "audio/webm")})
    assert response.status_code == 200
    body = response.json()
    assert body["text"] == "hello from fake stt"
    assert body["language"] == "en"
    assert body["duration_seconds"] == 1.5


def test_stt_rejects_bad_type_empty_and_large() -> None:
    client, _, _ = make_client(max_audio_bytes=4)
    bad_type = client.post("/v1/stt", files={"audio": ("notes.txt", b"hello", "text/plain")})
    assert bad_type.status_code == 415
    empty = client.post("/v1/stt", files={"audio": ("speech.webm", b"", "audio/webm")})
    assert empty.status_code == 400
    large = client.post("/v1/stt", files={"audio": ("speech.webm", b"12345", "audio/webm")})
    assert large.status_code == 413


def test_warmup_loads_fakes_once() -> None:
    from avatar_worker.config import WorkerSettings
    from avatar_worker.service import WorkerService

    settings = WorkerSettings(device="cpu", _env_file=None)  # type: ignore[call-arg]
    stt = FakeTTS()
    tts = FakeTTS()
    service = WorkerService(settings, stt_engine=stt, tts_engine=tts)  # type: ignore[arg-type]
    service._stt_state.state = "not_loaded"
    service._tts_state.state = "not_loaded"
    service.warmup()
    service.warmup()
    assert stt.loaded == 1
    assert tts.loaded == 1
    health = service.health()
    assert health.models["stt"].state == "ready"
    assert health.models["tts"].state == "ready"


def test_token_auth_when_configured() -> None:
    client, _, _ = make_client(token="secret-token")
    assert client.get("/health").status_code == 401
    assert client.get("/v1/voices").status_code == 401
    assert client.post("/v1/tts", data={"text": "hi", "language": "en"}).status_code == 401
    headers = {"X-Avatar-Token": "secret-token"}
    assert client.get("/health", headers=headers).status_code == 200
    assert client.get("/v1/voices", headers=headers).status_code == 200
    ok = client.post("/v1/tts", data={"text": "hi", "language": "en"}, headers=headers)
    assert ok.status_code == 200


def test_engine_failure_is_bounded() -> None:
    class ExplodingTTS(FakeTTS):
        def synthesize(
            self,
            text: str,
            language: str,
            voice_id: str = "default",
            reference_audio_path: Path | None = None,
        ) -> bytes:
            raise RuntimeError("boom secret details")

    client, _, _ = make_client(tts=ExplodingTTS())
    response = client.post("/v1/tts", data={"text": "Hi", "language": "en"})
    assert response.status_code == 503
    assert "secret details" not in response.text
