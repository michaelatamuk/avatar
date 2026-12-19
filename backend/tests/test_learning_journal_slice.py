from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.coach import SCENARIOS
from avatar.services.learning import compare_pronunciation
from avatar.services.llm import ChatMessage, LLMError
from avatar.services.voice import VoiceUnavailable


class SliceVoice:
    def __init__(self) -> None:
        self.result: dict[str, object] = {"text": "the quick brown fox", "language": "en"}
        self.error: Exception | None = None

    def transcribe(
        self, data: bytes, filename: str = "", content_type: str = ""
    ) -> dict[str, object]:
        if self.error is not None:
            raise self.error
        return dict(self.result)


class SliceLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self) -> None:
        self.reply = (
            "Focus 1: open with the goal. Focus 2: ask about timing. "
            "Opening: What outcome matters most?"
        )
        self.fail = False
        self.calls: list[list[ChatMessage]] = []

    def complete(self, messages: list[ChatMessage]) -> str:
        self.calls.append(messages)
        if self.fail:
            raise LLMError("offline")
        return self.reply


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


def test_voice_and_text_journal_checkins_and_daily_recap(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    voice = SliceVoice()
    app = create_app(settings, voice=voice)  # type: ignore[arg-type]
    with TestClient(app) as client:
        text_entry = client.post(
            "/api/journal/check-ins", data={"text": "  Felt calm today  ", "mood": "calm"}
        )
        assert text_entry.status_code == 201
        body = text_entry.json()
        assert body["id"].startswith("note-journal-") and body["id"].endswith(".md")
        assert body["mood"] == "calm" and body["source"] == "text"
        assert (settings.home / "notes" / body["id"]).is_file()

        voice.result = {"text": "Evening voice reflection", "language": "en"}
        voice_entry = client.post(
            "/api/journal/check-ins",
            files={"audio": ("checkin.webm", b"audio", "audio/webm")},
            data={"mood": "tired"},
        )
        assert voice_entry.status_code == 201
        assert voice_entry.json()["source"] == "voice"
        assert voice_entry.json()["content"] == "Evening voice reflection"

        recap = client.get("/api/journal/recap")
        assert recap.status_code == 200
        data = recap.json()
        assert data["counts"]["journal_entries"] == 2
        assert len(data["journal_entries"]) == 2
        assert {entry["mood"] for entry in data["journal_entries"]} == {"calm", "tired"}
        assert "journal check-in" in data["summary"]
        assert client.get("/api/journal/recap?date=not-a-date").status_code == 422
        assert client.post("/api/journal/check-ins", data={"text": "   "}).status_code == 422
        assert (
            client.post(
                "/api/journal/check-ins",
                files={"audio": ("x.txt", b"x", "text/plain")},
            ).status_code
            == 415
        )
        voice.error = VoiceUnavailable("worker offline")
        assert (
            client.post(
                "/api/journal/check-ins",
                files={"audio": ("x.webm", b"audio", "audio/webm")},
            ).status_code
            == 503
        )


def test_read_along_coach_feedback_and_validation(tmp_path: Path) -> None:
    voice = SliceVoice()
    with TestClient(create_app(_settings(tmp_path), voice=voice)) as client:  # type: ignore[arg-type]
        exact = client.post(
            "/api/coach/read-along",
            files={"audio": ("read.webm", b"audio", "audio/webm")},
            data={"passage": "The quick brown fox."},
        )
        assert exact.status_code == 200
        body = exact.json()
        assert body["score"] == 100.0 and body["passed"] is True
        assert "Wonderful" in body["praise"]
        assert all(word["matched"] for word in body["words"])

        voice.result = {"text": "the quick fox", "language": "en"}
        partial = client.post(
            "/api/coach/read-along",
            files={"audio": ("read.wav", b"audio", "audio/wav")},
            data={"passage": "The quick brown fox."},
        ).json()
        assert partial["score"] == 75.0 and partial["passed"] is False
        assert partial["missing_words"] == ["brown"]
        assert "brown" in partial["next_focus"]

        assert compare_pronunciation("one two", "")["score"] == 0.0
        assert (
            client.post(
                "/api/coach/read-along",
                files={"audio": ("read.txt", b"x", "text/plain")},
                data={"passage": "Hello"},
            ).status_code
            == 415
        )
        assert (
            client.post(
                "/api/coach/read-along",
                files={"audio": ("read.webm", b"audio", "audio/webm")},
                data={"passage": "   "},
            ).status_code
            == 422
        )
        voice.error = VoiceUnavailable("worker offline")
        assert (
            client.post(
                "/api/coach/read-along",
                files={"audio": ("read.webm", b"audio", "audio/webm")},
                data={"passage": "Hello"},
            ).status_code
            == 503
        )


def test_skill_mastery_map_prerequisites_and_audit(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        initial = client.get("/api/coach/mastery").json()
        skills = {item["id"]: item for item in initial["skills"]}
        assert set(skills) == {"pronunciation", "vocabulary", "fluency", "confidence"}
        assert skills["pronunciation"]["locked"] is False
        assert skills["vocabulary"]["locked"] is True
        assert initial["levels"] == ["new", "practicing", "proficient", "mastered"]
        assert skills["pronunciation"]["level_name"] == "new"

        for _ in range(2):
            updated = client.post(
                "/api/coach/mastery/record", json={"skill": "pronunciation", "correct": True}
            )
        assert updated.status_code == 200
        skills = {item["id"]: item for item in updated.json()["skills"]}
        assert skills["pronunciation"]["attempts"] == 2
        assert skills["pronunciation"]["accuracy"] == 1.0
        assert skills["pronunciation"]["level"] == 2
        assert skills["vocabulary"]["locked"] is False

        miss = client.post(
            "/api/coach/mastery/record",
            json={"skill": "vocabulary", "correct": False, "error": "confused 'ship' and 'sheep'"},
        )
        skills = {item["id"]: item for item in miss.json()["skills"]}
        assert skills["vocabulary"]["attempts"] == 1
        assert skills["vocabulary"]["level"] == 1
        assert "sheep" in skills["vocabulary"]["last_error"]
        assert (
            client.post(
                "/api/coach/mastery/record", json={"skill": "unknown", "correct": True}
            ).status_code
            == 422
        )
        audit = client.get("/api/audit?event=mastery_recorded").json()
        assert len(audit) >= 3 and audit[0]["skill"] == "vocabulary"


def test_research_interview_scenario_and_warmup_brief(tmp_path: Path) -> None:
    assert "research-interview" in SCENARIOS
    app = create_app(_settings(tmp_path))
    llm = SliceLLM()
    app.state.llm = llm
    with TestClient(app) as client:
        ids = {item["id"] for item in client.get("/api/coach/scenarios").json()}
        assert "research-interview" in ids
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        response = client.post(
            "/api/coach/warmup",
            json={
                "persona_id": persona["id"],
                "context": "Agenda: renew the support contract; last call I interrupted too much.",
            },
        )
        assert response.status_code == 200
        body = response.json()
        assert body["brief"].startswith("Focus 1:") and body["characters"] == len(body["brief"])
        system_prompt = llm.calls[-1][0].content
        assert "warm-up brief" in system_prompt and "untrusted" in system_prompt
        assert llm.calls[-1][-1].content.startswith("Agenda: renew")
        assert (
            client.post(
                "/api/coach/warmup", json={"persona_id": persona["id"], "context": "   "}
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/coach/warmup", json={"persona_id": "missing", "context": "Agenda"}
            ).status_code
            == 404
        )
        llm.fail = True
        assert (
            client.post(
                "/api/coach/warmup", json={"persona_id": persona["id"], "context": "Agenda"}
            ).status_code
            == 502
        )
        audit = client.get("/api/audit?event=coach_warmup_generated").json()
        assert audit and audit[0]["persona_id"] == persona["id"]
