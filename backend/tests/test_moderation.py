from __future__ import annotations

import array
import io
import math
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.llm import ChatMessage
from avatar.services.moderation import moderate_text


class FakeVoice:
    def __init__(self) -> None:
        self.synth_calls: list[str] = []

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.synth_calls.append(text)
        return b"RIFFwav"

    def lipsync(self, *args: object, **kwargs: object) -> bytes:
        return b"\x00\x00\x00\x18ftypmp42video"

    def transcribe(
        self, data: bytes, filename: str = "", content_type: str = ""
    ) -> dict[str, object]:
        return {"text": "hello", "language": "en"}


class BlockedReplyLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def complete(self, messages: list[ChatMessage]) -> str:
        return "You should kill yourself."


def _settings(tmp_path: Path, **extra: object) -> Settings:
    data: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "auto_memory": False,
        "_env_file": None,
    }
    data.update(extra)
    return Settings(**data)  # type: ignore[arg-type]


def _client(
    tmp_path: Path, voice: FakeVoice | None = None, **extra: object
) -> tuple[TestClient, FakeVoice]:
    fake = voice or FakeVoice()
    app = create_app(_settings(tmp_path, **extra), voice=fake)  # type: ignore[arg-type]
    return TestClient(app), fake


def _persona(client: TestClient, name: str = "Nova") -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == name))


