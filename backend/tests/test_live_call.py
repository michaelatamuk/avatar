from __future__ import annotations

import array
import base64
import math
import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


class FakeLiveVoice:
    def __init__(self, transcribe_delay: float = 0.0) -> None:
        self.transcribe_delay = transcribe_delay
        self.transcribe_calls = 0
        self.synthesize_calls = 0
        self.last_wav_bytes = 0

    def transcribe(
        self, data: bytes, filename: str = "", content_type: str = ""
    ) -> dict[str, object]:
        self.transcribe_calls += 1
        self.last_wav_bytes = len(data)
        if self.transcribe_delay:
            time.sleep(self.transcribe_delay)
        return {"text": f"hello number {self.transcribe_calls}", "language": "en"}

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.synthesize_calls += 1
        return b"RIFF" + b"0" * 32


def _settings(tmp_path: Path) -> Settings:
    return Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        live_silence_ms=300,
        live_min_speech_ms=100,
        _env_file=None,  # type: ignore[call-arg]
    )


def _tone(ms: int, amplitude: int = 6000, frequency: float = 220.0) -> bytes:
    count = 16000 * ms // 1000
    samples = array.array(
        "h", (int(amplitude * math.sin(2 * math.pi * frequency * i / 16000)) for i in range(count))
    )
    if sys.byteorder != "little":
        samples.byteswap()
    return samples.tobytes()


