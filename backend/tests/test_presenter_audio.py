from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.voice import VoiceUnavailable


class AudioVoice:
    def __init__(self) -> None:
        self.transcribe_result: dict[str, object] = {
            "text": "Hello from the recording.  This is a test of the dubbing workflow.",
            "language": "en",
            "duration_seconds": 3.25,
        }
        self.transcribe_error: Exception | None = None
        self.calls: list[dict[str, object]] = []

    def transcribe(
        self, data: bytes, filename: str = "", content_type: str = ""
    ) -> dict[str, object]:
        if self.transcribe_error is not None:
            raise self.transcribe_error
        self.calls.append({"size": len(data), "filename": filename, "content_type": content_type})
        return dict(self.transcribe_result)

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        return b"RIFFwav"

    def lipsync(self, *args: object, **kwargs: object) -> bytes:
        return b"\x00\x00\x00\x18ftypmp42video"


def _client(tmp_path: Path, **extra: object) -> tuple[TestClient, AudioVoice, Settings]:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(extra)
    settings = Settings(**values)  # type: ignore[arg-type]
    voice = AudioVoice()
    app = create_app(settings, voice=voice)  # type: ignore[arg-type]
    return TestClient(app), voice, settings


def _persona_id(client: TestClient) -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"))


def test_presenter_from_audio_transcript_audio_and_video(tmp_path: Path) -> None:
    client, voice, _settings = _client(tmp_path)
    with client:
        persona_id = _persona_id(client)
        wav = b"RIFF" + b"\x00" * 40
        response = client.post(
            "/api/presenter/from-audio",
            files={"file": ("weekly-recording.wav", wav, "audio/wav")},
            data={"persona_id": persona_id},
        )
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["script"] == (
            "Hello from the recording. This is a test of the dubbing workflow."
        )
        assert body["source_chars"] == len(body["script"])
        assert body["title"] == "weekly-recording"
        assert body["language"] == "en"
        assert body["duration_seconds"] == 3.25
        assert voice.calls[-1] == {
            "size": len(wav),
            "filename": "weekly-recording.wav",
            "content_type": "audio/wav",
        }

        audit = client.get("/api/audit").json()
        transcribed = [entry for entry in audit if entry["event"] == "presenter_transcribed"]
        assert transcribed
        assert transcribed[0]["mode"] == "transcript"
        assert transcribed[0]["language"] == "en"
        assert transcribed[0]["source_chars"] == body["source_chars"]
        assert transcribed[0]["duration_seconds"] == 3.25
        assert "text" not in transcribed[0]

        # Generic content type falls back to the filename extension.
        generic = client.post(
            "/api/presenter/from-audio",
            files={"file": ("clip.mp3", b"mp3-bytes", "application/octet-stream")},
            data={"persona_id": persona_id},
        )
        assert generic.status_code == 200
        assert voice.calls[-1]["content_type"] == "audio/mpeg"
        assert generic.json()["title"] == "clip"
        # Video/WebM uploads (e.g. screen recordings) are accepted.
        webm = client.post(
            "/api/presenter/from-audio",
            files={"file": ("screen.webm", b"webm-bytes", "video/webm")},
            data={"persona_id": persona_id},
        )
        assert webm.status_code == 200
        assert voice.calls[-1]["content_type"] == "video/webm"


def test_presenter_from_audio_script_mode_and_truncation(tmp_path: Path) -> None:
    client, voice, _settings = _client(tmp_path)
    with client:
        persona_id = _persona_id(client)
        long_text = "word " * 800
        voice.transcribe_result = {
            "text": long_text,
            "language": "en",
            "duration_seconds": 420,
        }
        transcript = client.post(
            "/api/presenter/from-audio",
            files={"file": ("long.wav", b"wav", "audio/wav")},
            data={"persona_id": persona_id, "mode": "transcript"},
        )
        assert transcript.status_code == 200
        assert len(transcript.json()["script"]) == 2000
        assert transcript.json()["source_chars"] == len(" ".join(long_text.split()))

        voice.transcribe_result = {
            "text": "Raw transcript words for drafting.",
            "language": "ru",
            "duration_seconds": 2.0,
        }
        drafted = client.post(
            "/api/presenter/from-audio",
            files={"file": ("brief.m4a", b"m4a-bytes", "audio/mp4")},
            data={"persona_id": persona_id, "mode": "script", "style": "warm"},
        )
        assert drafted.status_code == 200, drafted.text
        body = drafted.json()
        assert body["script"]
        assert body["language"] == "ru"
        assert body["duration_seconds"] == 2.0
        audit = client.get("/api/audit").json()
        events = [entry["event"] for entry in audit]
        assert "presenter_transcribed" in events
        imported = [entry for entry in audit if entry["event"] == "presenter_source_imported"]
        assert imported and imported[0]["kind"] == "audio"
        assert imported[0]["duration_seconds"] == 2.0


def test_presenter_from_audio_validation_limits_and_worker_errors(tmp_path: Path) -> None:
    client, voice, _settings = _client(tmp_path)
    with client:
        persona_id = _persona_id(client)
        unsupported = client.post(
            "/api/presenter/from-audio",
            files={"file": ("notes.txt", b"hello", "text/plain")},
            data={"persona_id": persona_id},
        )
        assert unsupported.status_code == 415
        assert "unsupported" in unsupported.json()["detail"].lower()
        bad_ext = client.post(
            "/api/presenter/from-audio",
            files={"file": ("notes.txt", b"hello", "application/octet-stream")},
            data={"persona_id": persona_id},
        )
        assert bad_ext.status_code == 415
        empty = client.post(
            "/api/presenter/from-audio",
            files={"file": ("empty.wav", b"", "audio/wav")},
            data={"persona_id": persona_id},
        )
        assert empty.status_code == 400
        missing = client.post(
            "/api/presenter/from-audio",
            files={"file": ("clip.wav", b"wav", "audio/wav")},
            data={"persona_id": "missing"},
        )
        assert missing.status_code == 404
        assert (
            client.post(
                "/api/presenter/from-audio",
                files={"file": ("clip.wav", b"wav", "audio/wav")},
                data={"persona_id": persona_id, "mode": "summary"},
            ).status_code
            == 422
        )

        voice.transcribe_result = {"text": "   ", "language": "en"}
        silent = client.post(
            "/api/presenter/from-audio",
            files={"file": ("silence.wav", b"wav", "audio/wav")},
            data={"persona_id": persona_id},
        )
        assert silent.status_code == 422
        assert "no speech" in silent.json()["detail"].lower()

        voice.transcribe_error = VoiceUnavailable("voice worker unreachable (ConnectError)")
        unavailable = client.post(
            "/api/presenter/from-audio",
            files={"file": ("clip.wav", b"wav", "audio/wav")},
            data={"persona_id": persona_id},
        )
        assert unavailable.status_code == 503
        assert "unreachable" in unavailable.json()["detail"].lower()
    client.close()

    limited, _voice, _settings = _client(tmp_path / "limited", max_audio_upload_bytes=8)
    with limited:
        persona_id = _persona_id(limited)
        too_large = limited.post(
            "/api/presenter/from-audio",
            files={"file": ("big.wav", b"0123456789", "audio/wav")},
            data={"persona_id": persona_id},
        )
        assert too_large.status_code == 413
        assert "too large" in too_large.json()["detail"].lower()
