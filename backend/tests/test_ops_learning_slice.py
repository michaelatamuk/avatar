from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.language_mix import EndpointDetector


class FakeVision:
    configured = True

    def __init__(self) -> None:
        self.calls: list[tuple[int, str, str]] = []

    def describe(self, image_bytes: bytes, content_type: str, prompt: str) -> str:
        self.calls.append((len(image_bytes), content_type, prompt))
        return "A red square on a white background."


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


def test_language_mix_analysis(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        mixed = client.post(
            "/api/language/mix", json={"text": "\u4f60\u597d hello world \u8fd9\u4e2a demo"}
        )
        assert mixed.status_code == 200
        body = mixed.json()
        assert body["dominant"] == "mixed-zh-en"
        assert body["zh_chars"] == 4 and body["latin_words"] == 3
        assert body["mixed"] is True and body["zh_en_code_switch_score"] > 0
        ru = client.post(
            "/api/language/mix",
            json={"text": "\u041f\u0440\u0438\u0432\u0435\u0442 \u043c\u0438\u0440"},
        ).json()
        assert ru["dominant"] == "ru" and ru["mixed"] is False
        assert client.post("/api/language/mix", json={"text": "   "}).status_code == 422
        assert client.post("/api/language/mix", json={"text": "12345"}).status_code == 422


def test_presenter_chapters_timestamps(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.post(
            "/api/presenter/chapters",
            json={
                "script": "Welcome to the show. Today we launch three features. Stay for the demo!",
                "max_chapters": 3,
            },
        )
        assert response.status_code == 200
        body = response.json()
        chapters = body["chapters"]
        assert 1 <= len(chapters) <= 3
        assert chapters[0]["index"] == 1 and chapters[0]["start_seconds"] == 0.0
        for index in range(len(chapters) - 1):
            assert chapters[index]["end_seconds"] <= chapters[index + 1]["start_seconds"]
        assert chapters[-1]["end_seconds"] == body["total_seconds"]
        assert " ".join(c["text"] for c in chapters) == (
            "Welcome to the show. Today we launch three features. Stay for the demo!"
        )
        assert client.post("/api/presenter/chapters", json={"script": "   "}).status_code == 422
        assert (
            client.post(
                "/api/presenter/chapters", json={"script": "Hello.", "max_chapters": 0}
            ).status_code
            == 422
        )


def test_sync_slo_and_endpointing_corpus(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        ok = client.post("/api/presenter/sync-check", json={"offset_ms": 40}).json()
        assert ok["status"] == "ok" and ok["within_slo"] is True
        warn = client.post("/api/presenter/sync-check", json={"offset_ms": -95}).json()
        assert warn["status"] == "warn" and warn["within_slo"] is False
        reject = client.post("/api/presenter/sync-check", json={"offset_ms": 60}).json()
        assert reject["status"] == "reject" and reject["within_slo"] is False
        assert client.post("/api/presenter/sync-check", json={"offset_ms": 6000}).status_code == 422

    detector = EndpointDetector(threshold=450, silence_ms=100, min_speech_ms=60, frame_ms=20)
    # Short blip is discarded as noise.
    states = [detector.push(800) for _ in range(2)] + [detector.push(0) for _ in range(5)]
    assert states[-1] == "idle" and detector.speech_started is False
    # Normal utterance: speech then 100 ms silence ends it.
    detector.reset()
    uttered = [detector.push(900) for _ in range(5)] + [detector.push(10) for _ in range(5)]
    assert uttered.count("end") == 1 and uttered[-1] == "end"
    # Long continuous speech hits the 15 s cap.
    cap = EndpointDetector(threshold=100, silence_ms=500, max_utterance_ms=100, frame_ms=20)
    frames = [cap.push(900) for _ in range(10)]
    assert frames[-1] == "end" and cap.speech_started is False
    # List-like pauses shorter than silence window keep the utterance open.
    train = EndpointDetector(threshold=450, silence_ms=200, min_speech_ms=60, frame_ms=20)
    seq = (
        [train.push(900) for _ in range(3)]
        + [train.push(0) for _ in range(5)]
        + [train.push(900) for _ in range(3)]
    )
    assert "end" not in seq and train.speech_started is True


def test_visual_assist_consent_validation_and_audit(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    app = create_app(settings)
    vision = FakeVision()
    app.state.vision = vision
    with TestClient(app) as client:
        missing_consent = client.post(
            "/api/coach/visual-assist",
            files={"image": ("pic.png", b"\x89PNG\r\n\x1a\nimg", "image/png")},
        )
        assert missing_consent.status_code == 400
        response = client.post(
            "/api/coach/visual-assist",
            files={"image": ("pic.png", b"\x89PNG\r\n\x1a\nimg", "image/png")},
            data={"consent": "true", "question": "What colour?"},
        )
        assert response.status_code == 200
        assert response.json()["answer"].startswith("A red square")
        assert vision.calls[-1][1] == "image/png" and vision.calls[-1][2] == "What colour?"
        assert (
            client.post(
                "/api/coach/visual-assist",
                files={"image": ("x.txt", b"x", "text/plain")},
                data={"consent": "true"},
            ).status_code
            == 415
        )
        app.state.vision = None
        assert (
            client.post(
                "/api/coach/visual-assist",
                files={"image": ("pic.png", b"\x89PNG\r\n\x1a\nimg", "image/png")},
                data={"consent": "true"},
            ).status_code
            == 503
        )
        audit = client.get("/api/audit?event=visual_assist").json()
        assert audit and audit[0]["bytes"] > 0 and "question" not in audit[0]