def _silence(ms: int) -> bytes:
    return b"\x00\x00" * (16000 * ms // 1000)


def _send_frames(ws: object, data: bytes, chunk_ms: int = 100) -> None:
    step = 16000 * 2 * chunk_ms // 1000
    for offset in range(0, len(data), step):
        ws.send_bytes(data[offset : offset + step])  # type: ignore[attr-defined]


def _conversation(client: TestClient) -> str:
    persona = client.get("/api/personas").json()[0]
    return str(client.post("/api/conversations", json={"persona_id": persona["id"]}).json()["id"])


def _receive_until(ws: object, predicate: object, limit: int = 30) -> list[dict[str, object]]:
    events: list[dict[str, object]] = []
    for _ in range(limit):
        event = ws.receive_json()  # type: ignore[attr-defined]
        events.append(event)
        if predicate(event):  # type: ignore[operator]
            break
    return events


def test_live_call_transcribes_replies_and_persists(tmp_path: Path) -> None:
    voice = FakeLiveVoice()
    app = create_app(_settings(tmp_path), voice=voice)  # type: ignore[arg-type]
    with TestClient(app) as client:
        conversation_id = _conversation(client)
        with client.websocket_connect(f"/api/conversations/{conversation_id}/live") as ws:
            assert ws.receive_json() == {"type": "state", "state": "listening"}
            _send_frames(ws, _tone(300))
            _send_frames(ws, _silence(400))
            events = _receive_until(ws, lambda event: event.get("type") == "reply")
            states = [event["state"] for event in events if event.get("type") == "state"]
            assert states == ["thinking", "speaking"]
            reply = events[-1]
            assert reply["user_text"] == "hello number 1"
            assert isinstance(reply["text"], str) and reply["text"]
            assert base64.b64decode(str(reply["audio"])).startswith(b"RIFF")
            assert voice.transcribe_calls == 1
            assert voice.synthesize_calls == 1
            ws.send_json({"type": "playback_done", "turn_id": reply["turn_id"]})
            assert ws.receive_json() == {"type": "state", "state": "listening"}

        detail = client.get(f"/api/conversations/{conversation_id}").json()
        roles = [message["role"] for message in detail["messages"]]
        assert roles == ["user", "assistant"]
        assert detail["messages"][0]["content"] == "hello number 1"


def test_live_call_ignores_silence_only_frames(tmp_path: Path) -> None:
    voice = FakeLiveVoice()
    app = create_app(_settings(tmp_path), voice=voice)  # type: ignore[arg-type]
    with TestClient(app) as client:
        conversation_id = _conversation(client)
        with client.websocket_connect(f"/api/conversations/{conversation_id}/live") as ws:
            ws.receive_json()
            _send_frames(ws, _silence(400))
            ws.send_json({"type": "ping"})
            assert ws.receive_json() == {"type": "pong"}
            assert voice.transcribe_calls == 0


def test_live_call_barge_in_cancels_active_turn(tmp_path: Path) -> None:
    voice = FakeLiveVoice(transcribe_delay=0.35)
    app = create_app(_settings(tmp_path), voice=voice)  # type: ignore[arg-type]
    with TestClient(app) as client:
        conversation_id = _conversation(client)
        with client.websocket_connect(f"/api/conversations/{conversation_id}/live") as ws:
            ws.receive_json()
            _send_frames(ws, _tone(300))
            _send_frames(ws, _silence(400))
            # The server acknowledges the utterance by entering "thinking"; interrupt it right away.
            first_state = ws.receive_json()
            assert first_state == {"type": "state", "state": "thinking"}
            _send_frames(ws, _tone(300))
            _send_frames(ws, _silence(400))
            events = _receive_until(ws, lambda event: event.get("type") == "reply", limit=40)
            kinds = [event.get("type") for event in events]
            assert "interrupted" in kinds
            replies = [event for event in events if event.get("type") == "reply"]
            assert len(replies) == 1
            assert replies[0]["user_text"] == "hello number 2"
            assert replies[0]["turn_id"] == 2

        detail = client.get(f"/api/conversations/{conversation_id}").json()
        # The interrupted turn left no trace; only the second turn was persisted.
        assert [message["role"] for message in detail["messages"]] == ["user", "assistant"]
        assert detail["messages"][0]["content"] == "hello number 2"
        assert "hello number 1" not in " ".join(m["content"] for m in detail["messages"])


def test_live_transport_and_ping_preflight(tmp_path: Path) -> None:
    voice = FakeLiveVoice()
    app = create_app(_settings(tmp_path), voice=voice)  # type: ignore[arg-type]
    with TestClient(app) as client:
        transport = client.get("/api/live/transport")
        assert transport.status_code == 200
        body = transport.json()
        assert body["mode"] == "websocket-pcm"
        assert body["sample_rate"] == 16000
        assert body["barge_in"] is True
        assert body["turn_server_configured"] is False

        with client.websocket_connect("/api/live/ping") as ws:
            ws.send_json({"type": "ping", "t": 1234.5})
            pong = ws.receive_json()
            assert pong["type"] == "pong"
            assert pong["t"] == 1234.5
            assert isinstance(pong["server_time"], str)
            ws.send_text("not json")
            ws.send_json({"type": "ping", "t": "second"})
            assert ws.receive_json()["t"] == "second"


def test_live_call_keeps_preroll_and_soft_speech(tmp_path: Path) -> None:
    voice = FakeLiveVoice()
    app = create_app(_settings(tmp_path), voice=voice)  # type: ignore[arg-type]
    with TestClient(app) as client:
        conversation_id = _conversation(client)
        with client.websocket_connect(f"/api/conversations/{conversation_id}/live") as ws:
            ws.receive_json()
            # Quiet lead-in below the VAD floor, then soft speech at the new lower floor,
            # then a short pause that should not drop the utterance.
            _send_frames(ws, _tone(250, amplitude=80))
            _send_frames(ws, _tone(350, amplitude=420))
            _send_frames(ws, _silence(900))
            events = _receive_until(ws, lambda event: event.get("type") == "reply")
            reply = events[-1]
            assert reply["type"] == "reply"
            # 250 ms preroll + 350 ms speech + 300 ms trailing silence are all included.
            assert voice.last_wav_bytes > int(0.85 * 16000 * 2)
            assert reply["user_text"] == "hello number 1"


def test_live_call_treats_soft_speech_as_speech(tmp_path: Path) -> None:
    voice = FakeLiveVoice()
    app = create_app(_settings(tmp_path), voice=voice)  # type: ignore[arg-type]
    with TestClient(app) as client:
        conversation_id = _conversation(client)
        with client.websocket_connect(f"/api/conversations/{conversation_id}/live") as ws:
            ws.receive_json()
            _send_frames(ws, _tone(300, amplitude=360))
            _send_frames(ws, _silence(900))
            events = _receive_until(ws, lambda event: event.get("type") == "reply")
            assert events[-1]["type"] == "reply"
            assert voice.transcribe_calls == 1
