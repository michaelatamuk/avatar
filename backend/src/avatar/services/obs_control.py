"""OBS WebSocket scene control helpers and WHIP ingest configuration (A14).

OBS is integrated only over its WebSocket protocol / WHIP ingest; it is never
bundled or forked. All helpers are optional and report honest unavailable errors.
"""

from __future__ import annotations

import base64
import contextlib
import hashlib
import json
import os
import re
import secrets
import uuid
from pathlib import Path
from typing import Any

from avatar.config import Settings

DEFAULT_SETTINGS: dict[str, Any] = {
    "url": "ws://127.0.0.1:4455",
    "password": "",
    "scene": "Avatar Presence",
    "whip_base_url": "http://127.0.0.1:8889",
}
STREAM_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,39}$")


class OBSUnavailable(RuntimeError):
    """OBS WebSocket is not reachable, not configured or rejected the request."""


def _root(settings: Settings) -> Path:
    return settings.home / "obs"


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


def _stored(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "settings.json", DEFAULT_SETTINGS)
    merged = json.loads(json.dumps(DEFAULT_SETTINGS))
    for key in merged:
        if isinstance(stored.get(key), str) and stored[key].strip():
            merged[key] = stored[key].strip()
    return merged


def get_settings(settings: Settings) -> dict[str, Any]:
    raw = _stored(settings)
    return {
        "url": raw["url"],
        "scene": raw["scene"],
        "whip_base_url": raw["whip_base_url"],
        "password_configured": bool(raw["password"]),
    }


def update_settings(settings: Settings, changes: dict[str, Any]) -> dict[str, Any]:
    raw = _stored(settings)
    if changes.get("url") is not None:
        url = str(changes["url"]).strip()
        if not re.fullmatch(r"wss?://[^\s]{1,280}", url):
            raise ValueError("url must be a ws:// or wss:// address")
        raw["url"] = url
    if changes.get("password") is not None:
        raw["password"] = str(changes["password"])[:200]
    if changes.get("scene") is not None:
        scene = " ".join(str(changes["scene"]).split())[:100]
        if not scene:
            raise ValueError("scene cannot be empty")
        raw["scene"] = scene
    if changes.get("whip_base_url") is not None:
        base = str(changes["whip_base_url"]).strip().rstrip("/")
        if not base:
            raw["whip_base_url"] = ""
        elif not base.startswith(("http://", "https://")) or len(base) > 300:
            raise ValueError("whip_base_url must be an http:// or https:// URL")
        else:
            raw["whip_base_url"] = base
    _write_json(_root(settings) / "settings.json", raw)
    return get_settings(settings)


def obs_auth_string(password: str, salt: str, challenge: str) -> str:
    """OBS WebSocket v5 authentication string."""
    secret = base64.b64encode(hashlib.sha256((password + salt).encode("utf-8")).digest()).decode(
        "ascii"
    )
    return base64.b64encode(hashlib.sha256((secret + challenge).encode("utf-8")).digest()).decode(
        "ascii"
    )


def build_identify(hello: dict[str, Any], password: str) -> dict[str, Any]:
    payload: dict[str, Any] = {"rpcVersion": 1}
    authentication = hello.get("authentication")
    if isinstance(authentication, dict):
        challenge = str(authentication.get("challenge") or "")
        salt = str(authentication.get("salt") or "")
        if password:
            payload["authentication"] = obs_auth_string(password, salt, challenge)
    return {"op": 1, "d": payload}


def build_request(
    request_type: str, request_id: str | None = None, data: dict[str, Any] | None = None
) -> dict[str, Any]:
    return {
        "op": 6,
        "d": {
            "requestType": request_type,
            "requestId": request_id or uuid.uuid4().hex[:12],
            "requestData": data or {},
        },
    }


def _open_socket(url: str, timeout: float) -> Any:
    from websockets.sync.client import connect

    return connect(url, open_timeout=timeout, close_timeout=1, max_size=2 * 1024 * 1024)


def _recv_json(socket: Any) -> dict[str, Any]:
    raw = socket.recv(timeout=5)
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8", "replace")
    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        raise OBSUnavailable("OBS sent a non-object message")
    return parsed


