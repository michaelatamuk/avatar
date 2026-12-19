from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.browser_automation import BrowserUnavailable, run_playwright_action
from avatar.services.media_transport import evaluate_pacing_quality
from avatar.services.sandbox import SandboxSessionTracker
from avatar.services.turn_taking import (
    TurnTakingController,
    contains_stop_word,
    interrupted_transcript,
    is_pure_backchannel,
    rms_to_level,
)


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc`\x00\x00"
    b"\x00\x02\x00\x01\xe5\x27\xde\xfc\x00\x00\x00\x00IEND\xaeB`\x82"
)


def test_turn_taking_state_machine_barge_in_and_latency_target(tmp_path: Path) -> None:
    config = None
    controller = TurnTakingController()
    assert controller.frame_ms == 32 and controller.pre_roll_ms == 300
    assert controller.stop_window_ms == 200 and controller.max_utterance_ms == 30000
    assert controller.base_threshold == 0.70 and controller.speaking_threshold == 0.85
    assert rms_to_level(450) == pytest.approx(0.703125)
    assert is_pure_backchannel("mm-hmm") is True
    assert is_pure_backchannel("okay, sure") is True
    assert is_pure_backchannel("mm-hmm but wait") is False
    assert contains_stop_word("Wait, stop now") is True
    assert contains_stop_word("keep going") is False
    assert interrupted_transcript("Hello wor") == "Hello wor [Interrupted by user]"
    assert interrupted_transcript("") == "[Interrupted by user]"

    # Pre-roll buffering and normal utterance end after the 200 ms stop window.
    for _ in range(12):
        event = controller.feed(0.2)
        assert event["event"] == "idle"
    started = controller.feed(0.9)
    assert started["event"] == "speech_start" and started["barge_in"] is False
    assert 256 <= started["pre_roll_ms"] <= 320
    assert controller.epoch == 1
    for _ in range(5):
        assert controller.feed(0.9)["event"] == "speech"
    for _ in range(6):
        assert controller.feed(0.1)["event"] == "speech"
    ended = controller.feed(0.1)
    assert ended["event"] == "speech_end" and ended["voiced_ms"] >= 160
    assert controller.state == "idle"

    # Short blip is discarded as noise.
    assert controller.feed(0.9)["event"] == "speech_start"
    controller.feed(0.9)
    for _ in range(7):
        last = controller.feed(0.0)
    assert last["event"] == "discard"

    # Max utterance cap resets the utterance.
    capped = TurnTakingController(max_utterance_ms=320)
    events = [capped.feed(0.9)["event"] for _ in range(10)]
    assert events[0] == "speech_start" and events[-1] == "max_utterance"
    assert capped.state == "idle"

    # While the assistant speaks the threshold rises to 0.85 and barge-in advances the epoch.
    barge = TurnTakingController()
    quiet_while_speaking = barge.feed(0.80, assistant_speaking=True)
    assert quiet_while_speaking["event"] == "idle"
    assert quiet_while_speaking["threshold"] == 0.85
    interrupted = barge.feed(0.90, assistant_speaking=True)
    assert interrupted["event"] == "speech_start"
    assert interrupted["barge_in"] is True and interrupted["interrupted"] is True
    assert interrupted["epoch"] == 2
    barge.reset()
    # Echo tail keeps the higher threshold for ~300 ms after assistant speech stops.
    idle_frames = 0
    for _ in range(12):
        event = barge.feed(0.80, assistant_speaking=False)
        if event["event"] == "speech_start":
            break
        idle_frames += 1
    assert idle_frames >= 8 and barge.state == "listening"
    assert barge.feed(0.2)["event"] in {"speech", "speech_end", "discard"}

    with TestClient(create_app(_settings(tmp_path))) as client:
        config = client.get("/api/live/turn-taking/config").json()
        assert config["mode"] == "energy-confidence-fallback"
        assert config["onnx_turn_model"] is False
        assert config["pre_roll_ms"] == 300 and config["stop_window_ms"] == 200
        assert "stop" in config["stop_words"] and "mm-hmm" in config["backchannels"]
        initial = client.get("/api/live/turn-metrics").json()
        assert initial["count"] == 0 and initial["meets_target"] is None
        recorded = client.post(
            "/api/live/turn-metrics", json={"latencies_ms": [800, 1000, 1100, 1400]}
        )
        assert recorded.status_code == 200
        summary = recorded.json()
        assert summary["count"] == 4 and summary["samples_added"] == 4
        assert summary["p50_ms"] == 1050.0 and summary["meets_target"] is True
        assert summary["p95_ms"] > summary["p50_ms"]
        assert summary["target_ms"] == 1200.0
        client.post("/api/live/turn-metrics", json={"latencies_ms": [1300]})
        published = client.get("/api/live/turn-metrics").json()
        assert published["count"] == 5 and published["config"]["frame_ms"] == 32
        assert client.post("/api/live/turn-metrics", json={"latencies_ms": [-1]}).status_code == 422
        assert client.post("/api/live/turn-metrics", json={"latencies_ms": []}).status_code == 422
        audit = client.get("/api/audit?event=turn_metrics_recorded").json()
        assert len(audit) == 2 and audit[0]["added"] == 1


