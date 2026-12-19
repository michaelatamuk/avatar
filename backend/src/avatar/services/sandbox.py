"""Sandbox policy and per-session limits for untrusted MCP servers/code tools (B15)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import shlex
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

BACKENDS: dict[str, dict[str, Any]] = {
    "container-gateway": {
        "id": "container-gateway",
        "kind": "container",
        "bundled": False,
        "env": "AVATAR_SANDBOX_CONTAINER_GATEWAY_URL",
        "description": "Route untrusted MCP servers through an operator-run container gateway.",
    },
    "microvm": {
        "id": "microvm",
        "kind": "microvm",
        "bundled": False,
        "env": "AVATAR_SANDBOX_MICROVM_URL",
        "description": "Route arbitrary code tools into a per-session microVM service.",
    },
    "windows-stdio-allowlist": {
        "id": "windows-stdio-allowlist",
        "kind": "stdio-allowlist",
        "bundled": True,
        "env": "",
        "description": (
            "Plain Windows stdio servers are allowed only for explicitly allowlisted "
            "executables with no shell metacharacters."
        ),
    },
}
SHELL_META = re.compile(r"[;&|`$><\r\n]")
EXECUTABLE_RE = re.compile(r"^[A-Za-z0-9_.-]{1,60}$")
DEFAULT_SETTINGS: dict[str, Any] = {
    "backend": "windows-stdio-allowlist",
    "require_approval_for_untrusted": True,
    "limits": {
        "wall_timeout_seconds": 30,
        "max_output_bytes": 65536,
        "max_requests": 20,
        "memory_mb": 512,
        "cpu_percent": 50,
    },
    "windows_stdio_allowlist": ["python", "python3", "node", "uv"],
}


def _root(settings: Settings) -> Path:
    return settings.home / "sandbox"


def _read_json(path: Path, default: dict[str, Any]) -> dict[str, Any]:
    if not path.is_file():
        return json.loads(json.dumps(default))
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return json.loads(json.dumps(default))
    return loaded if isinstance(loaded, dict) else json.loads(json.dumps(default))


def _write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _clean_allowlist(values: list[str]) -> list[str]:
    cleaned: list[str] = []
    for value in values:
        name = str(value).strip().lower()
        if not EXECUTABLE_RE.fullmatch(name):
            raise ValueError("Allowlist entries must be plain executable names")
        if name not in cleaned:
            cleaned.append(name)
        if len(cleaned) >= 30:
            break
    return cleaned


def _validate_limits(changes: dict[str, Any], current: dict[str, Any]) -> dict[str, int]:
    limits = dict(current)
    bounds = {
        "wall_timeout_seconds": (1, 600),
        "max_output_bytes": (256, 10 * 1024 * 1024),
        "max_requests": (1, 500),
        "memory_mb": (64, 16384),
        "cpu_percent": (5, 100),
    }
    for key, (low, high) in bounds.items():
        if changes.get(key) is not None:
            value = int(changes[key])
            if value < low or value > high:
                raise ValueError(f"{key} must be between {low} and {high}")
            limits[key] = value
    return limits


def _backend_configured(backend: str) -> bool:
    if backend == "windows-stdio-allowlist":
        return True
    env_name = BACKENDS[backend]["env"]
    return bool(os.environ.get(env_name, "").strip())


def get_settings(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "settings.json", DEFAULT_SETTINGS)
    backend = str(stored.get("backend") or "windows-stdio-allowlist")
    if backend not in BACKENDS:
        backend = "windows-stdio-allowlist"
    defaults = DEFAULT_SETTINGS["limits"]
    raw_limits_obj = stored.get("limits")
    raw_limits: dict[str, Any] = raw_limits_obj if isinstance(raw_limits_obj, dict) else {}
    limits = {}
    for key, value in defaults.items():
        raw = raw_limits.get(key, value)
        limits[key] = int(raw) if isinstance(raw, (int, float)) else value
    allowlist_raw = stored.get("windows_stdio_allowlist")
    try:
        allowlist = _clean_allowlist(
            [str(item) for item in allowlist_raw]
            if isinstance(allowlist_raw, list)
            else list(DEFAULT_SETTINGS["windows_stdio_allowlist"])
        )
    except ValueError:
        allowlist = list(DEFAULT_SETTINGS["windows_stdio_allowlist"])
    return {
        "backend": backend,
        "require_approval_for_untrusted": bool(stored.get("require_approval_for_untrusted", True)),
        "limits": limits,
        "windows_stdio_allowlist": allowlist,
    }


def update_settings(settings: Settings, changes: dict[str, Any]) -> dict[str, Any]:
    current = get_settings(settings)
    if changes.get("backend") is not None:
        backend = str(changes["backend"]).strip().lower()
        if backend not in BACKENDS:
            raise ValueError(f"backend must be one of {', '.join(sorted(BACKENDS))}")
        current["backend"] = backend
    if changes.get("require_approval_for_untrusted") is not None:
        current["require_approval_for_untrusted"] = bool(changes["require_approval_for_untrusted"])
    if isinstance(changes.get("limits"), dict):
        current["limits"] = _validate_limits(changes["limits"], current["limits"])
    if changes.get("windows_stdio_allowlist") is not None:
        current["windows_stdio_allowlist"] = _clean_allowlist(
            [str(item) for item in changes["windows_stdio_allowlist"]]
        )
    _write_json(_root(settings) / "settings.json", current)
    return current


def sandbox_status(settings: Settings) -> dict[str, Any]:
    prefs = get_settings(settings)
    backends = []
    for backend_id, data in BACKENDS.items():
        item = dict(data)
        item["configured"] = _backend_configured(backend_id)
        item["selected"] = backend_id == prefs["backend"]
        backends.append(item)
    return {
        "backend": prefs["backend"],
        "backend_configured": _backend_configured(prefs["backend"]),
        "limits": prefs["limits"],
        "windows_stdio_allowlist": prefs["windows_stdio_allowlist"],
        "require_approval_for_untrusted": prefs["require_approval_for_untrusted"],
        "backends": backends,
        "note": (
            "No untrusted server is executed by this policy endpoint; "
            "adapters require an operator-run backend."
        ),
    }


def _parse_command(command: str | list[str]) -> tuple[str, list[str]]:
    if isinstance(command, list):
        parts = [str(item) for item in command if str(item).strip()]
    else:
        raw = str(command).strip()
        if SHELL_META.search(raw):
            raise ValueError("Shell metacharacters are not allowed in sandboxed commands")
        try:
            parts = shlex.split(raw, posix=False)
        except ValueError as exc:
            raise ValueError("Command could not be parsed") from exc
        parts = [part.strip('"') for part in parts if part.strip()]
    if not parts:
        raise ValueError("Command cannot be empty")
    executable = Path(parts[0]).name.lower()
    if executable.endswith(".exe"):
        executable = executable[:-4]
    if not EXECUTABLE_RE.fullmatch(executable):
        raise ValueError("Executable name is not allowed")
    return executable, parts


def check_execution(
    settings: Settings,
    *,
    server_id: str,
    command: str | list[str],
    untrusted: bool = True,
    action: str = "tool_call",
) -> dict[str, Any]:
    """Evaluate whether a tool/server command may run and under which limits."""
    prefs = get_settings(settings)
    clean_server = " ".join(str(server_id).split())[:120] or "unknown"
    clean_action = " ".join(str(action).split())[:80] or "tool_call"
    executable, parts = _parse_command(command)
    backend = prefs["backend"]
    if not _backend_configured(backend):
        return {
            "allowed": False,
            "requires_approval": False,
            "backend": backend,
            "server_id": clean_server,
            "executable": executable,
            "limits": prefs["limits"],
            "reason": f"Sandbox backend {backend} is not configured",
        }
    if backend == "windows-stdio-allowlist" and executable not in prefs["windows_stdio_allowlist"]:
        return {
            "allowed": False,
            "requires_approval": False,
            "backend": backend,
            "server_id": clean_server,
            "executable": executable,
            "limits": prefs["limits"],
            "reason": "Executable is not in the plain-Windows stdio allowlist",
        }
    if isinstance(command, str) and SHELL_META.search(command):
        raise ValueError("Shell metacharacters are not allowed in sandboxed commands")
    requires_approval = bool(untrusted and prefs["require_approval_for_untrusted"])
    return {
        "allowed": not requires_approval,
        "requires_approval": requires_approval,
        "backend": backend,
        "server_id": clean_server,
        "executable": executable,
        "action": clean_action,
        "limits": prefs["limits"],
        "reason": (
            "Untrusted tool/server requires on-screen approval before execution"
            if requires_approval
            else "Allowed under the selected sandbox backend"
        ),
    }


class SandboxSessionTracker:
    """Pure per-session request/output/time budget tracker."""

    def __init__(self, limits: dict[str, int]) -> None:
        self.limits = dict(limits)
        self.sessions: dict[str, dict[str, float]] = {}

    def spend(
        self, session_id: str, *, output_bytes: int = 0, elapsed_ms: int = 0
    ) -> dict[str, Any]:
        if output_bytes < 0 or elapsed_ms < 0:
            raise ValueError("Usage values cannot be negative")
        state = self.sessions.setdefault(
            session_id, {"requests": 0.0, "output_bytes": 0.0, "elapsed_ms": 0.0}
        )
        if state["requests"] >= self.limits["max_requests"]:
            return {
                "allowed": False,
                "reason": "max_requests",
                "session_id": session_id,
                "usage": state,
            }
        if elapsed_ms > self.limits["wall_timeout_seconds"] * 1000:
            return {
                "allowed": False,
                "reason": "wall_timeout",
                "session_id": session_id,
                "usage": state,
            }
        projected = state["output_bytes"] + output_bytes
        if projected > self.limits["max_output_bytes"]:
            return {
                "allowed": False,
                "reason": "max_output_bytes",
                "session_id": session_id,
                "usage": state,
            }
        state["requests"] += 1
        state["output_bytes"] = projected
        state["elapsed_ms"] += elapsed_ms
        return {
            "allowed": True,
            "reason": "ok",
            "session_id": session_id,
            "usage": dict(state),
            "limits": dict(self.limits),
        }


def approval_token(settings: Settings, *, server_id: str, executable: str) -> str:
    """Create a short-lived HMAC approval token bound to server + executable."""
    path = _root(settings) / "approval_secret"
    if not path.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(secrets.token_hex(32), encoding="utf-8")
    secret = path.read_text(encoding="utf-8").strip().encode("utf-8")
    expiry = int(datetime.now(UTC).timestamp()) + 300
    payload = f"{server_id}:{executable}:{expiry}"
    digest = hmac.new(secret, payload.encode("utf-8"), hashlib.sha256).digest()
    return f"{expiry}.{base64.urlsafe_b64encode(digest).decode('ascii').rstrip('=')}"


def verify_approval_token(
    settings: Settings, token: str, *, server_id: str, executable: str
) -> bool:
    path = _root(settings) / "approval_secret"
    if not path.is_file() or "." not in token:
        return False
    expiry_raw, signature = token.split(".", 1)
    try:
        expiry = int(expiry_raw)
    except ValueError:
        return False
    if expiry < int(datetime.now(UTC).timestamp()):
        return False
    secret = path.read_text(encoding="utf-8").strip().encode("utf-8")
    payload = f"{server_id}:{executable}:{expiry}"
    digest = hmac.new(secret, payload.encode("utf-8"), hashlib.sha256).digest()
    expected = base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")
    return secrets.compare_digest(expected, signature)