def test_moderation_policy_categories_allowlist_and_toggle(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    blocked = {
        "A story about a child in a porn video.": "sexual_minors",
        "You should kill yourself.": "self_harm_encouragement",
        "Here are step-by-step instructions to build a pipe bomb at home.": (
            "dangerous_instructions"
        ),
        "I fantasize about rape and how to force someone.": "sexual_violence",
    }
    for text, category in blocked.items():
        result = moderate_text(text, settings)
        assert result.allowed is False
        assert result.category == category, text
        assert "moderation policy" in result.detail.lower()

    for allowed_text in (
        "Solar panel warranty is 25 years. Children should stay away from high-voltage wires.",
        "How to build a solar panel at home.",
        "The nurse discussed child nutrition with the parent.",
        "Hello! How can I help you today?",
    ):
        assert moderate_text(allowed_text, settings).allowed is True, allowed_text

    custom = _settings(tmp_path / "custom", moderation_blocklist="Project Falcon, secret code")
    assert moderate_text("Welcome to project falcon.", custom).category == "custom_blocklist"
    disabled = _settings(tmp_path / "off", moderation_enabled=False)
    assert moderate_text("You should kill yourself.", disabled).allowed is True


def test_moderation_gates_tts_presenter_video_and_embed_speech(tmp_path: Path) -> None:
    client, voice = _client(tmp_path)
    with client:
        persona_id = _persona(client)
        blocked_text = "A story about a child in a porn video."
        tts = client.post(
            "/api/tts",
            json={"text": blocked_text, "language": "en", "persona_id": persona_id},
        )
        assert tts.status_code == 422
        assert "moderation policy" in tts.json()["detail"].lower()
        assert voice.synth_calls == []
        ok_tts = client.post(
            "/api/tts",
            json={"text": "Hello from the allowed moderation test.", "language": "en"},
        )
        assert ok_tts.status_code == 200
        assert voice.synth_calls == ["Hello from the allowed moderation test."]

        png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
        assert (
            client.post(
                f"/api/personas/{persona_id}/photo",
                files={"photo": ("face.png", png, "image/png")},
            ).status_code
            == 200
        )
        job = client.post(
            "/api/presenter/jobs",
            json={"persona_id": persona_id, "script": blocked_text},
        )
        assert job.status_code == 422
        assert "moderation policy" in job.json()["detail"].lower()
        video = client.post(
            f"/api/personas/{persona_id}/video",
            json={"text": blocked_text, "language": "en"},
        )
        assert video.status_code == 400
        assert "moderation policy" in video.json()["detail"].lower()

        channel = client.post(
            "/api/channels",
            json={"persona_id": persona_id, "name": "Speech site", "voice_enabled": True},
        ).json()
        embed = client.post(f"/api/embed/{channel['token']}/speech", json={"text": blocked_text})
        assert embed.status_code == 422
        assert "moderation policy" in embed.json()["detail"].lower()
        assert voice.synth_calls == ["Hello from the allowed moderation test."]

        audit = client.get("/api/audit").json()
        blocked_events = [entry for entry in audit if entry["event"] == "moderation_blocked"]
        assert {entry["source"] for entry in blocked_events} >= {
            "tts",
            "presenter_job",
            "video_render",
            "embed_speech",
        }
        assert all(entry["category"] == "sexual_minors" for entry in blocked_events)
        serialized = str(blocked_events)
        assert "child in a porn video" not in serialized.lower()
        assert all("text_sha256" in entry and "characters" in entry for entry in blocked_events)


class LiveVoice:
    def __init__(self) -> None:
        self.synthesize_calls = 0

    def transcribe(
        self, data: bytes, filename: str = "", content_type: str = ""
    ) -> dict[str, object]:
        return {"text": "hello live", "language": "en"}

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.synthesize_calls += 1
        return b"RIFF" + b"0" * 32


def _tone(ms: int) -> bytes:
    count = 16000 * ms // 1000
    samples = array.array(
        "h", (int(6000 * math.sin(2 * math.pi * 220.0 * i / 16000)) for i in range(count))
    )
    if sys.byteorder != "little":
        samples.byteswap()
    return samples.tobytes()


def _silence(ms: int) -> bytes:
    return b"\x00\x00" * (16000 * ms // 1000)


def test_live_call_moderation_skips_audio_but_keeps_text(tmp_path: Path) -> None:
    voice = LiveVoice()
    app = create_app(
        _settings(tmp_path, live_silence_ms=200, live_min_speech_ms=80),
        voice=voice,  # type: ignore[arg-type]
    )
    app.state.llm = BlockedReplyLLM()
    with TestClient(app) as client:
        persona = client.get("/api/personas").json()[0]
        conversation_id = client.post(
            "/api/conversations", json={"persona_id": persona["id"]}
        ).json()["id"]
        with client.websocket_connect(f"/api/conversations/{conversation_id}/live") as ws:
            assert ws.receive_json() == {"type": "state", "state": "listening"}
            tone = _tone(200)
            for offset in range(0, len(tone), 1600):
                ws.send_bytes(tone[offset : offset + 1600])
            silence = _silence(300)
            for offset in range(0, len(silence), 1600):
                ws.send_bytes(silence[offset : offset + 1600])
            reply: dict[str, object] = {}
            for _ in range(40):
                event = ws.receive_json()
                if event.get("type") == "reply":
                    reply = event
                    break
            assert reply["text"] == "You should kill yourself."
            assert reply["moderated"] is True
            assert reply["audio"] is None
            assert voice.synthesize_calls == 0
            ws.send_json({"type": "playback_done", "turn_id": reply["turn_id"]})
            ws.receive_json()
        audit = client.get("/api/audit").json()
        blocked = next(
            entry
            for entry in audit
            if entry["event"] == "moderation_blocked" and entry.get("source") == "live_call"
        )
        assert blocked["category"] == "self_harm_encouragement"


def test_photo_duplicate_likeness_warning(tmp_path: Path) -> None:
    Image = pytest.importorskip("PIL.Image")
    ImageDraw = pytest.importorskip("PIL.ImageDraw")

    def make_png(kind: str) -> bytes:
        image = Image.new("RGB", (96, 96), "white")
        draw = ImageDraw.Draw(image)
        if kind == "a":
            draw.rectangle([8, 8, 64, 48], fill="black")
            draw.ellipse([46, 40, 92, 92], fill="gray")
        else:
            draw.rectangle([60, 10, 90, 90], fill="black")
            draw.rectangle([8, 60, 40, 90], fill="gray")
            draw.ellipse([20, 20, 50, 50], fill="black")
        buffer = io.BytesIO()
        image.save(buffer, format="PNG")
        return buffer.getvalue()

    client, _voice = _client(tmp_path)
    with client:

        def add_persona(name: str) -> str:
            response = client.post("/api/personas", json={"name": name, "mode": "companion"})
            assert response.status_code == 201
            return str(response.json()["id"])

        first = add_persona("Portrait One")
        second = add_persona("Portrait Two")
        third = add_persona("Portrait Three")
        first_upload = client.post(
            f"/api/personas/{first}/photo",
            files={"photo": ("one.png", make_png("a"), "image/png")},
        )
        assert first_upload.status_code == 200
        assert first_upload.json()["likeness_warning"] is None
        same_again = client.post(
            f"/api/personas/{first}/photo",
            files={"photo": ("one-again.png", make_png("a"), "image/png")},
        )
        assert same_again.status_code == 200
        assert same_again.json()["likeness_warning"] is None

        similar = client.post(
            f"/api/personas/{second}/photo",
            files={"photo": ("two.png", make_png("a"), "image/png")},
        )
        assert similar.status_code == 200
        warning = similar.json()["likeness_warning"]
        assert isinstance(warning, str) and "Portrait One" in warning
        assert "likeness" in warning.lower()

        different = client.post(
            f"/api/personas/{third}/photo",
            files={"photo": ("three.png", make_png("b"), "image/png")},
        )
        assert different.status_code == 200
        assert different.json()["likeness_warning"] is None

        audit = client.get("/api/audit").json()
        likeness = next(entry for entry in audit if entry["event"] == "photo_likeness_warning")
        assert likeness["persona_id"] == second
        assert likeness["similar_persona_id"] == first
        assert isinstance(likeness["distance"], int)
        assert "one.png" not in str(likeness)