def test_isolated_browser_sessions_policy_approvals_and_evidence(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        status = client.get("/api/browser/status").json()
        assert isinstance(status["playwright_available"], bool)
        assert status["runtime_ready"] is False and status["isolation"].startswith("one profile")
        assert "domain_allowlist" in status["features"]

        created = client.post(
            "/api/browser/sessions",
            json={"goal": "Check train times", "domains": ["Example.com", "example.com"]},
        )
        assert created.status_code == 201
        session = created.json()
        session_id = session["id"]
        assert session["domains"] == ["example.com"] and session["isolated_profile"] is True
        assert session["status"] == "active"
        token = session["live_view_token"]
        assert (
            token
            and session["live_view_url"] == f"/api/browser/sessions/{session_id}/live?token={token}"
        )
        assert Path(session["profile_dir"]).is_dir()
        stored = (settings.home / "browser_sessions" / "sessions.json").read_text(encoding="utf-8")
        assert token not in stored
        assert "live_view_token" not in client.get(f"/api/browser/sessions/{session_id}").json()
        assert "live_view_token" not in json.dumps(client.get("/api/browser/sessions").json())
        assert (
            client.post(
                "/api/browser/sessions", json={"goal": "Bad", "domains": ["not a domain!"]}
            ).status_code
            == 422
        )
        assert (
            client.post("/api/browser/sessions", json={"goal": "Bad", "domains": []}).status_code
            == 422
        )

        action_url = f"/api/browser/sessions/{session_id}/actions"
        allowed = client.post(
            action_url, json={"action": "navigate", "url": "https://sub.example.com/trains"}
        ).json()
        assert allowed["allowed"] is True and allowed["requires_approval"] is False
        denied = client.post(
            action_url, json={"action": "navigate", "url": "https://evil.test/phish"}
        ).json()
        assert denied["allowed"] is False and "allowlist" in denied["reason"].lower()
        creds = client.post(
            action_url, json={"action": "navigate", "url": "https://user:pw@example.com"}
        ).json()
        assert creds["allowed"] is False and "Credentials" in creds["reason"]
        assert (
            client.post(
                action_url, json={"action": "navigate", "url": "https://example.com", "extra": 1}
            ).status_code
            == 200
        )
        assert client.post(action_url, json={"action": "launch_missiles"}).status_code == 422

        commitment = client.post(action_url, json={"action": "submit_form"}).json()
        assert commitment["allowed"] is False and commitment["requires_approval"] is True
        assert commitment["approval_available"] is False
        approval = client.post(
            f"/api/browser/sessions/{session_id}/approvals",
            json={"action": "submit_form", "summary": "Submit booking", "details": "Train 08:00"},
        )
        assert approval.status_code == 201
        approval_id = approval.json()["id"]
        assert approval.json()["status"] == "pending"
        assert (
            client.post(
                f"/api/browser/sessions/{session_id}/approvals/{approval_id}/resolve",
                json={"approved": False},
            ).json()["status"]
            == "denied"
        )
        assert (
            client.post(action_url, json={"action": "submit_form"}).json()["requires_approval"]
            is True
        )
        second = client.post(
            f"/api/browser/sessions/{session_id}/approvals",
            json={"action": "submit_form", "summary": "Submit booking again"},
        ).json()
        resolved = client.post(
            f"/api/browser/sessions/{session_id}/approvals/{second['id']}/resolve",
            json={"approved": True},
        ).json()
        assert resolved["status"] == "approved"
        assert (
            client.post(
                f"/api/browser/sessions/{session_id}/approvals/{second['id']}/resolve",
                json={"approved": True},
            ).status_code
            == 422
        )
        approved_check = client.post(action_url, json={"action": "submit_form"}).json()
        assert approved_check["allowed"] is True and approved_check["requires_approval"] is False
        assert approved_check["approval_id"] == second["id"]
        assert (
            client.post(
                f"/api/browser/sessions/{session_id}/approvals",
                json={"action": "navigate", "summary": "Read only"},
            ).status_code
            == 422
        )

        # Pause, human takeover and resume block/restore agent actions.
        assert (
            client.post(f"/api/browser/sessions/{session_id}/state/pause").json()["status"]
            == "paused"
        )
        assert (
            client.post(
                action_url, json={"action": "navigate", "url": "https://example.com"}
            ).json()["allowed"]
            is False
        )
        assert (
            client.post(f"/api/browser/sessions/{session_id}/state/takeover").json()["status"]
            == "taken_over"
        )
        assert (
            client.post(f"/api/browser/sessions/{session_id}/state/resume").json()["status"]
            == "active"
        )
        assert (
            client.post(
                action_url, json={"action": "navigate", "url": "https://example.com"}
            ).json()["allowed"]
            is True
        )
        assert client.post(f"/api/browser/sessions/{session_id}/state/bogus").status_code == 404

        shot = client.post(
            f"/api/browser/sessions/{session_id}/screenshots",
            files={"image": ("evidence.png", PNG_BYTES, "image/png")},
        )
        assert shot.status_code == 201
        evidence = shot.json()
        assert evidence["sha256"] == hashlib.sha256(PNG_BYTES).hexdigest()
        assert evidence["bytes"] == len(PNG_BYTES)
        evidence_file = (
            settings.home / "browser_sessions" / "screenshots" / session_id / evidence["filename"]
        )
        assert evidence_file.is_file() and evidence_file.read_bytes() == PNG_BYTES
        assert (
            client.post(
                f"/api/browser/sessions/{session_id}/screenshots",
                files={"image": ("x.txt", b"x", "text/plain")},
            ).status_code
            == 415
        )

        with pytest.raises(BrowserUnavailable):
            run_playwright_action(
                settings, session_id, action="navigate", url="https://example.com"
            )

        assert client.delete(f"/api/browser/sessions/{session_id}").status_code == 204
        assert client.get(f"/api/browser/sessions/{session_id}").status_code == 404
        session_events = {item["event"] for item in client.get("/api/audit?limit=200").json()}
        assert {
            "browser_session_created",
            "browser_action_checked",
            "browser_approval_requested",
            "browser_approval_resolved",
            "browser_session_status",
            "browser_screenshot",
            "browser_session_deleted",
        } <= session_events


def test_sandbox_policy_limits_and_short_lived_approvals(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("AVATAR_SANDBOX_MICROVM_URL", raising=False)
    monkeypatch.delenv("AVATAR_SANDBOX_CONTAINER_GATEWAY_URL", raising=False)
    tracker = SandboxSessionTracker(
        {"wall_timeout_seconds": 1, "max_output_bytes": 100, "max_requests": 2}
    )
    assert tracker.spend("s1", output_bytes=40, elapsed_ms=100)["allowed"] is True
    assert tracker.spend("s1", output_bytes=60, elapsed_ms=200)["allowed"] is True
    assert tracker.spend("s1", output_bytes=1, elapsed_ms=10)["reason"] == "max_requests"
    assert tracker.spend("s2", output_bytes=101, elapsed_ms=10)["reason"] == "max_output_bytes"
    assert tracker.spend("s3", output_bytes=10, elapsed_ms=1001)["reason"] == "wall_timeout"
    with pytest.raises(ValueError):
        tracker.spend("s4", output_bytes=-1)

    with TestClient(create_app(_settings(tmp_path))) as client:
        status = client.get("/api/mcp/sandbox/status").json()
        assert status["backend"] == "windows-stdio-allowlist"
        assert status["backend_configured"] is True
        assert {"container-gateway", "microvm", "windows-stdio-allowlist"} == {
            item["id"] for item in status["backends"]
        }
        assert status["limits"]["max_requests"] == 20
        assert "windows-stdio-allowlist" in {item["id"] for item in status["backends"]}
        prefs = client.get("/api/mcp/sandbox/settings").json()
        assert prefs["windows_stdio_allowlist"] == ["python", "python3", "node", "uv"]

        assert (
            client.put("/api/mcp/sandbox/settings", json={"backend": "unknown"}).status_code == 422
        )
        assert (
            client.put(
                "/api/mcp/sandbox/settings", json={"limits": {"max_requests": 0}}
            ).status_code
            == 422
        )
        assert (
            client.put(
                "/api/mcp/sandbox/settings", json={"windows_stdio_allowlist": ["../evil"]}
            ).status_code
            == 422
        )
        updated = client.put(
            "/api/mcp/sandbox/settings",
            json={
                "require_approval_for_untrusted": True,
                "limits": {"wall_timeout_seconds": 10, "max_requests": 2, "max_output_bytes": 1024},
                "windows_stdio_allowlist": ["Python", "node"],
            },
        )
        assert updated.status_code == 200
        assert updated.json()["windows_stdio_allowlist"] == ["python", "node"]
        assert updated.json()["limits"]["max_requests"] == 2

        check_url = "/api/mcp/sandbox/check"
        pending = client.post(
            check_url, json={"server_id": "untrusted-mcp", "command": ["python", "-m", "server.py"]}
        )
        assert pending.status_code == 200
        decision = pending.json()
        assert decision["allowed"] is False and decision["requires_approval"] is True
        assert (
            decision["backend"] == "windows-stdio-allowlist" and decision["executable"] == "python"
        )
        assert decision["limits"]["max_requests"] == 2
        assert (
            client.post(
                check_url, json={"server_id": "x", "command": "python; rm -rf /"}
            ).status_code
            == 422
        )
        denied_exec = client.post(
            check_url, json={"server_id": "x", "command": ["evil.exe", "arg"]}
        ).json()
        assert denied_exec["allowed"] is False and denied_exec["requires_approval"] is False
        assert "allowlist" in denied_exec["reason"]
        trusted = client.post(
            check_url,
            json={"server_id": "local", "command": ["node", "server.js"], "untrusted": False},
        ).json()
        assert trusted["allowed"] is True and trusted["requires_approval"] is False

        issued = client.post(
            "/api/mcp/sandbox/approve", json={"server_id": "untrusted-mcp", "executable": "python"}
        )
        assert issued.status_code == 201
        token = issued.json()["approval_token"]
        approved = client.post(
            check_url,
            json={
                "server_id": "untrusted-mcp",
                "command": ["python", "-m", "server.py"],
                "approval_token": token,
            },
        ).json()
        assert approved["allowed"] is True and approved["requires_approval"] is False
        assert approved["approval_token_valid"] is True
        bad_token = client.post(
            check_url,
            json={
                "server_id": "untrusted-mcp",
                "command": ["python", "-m", "server.py"],
                "approval_token": "0.bogus",
            },
        ).json()
        assert bad_token["approval_token_valid"] is False and bad_token["allowed"] is False

        monkeypatch.setenv("AVATAR_SANDBOX_MICROVM_URL", "http://microvm.local")
        assert (
            client.put("/api/mcp/sandbox/settings", json={"backend": "microvm"}).status_code == 200
        )
        assert client.get("/api/mcp/sandbox/status").json()["backend_configured"] is True
        micro = client.post(
            check_url, json={"server_id": "untrusted-mcp", "command": ["python", "-c", "code"]}
        ).json()
        assert micro["backend"] == "microvm" and micro["requires_approval"] is True
        monkeypatch.delenv("AVATAR_SANDBOX_MICROVM_URL", raising=False)
        down = client.post(
            check_url, json={"server_id": "untrusted-mcp", "command": ["python", "-c", "code"]}
        ).json()
        assert down["allowed"] is False and "not configured" in down["reason"]

        audit = {item["event"] for item in client.get("/api/audit?limit=100").json()}
        assert {"sandbox_settings_updated", "sandbox_approval_issued", "sandbox_check"} <= audit


def test_kiosk_flows_pwa_entry_and_legal_gated_wechat_bridge(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name in (
        "AVATAR_WECHAT_APP_ID",
        "AVATAR_WECHAT_APP_SECRET",
        "AVATAR_WECHAT_REDIRECT_URI",
        "AVATAR_WECHAT_LEGAL_CONFIRMED",
        "AVATAR_WECHAT_MINI_APP_ID",
    ):
        monkeypatch.delenv(name, raising=False)
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        config = client.get("/api/kiosk/config").json()
        assert config["mode"] == "kiosk" and config["pwa"]["installable"] is True
        assert config["pwa"]["service_worker"] == "/sw.js"
        assert config["offline_intranet"] is True and config["data_leaves_site"] is False
        assert "qr_payload" in config["qr_flows"]

        created = client.post(
            "/api/kiosk/sessions",
            json={
                "label": "Lobby",
                "persona_id": "nova-1",
                "idle_timeout_seconds": 15,
                "max_session_minutes": 1,
                "studio_url": "https://kiosk.example.test/",
            },
        )
        assert created.status_code == 201
        session = created.json()
        session_id = session["id"]
        assert session["entry_url"] == f"https://kiosk.example.test/kiosk?session={session_id}"
        assert session["qr_payload"] == session["entry_url"]
        assert session["nfc_ndef_record"]["payload"] == session["entry_url"]
        assert len(session["pair_code"]) == 6 and session["pair_code"].isdigit()
        assert session["ai_label"] == "AI-generated" and session["offline_intranet"] is True
        assert (
            client.post("/api/kiosk/sessions", json={"idle_timeout_seconds": 5}).status_code == 422
        )
        assert (
            client.post("/api/kiosk/sessions", json={"max_session_minutes": 0}).status_code == 422
        )
        assert client.post("/api/kiosk/sessions", json={"persona_id": "bad id"}).status_code == 422
        assert (
            client.post("/api/kiosk/sessions", json={"studio_url": "ftp://bad"}).status_code == 422
        )

        assert client.get(f"/api/kiosk/sessions/{session_id}").json()["status"] == "active"
        beat = client.post(f"/api/kiosk/sessions/{session_id}/heartbeat").json()
        assert beat["status"] == "active"
        assert len(client.get("/api/kiosk/sessions").json()["sessions"]) == 1

        # Idle timeout marks the session idle; a heartbeat reactivates it.
        sessions_path = settings.home / "kiosk" / "sessions.json"
        payload = json.loads(sessions_path.read_text(encoding="utf-8"))
        for item in payload["sessions"]:
            if item["id"] == session_id:
                item["last_seen_at"] = "2020-01-01T00:00:00+00:00"
                item["expires_at"] = "2030-01-01T00:00:00+00:00"
        sessions_path.write_text(json.dumps(payload), encoding="utf-8")
        idle = client.get(f"/api/kiosk/sessions/{session_id}").json()
        assert idle["status"] == "idle" and idle["status_reason"] == "idle timeout reached"
        assert (
            client.post(f"/api/kiosk/sessions/{session_id}/heartbeat").json()["status"] == "active"
        )

        # Expired max-duration sessions cannot be revived by heartbeats.
        payload = json.loads(sessions_path.read_text(encoding="utf-8"))
        for item in payload["sessions"]:
            if item["id"] == session_id:
                item["last_seen_at"] = "2020-01-01T00:00:00+00:00"
                item["expires_at"] = "2020-01-01T00:00:00+00:00"
        sessions_path.write_text(json.dumps(payload), encoding="utf-8")
        expired = client.get(f"/api/kiosk/sessions/{session_id}").json()
        assert expired["status"] == "expired"
        assert (
            client.post(f"/api/kiosk/sessions/{session_id}/heartbeat").json()["status"] == "expired"
        )
        assert client.post(f"/api/kiosk/sessions/{session_id}/end").json() == {
            "ended": True,
            "session_id": session_id,
        }
        assert client.post("/api/kiosk/sessions/missing/end").status_code == 404
        assert client.get("/api/kiosk/sessions/missing").status_code == 404
        assert client.post("/api/kiosk/sessions/missing/heartbeat").status_code == 404

        page = client.get("/kiosk")
        assert page.status_code == 200 and page.headers["content-type"].startswith("text/html")
        assert "Avatar Kiosk" in page.text and "AI-generated" in page.text
        assert "fetch('/api/kiosk/sessions/" in page.text

        status = client.get("/api/wechat/bridge/status").json()
        assert status["enabled"] is False and status["default_disabled"] is True
        assert status["secret_in_response"] is False
        assert client.get("/api/wechat/bridge/login-url").status_code == 403
        monkeypatch.setenv("AVATAR_WECHAT_APP_ID", "wx-test-app")
        monkeypatch.setenv("AVATAR_WECHAT_APP_SECRET", "wechat-super-secret")
        monkeypatch.setenv(
            "AVATAR_WECHAT_REDIRECT_URI", "https://avatar.example.test/api/wechat/callback"
        )
        status = client.get("/api/wechat/bridge/status").json()
        assert status["configured"] is True and status["enabled"] is False
        assert client.get("/api/wechat/bridge/login-url").status_code == 403
        monkeypatch.setenv("AVATAR_WECHAT_LEGAL_CONFIRMED", "1")
        status = client.get("/api/wechat/bridge/status").json()
        assert status["enabled"] is True and status["legal_confirmed"] is True
        login = client.get(
            "/api/wechat/bridge/login-url", params={"studio_url": "https://kiosk.example.test"}
        )
        assert login.status_code == 200
        body = login.json()
        assert body["login_url"].startswith(
            "https://open.weixin.qq.com/connect/qrconnect?appid=wx-test-app"
        )
        assert (
            "redirect_uri=https%3A%2F%2Favatar.example.test%2Fapi%2Fwechat%2Fcallback"
            in body["login_url"]
        )
        assert body["state"] in body["login_url"] and body["secret_in_response"] is False
        assert body["legal_notice"].startswith("WeChat login and mini-program bridges")
        assert "wechat-super-secret" not in login.text
        assert client.post(
            "/api/wechat/bridge/verify-state", json={"state": body["state"]}
        ).json() == {"valid": True}
        assert client.post(
            "/api/wechat/bridge/verify-state", json={"state": body["state"] + "x"}
        ).json() == {"valid": False}
        assert (
            client.get(
                "/api/wechat/bridge/login-url", params={"studio_url": "ftp://bad"}
            ).status_code
            == 422
        )
        audit = {item["event"] for item in client.get("/api/audit?limit=100").json()}
        assert {"kiosk_session_created", "kiosk_session_ended", "wechat_login_url_built"} <= audit


def test_wrtc_media_engine_option_and_pacing_quality(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("AVATAR_WRTC_BINARY", raising=False)
    binary = tmp_path / "wrtc-engine.bin"
    binary.write_bytes(b"stub")
    with TestClient(create_app(_settings(tmp_path))) as client:
        initial = client.get("/api/webrtc/media-engine").json()
        assert initial["selected"] == "aiortc-fallback"
        assert initial["effective"] == "aiortc-fallback" and initial["fallback_active"] is False
        assert initial["wrtc_beta_status"] == "beta" and initial["engine_binary_bundled"] is False
        assert "OpenH264" in initial["openh264_caveat"]
        by_id = {item["id"]: item for item in initial["backends"]}
        assert by_id["wrtc-option"]["beta"] is True
        assert any("OpenH264" in caveat for caveat in by_id["wrtc-option"]["caveats"])
        assert (
            by_id["aiortc-fallback"]["selected"] is True
            and by_id["aiortc-fallback"]["effective"] is True
        )
        assert "create_offer" in initial["transport_interface"]

        assert (
            client.put("/api/webrtc/media-engine", json={"selected": "wrtc-option"}).status_code
            == 422
        )
        assert (
            client.put("/api/webrtc/media-engine", json={"selected": "unknown"}).status_code == 422
        )
        assert (
            client.put(
                "/api/webrtc/media-engine",
                json={"selected": "aiortc-fallback", "jitter_buffer_ms": 10},
            ).status_code
            == 422
        )

        monkeypatch.setenv("AVATAR_WRTC_BINARY", str(binary))
        selected = client.put(
            "/api/webrtc/media-engine",
            json={"selected": "wrtc-option", "jitter_buffer_ms": 80, "pacing_ms": 25},
        )
        assert selected.status_code == 200
        body = selected.json()
        assert body["selected"] == "wrtc-option" and body["effective"] == "wrtc-option"
        assert body["configured"] is True and body["fallback_active"] is False
        assert body["jitter_buffer_ms"] == 80 and body["pacing_ms"] == 25
        assert body["wrtc_binary_configured"] is True
        by_id = {item["id"]: item for item in body["backends"]}
        assert (
            by_id["wrtc-option"]["available"] is True and by_id["wrtc-option"]["effective"] is True
        )

        good = client.post(
            "/api/webrtc/media-engine/quality",
            json={
                "samples": [
                    {
                        "packets": 100,
                        "lost_packets": 0,
                        "jitter_ms": 20,
                        "buffer_ms": 60,
                        "pacing_interval_ms": 20,
                    },
                    {
                        "packets": 100,
                        "lost_packets": 0,
                        "jitter_ms": 22,
                        "buffer_ms": 70,
                        "pacing_interval_ms": 20,
                    },
                ]
            },
        )
        assert good.status_code == 200
        report = good.json()
        assert report["grade"] == "excellent" and report["score"] >= 85
        assert report["within_target"] is True and report["issues"] == []
        assert report["recommended_buffer_ms"] >= 40

        bad = client.post(
            "/api/webrtc/media-engine/quality",
            json={
                "samples": [
                    {
                        "packets": 100,
                        "lost_packets": 8,
                        "jitter_ms": 120,
                        "buffer_ms": 250,
                        "pacing_interval_ms": 45,
                    }
                ]
            },
        ).json()
        assert bad["within_target"] is False and bad["grade"] in {"fair", "poor"}
        assert {
            "packet_loss_above_1_percent",
            "jitter_above_50ms",
            "pacing_outside_15_30ms",
            "buffer_above_150ms",
        } <= set(bad["issues"])
        assert bad["recommended_buffer_ms"] == 300
        assert (
            client.post(
                "/api/webrtc/media-engine/quality",
                json={
                    "samples": [
                        {"packets": 0, "jitter_ms": 1, "buffer_ms": 1, "pacing_interval_ms": 20}
                    ]
                },
            ).status_code
            == 422
        )
        with pytest.raises(ValueError):
            evaluate_pacing_quality([])
        audit = {item["event"] for item in client.get("/api/audit?limit=100").json()}
        assert {"media_engine_updated", "media_quality_evaluated"} <= audit
