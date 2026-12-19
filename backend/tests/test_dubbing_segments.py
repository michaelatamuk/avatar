from __future__ import annotations

from pathlib import Path
from urllib.parse import unquote

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.llm import ChatMessage, LLMError
from avatar.services.presenter import split_segments

FAKE_VIDEO = b"\x00\x00\x00\x18ftypmp42preview"


class FakeVoice:
    def __init__(self) -> None:
        self.calls: list[str] = []
        self.lipsync_kwargs: list[dict[str, object]] = []

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.calls.append(text)
        return b"RIFFwav"

    def lipsync(self, *args: object, **kwargs: object) -> bytes:
        self.lipsync_kwargs.append(dict(kwargs))
        return FAKE_VIDEO


class FakeTranslator:
    name = "fake"
    model = "fake-translator"
    is_mock = False

    def __init__(self) -> None:
        self.calls: list[list[ChatMessage]] = []
        self.fail = False

    def complete(self, messages: list[ChatMessage]) -> str:
        self.calls.append(messages)
        if self.fail:
            raise LLMError("translator offline")
        return f"Перевод: {messages[-1].content}"


def _client(tmp_path: Path) -> tuple[TestClient, FakeVoice, FakeTranslator]:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        _env_file=None,  # type: ignore[call-arg]
    )
    voice = FakeVoice()
    app = create_app(settings, voice=voice)  # type: ignore[arg-type]
    translator = FakeTranslator()
    app.state.llm = translator
    return TestClient(app), voice, translator


def _persona_with_photo(client: TestClient) -> str:
    persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
    uploaded = client.post(
        f"/api/personas/{persona['id']}/photo",
        files={"photo": ("face.png", png, "image/png")},
    )
    assert uploaded.status_code == 200
    return str(persona["id"])


def test_split_segments_boundaries_estimates_and_limits() -> None:
    assert split_segments("   ") == []
    single = split_segments("Hello there.")
    assert single == [{"index": 1, "text": "Hello there.", "characters": 12, "est_seconds": 1.15}]

    script = (
        "Welcome to the show. Today we talk about three new features and how they help "
        "teams ship faster. Stick around for the live demo at the end!"
    )
    segments = split_segments(script)
    assert 2 <= len(segments) <= 12
    assert [item["index"] for item in segments] == list(range(1, len(segments) + 1))
    assert " ".join(str(item["text"]) for item in segments) == script
    for item in segments:
        assert item["characters"] == len(str(item["text"]))
        assert float(item["est_seconds"]) >= 1.0

    long_script = " ".join(f"Sentence number {index} is here." for index in range(1, 60))
    limited = split_segments(long_script)
    assert len(limited) <= 12
    assert all(str(item["text"]).strip() for item in limited)
    assert " ".join(str(item["text"]) for item in limited) == long_script


def test_presenter_segments_api_splits_and_validates(client: TestClient) -> None:
    with client:
        script = "First sentence here. Second sentence follows with a few more words!"
        response = client.post("/api/presenter/segments", json={"script": script})
        assert response.status_code == 200
        body = response.json()
        assert body["words_per_minute"] == 150
        assert [item["text"] for item in body["segments"]] == [
            "First sentence here.",
            "Second sentence follows with a few more words!",
        ]
        assert body["total_seconds"] == round(
            sum(item["est_seconds"] for item in body["segments"]), 2
        )
        assert body["segments"][0]["characters"] == len("First sentence here.")

        assert client.post("/api/presenter/segments", json={"script": "   "}).status_code == 422
        assert client.post("/api/presenter/segments", json={"script": ""}).status_code == 422
        assert (
            client.post("/api/presenter/segments", json={"script": "x" * 8001}).status_code == 422
        )


