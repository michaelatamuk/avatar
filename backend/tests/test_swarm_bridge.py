from __future__ import annotations

from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.swarm_bridge import SwarmBridge, SwarmError


def _settings(tmp_path: Path, **extra: object) -> Settings:
    data: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    data.update(extra)
    return Settings(**data)  # type: ignore[arg-type]


def test_swarm_bridge_is_disabled_by_default(client: TestClient) -> None:
    status = client.get("/api/swarm/status")
    assert status.status_code == 200
    body = status.json()
    assert body["configured"] is False
    assert body["reachable"] is False
    assert "AVATAR_SWARM_URL" in body["detail"]
    chat = client.post("/api/swarm/chat", json={"message": "Hello"})
    assert chat.status_code == 502
    assert "not configured" in chat.json()["detail"].lower()


def test_swarm_bridge_status_and_chat_with_mock_transport(tmp_path: Path) -> None:
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        if request.url.path == "/api/v1/health":
            return httpx.Response(200, json={"ok": True})
        if request.url.path == "/api/v1/chat/completions":
            assert request.headers.get("Authorization") == "Bearer swarm-token"
            return httpx.Response(
                200,
                json={
                    "choices": [{"message": {"role": "assistant", "content": "Swarm plan ready."}}]
                },
            )
        return httpx.Response(404)

    settings = _settings(
        tmp_path,
        swarm_url="http://swarm.local/",
        swarm_token="swarm-token",
        swarm_model="swarm-model",
    )
    app = create_app(settings)
    app.state.swarm = SwarmBridge(settings, transport=httpx.MockTransport(handler))  # type: ignore[attr-defined]
    with TestClient(app) as client:
        status = client.get("/api/swarm/status").json()
        assert status == {
            "configured": True,
            "reachable": True,
            "url": "http://swarm.local",
            "detail": None,
        }
        response = client.post(
            "/api/swarm/chat",
            json={
                "message": "Plan my launch",
                "system_prompt": "Be brief",
                "session_id": "sw-123",
            },
        )
        assert response.status_code == 200
        assert response.json() == {
            "reply": "Swarm plan ready.",
            "session_id": "sw-123",
            "source": "jiuwenswarm",
        }
        chat_request = next(r for r in captured if r.url.path.endswith("/chat/completions"))
        payload = chat_request.content.decode("utf-8")
        assert "Plan my launch" in payload and "Be brief" in payload
        assert "swarm-model" in payload and "sw-123" in payload
        audit = client.get("/api/audit").json()
        assert audit[0]["event"] == "swarm_forwarded"
        assert "Plan my launch" not in str(audit[0])


def test_swarm_bridge_reports_unreachable_and_bad_payloads(tmp_path: Path) -> None:
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    settings = _settings(tmp_path, swarm_url="http://swarm.local")
    bridge = SwarmBridge(settings, transport=httpx.MockTransport(down))
    status = bridge.status()
    assert status["configured"] is True and status["reachable"] is False
    assert "unreachable" in status["detail"].lower()
    try:
        bridge.chat("Hello")
    except SwarmError as exc:
        assert "unreachable" in str(exc).lower()
    else:  # pragma: no cover
        raise AssertionError("expected SwarmError")

    def garbage(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": []})

    empty_bridge = SwarmBridge(settings, transport=httpx.MockTransport(garbage))
    try:
        empty_bridge.chat("Hello")
    except SwarmError as exc:
        assert "empty" in str(exc).lower()
    else:  # pragma: no cover
        raise AssertionError("expected SwarmError")
