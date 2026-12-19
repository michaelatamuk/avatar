from __future__ import annotations

import array
import base64
import math
import sys
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs

import httpx
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.sidechannel import (
    parse_sidechannel,
    sanitize_emotion,
    sanitize_gesture,
    sanitize_intensity,
    sanitize_pause,
    style_instruction,
)
from avatar.services.voice import VoiceClient


def _settings(tmp_path: Path, **extra: object) -> Settings:
    data: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "auto_memory": False,
        "_env_file": None,
    }
    data.update(extra)
    return Settings(**data)  # type: ignore[arg-type]


def test_parse_sidechannel_strips_directive_and_validates_fields() -> None:
    delivery = parse_sidechannel(
        'Hello there! [[avatar_state:{"emotion":"happy","intensity":0.8,'
        '"gesture":"wave","pause":250}]]'
    )
    assert delivery.text == "Hello there!"
    assert delivery.emotion == "happy"
    assert delivery.intensity == 0.8
    assert delivery.gesture == "wave"
    assert delivery.pause_ms == 250

    # Defaults when there is no directive.
    plain = parse_sidechannel("Just a normal reply.")
    assert (plain.text, plain.emotion, plain.gesture, plain.pause_ms) == (
        "Just a normal reply.",
        "neutral",
        "none",
        0,
    )

    # Unknown values fall back to neutral/none; numbers are clamped.
    clamped = parse_sidechannel(
        'Hi [[avatar_state:{"emotion":"furious","intensity":9,"gesture":"backflip","pause":99999}]]'
    )
    assert clamped.text == "Hi"
    assert clamped.emotion == "neutral"
    assert clamped.intensity == 1.0
    assert clamped.gesture == "none"
    assert clamped.pause_ms == 3000

    negative = parse_sidechannel(
        'Yo [[avatar_state:{"emotion":"warm","intensity":-3,"gesture":"nod","pause":-5}]]'
    )
    assert negative.intensity == 0.0
    assert negative.pause_ms == 0
    assert negative.emotion == "warm" and negative.gesture == "nod"

    # pause_ms alias and inner text fallback when the visible reply is empty.
    inner = parse_sidechannel(
        '[[avatar_state:{"text":"Only inside","emotion":"calm","pause_ms":120}]]'
    )
    assert inner.text == "Only inside"
    assert inner.emotion == "calm"
    assert inner.pause_ms == 120

    # Malformed or multiple directives are always stripped and never leak into the reply.
    malformed = parse_sidechannel("Visible [[avatar_state:{not json}]] text")
    assert malformed.text == "Visible  text"
    assert malformed.emotion == "neutral"
    multi = parse_sidechannel(
        'First [[avatar_state:{"emotion":"sad"}]] second '
        '[[avatar_state:{"emotion":"happy","gesture":"smile"}]]'
    )
    assert "avatar_state" not in multi.text
    assert multi.emotion == "happy"
    assert multi.gesture == "smile"

    # Plain data fields and non-object JSON are ignored safely.
    assert parse_sidechannel('Hi [[avatar_state:{"intensity":"loud"}]]').intensity == 0.5
    assert parse_sidechannel("Hi [[avatar_state:[1,2]]]").text == "Hi"


def test_sanitizers_and_style_instruction() -> None:
    assert sanitize_emotion(" HAPPY ") == "happy"
    assert sanitize_emotion(None) == "neutral"
    assert sanitize_gesture("Nod") == "nod"
    assert sanitize_gesture("jump") == "none"
    assert sanitize_intensity("0.4") == 0.4
    assert sanitize_intensity("nope") == 0.5
    assert sanitize_intensity(float("nan")) == 0.5
    assert sanitize_pause("1200") == 1200
    assert sanitize_pause("bad") == 0

    assert style_instruction("neutral", 0.8) == ""
    assert style_instruction("unknown", 0.8) == ""
    soft = style_instruction("happy", 0.2)
    strong = style_instruction("happy", 0.9)
    assert "happily" in soft and "subtle" in soft
    assert "happily" in strong and "pronounced" in strong
    assert "warmly" in style_instruction("warm", 0.5)
    assert "somber" in style_instruction("sad", 0.5)
    assert len(style_instruction("excited", 1.0)) <= 200


class DirectiveLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self, reply: str) -> None:
        self.reply = reply
        self.calls: list[list[Any]] = []

    def complete(self, messages: list[Any]) -> str:
        self.calls.append(messages)
        return self.reply


def test_chat_strips_sidechannel_persists_metadata_and_prompts_model(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    app = create_app(settings)
    llm = DirectiveLLM(
        'Hi there! [[avatar_state:{"emotion":"happy","intensity":0.8,'
        '"gesture":"wave","pause":250}]]'
    )
    app.state.llm = llm
    with TestClient(app) as client:
        persona = client.get("/api/personas").json()[0]
        conversation = client.post("/api/conversations", json={"persona_id": persona["id"]}).json()
        response = client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "Hello"},
        )
        assert response.status_code == 200
        body = response.json()
        assistant = body["assistant_message"]
        assert assistant["content"] == "Hi there!"
        assert assistant["emotion"] == "happy"
        assert assistant["intensity"] == 0.8
        assert assistant["gesture"] == "wave"
        assert assistant["pause_ms"] == 250
        assert body["user_message"]["emotion"] == "neutral"
        system_prompt = str(llm.calls[0][0].content)
        assert "Delivery side-channel" in system_prompt
        assert "avatar_state" in system_prompt

        detail = client.get(f"/api/conversations/{conversation['id']}").json()
        stored_assistant = detail["messages"][-1]
        assert stored_assistant["content"] == "Hi there!"
        assert stored_assistant["emotion"] == "happy"
        assert stored_assistant["gesture"] == "wave"
        assert "avatar_state" not in str(detail)

        llm.reply = "Plain reply [[avatar_state:{broken}]]"
        second = client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "Again"},
        ).json()["assistant_message"]
        assert "avatar_state" not in second["content"]
        assert second["emotion"] == "neutral"
        assert second["gesture"] == "none"


def test_tts_and_video_requests_forward_emotion_style_to_worker(tmp_path: Path) -> None:
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        if request.url.path == "/v1/tts":
            return httpx.Response(200, content=b"RIFFwav", headers={"content-type": "audio/wav"})
        if request.url.path == "/v1/lipsync":
            return httpx.Response(
                200,
                content=b"\x00\x00\x00\x18ftypmp42video",
                headers={"content-type": "video/mp4"},
            )
        return httpx.Response(404)

    settings = _settings(tmp_path, worker_url="http://worker.test")
    voice = VoiceClient(settings, transport=httpx.MockTransport(handler))
    app = create_app(settings, voice=voice)
    with TestClient(app) as client:
        tts = client.post(
            "/api/tts",
            json={"text": "Hello", "language": "en", "emotion": "happy", "intensity": 0.8},
        )
        assert tts.status_code == 200
        fields = parse_qs(captured[-1].content.decode("utf-8"))
        assert "instruct" in fields
        assert "happily" in fields["instruct"][0]
        assert "pronounced" in fields["instruct"][0]

        neutral = client.post(
            "/api/tts",
            json={"text": "Hello", "language": "en", "emotion": "neutral", "intensity": 0.5},
        )
        assert neutral.status_code == 200
        neutral_fields = parse_qs(captured[-1].content.decode("utf-8"))
        assert "instruct" not in neutral_fields

        invalid = client.post(
            "/api/tts",
            json={"text": "Hello", "language": "en", "emotion": "happy", "intensity": 2},
        )
        assert invalid.status_code == 422

        # Unknown emotion is treated as neutral instead of failing.
        unknown = client.post(
            "/api/tts",
            json={"text": "Hello", "language": "en", "emotion": "furious", "intensity": 0.9},
        )
        assert unknown.status_code == 200
        assert "instruct" not in parse_qs(captured[-1].content.decode("utf-8"))

        persona_id = client.get("/api/personas").json()[0]["id"]
        png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
        assert (
            client.post(
                f"/api/personas/{persona_id}/photo",
                files={"photo": ("face.png", png, "image/png")},
            ).status_code
            == 200
        )
        video = client.post(
            f"/api/personas/{persona_id}/video",
            json={
                "text": "Hello",
                "language": "en",
                "emotion": "warm",
                "intensity": 0.6,
            },
        )
        assert video.status_code == 200
        video_tts = [request for request in captured if request.url.path == "/v1/tts"]
        assert video_tts
        video_fields = parse_qs(video_tts[-1].content.decode("utf-8"))
        assert "Speak warmly" in video_fields.get("instruct", [""])[0]