def test_presenter_segments_translate_aligned_with_glossary_and_audit(tmp_path: Path) -> None:
    client, _voice, translator = _client(tmp_path)
    with client:
        persona_id = next(p["id"] for p in client.get("/api/personas").json())
        response = client.post(
            "/api/presenter/segments/translate",
            json={
                "persona_id": persona_id,
                "segments": ["Hello there.", "Welcome to the demo!"],
                "target_language": "ru-RU",
            },
        )
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["target_language"] == "ru-ru"
        assert body["segments"] == [
            "Перевод: Hello there.",
            "Перевод: Welcome to the demo!",
        ]
        assert len(translator.calls) == 2
        system_prompt = translator.calls[0][0].content
        assert "Russian" in system_prompt
        assert translator.calls[0][-1].content == "Hello there."

        with_glossary = client.post(
            "/api/presenter/segments/translate",
            json={
                "persona_id": persona_id,
                "segments": ["Hello there."],
                "target_language": "ru",
                "glossary": "Avatar = Аватар",
            },
        )
        assert with_glossary.status_code == 200
        assert "Avatar = Аватар" in translator.calls[-1][-1].content
        assert translator.calls[-1][-1].content.endswith("Hello there.")
        assert with_glossary.json()["segments"][0].endswith("Hello there.")

        audit = client.get("/api/audit").json()
        events = [entry for entry in audit if entry["event"] == "presenter_segments_translated"]
        two_segment_event = next(entry for entry in events if entry["segments"] == 2)
        assert two_segment_event["target_language"] == "ru"
        assert two_segment_event["characters"] == len("Перевод: Hello there.") + len(
            "Перевод: Welcome to the demo!"
        )

        bad_language = client.post(
            "/api/presenter/segments/translate",
            json={
                "persona_id": persona_id,
                "segments": ["Hello."],
                "target_language": "??",
            },
        )
        assert bad_language.status_code == 422
        missing = client.post(
            "/api/presenter/segments/translate",
            json={"persona_id": "missing", "segments": ["Hello."], "target_language": "ru"},
        )
        assert missing.status_code == 404
        empty_segment = client.post(
            "/api/presenter/segments/translate",
            json={"persona_id": persona_id, "segments": ["   "], "target_language": "ru"},
        )
        assert empty_segment.status_code == 422
        too_long = client.post(
            "/api/presenter/segments/translate",
            json={
                "persona_id": persona_id,
                "segments": ["x" * 1201],
                "target_language": "ru",
            },
        )
        assert too_long.status_code == 422
        too_many = client.post(
            "/api/presenter/segments/translate",
            json={
                "persona_id": persona_id,
                "segments": ["Hi."] * 13,
                "target_language": "ru",
            },
        )
        assert too_many.status_code == 422

        translator.fail = True
        failed = client.post(
            "/api/presenter/segments/translate",
            json={"persona_id": persona_id, "segments": ["Hello."], "target_language": "ru"},
        )
        assert failed.status_code == 502
        assert "translation failed" in failed.json()["detail"].lower()


def test_preview_full_mode_renders_whole_segment(tmp_path: Path) -> None:
    client, voice, _translator = _client(tmp_path)
    try:
        with client:
            persona_id = _persona_with_photo(client)
            segment = "This recording should become the presenter script for today's launch video."
            full = client.post(
                "/api/presenter/preview",
                json={"persona_id": persona_id, "script": segment, "full": True},
            )
            assert full.status_code == 200
            assert full.headers["x-avatar-preview-text"]
            assert unquote(full.headers["x-avatar-preview-text"]) == segment
            assert voice.calls[-1] == segment

            short = client.post(
                "/api/presenter/preview",
                json={"persona_id": persona_id, "script": segment},
            )
            assert short.status_code == 200
            assert unquote(short.headers["x-avatar-preview-text"]) == (
                "This recording should become the presenter script for"
            )
            assert voice.calls[-1] != segment

            full_with_markdown = client.post(
                "/api/presenter/preview",
                json={
                    "persona_id": persona_id,
                    "script": "  First   line.\nSecond line.  ",
                    "full": True,
                },
            )
            assert full_with_markdown.status_code == 200
            assert unquote(full_with_markdown.headers["x-avatar-preview-text"]) == (
                "First line. Second line."
            )
    finally:
        client.close()
