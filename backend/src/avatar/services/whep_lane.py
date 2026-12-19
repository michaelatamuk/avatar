"""Read-only WHEP playback lanes for shares, kiosks and OBS browser sources (A10)."""

from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

STREAM_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,39}$")
DEFAULT_SETTINGS: dict[str, Any] = {
    "whep_base_url": "http://127.0.0.1:8889",
    "hls_base_url": "http://127.0.0.1:8888",
    "public_host": "",
}


def _root(settings: Settings) -> Path:
    return settings.home / "whep"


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


def _clean_url(value: str, field: str) -> str:
    cleaned = value.strip().rstrip("/")
    if not cleaned:
        return ""
    if not cleaned.startswith(("http://", "https://")) or len(cleaned) > 300:
        raise ValueError(f"{field} must be an http:// or https:// URL")
    return cleaned


def _clean_host(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        return ""
    if not re.fullmatch(r"[A-Za-z0-9.-]{1,200}(?::\d{1,5})?", cleaned):
        raise ValueError("public_host must be a hostname or host:port")
    return cleaned


def get_settings(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "settings.json", DEFAULT_SETTINGS)
    merged = json.loads(json.dumps(DEFAULT_SETTINGS))
    for key in merged:
        if key in stored and isinstance(stored[key], str):
            merged[key] = stored[key].strip()
    return merged


def update_settings(settings: Settings, changes: dict[str, Any]) -> dict[str, Any]:
    current = get_settings(settings)
    if changes.get("whep_base_url") is not None:
        value = _clean_url(str(changes["whep_base_url"]), "whep_base_url")
        if not value:
            raise ValueError("whep_base_url cannot be empty")
        current["whep_base_url"] = value
    if changes.get("hls_base_url") is not None:
        current["hls_base_url"] = _clean_url(str(changes["hls_base_url"]), "hls_base_url")
    if changes.get("public_host") is not None:
        current["public_host"] = _clean_host(str(changes["public_host"]))
    _write_json(_root(settings) / "settings.json", current)
    return current


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _load_lanes(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_root(settings) / "lanes.json", {"lanes": []})
    items = payload.get("lanes")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save_lanes(settings: Settings, lanes: list[dict[str, Any]]) -> None:
    _write_json(_root(settings) / "lanes.json", {"lanes": lanes})


def _public(lane: dict[str, Any]) -> dict[str, Any]:
    return {
        key: value
        for key, value in lane.items()
        if key not in {"viewer_token_hash", "viewer_token_plain"}
    }


def create_lane(
    settings: Settings,
    *,
    stream_name: str,
    share_token: str = "",
    label: str = "Read-only AI host",
    expires_minutes: int = 0,
) -> dict[str, Any]:
    """Create a read-only playback lane; interactive calls stay on the WebSocket gateway."""
    clean_stream = stream_name.strip().lower()
    if not STREAM_RE.fullmatch(clean_stream):
        raise ValueError("stream_name must use 2-40 lowercase letters, digits, '-' or '_'")
    clean_label = " ".join(label.split())[:120] or "Read-only AI host"
    clean_share = " ".join(share_token.split())[:120]
    if expires_minutes < 0 or expires_minutes > 10080:
        raise ValueError("expires_minutes must be between 0 and 10080")
    prefs = get_settings(settings)
    lanes = _load_lanes(settings)
    if any(item.get("stream_name") == clean_stream and item.get("active", True) for item in lanes):
        raise ValueError("An active lane already uses that stream_name")
    token = secrets.token_urlsafe(24)
    now = datetime.now(UTC)
    lane: dict[str, Any] = {
        "id": f"whep-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}",
        "stream_name": clean_stream,
        "share_token": clean_share,
        "label": clean_label,
        "viewer_token_hash": _hash_token(token),
        "read_only": True,
        "active": True,
        "interactive_calls_stay_on_gateway": True,
        "ai_label_required": True,
        "kiosk": True,
        "obs_browser_source": True,
        "created_at": now.isoformat(timespec="seconds"),
        "expires_at": (
            datetime.fromtimestamp(now.timestamp() + expires_minutes * 60, UTC).isoformat(
                timespec="seconds"
            )
            if expires_minutes
            else None
        ),
    }
    lanes.append(lane)
    _save_lanes(settings, lanes[:200])
    whep_url = f"{prefs['whep_base_url']}/{clean_stream}/whep?token={token}"
    hls_url = (
        f"{prefs['hls_base_url']}/{clean_stream}/index.m3u8" if prefs["hls_base_url"] else None
    )
    return {
        "lane": _public(lane),
        "viewer_token": token,
        "whep_url": whep_url,
        "hls_url": hls_url,
        "embed": {
            "whep": (
                "<video id='avatar-lane' autoplay playsinline muted></video>"
                f"<!-- WHEP endpoint: {whep_url} -->"
            ),
            "hls": hls_url,
            "obs_browser_source_url": whep_url,
            "kiosk_url": "/kiosk",
        },
        "labels": {"ai_label": "AI-generated", "read_only": True},
    }


def list_lanes(settings: Settings) -> list[dict[str, Any]]:
    return [
        _public(item)
        for item in sorted(
            _load_lanes(settings), key=lambda lane: str(lane.get("created_at", "")), reverse=True
        )
    ]


def delete_lane(settings: Settings, lane_id: str) -> bool:
    lanes = _load_lanes(settings)
    target = next(
        (item for item in lanes if item.get("id") == lane_id and item.get("active")), None
    )
    if target is None:
        return False
    target["active"] = False
    target["revoked_at"] = datetime.now(UTC).isoformat(timespec="seconds")
    _save_lanes(settings, lanes)
    return True


def render_relay_config(settings: Settings) -> str:
    """Render a local WHEP relay path configuration; never applied automatically."""
    prefs = get_settings(settings)
    lanes = [item for item in _load_lanes(settings) if item.get("active", True)]
    lines = [
        "# Generated read-only WHEP playback lane configuration.",
        "# Apply this to your local WHEP relay; interactive calls stay on the WebSocket gateway.",
        "webrtc: yes",
        "whep: yes",
        "hls: yes" if prefs["hls_base_url"] else "hls: no",
        f"# public host hint: {prefs['public_host'] or '(local)'}",
        "paths:",
    ]
    if not lanes:
        lines += ["  {}"]
    for lane in lanes:
        stream = str(lane["stream_name"])
        lines += [
            f"  {stream}:",
            "    source: publisher",
            "    readOnly: yes",
            f"    # label: {lane.get('label', 'Read-only AI host')}",
            f"    # share token: {lane.get('share_token') or '(none)'}",
            "    # AI-generated label must stay visible for viewers",
        ]
    return "\n".join(lines) + "\n"