class FakeLiveVoice:
    def __init__(self) -> None:
        self.synth_calls: list[dict[str, object]] = []

    def transcribe(
        self, data: bytes, filename: str = "", content_type: str = ""
    ) -> dict[str, object]:
        return {"text": "hello live", "language": "en"}

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.synth_calls.append({"text": text, **kwargs})
        return b"RIFF" + b"0" * 32


def _tone(ms: int, amplitude: int = 6000) -> bytes:
    count = 16000 * ms // 1000
    samples = array.array(
        "h", (int(amplitude * math.sin(2 * math.pi * 220.0 * i / 16000)) for i in range(count))
    )
    if sys.byteorder != "little":
        samples.byteswap()
    return samples.tobytes()


def _silence(ms: int) -> bytes:
    return b"\x00\x00" * (16000 * ms // 1000)


def test_live_call_reply_carries_sidechannel_and_uses_style(tmp_path: Path) -> None:
    settings = _settings(tmp_path, live_silence_ms=200, live_min_speech_ms=80)
    voice = FakeLiveVoice()
    app = create_app(settings, voice=voice)  # type: ignore[arg-type]
    app.state.llm = DirectiveLLM(
        'Live hello [[avatar_state:{"emotion":"excited","intensity":0.9,'
        '"gesture":"smile","pause":100}]]'
    )
    with TestClient(app) as client:
        persona = client.get("/api/personas").json()[0]
        conversation_id = client.post(
            "/api/conversations", json={"persona_id": persona["id"]}
        ).json()["id"]
        with client.websocket_connect(f"/api/conversations/{conversation_id}/live") as ws:
            assert ws.receive_json() == {"type": "state", "state": "listening"}
            for offset in range(0, len(_tone(200)), 1600):
                ws.send_bytes(_tone(200)[offset : offset + 1600])
            for offset in range(0, len(_silence(300)), 1600):
                ws.send_bytes(_silence(300)[offset : offset + 1600])
            reply: dict[str, object] = {}
            for _ in range(40):
                event = ws.receive_json()
                if event.get("type") == "reply":
                    reply = event
                    break
            assert reply["text"] == "Live hello"
            assert reply["emotion"] == "excited"
            assert reply["gesture"] == "smile"
            assert reply["intensity"] == 0.9
            assert reply["pause_ms"] == 100
            assert "instruct" in voice.synth_calls[0]
            instruct = str(voice.synth_calls[0]["instruct"]).lower()
            assert "excitement" in instruct and "pronounced" in instruct
            assert base64.b64decode(str(reply["audio"])).startswith(b"RIFF")
            ws.send_json({"type": "playback_done", "turn_id": reply["turn_id"]})
            ws.receive_json()

        detail = client.get(f"/api/conversations/{conversation_id}").json()
        assistant = detail["messages"][-1]
        assert assistant["content"] == "Live hello"
        assert assistant["emotion"] == "excited"
        assert assistant["gesture"] == "smile"
        assert "avatar_state" not in str(detail)
