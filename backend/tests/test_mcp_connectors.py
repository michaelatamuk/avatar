from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.models import McpToolApproval
from avatar.services.mcp import McpClient, McpError, validate_connector_url


class FakeMcpServer:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []
        self.sse_tools = False
        self.fail_initialize = False
        self.fail_tools = False
        self.require_session = True

    def handler(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        self.calls.append(body)
        method = body.get("method")
        request_id = body.get("id")
        if method == "notifications/initialized":
            return httpx.Response(202, headers={"Mcp-Session-Id": "sess-1"})
        if (
            self.require_session
            and method in {"tools/list", "tools/call"}
            and request.headers.get("Mcp-Session-Id") != "sess-1"
        ):
            return httpx.Response(400, json={"detail": "missing session"})
        if method == "initialize":
            if self.fail_initialize:
                return httpx.Response(503)
            return httpx.Response(
                200,
                headers={"Mcp-Session-Id": "sess-1"},
                json={
                    "jsonrpc": "2.0",
                    "id": request_id,
                    "result": {
                        "protocolVersion": "2025-03-26",
                        "serverInfo": {"name": "Fake MCP", "version": "1.0"},
                        "capabilities": {"tools": {}},
                    },
                },
            )
        if method == "tools/list":
            if self.fail_tools:
                return httpx.Response(500)
            payload = {
                "jsonrpc": "2.0",
                "id": request_id,
                "result": {
                    "tools": [
                        {
                            "name": "search_docs",
                            "description": "Search the team knowledge base",
                            "inputSchema": {
                                "type": "object",
                                "properties": {"q": {"type": "string"}},
                            },
                        },
                        {
                            "name": "send_email",
                            "description": "Send an email",
                            "inputSchema": {"type": "object"},
                        },
                        {"name": "explode", "description": "Always fails", "inputSchema": {}},
                        {"name": "bad name!", "description": "ignored", "inputSchema": {}},
                    ]
                },
            }
            if self.sse_tools:
                return httpx.Response(
                    200,
                    headers={"content-type": "text/event-stream"},
                    content=f"event: message\ndata: {json.dumps(payload)}\n\n".encode(),
                )
            return httpx.Response(200, json=payload)
        if method == "tools/call":
            params = body.get("params", {})
            name = params.get("name")
            arguments = params.get("arguments", {})
            if name == "explode":
                return httpx.Response(500)
            result = {
                "content": [
                    {
                        "type": "text",
                        "text": f"{name}: {json.dumps(arguments, sort_keys=True)}",
                    }
                ],
                "isError": name == "failed_tool",
            }
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": request_id, "result": result})
        return httpx.Response(400, json={"detail": "unknown method"})

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.handler)


def _settings(tmp_path: Path, **extra: object) -> Settings:
    data: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "auto_memory": False,
        "mcp_timeout_seconds": 2.0,
        "_env_file": None,
    }
    data.update(extra)
    return Settings(**data)  # type: ignore[arg-type]


def _client(tmp_path: Path, server: FakeMcpServer) -> TestClient:
    app = create_app(_settings(tmp_path))
    app.state.mcp_transport = server.transport()
    return TestClient(app)


