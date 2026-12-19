"""Remote MCP connector manager: Streamable HTTP JSON-RPC client, tool discovery and policy.

Local-first defaults: connectors are created disabled and untrusted, no tools are allowlisted
until explicitly selected, and untrusted connectors (or tools whose policy says so) require an
on-screen human approval before a tool call is executed. URLs may target loopback/private hosts
(local MCP servers are common) but never embedded credentials, link-local/metadata addresses or
hosts blocked by the outbound egress allowlist.
"""

from __future__ import annotations

import contextlib
import ipaddress
import json
import re
from typing import Any
from urllib.parse import urlsplit

import httpx

from avatar import __version__
from avatar.config import Settings
from avatar.models import McpConnector
from avatar.services.egress import egress_allowed

MCP_PROTOCOL_VERSION = "2025-03-26"
MCP_USER_AGENT = "AvatarMcpConnector/0.1"
MAX_TOOLS = 50
MAX_TOOL_NAME_CHARS = 80
MAX_TOOL_DESCRIPTION_CHARS = 500
MAX_TOOL_SCHEMA_CHARS = 4000
MAX_ARGUMENTS_CHARS = 20000
MAX_RESULT_ITEMS = 8
MAX_RESULT_TEXT_CHARS = 4000
TOOL_NAME_RE = re.compile(r"^[A-Za-z0-9_.-]{1,80}$")
ALLOWED_SCOPES = {"read", "write", "external"}


class McpError(RuntimeError):
    """User-safe MCP connector error."""


def validate_connector_url(url: str, settings: Settings) -> str:
    cleaned = url.strip()
    try:
        parsed = urlsplit(cleaned)
    except ValueError as exc:
        raise McpError("MCP connector URL is not valid") from exc
    if parsed.scheme.lower() not in {"http", "https"}:
        raise McpError("MCP connector URL must use http or https")
    if parsed.username or parsed.password:
        raise McpError("MCP connector URLs with embedded credentials are not allowed")
    host = parsed.hostname
    if not host:
        raise McpError("MCP connector URL is missing a host name")
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        address = None
    if address is not None and (
        address.is_link_local or address.is_multicast or address.is_unspecified
    ):
        raise McpError("Refusing link-local, multicast or unspecified connector addresses")
    if host.lower() in {"metadata.google.internal", "metadata"}:
        raise McpError("Refusing cloud metadata connector addresses")
    if not egress_allowed(settings, cleaned):
        raise McpError("Connector URL is blocked by the outbound egress allowlist")
    return cleaned


def load_allowed_tools(connector: McpConnector) -> list[str]:
    try:
        raw = json.loads(connector.allowed_tools or "[]")
    except ValueError:
        return []
    if not isinstance(raw, list):
        return []
    return [item for item in raw if isinstance(item, str) and TOOL_NAME_RE.fullmatch(item)][:100]


def load_tool_policies(connector: McpConnector) -> dict[str, dict[str, Any]]:
    try:
        raw = json.loads(connector.tool_policies or "{}")
    except ValueError:
        return {}
    if not isinstance(raw, dict):
        return {}
    policies: dict[str, dict[str, Any]] = {}
    for name, value in raw.items():
        if not isinstance(name, str) or not TOOL_NAME_RE.fullmatch(name):
            continue
        if not isinstance(value, dict):
            continue
        scope = value.get("scope", "write")
        if scope not in ALLOWED_SCOPES:
            scope = "write"
        policies[name] = {
            "scope": scope,
            "approval_required": bool(value.get("approval_required", True)),
        }
    return policies


