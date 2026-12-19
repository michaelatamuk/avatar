from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.coach import SCENARIOS
from avatar.services.llm import ChatMessage
from avatar.services.voice import VoiceUnavailable
from avatar.services.wellbeing import CLEAR_SPEECH_ADDENDUM


class FakePronunciationVoice:
    def __init__(self) -> None:
        self.result: dict[str, object] = {
            "text": "blue cat",
            "language": "en",
            "duration_seconds": 1.2,
        }
        self.error: Exception | None = None
        self.calls = 0

    def transcribe(
        self, data: bytes, filename: str = "", content_type: str = ""
    ) -> dict[str, object]:
        if self.error is not None:
            raise self.error
        self.calls += 1
        return dict(self.result)


class CaptureLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self) -> None:
        self.calls: list[list[ChatMessage]] = []

    def complete(self, messages: list[ChatMessage]) -> str:
        self.calls.append(messages)
        return "Short reply."


def _settings(tmp_path: Path, **extra: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(extra)
    return Settings(**values)  # type: ignore[arg-type]


def test_two_new_coach_scenarios_are_exposed(tmp_path: Path) -> None:
    assert {"scam-rehearsal", "message-verification"} <= set(SCENARIOS)
    scam = SCENARIOS["scam-rehearsal"]
    assert scam.rubric and scam.role and "never give real instructions" in scam.role.lower()
    verify = SCENARIOS["message-verification"]
    assert verify.rubric and verify.opening and verify.starters
    with TestClient(create_app(_settings(tmp_path))) as client:
        ids = {item["id"] for item in client.get("/api/coach/scenarios").json()}
        assert {"scam-rehearsal", "message-verification"} <= ids


def test_provider_presets_include_domestic_and_local_options(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        presets = client.get("/api/providers/presets").json()
        ids = {item["id"] for item in presets}
        assert {"deepseek", "qwen", "ollama", "llama-cpp"} <= ids
        assert all(item["base_url"].startswith("http") for item in presets)
        assert all("api_key" not in item for item in presets)
        assert any(item["local"] is True for item in presets)
        assert any(item["local"] is False for item in presets)


def test_pronunciation_feedback_exact_partial_and_errors(tmp_path: Path) -> None:
    voice = FakePronunciationVoice()
    app = create_app(_settings(tmp_path), voice=voice)  # type: ignore[arg-type]
    with TestClient(app) as client:
        exact = client.post(
            "/api/coach/pronunciation",
            files={"audio": ("take.webm", b"audio-bytes", "audio/webm")},
            data={"expected_text": "Blue cat!"},
        )
        assert exact.status_code == 200
        body = exact.json()
        assert body["score"] == 100.0
        assert body["matched_words"] == 2 and body["total_words"] == 2
        assert body["missing_words"] == [] and body["transcript"] == "blue cat"

        voice.result = {"text": "blue mat", "language": "en"}
        partial = client.post(
            "/api/coach/pronunciation",
            files={"audio": ("take.wav", b"audio-bytes", "audio/wav")},
            data={"expected_text": "blue cat"},
        ).json()
        assert partial["score"] == 50.0
        assert partial["missing_words"] == ["cat"]
        assert partial["extra_words"] == ["mat"]

        empty_text = client.post(
            "/api/coach/pronunciation",
            files={"audio": ("take.wav", b"audio-bytes", "audio/wav")},
            data={"expected_text": "   "},
        )
        assert empty_text.status_code == 422
        bad_type = client.post(
            "/api/coach/pronunciation",
            files={"audio": ("take.txt", b"hello", "text/plain")},
            data={"expected_text": "hello"},
        )
        assert bad_type.status_code == 415
        empty_audio = client.post(
            "/api/coach/pronunciation",
            files={"audio": ("take.wav", b"", "audio/wav")},
            data={"expected_text": "hello"},
        )
        assert empty_audio.status_code == 400
        voice.error = VoiceUnavailable("voice worker unreachable")
        unavailable = client.post(
            "/api/coach/pronunciation",
            files={"audio": ("take.wav", b"audio", "audio/wav")},
            data={"expected_text": "hello"},
        )
        assert unavailable.status_code == 503


def test_clear_speech_mode_prompt_addendum(tmp_path: Path) -> None:
    app = create_app(_settings(tmp_path))
    llm = CaptureLLM()
    app.state.llm = llm
    with TestClient(app) as client:
        assert client.get("/api/wellbeing").json()["clear_speech_mode"] is False
        enabled = client.put("/api/wellbeing/settings", json={"clear_speech_mode": True})
        assert enabled.status_code == 200
        assert enabled.json()["clear_speech_mode"] is True
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        conversation = client.post("/api/conversations", json={"persona_id": persona["id"]}).json()
        ok = client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "Hello there."},
        )
        assert ok.status_code == 200
        chat_calls = [
            call
            for call in llm.calls
            if "Clear-speech" in call[0].content or call[0].content.startswith("You are")
        ]
        assert any(CLEAR_SPEECH_ADDENDUM in call[0].content for call in llm.calls)
        llm.calls.clear()
        client.put("/api/wellbeing/settings", json={"clear_speech_mode": False})
        client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "Hello again."},
        )
        assert all(CLEAR_SPEECH_ADDENDUM not in call[0].content for call in llm.calls)
        assert chat_calls