def _create_connector(
    client: TestClient,
    *,
    name: str = "Local tools",
    url: str = "http://127.0.0.1:8765/mcp",
    enabled: bool = True,
    trusted: bool = False,
    allowed_tools: list[str] | None = None,
    tool_policies: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "name": name,
        "url": url,
        "enabled": enabled,
        "trusted": trusted,
        "allowed_tools": allowed_tools or [],
        "tool_policies": tool_policies or {},
    }
    response = client.post("/api/mcp/connectors", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def test_validate_connector_url_rules(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    assert validate_connector_url("http://127.0.0.1:8765/mcp", settings) == (
        "http://127.0.0.1:8765/mcp"
    )
    assert validate_connector_url("https://mcp.example.com/rpc", settings) == (
        "https://mcp.example.com/rpc"
    )
    for url in (
        "ftp://example.com/mcp",
        "file:///etc/passwd",
        "https://user:pass@example.com/mcp",
        "http://169.254.169.254/latest/meta-data",
        "http://[::1]:8765/mcp".replace("[::1]", "[fe80::1]"),
        "http://metadata.google.internal/",
        "http://224.0.0.1/mcp",
    ):
        with pytest.raises(McpError):
            validate_connector_url(url, settings)
    allowlisted = _settings(tmp_path / "allow", egress_allowlist="allowed.example.com")
    with pytest.raises(McpError, match="egress allowlist"):
        validate_connector_url("https://blocked.example.com/mcp", allowlisted)
    assert validate_connector_url("https://allowed.example.com/mcp", allowlisted)


def test_connector_crud_check_tools_and_allowlist(tmp_path: Path) -> None:
    server = FakeMcpServer()
    with _client(tmp_path, server) as client:
        connector = _create_connector(client, enabled=False, trusted=False)
        assert connector["enabled"] is False and connector["trusted"] is False
        assert connector["tools"] == [] and connector["status"] == "unknown"
        assert connector["allowed_tools"] == []
        connector_id = connector["id"]

        bad_url = client.post(
            "/api/mcp/connectors",
            json={"name": "Bad", "url": "ftp://example.com/mcp"},
        )
        assert bad_url.status_code == 400
        bad_tool = client.post(
            "/api/mcp/connectors",
            json={
                "name": "Bad",
                "url": "http://127.0.0.1:8765/mcp",
                "allowed_tools": ["bad name!"],
            },
        )
        assert bad_tool.status_code == 422

        checked = client.post(f"/api/mcp/connectors/{connector_id}/check")
        assert checked.status_code == 200
        body = checked.json()
        assert body["status"] == "ok"
        assert body["server_name"] == "Fake MCP"
        assert body["protocol_version"] == "2025-03-26"
        assert [tool["name"] for tool in body["tools"]] == [
            "search_docs",
            "send_email",
            "explode",
        ]
        assert all(tool["allowed"] is False for tool in body["tools"])
        assert all(tool["approval_required"] is True for tool in body["tools"])
        assert body["last_checked_at"] is not None

        updated = client.patch(
            f"/api/mcp/connectors/{connector_id}",
            json={
                "enabled": True,
                "allowed_tools": ["search_docs"],
                "tool_policies": {
                    "search_docs": {"scope": "read", "approval_required": False},
                    "send_email": {"scope": "external", "approval_required": True},
                },
            },
        )
        assert updated.status_code == 200
        tools = {tool["name"]: tool for tool in updated.json()["tools"]}
        assert tools["search_docs"]["allowed"] is True
        # Untrusted connectors always require approval, even when the policy says otherwise.
        assert tools["search_docs"]["approval_required"] is True
        assert tools["search_docs"]["scope"] == "read"
        assert tools["send_email"]["allowed"] is False
        assert tools["send_email"]["scope"] == "external"

        trusted = client.patch(f"/api/mcp/connectors/{connector_id}", json={"trusted": True}).json()
        tools = {tool["name"]: tool for tool in trusted["tools"]}
        assert tools["search_docs"]["approval_required"] is False
        assert tools["search_docs"]["allowed"] is True
        assert tools["send_email"]["approval_required"] is True

        moved = client.patch(
            f"/api/mcp/connectors/{connector_id}",
            json={"url": "https://mcp.example.com/rpc"},
        ).json()
        assert moved["status"] == "unknown"
        assert moved["tools"] == []
        assert moved["last_checked_at"] is None

        audit = client.get("/api/audit").json()
        events = [entry["event"] for entry in audit]
        assert "mcp_connector_created" in events
        assert "mcp_connector_checked" in events
        assert "mcp_connector_updated" in events
        checked_event = next(entry for entry in audit if entry["event"] == "mcp_connector_checked")
        assert checked_event["tool_count"] == 3
        assert checked_event["status"] == "ok"

        assert client.delete(f"/api/mcp/connectors/{connector_id}").status_code == 204
        assert client.get(f"/api/mcp/connectors/{connector_id}").status_code == 404
        assert client.get("/api/mcp/connectors").json() == []
        assert client.delete(f"/api/mcp/connectors/{connector_id}").status_code == 404

        # A failing server records an error state without crashing the manager.
        failing = FakeMcpServer()
        failing.fail_initialize = True
        client.app.state.mcp_transport = failing.transport()  # type: ignore[attr-defined]
        broken = _create_connector(client, name="Broken", enabled=False)
        failed = client.post(f"/api/mcp/connectors/{broken['id']}/check").json()
        assert failed["status"] == "error"
        assert "HTTP 503" in failed["last_error"]
        assert failed["tools"] == []


def test_sse_discovery_and_invalid_response_handling(tmp_path: Path) -> None:
    server = FakeMcpServer()
    server.sse_tools = True
    client = McpClient("http://fake.test/mcp", transport=server.transport())
    info = client.initialize()
    assert info["serverInfo"]["name"] == "Fake MCP"
    tools = client.list_tools()
    assert [tool["name"] for tool in tools] == ["search_docs", "send_email", "explode"]

    def error_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"jsonrpc": "2.0", "id": 1, "error": {"code": -32000, "message": "boom" * 100}},
        )

    with pytest.raises(McpError, match="MCP error"):
        McpClient("http://fake.test/mcp", transport=httpx.MockTransport(error_handler)).initialize()

    def garbage(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="not json", headers={"content-type": "application/json"})

    with pytest.raises(McpError, match="invalid response"):
        McpClient("http://fake.test/mcp", transport=httpx.MockTransport(garbage)).initialize()