def load_tools_cache(connector: McpConnector) -> list[dict[str, Any]]:
    try:
        raw = json.loads(connector.tools_cache or "[]")
    except ValueError:
        return []
    if not isinstance(raw, list):
        return []
    tools: list[dict[str, Any]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        name = item.get("name")
        if not isinstance(name, str) or not TOOL_NAME_RE.fullmatch(name):
            continue
        tools.append(
            {
                "name": name,
                "description": str(item.get("description", ""))[:MAX_TOOL_DESCRIPTION_CHARS],
                "input_schema": (
                    item.get("input_schema") if isinstance(item.get("input_schema"), dict) else {}
                ),
            }
        )
        if len(tools) >= MAX_TOOLS:
            break
    return tools


def effective_tools(connector: McpConnector) -> list[dict[str, Any]]:
    """Cached tools merged with allowlist and per-tool policy/approval resolution."""
    allowed = set(load_allowed_tools(connector))
    allow_all = "*" in allowed
    policies = load_tool_policies(connector)
    resolved: list[dict[str, Any]] = []
    for tool in load_tools_cache(connector):
        name = str(tool["name"])
        policy = policies.get(name, {})
        scope = str(policy.get("scope", "write"))
        if scope not in ALLOWED_SCOPES:
            scope = "write"
        approval_required = (not connector.trusted) or bool(policy.get("approval_required", True))
        resolved.append(
            {
                "name": name,
                "description": str(tool.get("description", "")),
                "input_schema": tool.get("input_schema", {}),
                "allowed": allow_all or name in allowed,
                "approval_required": approval_required,
                "scope": scope,
            }
        )
    return resolved


def find_effective_tool(connector: McpConnector, tool_name: str) -> dict[str, Any] | None:
    for tool in effective_tools(connector):
        if tool["name"] == tool_name:
            return tool
    return None


def _decode_sse(text: str) -> dict[str, Any] | None:
    events: list[str] = []
    buffer: list[str] = []
    for line in text.splitlines():
        if line.startswith("data:"):
            buffer.append(line[5:].lstrip())
        elif not line.strip() and buffer:
            events.append("\n".join(buffer))
            buffer = []
    if buffer:
        events.append("\n".join(buffer))
    for block in events:
        try:
            parsed = json.loads(block)
        except ValueError:
            continue
        if isinstance(parsed, dict) and ("result" in parsed or "error" in parsed):
            return parsed
    return None


class McpClient:
    """Minimal MCP Streamable HTTP JSON-RPC client (initialize, tools/list, tools/call)."""

    def __init__(
        self,
        url: str,
        *,
        timeout: float = 10.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._url = url
        self._timeout = timeout
        self._transport = transport
        self.session_id = ""
        self._next_id = 1

    def _headers(self) -> dict[str, str]:
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "User-Agent": MCP_USER_AGENT,
        }
        if self.session_id:
            headers["Mcp-Session-Id"] = self.session_id
        return headers

    def _post(
        self, payload: dict[str, Any], *, notification: bool = False
    ) -> tuple[dict[str, Any] | None, dict[str, str]]:
        try:
            with httpx.Client(timeout=self._timeout, transport=self._transport) as client:
                response = client.post(self._url, json=payload, headers=self._headers())
        except httpx.HTTPError as exc:
            raise McpError(f"MCP server unreachable ({exc.__class__.__name__})") from exc
        if response.status_code >= 400:
            raise McpError(f"MCP server returned HTTP {response.status_code}")
        headers = {key.lower(): value for key, value in response.headers.items()}
        session = headers.get("mcp-session-id")
        if session:
            self.session_id = session[:120]
        if notification:
            return None, headers
        content_type = headers.get("content-type", "").lower()
        if "text/event-stream" in content_type:
            parsed = _decode_sse(response.text)
        else:
            try:
                parsed = response.json()
            except ValueError as exc:
                raise McpError("MCP server returned an invalid response") from exc
        if not isinstance(parsed, dict):
            raise McpError("MCP server returned an invalid response")
        if "error" in parsed:
            error = parsed.get("error")
            message = error.get("message") if isinstance(error, dict) else str(error)
            raise McpError(f"MCP error: {str(message)[:200]}")
        if "result" not in parsed:
            raise McpError("MCP server returned an unexpected response")
        return parsed, headers

    def initialize(self) -> dict[str, Any]:
        request_id = self._next_id
        self._next_id += 1
        parsed, _headers = self._post(
            {
                "jsonrpc": "2.0",
                "id": request_id,
                "method": "initialize",
                "params": {
                    "protocolVersion": MCP_PROTOCOL_VERSION,
                    "capabilities": {},
                    "clientInfo": {"name": "Avatar", "version": __version__},
                },
            }
        )
        result = parsed.get("result") if isinstance(parsed, dict) else None
        if not isinstance(result, dict):
            raise McpError("MCP server returned an invalid initialize result")
        with contextlib.suppress(McpError):
            self._post(
                {"jsonrpc": "2.0", "method": "notifications/initialized", "params": {}},
                notification=True,
            )
        return result

    def list_tools(self) -> list[dict[str, Any]]:
        request_id = self._next_id
        self._next_id += 1
        parsed, _headers = self._post(
            {"jsonrpc": "2.0", "id": request_id, "method": "tools/list", "params": {}}
        )
        result = parsed.get("result") if isinstance(parsed, dict) else None
        raw_tools = result.get("tools") if isinstance(result, dict) else None
        if not isinstance(raw_tools, list):
            raise McpError("MCP server returned an invalid tools list")
        tools: list[dict[str, Any]] = []
        for item in raw_tools:
            if not isinstance(item, dict):
                continue
            name = item.get("name")
            if not isinstance(name, str) or not TOOL_NAME_RE.fullmatch(name):
                continue
            description = item.get("description", "")
            if not isinstance(description, str):
                description = ""
            schema = item.get("inputSchema")
            if not isinstance(schema, dict):
                schema = {}
            try:
                schema_text = json.dumps(schema, ensure_ascii=False)
            except (TypeError, ValueError):
                schema_text = "{}"
            stored_schema = schema if len(schema_text) <= MAX_TOOL_SCHEMA_CHARS else {}
            tools.append(
                {
                    "name": name,
                    "description": description[:MAX_TOOL_DESCRIPTION_CHARS],
                    "input_schema": stored_schema,
                }
            )
            if len(tools) >= MAX_TOOLS:
                break
        return tools

    def call_tool(self, tool_name: str, arguments: dict[str, Any]) -> Any:
        request_id = self._next_id
        self._next_id += 1
        parsed, _headers = self._post(
            {
                "jsonrpc": "2.0",
                "id": request_id,
                "method": "tools/call",
                "params": {"name": tool_name, "arguments": arguments},
            }
        )
        return parsed.get("result") if isinstance(parsed, dict) else None


def _bounded_result(result: Any) -> dict[str, Any]:
    if not isinstance(result, dict):
        return {
            "content": [{"type": "text", "text": str(result)[:MAX_RESULT_TEXT_CHARS]}],
            "isError": False,
        }
    content_items: list[dict[str, Any]] = []
    raw_content = result.get("content")
    if isinstance(raw_content, list):
        for item in raw_content[:MAX_RESULT_ITEMS]:
            if not isinstance(item, dict):
                content_items.append({"type": "text", "text": str(item)[:MAX_RESULT_TEXT_CHARS]})
                continue
            kind = str(item.get("type", "text"))[:32]
            entry: dict[str, Any] = {"type": kind}
            if "text" in item:
                entry["text"] = str(item.get("text", ""))[:MAX_RESULT_TEXT_CHARS]
            elif "data" in item:
                entry["data_truncated"] = True
            else:
                try:
                    entry["preview"] = json.dumps(item, ensure_ascii=False)[:600]
                except (TypeError, ValueError):
                    entry["preview"] = str(item)[:600]
            content_items.append(entry)
    bounded: dict[str, Any] = {
        "content": content_items,
        "isError": bool(result.get("isError", False)),
    }
    if "structuredContent" in result:
        try:
            preview = json.dumps(result["structuredContent"], ensure_ascii=False)
        except (TypeError, ValueError):
            preview = str(result["structuredContent"])
        bounded["structuredContent_preview"] = preview[:MAX_RESULT_TEXT_CHARS]
    return bounded


def check_connector(
    connector: McpConnector,
    settings: Settings,
    transport: httpx.BaseTransport | None = None,
) -> dict[str, Any]:
    """Initialize the connector and discover tools; returns status fields (never raises)."""
    client = McpClient(
        connector.url,
        timeout=settings.mcp_timeout_seconds,
        transport=transport,
    )
    try:
        info = client.initialize()
        tools = client.list_tools()
    except McpError as exc:
        return {
            "status": "error",
            "server_name": "",
            "protocol_version": "",
            "tools": [],
            "last_error": str(exc)[:320],
        }
    server_info = info.get("serverInfo") if isinstance(info.get("serverInfo"), dict) else {}
    server_name = str(server_info.get("name", ""))[:120] if isinstance(server_info, dict) else ""
    protocol_version = str(info.get("protocolVersion", ""))[:32]
    return {
        "status": "ok",
        "server_name": server_name,
        "protocol_version": protocol_version,
        "tools": tools,
        "last_error": "",
    }


def call_tool(
    connector: McpConnector,
    tool_name: str,
    arguments: dict[str, Any],
    settings: Settings,
    transport: httpx.BaseTransport | None = None,
) -> dict[str, Any]:
    """Initialize a session and call one allow-listed tool; returns a bounded result."""
    client = McpClient(
        connector.url,
        timeout=settings.mcp_timeout_seconds,
        transport=transport,
    )
    client.initialize()
    result = client.call_tool(tool_name, arguments)
    return _bounded_result(result)