def _request_obs(
    settings: Settings,
    request_type: str,
    request_data: dict[str, Any] | None = None,
    *,
    transport: Any | None = None,
    timeout: float = 3.0,
) -> dict[str, Any]:
    raw = _stored(settings)
    url = raw["url"]
    socket: Any = None
    try:
        socket = transport if transport is not None else _open_socket(url, timeout)
        hello = _recv_json(socket)
        if hello.get("op") != 0:
            raise OBSUnavailable("OBS did not start with a Hello message")
        socket.send(json.dumps(build_identify(hello.get("d") or {}, raw["password"])))
        identified = _recv_json(socket)
        if identified.get("op") != 2:
            raise OBSUnavailable("OBS WebSocket authentication failed")
        request_id = uuid.uuid4().hex[:12]
        socket.send(json.dumps(build_request(request_type, request_id, request_data)))
        for _ in range(8):
            message = _recv_json(socket)
            if message.get("op") != 7:
                continue
            body = message.get("d") or {}
            if body.get("requestId") != request_id:
                continue
            status = body.get("requestStatus") or {}
            if not status.get("result", False):
                code = status.get("code")
                comment = status.get("comment") or "request failed"
                raise OBSUnavailable(f"OBS request failed ({code}): {comment}")
            response_data = body.get("responseData")
            return response_data if isinstance(response_data, dict) else {}
        raise OBSUnavailable("OBS did not answer the request")
    except OBSUnavailable:
        raise
    except Exception as exc:
        raise OBSUnavailable(f"OBS WebSocket unavailable: {exc.__class__.__name__}") from exc
    finally:
        if socket is not None and transport is None:
            close = getattr(socket, "close", None)
            if callable(close):
                with contextlib.suppress(Exception):
                    close()


def probe_obs(
    settings: Settings, *, transport: Any | None = None, timeout: float = 3.0
) -> dict[str, Any]:
    try:
        data = _request_obs(settings, "GetVersion", transport=transport, timeout=timeout)
    except OBSUnavailable as exc:
        return {"connected": False, "error": str(exc), "url": get_settings(settings)["url"]}
    return {
        "connected": True,
        "obs_version": data.get("obsVersion"),
        "obs_websocket_version": data.get("obsWebSocketVersion"),
        "rpc_version": data.get("rpcVersion"),
        "scene": get_settings(settings)["scene"],
        "password_configured": get_settings(settings)["password_configured"],
    }


def list_obs_scenes(settings: Settings, *, transport: Any | None = None) -> dict[str, Any]:
    data = _request_obs(settings, "GetSceneList", transport=transport)
    scenes = data.get("scenes") or []
    names = [
        str(item.get("sceneName"))
        for item in scenes
        if isinstance(item, dict) and item.get("sceneName")
    ]
    return {"scenes": names, "current_scene": data.get("currentProgramSceneName")}


def set_obs_scene(
    settings: Settings, scene: str, *, transport: Any | None = None
) -> dict[str, Any]:
    clean = " ".join(scene.split())[:100]
    if not clean:
        raise ValueError("scene cannot be empty")
    _request_obs(settings, "SetCurrentProgramScene", {"sceneName": clean}, transport=transport)
    return {"connected": True, "scene": clean}


def set_obs_virtual_camera(
    settings: Settings, enabled: bool, *, transport: Any | None = None
) -> dict[str, Any]:
    request_type = "StartVirtualCam" if enabled else "StopVirtualCam"
    try:
        _request_obs(settings, request_type, transport=transport)
    except OBSUnavailable as exc:
        # Stopping while already off is an honest no-op; other failures propagate.
        if not enabled and "not running" in str(exc).lower():
            return {"connected": True, "virtual_camera": False, "already_stopped": True}
        raise
    return {"connected": True, "virtual_camera": bool(enabled)}


def build_whip_config(
    settings: Settings,
    *,
    stream_name: str,
    bearer_token: str | None = None,
) -> dict[str, Any]:
    """Create OBS WHIP output settings for ingest into a local relay (token shown once)."""
    clean_stream = stream_name.strip().lower()
    if not STREAM_RE.fullmatch(clean_stream):
        raise ValueError("stream_name must use 2-40 lowercase letters, digits, '-' or '_'")
    base = _stored(settings)["whip_base_url"].rstrip("/")
    if not base:
        raise ValueError("whip_base_url is not configured")
    token = bearer_token or secrets.token_urlsafe(24)
    server = f"{base}/{clean_stream}/whip"
    return {
        "format": "avatar-whip-ingest-v1",
        "stream_name": clean_stream,
        "server": server,
        "bearer_token": token,
        "obs_output_settings": {
            "service": "WHIP",
            "server": server,
            "bearer_token": token,
            "video_codec": "h264",
            "audio_codec": "opus",
        },
        "ingest_only": True,
        "viewer_playback": "read-only WHEP lane",
        "note": (
            "Store the bearer token in OBS; it is shown once and can be rotated "
            "by restarting the relay path."
        ),
    }