def test_untrusted_tool_calls_require_on_screen_approval(tmp_path: Path) -> None:
    server = FakeMcpServer()
    with _client(tmp_path, server) as client:
        connector = _create_connector(
            client,
            enabled=True,
            trusted=False,
            allowed_tools=["search_docs", "send_email", "explode"],
        )
        connector_id = connector["id"]
        assert client.post(f"/api/mcp/connectors/{connector_id}/check").status_code == 200

        first = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "search_docs", "arguments": {"q": "billing policy"}},
        )
        assert first.status_code == 200
        pending = first.json()
        assert pending["status"] == "approval_required"
        assert pending["approval_id"]
        assert "search_docs" in pending["summary"]
        assert pending["result"] is None
        assert not any(call.get("method") == "tools/call" for call in server.calls)

        approvals = client.get("/api/mcp/approvals").json()
        assert len(approvals) == 1
        assert approvals[0]["id"] == pending["approval_id"]
        assert approvals[0]["tool_name"] == "search_docs"
        assert approvals[0]["arguments"] == {"q": "billing policy"}
        assert approvals[0]["connector_name"] == "Local tools"

        # No timeout auto-approval: resolving requires an explicit approved flag.
        missing = client.post("/api/mcp/approvals/missing/resolve", json={"approved": True})
        assert missing.status_code == 404

        approved = client.post(
            f"/api/mcp/approvals/{pending['approval_id']}/resolve", json={"approved": True}
        )
        assert approved.status_code == 200
        completed = approved.json()
        assert completed["status"] == "completed"
        assert completed["is_error"] is False
        text = completed["result"]["content"][0]["text"]
        assert "search_docs:" in text and "billing policy" in text
        assert client.get("/api/mcp/approvals").json() == []
        again = client.post(
            f"/api/mcp/approvals/{pending['approval_id']}/resolve", json={"approved": True}
        )
        assert again.status_code == 409

        # Declining never calls the tool.
        call_count = sum(1 for call in server.calls if call.get("method") == "tools/call")
        declined_request = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "send_email", "arguments": {"to": "a@example.com"}},
        ).json()
        declined = client.post(
            f"/api/mcp/approvals/{declined_request['approval_id']}/resolve",
            json={"approved": False},
        )
        assert declined.status_code == 200
        assert declined.json()["status"] == "declined"
        assert sum(1 for call in server.calls if call.get("method") == "tools/call") == call_count

        # Expiry returns 410 and never executes.
        expiring = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "search_docs", "arguments": {"q": "late"}},
        ).json()
        session_factory = client.app.state.session_factory  # type: ignore[attr-defined]
        with session_factory() as db:
            row = db.get(McpToolApproval, expiring["approval_id"])
            assert row is not None
            row.expires_at = datetime.now(UTC) - timedelta(seconds=5)
            db.commit()
        expired = client.post(
            f"/api/mcp/approvals/{expiring['approval_id']}/resolve", json={"approved": True}
        )
        assert expired.status_code == 410
        assert "expired" in expired.json()["detail"].lower()
        assert sum(1 for call in server.calls if call.get("method") == "tools/call") == call_count
        assert client.get("/api/mcp/approvals").json() == []

        # Approved calls that fail upstream are recorded as failed, not crashed.
        failing = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "explode", "arguments": {}},
        ).json()
        failed = client.post(
            f"/api/mcp/approvals/{failing['approval_id']}/resolve", json={"approved": True}
        )
        assert failed.status_code == 200
        assert failed.json()["status"] == "failed"
        assert "HTTP 500" in failed.json()["detail"]

        audit = client.get("/api/audit").json()
        events = [entry["event"] for entry in audit]
        for expected in (
            "mcp_call_requested",
            "mcp_call_approved",
            "mcp_call_completed",
            "mcp_call_declined",
            "mcp_call_expired",
            "mcp_call_failed",
        ):
            assert expected in events
        serialized = str(audit)
        assert "billing policy" not in serialized
        assert "a@example.com" not in serialized


