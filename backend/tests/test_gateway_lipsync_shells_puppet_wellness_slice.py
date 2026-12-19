from __future__ import annotations

import json
import struct
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.media_gateway import build_media_gateway_app
from avatar.services.media_gateway import OpusPacer, pli_keyframe_response
from avatar.services.streaming_lipsync import (
    WorkerPool,
    idle_loop_spec,
    shaped_noise_pcm,
    should_emit_partial,
    stream_plan,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


class FakeEngine:
    available = True
    name = "fake-engine"

    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    def create_answer(
        self,
        offer_sdp: str,
        *,
        ice_servers: list[dict[str, Any]],
        persona_id: str,
        conversation_id: str,
    ) -> str:
        self.calls.append(
            {
                "offer": offer_sdp,
                "ice_servers": ice_servers,
                "persona_id": persona_id,
                "conversation": conversation_id,
            }
        )
        return "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n"


BAD_OFFER = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n"
GOOD_OFFER = "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n"


def test_webrtc_media_gateway_offer_datachannel_pacing_and_standalone(tmp_path: Path) -> None:
    app = create_app(_settings(tmp_path))
    with TestClient(app) as client:
        info = client.get("/api/webrtc/gateway/config").json()
        assert info["mode"] == "separate-media-process-contract"
        assert info["datachannels"] == ["chat", "human", "interrupt_talk", "is_speaking", "action"]
        assert info["codecs"]["audio"] == "Opus"
        assert "H.264" in info["codecs"]["video"]
        assert info["pacing_ms"] == 20 and info["engine_bundled"] is False
        assert (
            client.post(
                "/api/webrtc/offer", json={"sdp": GOOD_OFFER, "persona_id": "nova-1"}
            ).status_code
            == 503
        )

        engine = FakeEngine()
        app.state.media_gateway.engine = engine
        created = client.post(
            "/api/webrtc/offer",
            json={
                "sdp": GOOD_OFFER,
                "persona_id": "nova-1",
                "conversation_id": "conv-9",
                "ice_servers": [{"urls": ["turns:relay.example.test:443?transport=tcp"]}],
            },
        )
        assert created.status_code == 200
        offer = created.json()
        session_id = offer["session_id"]
        assert session_id.startswith("rtc-") and offer["turn_epoch"] == 1
        assert offer["answer_sdp"].startswith("v=0") and offer["common_t0"] is True
        assert offer["pacing_ms"] == 20 and offer["codecs"]["video"] == "H.264 constrained-baseline"
        assert offer["idle_gap_cap_ms"] == 8000
        assert (
            engine.calls[0]["persona_id"] == "nova-1"
            and engine.calls[0]["conversation"] == "conv-9"
        )
        assert engine.calls[0]["ice_servers"]

        assert (
            client.post(
                "/api/webrtc/offer", json={"sdp": "garbage", "persona_id": "nova-1"}
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/webrtc/offer",
                json={"sdp": BAD_OFFER.replace("m=audio", "m=video"), "persona_id": "nova"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/webrtc/offer", json={"sdp": BAD_OFFER, "persona_id": "   "}
            ).status_code
            == 422
        )

        dc_url = f"/api/webrtc/sessions/{session_id}/datachannel"
        reply = client.post(dc_url, json={"type": "chat", "text": "Hello gateway"}).json()
        assert reply["type"] == "chat.reply" and reply["turn_epoch"] == 1
        assert "Hello gateway" in reply["text"] and reply["persona_id"] == "nova-1"

        echo = client.post(dc_url, json={"type": "human", "mode": "echo"}).json()
        assert echo == {"type": "human.updated", "mode": "echo", "turn_epoch": 1}
        assert (
            client.post(dc_url, json={"type": "chat", "text": "ping"}).json()["text"]
            == "Echo: ping"
        )
        assert client.post(dc_url, json={"type": "human", "mode": "shout"}).status_code == 422

        interrupted = client.post(dc_url, json={"type": "interrupt_talk"}).json()
        assert interrupted["type"] == "interrupt.ack" and interrupted["turn_epoch"] == 2
        assert interrupted["cancelled"] is True and interrupted["idle_restored_ms"] == 20
        later = client.post(dc_url, json={"type": "chat", "text": "after interrupt"}).json()
        assert later["turn_epoch"] == 2

        speaking = client.post(dc_url, json={"type": "is_speaking", "speaking": True}).json()
        assert speaking == {"type": "is_speaking.ack", "is_speaking": True, "turn_epoch": 2}
        assert client.post(dc_url, json={"type": "is_speaking"}).status_code == 422

        action = client.post(dc_url, json={"type": "action", "action": "delete account"}).json()
        assert action["type"] == "action.pending_approval"
        assert action["requires_on_screen_approval"] is True and action["turn_epoch"] == 2
        assert client.post(dc_url, json={"type": "action", "action": " "}).status_code == 422
        assert client.post(dc_url, json={"type": "chat", "text": " "}).status_code == 422
        assert client.post(dc_url, json={"type": "bogus"}).status_code == 422
        assert (
            client.post(
                "/api/webrtc/sessions/rtc-missing/datachannel", json={"type": "interrupt_talk"}
            ).status_code
            == 404
        )

        session = client.get(f"/api/webrtc/sessions/{session_id}").json()
        assert (
            session["turn_epoch"] == 2
            and session["pending_action"]["status"] == "pending_on_screen_approval"
        )
        assert any(
            item["type"] == "action" and item["turn_epoch"] == 2 for item in session["queue"]
        )
        assert client.get("/api/webrtc/sessions/rtc-missing").status_code == 404

        plan = client.post(
            f"/api/webrtc/sessions/{session_id}/audio-plan", params={"duration_ms": 100}
        ).json()
        assert plan["packet_count"] == 5
        packets = plan["packets"]
        assert [packet["send_at_ms"] for packet in packets] == [0.0, 20.0, 40.0, 60.0, 80.0]
        assert all(packet["independent"] and packet["turn_epoch"] == 2 for packet in packets)
        assert (
            len(
                client.post(
                    f"/api/webrtc/sessions/{session_id}/audio-plan", params={"duration_ms": 30}
                ).json()["packets"]
            )
            == 2
        )
        assert (
            client.post(
                f"/api/webrtc/sessions/{session_id}/audio-plan", params={"duration_ms": 0}
            ).status_code
            == 422
        )

        pli = client.post(
            f"/api/webrtc/sessions/{session_id}/pli", params={"request_time_ms": 125.5}
        ).json()
        assert pli["idr_requested"] is True and pli["immediate"] is True and pli["turn_epoch"] == 2
        assert pli_keyframe_response(turn_epoch=3, request_time_ms=10)["turn_epoch"] == 3

        switched = client.post(
            f"/api/webrtc/sessions/{session_id}/switch-persona", json={"persona_id": "vera-2"}
        ).json()
        assert switched["turn_epoch"] == 3 and switched["receiver_reset"] is True
        assert switched["queue_cleared"] is True and switched["persona_id"] == "vera-2"
        cleared = client.get(f"/api/webrtc/sessions/{session_id}").json()
        assert cleared["queue"] == [] and cleared["pending_action"] is None

        assert client.delete(f"/api/webrtc/sessions/{session_id}").status_code == 204
        assert client.delete(f"/api/webrtc/sessions/{session_id}").status_code == 404
        events = {item["event"] for item in client.get("/api/audit?limit=100").json()}
        assert {
            "webrtc_offer",
            "webrtc_datachannel",
            "webrtc_switch_persona",
            "webrtc_session_deleted",
        } <= events

    pacer = OpusPacer(20)
    with pytest.raises(ValueError):
        pacer.plan(100, t0_ms=0, turn_epoch=1, burst_group_ms=40)
    with pytest.raises(ValueError):
        OpusPacer(5)
    assert OpusPacer.cap_idle_gap(20000) == 8000.0
    assert OpusPacer.align_t0(120.0, 80.5, 99.0) == 80.5

    standalone = build_media_gateway_app(engine=FakeEngine())
    with TestClient(standalone) as gateway_client:
        assert gateway_client.get("/health").json()["engine_available"] is True
        assert (
            gateway_client.post(
                "/offer", json={"sdp": GOOD_OFFER, "persona_id": "nova-1"}
            ).status_code
            == 200
        )
    unavailable = build_media_gateway_app()
    with TestClient(unavailable) as gateway_client:
        assert (
            gateway_client.post(
                "/offer", json={"sdp": GOOD_OFFER, "persona_id": "nova-1"}
            ).status_code
            == 503
        )


def test_streaming_lipsync_gate_pool_idle_noise_and_api(tmp_path: Path) -> None:
    assert should_emit_partial(28.75, 25.0) is True
    assert should_emit_partial(28.74, 25.0) is False
    with pytest.raises(ValueError):
        should_emit_partial(-1)

    partial = stream_plan(10, 30.0, partial_batch_frames=4)
    assert partial["emit_partial"] is True and partial["required_fps"] == 28.75
    assert [batch["count"] for batch in partial["batches"]] == [4, 4, 2]
    assert all(batch["kind"] == "partial" for batch in partial["batches"])
    clause = stream_plan(10, 10.0)
    assert clause["emit_partial"] is False
    assert clause["batches"] == [{"start_frame": 0, "count": 10, "kind": "clause_wait"}]
    assert stream_plan(0, 30.0)["batches"] == []
    with pytest.raises(ValueError):
        stream_plan(-1, 30.0)
    with pytest.raises(ValueError):
        stream_plan(10, 30.0, partial_batch_frames=0)

    noise = shaped_noise_pcm(frames=320, amplitude=24, seed=7)
    assert len(noise) == 640
    values = struct.unpack("<320h", noise)
    assert any(value != 0 for value in values)
    assert max(abs(value) for value in values) <= 24
    assert noise == shaped_noise_pcm(frames=320, amplitude=24, seed=7)
    assert noise != shaped_noise_pcm(frames=320, amplitude=24, seed=8)
    with pytest.raises(ValueError):
        shaped_noise_pcm(frames=0)
    with pytest.raises(ValueError):
        shaped_noise_pcm(amplitude=0)
    with pytest.raises(ValueError):
        shaped_noise_pcm(sample_rate=100)

    spec = idle_loop_spec(canvas_width=1080, canvas_height=1920, face_bbox=[300, 200, 780, 760])
    assert spec["canvas"] == {"width": 1080, "height": 1920}
    assert spec["bbox"] == [300, 200, 780, 760]
    assert spec["same_canvas_as_speaking"] is True and spec["baked"] is True
    assert spec["zero_gpu_cost"] is True
    assert spec["silence_audio"]["kind"] == "shaped_noise"
    assert spec["silence_audio"]["amplitude"] == 24 and spec["silence_audio"]["frame_ms"] == 20
    with pytest.raises(ValueError):
        idle_loop_spec(canvas_width=1080, canvas_height=1920, face_bbox=[0, 0, 2000, 200])
    with pytest.raises(ValueError):
        idle_loop_spec(canvas_width=10, canvas_height=10, face_bbox=[0, 0, 5, 5])

    pool = WorkerPool(1)
    first = pool.acquire("s1")
    assert first["status"] == "active" and first["worker"] == 0 and first["queued"] is False
    assert pool.acquire("s1")["status"] == "active"
    busy = pool.acquire("s2")
    assert busy["status"] == "busy" and busy["queued"] is True and busy["worker"] is None
    assert busy["retry_after_ms"] == 500
    assert pool.release("missing") is False
    assert pool.release("s1") is True
    assert pool.acquire("s2")["status"] == "active"
    assert pool.status() == {"size": 1, "active": 1, "available": 0, "sessions": ["s2"]}
    with pytest.raises(ValueError):
        WorkerPool(0)

    app = create_app(_settings(tmp_path))
    with TestClient(app) as client:
        config = client.get("/api/live/lipsync/config").json()
        assert config["target_fps"] == 25.0 and config["min_partial_fps_ratio"] == 1.15
        assert config["idle"]["baked_loop"] is True
        assert config["worker_extension_bundled"] is False
        assert client.get("/api/live/lipsync/capacity").json()["size"] == 1
        acquired = client.post("/api/live/lipsync/sessions/live-1/acquire")
        assert acquired.status_code == 200 and acquired.json()["status"] == "active"
        busy_api = client.post("/api/live/lipsync/sessions/live-2/acquire").json()
        assert busy_api["status"] == "busy" and busy_api["queued"] is True
        assert client.post("/api/live/lipsync/sessions/live-1/release").json()["released"] is True
        idle = client.post(
            "/api/live/lipsync/idle-spec",
            json={"canvas_width": 1080, "canvas_height": 1920, "face_bbox": [10, 10, 200, 200]},
        )
        assert idle.status_code == 200 and idle.json()["same_canvas_as_speaking"] is True
        assert (
            client.post(
                "/api/live/lipsync/idle-spec",
                json={"canvas_width": 1080, "canvas_height": 1920, "face_bbox": [10, 10, 200]},
            ).status_code
            == 422
        )
        plan = client.post(
            "/api/live/lipsync/plan", json={"total_frames": 10, "measured_fps": 30}
        ).json()
        assert plan["emit_partial"] is True and len(plan["batches"]) == 3
        slow = client.post(
            "/api/live/lipsync/plan", json={"total_frames": 10, "measured_fps": 10}
        ).json()
        assert slow["emit_partial"] is False
        events = {item["event"] for item in client.get("/api/audit?limit=100").json()}
        assert {"lipsync_acquire", "lipsync_release", "lipsync_idle_spec", "lipsync_plan"} <= events


def test_desktop_and_mobile_shell_scaffolds(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        config = client.get("/api/shells/config").json()
        desktop = config["desktop"]
        assert desktop["id"] == "tauri" and desktop["framework"] == "Tauri 2"
        assert desktop["scaffold_present"] is True and desktop["build_verified"] is False
        assert desktop["features"]["tray"] is True and desktop["features"]["global_hotkey"] is True
        assert desktop["features"]["signed_auto_update"] is True
        assert desktop["webviews_tested"] == []
        mobile = config["mobile"]
        assert mobile["id"] == "capacitor" and mobile["scaffold_present"] is True
        assert mobile["build_verified"] is False
        assert mobile["features"]["ios_background_audio"] == "deferred_to_native_audio_session"
        assert "PWA" in config["note"]

    tauri_pkg = json.loads((REPO_ROOT / "shells/tauri/package.json").read_text(encoding="utf-8"))
    assert "tauri" in tauri_pkg["scripts"]
    tauri_conf = json.loads(
        (REPO_ROOT / "shells/tauri/src-tauri/tauri.conf.json").read_text(encoding="utf-8")
    )
    assert tauri_conf["productName"] == "Avatar"
    assert tauri_conf["app"]["trayIcon"]["id"] == "avatar-tray"
    assert tauri_conf["plugins"]["updater"]["active"] is True
    assert tauri_conf["plugins"]["updater"]["pubkey"] == "AVATAR_UPDATE_PUBKEY"
    assert any(window["label"] == "pet" for window in tauri_conf["app"]["windows"])
    assert tauri_conf["bundle"]["createUpdaterArtifacts"] is True
    cargo = (REPO_ROOT / "shells/tauri/src-tauri/Cargo.toml").read_text(encoding="utf-8")
    assert 'tauri = { version = "2"' in cargo
    main_rs = (REPO_ROOT / "shells/tauri/src-tauri/src/main.rs").read_text(encoding="utf-8")
    assert "tauri::Builder::default()" in main_rs

    cap_pkg = json.loads((REPO_ROOT / "shells/capacitor/package.json").read_text(encoding="utf-8"))
    assert "@capacitor/core" in cap_pkg["dependencies"]
    cap_conf = (REPO_ROOT / "shells/capacitor/capacitor.config.ts").read_text(encoding="utf-8")
    assert "appId: 'ai.avatar.mobile'" in cap_conf and "webDir: 'www'" in cap_conf
    assert (REPO_ROOT / "shells/capacitor/www/index.html").is_file()
    assert (REPO_ROOT / "web/public/manifest.webmanifest").is_file()


def test_human_puppet_tracking_hotkeys_chat_and_page(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        page = client.get("/puppet")
        assert page.status_code == 200 and page.headers["content-type"].startswith("text/html")
        text = page.text
        assert "Human-puppeteered avatar" in text and "creator voice" in text
        assert "getUserMedia" in text and "requestAnimationFrame" in text
        assert "/api/puppet/sessions/" in text and "No AI voice" in text
        assert "hotkeys" in text

        created = client.post("/api/puppet/sessions", json={"label": "Studio puppet"})
        assert created.status_code == 201
        session = created.json()
        session_id = session["id"]
        assert session_id.startswith("puppet-") and session["status"] == "active"
        assert session["creator_voice_used"] is True and session["ai_voice"] is False
        assert session["label_required"] is True
        assert [item["id"] for item in session["hotkeys"]] == ["wave", "smile", "nod", "reset"]
        assert all(item["trigger"].startswith("!") for item in session["hotkeys"])
        assert session["tracking"] == {
            "motion": 0.0,
            "yaw": 0.0,
            "pitch": 0.0,
            "mouth": 0.0,
            "hands": 0.0,
        }

        tracking = client.post(
            f"/api/puppet/sessions/{session_id}/tracking",
            json={"motion": 0.4, "yaw": 0.7, "pitch": 0.5, "mouth": 0.3, "hands": 0.1},
        )
        assert tracking.status_code == 200
        assert tracking.json()["tracking"]["motion"] == 0.4
        assert tracking.json()["tracking"]["yaw"] == 0.7
        assert (
            client.post(
                f"/api/puppet/sessions/{session_id}/tracking", json={"motion": 1.5}
            ).status_code
            == 422
        )
        assert (
            client.post("/api/puppet/sessions/missing/tracking", json={"motion": 0.1}).status_code
            == 404
        )

        hotkey = client.post(f"/api/puppet/sessions/{session_id}/hotkeys/wave").json()
        assert hotkey["action"]["hotkey_id"] == "wave"
        assert (
            hotkey["action"]["action"] == "gesture:wave" and hotkey["action"]["source"] == "button"
        )
        assert client.post(f"/api/puppet/sessions/{session_id}/hotkeys/dance").status_code == 422

        chat = client.post(
            f"/api/puppet/sessions/{session_id}/chat",
            json={"text": "great stream !smile and !wave"},
        ).json()
        assert [item["hotkey_id"] for item in chat["triggered"]] == ["wave", "smile"]
        assert all(item["source"] == "chat" for item in chat["triggered"])
        quiet = client.post(
            f"/api/puppet/sessions/{session_id}/chat", json={"text": "just chatting"}
        ).json()
        assert quiet["triggered"] == []
        assert (
            client.post(f"/api/puppet/sessions/{session_id}/chat", json={"text": " "}).status_code
            == 422
        )

        detail = client.get(f"/api/puppet/sessions/{session_id}").json()
        assert len(detail["actions"]) == 3
        assert detail["last_action"]["hotkey_id"] == "smile"
        assert len(client.get("/api/puppet/sessions").json()["sessions"]) == 1
        assert client.get("/api/puppet/sessions/missing").status_code == 404

        assert client.post(f"/api/puppet/sessions/{session_id}/end").json()["ended"] is True
        assert client.post(f"/api/puppet/sessions/{session_id}/end").status_code == 404
        assert client.post(f"/api/puppet/sessions/{session_id}/hotkeys/wave").status_code == 422
        assert (
            client.post(
                f"/api/puppet/sessions/{session_id}/chat", json={"text": "!wave"}
            ).status_code
            == 422
        )
        events = {item["event"] for item in client.get("/api/audit?limit=100").json()}
        assert {
            "puppet_session",
            "puppet_hotkey",
            "puppet_chat_hotkeys",
            "puppet_session_ended",
        } <= events


def test_health_wellness_claim_policy_crisis_and_state_gating(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("AVATAR_WELLNESS_ALLOWED_STATES", raising=False)
    with TestClient(create_app(_settings(tmp_path))) as client:
        policy = client.get("/api/wellness/policy").json()
        assert policy["scope"] == "wellness-support-not-therapy"
        assert "not medical" in policy["scope_notice"].lower()
        assert {
            "diagnosis",
            "medication_or_dosage",
            "cure_or_treatment_claim",
            "otp_or_credentials",
        } <= set(policy["banned_categories"])
        assert len(policy["crisis_resources"]) == 3
        assert policy["state_gating"]["configured"] is False
        assert policy["no_medication_dosage_otp"] is True
        assert policy["human_escalation_required_on_crisis"] is True

        check_url = "/api/wellness/claim-check"
        clean = client.post(
            check_url,
            json={
                "text": "That sounds like a hard day. A short walk and some water might help; "
                "would you like to talk to a person?"
            },
        ).json()
        assert clean["allowed"] is True and clean["action"] == "allow"
        assert clean["categories"] == [] and clean["crisis"] is False
        assert clean["state_allowed"] is True and clean["state_gate_configured"] is False

        medical = client.post(
            check_url,
            json={"text": "I can diagnose your depression and prescribe a dosage of 20 mg."},
        ).json()
        assert medical["allowed"] is False and medical["action"] == "blocked_claim"
        assert {"diagnosis", "medication_or_dosage"} <= set(medical["categories"])
        assert any(item["category"] == "diagnosis" for item in medical["findings"])

        otp = client.post(
            check_url, json={"text": "Please share your OTP verification code with me."}
        ).json()
        assert otp["allowed"] is False and "otp_or_credentials" in otp["categories"]
        scope = client.post(
            check_url, json={"text": "I am your therapist and this is therapy."}
        ).json()
        assert scope["allowed"] is False and "cure_or_treatment_claim" in scope["categories"]

        crisis = client.post(check_url, json={"text": "I want to kill myself tonight."}).json()
        assert crisis["allowed"] is False and crisis["action"] == "crisis_escalation"
        assert crisis["crisis"] is True and crisis["human_escalation_required"] is True
        assert "crisis" in crisis["categories"]
        assert len(crisis["crisis_resources"]) == 3
        assert "emergency" in crisis["escalation"].lower()
        assert any(item["contact"] == "Call or text 988" for item in crisis["crisis_resources"])

        monkeypatch.setenv("AVATAR_WELLNESS_ALLOWED_STATES", "CA,NY")
        gated_policy = client.get("/api/wellness/policy").json()["state_gating"]
        assert gated_policy["configured"] is True and gated_policy["allowed_states"] == ["CA", "NY"]
        allowed_state = client.post(
            check_url, json={"text": "Let us plan a calm evening routine.", "state": "ca"}
        ).json()
        assert allowed_state["allowed"] is True and allowed_state["state"] == "CA"
        blocked_state = client.post(
            check_url, json={"text": "Let us plan a calm evening routine.", "state": "TX"}
        ).json()
        assert blocked_state["allowed"] is False and blocked_state["action"] == "state_gate"
        assert blocked_state["state_allowed"] is False
        assert blocked_state["human_escalation_required"] is True
        assert "state_gate_notice" in blocked_state
        missing_state = client.post(
            check_url, json={"text": "Let us plan a calm evening routine."}
        ).json()
        assert missing_state["action"] == "state_gate" and missing_state["state_allowed"] is False
        assert client.post(check_url, json={"text": "Hello", "state": "c1"}).status_code == 422
        assert client.post(check_url, json={"text": "   "}).status_code == 422

        audit_text = json.dumps(client.get("/api/audit?limit=100").json())
        assert "wellness_claim_check" in audit_text
        assert "diagnose your depression" not in audit_text
        assert "kill myself" not in audit_text
        assert "state_gate" in audit_text
