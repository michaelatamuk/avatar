from __future__ import annotations

import array
import base64
import hashlib
import hmac
import io
import json
import wave
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services import obs_control
from avatar.services.avatar_engines import call_external_lipsync
from avatar.services.voice import VoiceUnavailable


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


def _wav_bytes(seconds: float = 0.25, rate: int = 16000, value: int = 800) -> bytes:
    samples = array.array("h", [value] * int(seconds * rate))
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(samples.tobytes())
    return buffer.getvalue()


class FakeVoice:
    configured = True

    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    def synthesize(
        self,
        text: str,
        language: str = "en",
        voice_id: str = "default",
        reference_audio: tuple[str, bytes, str] | None = None,
        reference_text: str = "",
        instruct: str = "",
    ) -> bytes:
        self.calls.append({"text": text, "language": language, "voice_id": voice_id})
        return _wav_bytes()


def test_turn_rest_credentials_and_connectivity_preflight(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("AVATAR_TURN_URLS", raising=False)
    monkeypatch.delenv("AVATAR_TURN_SECRET", raising=False)
    with TestClient(create_app(_settings(tmp_path))) as client:
        status = client.get("/api/webrtc/turn-status").json()
        assert status["configured"] is False and status["urls"] == []
        assert status["secret_in_response"] is False
        assert client.post("/api/webrtc/turn-credentials", json={}).status_code == 503
        preflight = client.get("/api/webrtc/preflight").json()
        assert preflight["status"] == "unknown" and preflight["recommended"] == "unknown"
        assert preflight["interactive_live_call"] == "websocket-pcm"

        monkeypatch.setenv(
            "AVATAR_TURN_URLS",
            "turns:turn.example.test:443?transport=tcp,turn:turn.example.test:8443?transport=udp",
        )
        monkeypatch.setenv("AVATAR_TURN_SECRET", "super-secret-demo-value")
        monkeypatch.setenv("AVATAR_TURN_TTL_SECONDS", "300")
        status = client.get("/api/webrtc/turn-status").json()
        assert status["configured"] is True and status["tls_443_available"] is True
        assert len(status["urls"]) == 2 and status["ttl_seconds"] == 300
        assert "super-secret-demo-value" not in json.dumps(status)

        minted = client.post("/api/webrtc/turn-credentials", json={"user_id": "viewer-1"})
        assert minted.status_code == 200
        credentials = minted.json()
        expiry, user = credentials["username"].split(":", 1)
        assert user == "viewer-1" and int(expiry) > 0
        expected = base64.b64encode(
            hmac.new(
                b"super-secret-demo-value", credentials["username"].encode(), hashlib.sha1
            ).digest()
        ).decode()
        assert credentials["credential"] == expected
        assert credentials["ttl_seconds"] == 300 and credentials["auth"] == "rest-hmac-sha1"
        assert credentials["tls_443_available"] is True
        assert "super-secret-demo-value" not in minted.text
        assert (
            client.post("/api/webrtc/turn-credentials", json={"ttl_seconds": 30}).status_code == 422
        )
        assert (
            client.post("/api/webrtc/turn-credentials", json={"user_id": "bad:name"}).status_code
            == 422
        )
        assert (
            client.post("/api/webrtc/turn-credentials", json={"ttl_seconds": 900}).json()[
                "ttl_seconds"
            ]
            == 900
        )

        ok = client.post(
            "/api/webrtc/connectivity-check",
            json={
                "udp_allowed": False,
                "tcp_443_allowed": True,
                "webrtc_supported": True,
                "latency_ms": 42,
            },
        ).json()
        assert ok["status"] == "ok" and ok["recommended"] == "turns-443"
        checks = {item["name"]: item["passed"] for item in ok["checks"]}
        assert (
            checks["turn_tls_443_configured"] is True
            and checks["short_lived_turn_credentials"] is True
        )
        assert ok["interactive_live_call"] == "websocket-pcm"
        assert len(ok["advice"]) >= 3

        warn = client.post(
            "/api/webrtc/connectivity-check",
            json={"tcp_443_allowed": False, "tcp_8443_allowed": True},
        ).json()
        assert warn["status"] == "warn" and warn["recommended"] == "turn-8443"
        blocked = client.post(
            "/api/webrtc/connectivity-check",
            json={"udp_allowed": False, "tcp_443_allowed": False, "tcp_8443_allowed": False},
        ).json()
        assert blocked["status"] == "blocked" and blocked["recommended"] == "blocked"
        udp_ok = client.post("/api/webrtc/connectivity-check", json={"udp_allowed": True}).json()
        assert udp_ok["recommended"] == "udp-preferred"

        audit_text = json.dumps(client.get("/api/audit?limit=50").json())
        assert "turn_credentials_issued" in audit_text and "webrtc_connectivity_check" in audit_text
        assert "super-secret-demo-value" not in audit_text
        assert expected not in audit_text


def test_realtime_shaped_adapter_text_audio_and_errors(tmp_path: Path) -> None:
    voice = FakeVoice()
    app = create_app(_settings(tmp_path), voice=voice)  # type: ignore[arg-type]
    with TestClient(app) as client:
        config = client.get("/api/realtime/config").json()
        assert config["contract"] == "realtime-shaped-v1" and config["local_default"] is True
        assert "conversation.item.create" in config["events_in"]
        assert "response.audio.delta" in config["events_out"]

        created = client.post(
            "/api/realtime/sessions",
            json={
                "model": "avatar-local",
                "voice": "warm",
                "instructions": "Be brief.",
                "modalities": ["text", "audio"],
            },
        )
        assert created.status_code == 201
        session = created.json()["session"]
        session_id = session["id"]
        assert session_id.startswith("rt-") and session["voice"] == "warm"
        assert session["modalities"] == ["text", "audio"]
        events_url = f"/api/realtime/sessions/{session_id}/events"

        updated = client.post(
            events_url,
            json={
                "type": "session.update",
                "session": {"voice": "calm", "instructions": "One line."},
            },
        ).json()
        assert updated["type"] == "session.updated" and updated["session"]["voice"] == "calm"
        assert updated["session"]["instructions"] == "One line."

        item = client.post(
            events_url,
            json={
                "type": "conversation.item.create",
                "item": {
                    "role": "user",
                    "content": [{"type": "input_text", "text": "Hello realtime"}],
                },
            },
        ).json()
        assert item["type"] == "conversation.item.created" and item["item"]["role"] == "user"

        response = client.post(events_url, json={"type": "response.create"})
        assert response.status_code == 200
        body = response.json()
        assert body["type"] == "response.created" and body["response_id"].startswith("resp-")
        events = body["events"]
        types = [event["type"] for event in events]
        assert types[0] == "response.created"
        assert types[1] == "response.output_item.added"
        assert types[2] == "response.content_part.added"
        assert "response.text.delta" in types and "response.text.done" in types
        assert "response.audio.delta" in types and "response.audio.done" in types
        assert types[-1] == "response.done"
        text_deltas = "".join(
            event["delta"] for event in events if event["type"] == "response.text.delta"
        )
        done_text = next(event["text"] for event in events if event["type"] == "response.text.done")
        assert text_deltas == done_text
        assert "Hello realtime" in done_text
        audio_event = next(event for event in events if event["type"] == "response.audio.delta")
        assert base64.b64decode(audio_event["delta"]).startswith(b"RIFF")
        assert audio_event["mime_type"] == "audio/wav"
        final = events[-1]["response"]
        assert final["status"] == "completed" and final["audio"] is True
        assert final["output"][0]["role"] == "assistant"
        assert voice.calls and voice.calls[-1]["voice_id"] == "calm"

        # A text-only session skips audio deltas.
        text_only = client.post(
            "/api/realtime/sessions", json={"modalities": ["text"], "instructions": "Short."}
        ).json()["session"]
        text_url = f"/api/realtime/sessions/{text_only['id']}/events"
        client.post(
            text_url,
            json={
                "type": "conversation.item.create",
                "item": {"role": "user", "content": [{"type": "input_text", "text": "Hi"}]},
            },
        )
        text_events = client.post(text_url, json={"type": "response.create"}).json()["events"]
        assert not any(event["type"] == "response.audio.delta" for event in text_events)

        cancel = client.post(events_url, json={"type": "response.cancel"}).json()
        assert cancel["type"] == "error" and cancel["error"]["type"] == "no_active_response"
        assert client.post(events_url, json={"type": "unknown.event"}).status_code == 422
        assert (
            client.post(
                events_url, json={"type": "input_audio_buffer.append", "audio": "AAAA"}
            ).status_code
            == 422
        )
        assert (
            client.post(
                events_url,
                json={
                    "type": "conversation.item.create",
                    "item": {"role": "user", "content": [{"type": "input_text", "text": " "}]},
                },
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/realtime/sessions/rt-missing/events", json={"type": "response.create"}
            ).status_code
            == 404
        )
        assert client.delete(f"/api/realtime/sessions/{session_id}").status_code == 204
        assert client.delete(f"/api/realtime/sessions/{session_id}").status_code == 404
        assert client.post(events_url, json={"type": "response.create"}).status_code == 404
        audit = client.get("/api/audit?limit=100").json()
        events_logged = [
            item for item in audit if item["event"] in {"realtime_session", "realtime_response"}
        ]
        assert len(events_logged) >= 3 and any(item.get("audio") is True for item in events_logged)


def test_whep_read_only_lanes_and_relay_config(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        defaults = client.get("/api/presenter/whep/settings").json()
        assert defaults["whep_base_url"] == "http://127.0.0.1:8889"
        updated = client.put(
            "/api/presenter/whep/settings",
            json={
                "whep_base_url": "https://relay.example.test/",
                "hls_base_url": "",
                "public_host": "relay.example.test:443",
            },
        ).json()
        assert updated["whep_base_url"] == "https://relay.example.test"
        assert updated["hls_base_url"] == "" and updated["public_host"] == "relay.example.test:443"
        assert (
            client.put(
                "/api/presenter/whep/settings", json={"whep_base_url": "ftp://bad"}
            ).status_code
            == 422
        )
        assert (
            client.put(
                "/api/presenter/whep/settings", json={"public_host": "bad host/thing"}
            ).status_code
            == 422
        )

        created = client.post(
            "/api/presenter/whep/lanes",
            json={
                "stream_name": "Lyra_Stage",
                "share_token": "share-123",
                "label": "Lyra live",
                "expires_minutes": 60,
            },
        )
        assert created.status_code == 201
        body = created.json()
        lane = body["lane"]
        assert lane["stream_name"] == "lyra_stage" and lane["read_only"] is True
        assert lane["active"] is True and lane["interactive_calls_stay_on_gateway"] is True
        assert lane["ai_label_required"] is True and lane["kiosk"] is True
        assert lane["obs_browser_source"] is True and lane["expires_at"] is not None
        token = body["viewer_token"]
        assert token and token not in json.dumps(lane)
        assert body["whep_url"] == f"https://relay.example.test/lyra_stage/whep?token={token}"
        assert body["hls_url"] is None
        assert body["embed"]["obs_browser_source_url"] == body["whep_url"]
        assert body["labels"] == {"ai_label": "AI-generated", "read_only": True}
        stored_text = (settings.home / "whep" / "lanes.json").read_text(encoding="utf-8")
        assert token not in stored_text

        assert (
            client.post("/api/presenter/whep/lanes", json={"stream_name": "lyra_stage"}).status_code
            == 422
        )
        assert (
            client.post("/api/presenter/whep/lanes", json={"stream_name": "bad name!"}).status_code
            == 422
        )
        listing = client.get("/api/presenter/whep/lanes").json()
        assert listing["read_only"] is True and len(listing["lanes"]) == 1
        assert "viewer_token" not in json.dumps(listing)
        config = client.get("/api/presenter/whep/config").json()
        assert "lyra_stage:" in config["yaml"] and "readOnly: yes" in config["yaml"]
        assert "whep: yes" in config["yaml"] and "hls: no" in config["yaml"]
        assert "token=" not in config["yaml"]
        assert config["applied_automatically"] is False
        assert config["interactive_calls_stay_on_gateway"] is True
        assert config["lane_count"] == 1 and config["active_lanes"] == 1

        assert client.delete(f"/api/presenter/whep/lanes/{lane['id']}").status_code == 204
        assert client.delete(f"/api/presenter/whep/lanes/{lane['id']}").status_code == 404
        lanes_after = client.get("/api/presenter/whep/lanes").json()["lanes"]
        assert lanes_after[0]["active"] is False
        # A revoked stream name can be reused for a fresh lane.
        assert (
            client.post("/api/presenter/whep/lanes", json={"stream_name": "lyra_stage"}).status_code
            == 201
        )
        config_empty = client.get("/api/presenter/whep/config").json()
        assert config_empty["active_lanes"] == 1
        assert client.get("/api/presenter/whep/lanes").status_code == 200
        audit = {item["event"] for item in client.get("/api/audit?limit=100").json()}
        assert {"whep_lane_created", "whep_lane_deleted", "whep_config_exported"} <= audit


class FakeObsSocket:
    def __init__(self, responses: dict[str, Any], *, fail: bool = False) -> None:
        self.responses = responses
        self.fail = fail
        self.sent: list[dict[str, Any]] = []
        self.queue: list[dict[str, Any]] = [
            {
                "op": 0,
                "d": {
                    "obsWebSocketVersion": "5.5.0",
                    "authentication": {"challenge": "chal", "salt": "salt"},
                },
            }
        ]
        self.closed = False

    def recv(self, timeout: float | None = None) -> str:
        if not self.queue:
            raise RuntimeError("queue empty")
        return json.dumps(self.queue.pop(0))

    def send(self, data: str) -> None:
        message = json.loads(data)
        self.sent.append(message)
        if message["op"] == 1:
            self.queue.append({"op": 2, "d": {"negotiatedRpcVersion": 1}})
        elif message["op"] == 6:
            request = message["d"]
            request_type = request["requestType"]
            if self.fail:
                self.queue.append(
                    {
                        "op": 7,
                        "d": {
                            "requestType": request_type,
                            "requestId": request["requestId"],
                            "requestStatus": {"result": False, "code": 600, "comment": "busy"},
                        },
                    }
                )
            else:
                self.queue.append(
                    {
                        "op": 7,
                        "d": {
                            "requestType": request_type,
                            "requestId": request["requestId"],
                            "requestStatus": {"result": True, "code": 100},
                            "responseData": self.responses.get(request_type, {}),
                        },
                    }
                )

    def close(self) -> None:
        self.closed = True


def test_obs_websocket_control_and_whip_config(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        initial = client.get("/api/presenter/obs/settings").json()
        assert initial["url"] == "ws://127.0.0.1:4455" and initial["password_configured"] is False
        updated = client.put(
            "/api/presenter/obs/settings",
            json={
                "url": "ws://127.0.0.1:4456",
                "password": "obs-secret-password",
                "scene": "Avatar Stage",
                "whip_base_url": "http://127.0.0.1:8890/",
            },
        )
        assert updated.status_code == 200
        assert updated.json()["password_configured"] is True
        assert "obs-secret-password" not in updated.text
        assert (
            client.put(
                "/api/presenter/obs/settings", json={"url": "http://127.0.0.1:4455"}
            ).status_code
            == 422
        )
        assert client.put("/api/presenter/obs/settings", json={"scene": "   "}).status_code == 422

        scripts: list[FakeObsSocket] = []

        def fake_connect(url: str, timeout: float) -> FakeObsSocket:
            assert url == "ws://127.0.0.1:4456" and timeout > 0
            socket = scripts.pop(0)
            return socket

        monkeypatch.setattr(obs_control, "_open_socket", fake_connect)
        scripts.append(
            FakeObsSocket(
                {
                    "GetVersion": {
                        "obsVersion": "31.0.0",
                        "obsWebSocketVersion": "5.5.0",
                        "rpcVersion": 1,
                    }
                }
            )
        )
        probe = client.post("/api/presenter/obs/probe").json()
        assert probe["connected"] is True and probe["obs_version"] == "31.0.0"
        # Authentication string is deterministic and the password never appears in messages.
        assert (
            obs_control.obs_auth_string("pass", "salt", "challenge")
            == base64.b64encode(
                hashlib.sha256(
                    (
                        base64.b64encode(hashlib.sha256(b"passsalt").digest()).decode()
                        + "challenge"
                    ).encode()
                ).digest()
            ).decode()
        )
        identify = obs_control.build_identify(
            {"authentication": {"salt": "s", "challenge": "c"}}, "pw"
        )
        assert identify["op"] == 1 and "authentication" in identify["d"]
        assert "authentication" not in obs_control.build_identify({}, "pw")["d"]
        request = obs_control.build_request("GetVersion", "rid-1")
        assert request["d"]["requestType"] == "GetVersion" and request["d"]["requestId"] == "rid-1"

        scripts.append(
            FakeObsSocket(
                {
                    "GetSceneList": {
                        "scenes": [{"sceneName": "Avatar Stage"}, {"sceneName": "Intro"}],
                        "currentProgramSceneName": "Avatar Stage",
                    }
                }
            )
        )
        scenes = client.get("/api/presenter/obs/scenes").json()
        assert (
            scenes["scenes"] == ["Avatar Stage", "Intro"]
            and scenes["current_scene"] == "Avatar Stage"
        )

        scripts.append(FakeObsSocket({"SetCurrentProgramScene": {}}))
        scene = client.post("/api/presenter/obs/scene", json={"scene": "Avatar Stage"}).json()
        assert scene == {"connected": True, "scene": "Avatar Stage"}

        scripts.append(FakeObsSocket({"StartVirtualCam": {}}))
        camera = client.post("/api/presenter/obs/virtual-camera", json={"enabled": True}).json()
        assert camera == {"connected": True, "virtual_camera": True}

        # OBS rejecting a request maps to 503.
        scripts.append(FakeObsSocket({}, fail=True))
        assert (
            client.post("/api/presenter/obs/scene", json={"scene": "Avatar Stage"}).status_code
            == 503
        )

        # Unreachable OBS: probe reports connected=false, actions return 503.
        def broken_connect(url: str, timeout: float) -> Any:
            raise OSError("connection refused")

        monkeypatch.setattr(obs_control, "_open_socket", broken_connect)
        down = client.post("/api/presenter/obs/probe").json()
        assert down["connected"] is False and "unavailable" in down["error"].lower()
        assert (
            client.post("/api/presenter/obs/scene", json={"scene": "Avatar Stage"}).status_code
            == 503
        )

        whip = client.post("/api/presenter/whip/config", json={"stream_name": "avatar-live"})
        assert whip.status_code == 200
        whip_body = whip.json()
        assert whip_body["server"] == "http://127.0.0.1:8890/avatar-live/whip"
        assert (
            whip_body["ingest_only"] is True
            and whip_body["viewer_playback"] == "read-only WHEP lane"
        )
        assert whip_body["obs_output_settings"]["service"] == "WHIP"
        token = whip_body["bearer_token"]
        assert token and whip_body["obs_output_settings"]["bearer_token"] == token
        assert (
            client.post("/api/presenter/whip/config", json={"stream_name": "bad name!"}).status_code
            == 422
        )
        audit_text = json.dumps(client.get("/api/audit?limit=100").json())
        assert "whip_config_created" in audit_text and token not in audit_text
        assert "obs-secret-password" not in audit_text
        assert "obs_probe" in audit_text and "obs_scene" in audit_text


def test_pluggable_avatar_engines_registry_and_external_adapter(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("AVATAR_AVATAR_ENGINE_URL", raising=False)
    monkeypatch.delenv("AVATAR_AVATAR_ENGINE_TOKEN", raising=False)
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        state = client.get("/api/presenter/avatar-engines").json()
        assert state["selected"] == "musetalk" and state["effective"] == "musetalk"
        assert state["honest_fallback"] is True and state["weights_bundled"] == ["musetalk"]
        by_id = {item["id"]: item for item in state["engines"]}
        assert set(by_id) == {"musetalk", "external-http", "offline-high-fidelity"}
        assert by_id["musetalk"]["configured"] is True and by_id["musetalk"]["effective"] is True
        assert (
            by_id["external-http"]["configured"] is False
            and by_id["external-http"]["bundled"] is False
        )
        assert by_id["offline-high-fidelity"]["bundled"] is False
        assert by_id["offline-high-fidelity"]["licence_check_required"] is True

        assert (
            client.put(
                "/api/presenter/avatar-engines",
                json={"selected": "external-http", "fallback_to_musetalk": False},
            ).status_code
            == 422
        )
        assert (
            client.put(
                "/api/presenter/avatar-engines",
                json={"selected": "offline-high-fidelity", "fallback_to_musetalk": False},
            ).status_code
            == 422
        )
        fallback = client.put(
            "/api/presenter/avatar-engines",
            json={"selected": "external-http", "fallback_to_musetalk": True},
        ).json()
        assert fallback["selected"] == "external-http" and fallback["effective"] == "musetalk"
        assert fallback["fallback_active"] is True
        assert (
            client.put(
                "/api/presenter/avatar-engines", json={"selected": "does-not-exist"}
            ).status_code
            == 422
        )

        monkeypatch.setenv("AVATAR_AVATAR_ENGINE_URL", "https://engine.example.test")
        monkeypatch.setenv("AVATAR_AVATAR_ENGINE_TOKEN", "engine-token-123")
        active = client.put(
            "/api/presenter/avatar-engines",
            json={"selected": "external-http", "fallback_to_musetalk": True},
        ).json()
        assert active["effective"] == "external-http" and active["fallback_active"] is False
        by_id = {item["id"]: item for item in active["engines"]}
        assert (
            by_id["external-http"]["configured"] is True
            and by_id["external-http"]["effective"] is True
        )
        audit = client.get("/api/audit?event=avatar_engine_updated").json()
        assert audit and audit[0]["effective"] == "external-http"

    class FakeResponse:
        def __init__(self, status_code: int, content: bytes) -> None:
            self.status_code = status_code
            self.content = content

    class FakeClient:
        def __init__(self, response: Any) -> None:
            self.response = response
            self.calls: list[dict[str, Any]] = []

        def post(self, url: str, files: Any = None, data: Any = None, headers: Any = None) -> Any:
            self.calls.append({"url": url, "files": files, "data": data, "headers": headers})
            if isinstance(self.response, Exception):
                raise self.response
            return self.response

    good = FakeClient(FakeResponse(200, b"FAKE-MP4-VIDEO"))
    video = call_external_lipsync(
        settings,
        photo=b"img",
        photo_filename="p.png",
        photo_content_type="image/png",
        audio=b"wav",
        audio_filename="a.wav",
        audio_content_type="audio/wav",
        aspect="9:16",
        captions=["Hello"],
        client=good,  # type: ignore[arg-type]
    )
    assert video == b"FAKE-MP4-VIDEO"
    call = good.calls[0]
    assert call["url"] == "https://engine.example.test/v1/lipsync"
    assert call["headers"] == {"Authorization": "Bearer engine-token-123"}
    assert call["data"] == {"aspect": "9:16", "captions": '["Hello"]'}
    assert call["files"]["photo"][1] == b"img" and call["files"]["audio"][1] == b"wav"

    with pytest.raises(VoiceUnavailable):
        call_external_lipsync(
            settings,
            photo=b"img",
            photo_filename="p.png",
            photo_content_type="image/png",
            audio=b"wav",
            audio_filename="a.wav",
            audio_content_type="audio/wav",
            client=FakeClient(FakeResponse(500, b"")),  # type: ignore[arg-type]
        )
    with pytest.raises(VoiceUnavailable):
        call_external_lipsync(
            settings,
            photo=b"img",
            photo_filename="p.png",
            photo_content_type="image/png",
            audio=b"wav",
            audio_filename="a.wav",
            audio_content_type="audio/wav",
            client=FakeClient(FakeResponse(200, b"")),  # type: ignore[arg-type]
        )