def test_call_validation_trusted_immediate_and_connector_cleanup(tmp_path: Path) -> None:
    server = FakeMcpServer()
    with _client(tmp_path, server) as client:
        connector = _create_connector(
            client,
            enabled=True,
            trusted=False,
            allowed_tools=["search_docs"],
        )
        connector_id = connector["id"]
        assert client.post(f"/api/mcp/connectors/{connector_id}/check").status_code == 200

        # Not allowed / unknown tools are rejected before any call.
        not_allowed = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "send_email", "arguments": {}},
        )
        assert not_allowed.status_code == 403
        unknown = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "missing_tool", "arguments": {}},
        )
        assert unknown.status_code == 404
        too_big = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "search_docs", "arguments": {"q": "x" * 21000}},
        )
        assert too_big.status_code == 413

        client.patch(f"/api/mcp/connectors/{connector_id}", json={"enabled": False})
        disabled = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "search_docs", "arguments": {}},
        )
        assert disabled.status_code == 409

        # Trusted connector + approval_required=false executes immediately.
        trusted = _create_connector(
            client,
            name="Trusted tools",
            enabled=True,
            trusted=True,
            allowed_tools=["search_docs"],
            tool_policies={"search_docs": {"scope": "read", "approval_required": False}},
        )
        assert client.post(f"/api/mcp/connectors/{trusted['id']}/check").status_code == 200
        immediate = client.post(
            f"/api/mcp/connectors/{trusted['id']}/call",
            json={"tool_name": "search_docs", "arguments": {"q": "now"}},
        )
        assert immediate.status_code == 200
        body = immediate.json()
        assert body["status"] == "completed"
        assert body["approval_id"] is None
        assert "now" in body["result"]["content"][0]["text"]
        assert client.get("/api/mcp/approvals").json() == []

        # Trusted connector with a failing tool returns 502 and records the failure.
        exploding = _create_connector(
            client,
            name="Exploding tools",
            enabled=True,
            trusted=True,
            allowed_tools=["explode"],
            tool_policies={"explode": {"scope": "write", "approval_required": False}},
        )
        assert client.post(f"/api/mcp/connectors/{exploding['id']}/check").status_code == 200
        error = client.post(
            f"/api/mcp/connectors/{exploding['id']}/call",
            json={"tool_name": "explode", "arguments": {}},
        )
        assert error.status_code == 502
        assert "HTTP 500" in error.json()["detail"]

        # Disabling a connector after approval was requested blocks execution.
        stalled = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "search_docs", "arguments": {}},
        )
        # connector is disabled; re-enable to request approval then disable before resolving.
        client.patch(f"/api/mcp/connectors/{connector_id}", json={"enabled": True})
        pending = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "search_docs", "arguments": {"q": "rag"}},
        )
        assert pending.status_code == 200
        client.patch(f"/api/mcp/connectors/{connector_id}", json={"enabled": False})
        blocked = client.post(
            f"/api/mcp/approvals/{pending.json()['approval_id']}/resolve",
            json={"approved": True},
        )
        assert blocked.status_code == 409
        assert stalled.status_code == 409

        # Deleting a connector removes its pending approvals.
        second = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "search_docs", "arguments": {}},
        )
        assert second.status_code == 409
        client.patch(f"/api/mcp/connectors/{connector_id}", json={"enabled": True})
        pending2 = client.post(
            f"/api/mcp/connectors/{connector_id}/call",
            json={"tool_name": "search_docs", "arguments": {}},
        ).json()
        assert client.delete(f"/api/mcp/connectors/{connector_id}").status_code == 204
        assert (
            client.post(
                f"/api/mcp/approvals/{pending2['approval_id']}/resolve", json={"approved": True}
            ).status_code
            == 404
        )
