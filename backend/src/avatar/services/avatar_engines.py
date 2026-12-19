"""Pluggable avatar-engine registry with honest fallback to the default engine (H1)."""

from __future__ import annotations

import json
import os
import uuid
from pathlib import Path
from typing import Any

import httpx

from avatar.config import Settings
from avatar.services.voice import VoiceUnavailable

ENGINES: dict[str, dict[str, Any]] = {
    "musetalk": {
        "id": "musetalk",
        "kind": "live-and-presenter",
        "status": "default",
        "bundled": True,
        "licence_check_required": False,
        "summary": "Default persistent lip-sync engine behind the worker.",
        "requires": [],
    },
    "external-http": {
        "id": "external-http",
        "kind": "live-optional",
        "status": "adapter-only",
        "bundled": False,
        "licence_check_required": True,
        "summary": (
            "Optional HTTP lip-sync adapter: POST multipart photo + audio to an operator-run "
            "engine endpoint. Falls back to the default engine when unavailable."
        ),
        "requires": ["AVATAR_AVATAR_ENGINE_URL"],
    },
    "offline-high-fidelity": {
        "id": "offline-high-fidelity",
        "kind": "presenter-offline-candidate",
        "status": "slot-not-bundled",
        "bundled": False,
        "licence_check_required": True,
        "summary": (
            "Reserved Presenter-only slot for an offline high-fidelity engine. No weights are "
            "bundled; verify licences before packaging and keep honest fallbacks."
        ),
        "requires": ["operator-supplied weights with verified licence"],
    },
}
DEFAULT_SETTINGS: dict[str, Any] = {"selected": "musetalk", "fallback_to_musetalk": True}


def _root(settings: Settings) -> Path:
    return settings.home / "avatar_engines"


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


def _external_url() -> str:
    return os.environ.get("AVATAR_AVATAR_ENGINE_URL", "").strip().rstrip("/")


def _external_token() -> str:
    return os.environ.get("AVATAR_AVATAR_ENGINE_TOKEN", "").strip()


def _external_timeout() -> float:
    try:
        value = float(os.environ.get("AVATAR_AVATAR_ENGINE_TIMEOUT", "120"))
    except ValueError:
        value = 120.0
    return max(5.0, min(600.0, value))


def _configured(engine_id: str) -> bool:
    if engine_id == "musetalk":
        return True
    if engine_id == "external-http":
        return _external_url().startswith(("http://", "https://"))
    return False


def get_settings(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "settings.json", DEFAULT_SETTINGS)
    selected = str(stored.get("selected") or "musetalk")
    if selected not in ENGINES:
        selected = "musetalk"
    return {
        "selected": selected,
        "fallback_to_musetalk": bool(stored.get("fallback_to_musetalk", True)),
    }


def update_settings(
    settings: Settings,
    *,
    selected: str,
    fallback_to_musetalk: bool | None = None,
) -> dict[str, Any]:
    clean = selected.strip().lower()
    if clean not in ENGINES:
        raise ValueError(f"selected must be one of {', '.join(sorted(ENGINES))}")
    current = get_settings(settings)
    fallback = (
        bool(fallback_to_musetalk)
        if fallback_to_musetalk is not None
        else bool(current["fallback_to_musetalk"])
    )
    if clean != "musetalk" and not _configured(clean) and not fallback:
        raise ValueError(
            f"Engine {clean} is not configured; configure it or keep fallback_to_musetalk on"
        )
    updated = {"selected": clean, "fallback_to_musetalk": fallback}
    _write_json(_root(settings) / "settings.json", updated)
    return updated


def effective_engine(settings: Settings) -> dict[str, Any]:
    prefs = get_settings(settings)
    selected = prefs["selected"]
    configured = _configured(selected)
    if configured:
        effective = selected
    elif prefs["fallback_to_musetalk"]:
        effective = "musetalk"
    else:
        effective = "unavailable"
    return {
        "selected": selected,
        "effective": effective,
        "configured": configured,
        "fallback_to_musetalk": prefs["fallback_to_musetalk"],
        "fallback_active": effective != selected,
    }


def list_engines(settings: Settings) -> dict[str, Any]:
    effective = effective_engine(settings)
    items: list[dict[str, Any]] = []
    for engine_id, descriptor in ENGINES.items():
        item = dict(descriptor)
        item["configured"] = _configured(engine_id)
        item["selected"] = engine_id == effective["selected"]
        item["effective"] = engine_id == effective["effective"]
        items.append(item)
    return {
        "engines": items,
        **effective,
        "honest_fallback": True,
        "weights_bundled": ["musetalk"],
    }


def call_external_lipsync(
    settings: Settings,
    *,
    photo: bytes,
    photo_filename: str,
    photo_content_type: str,
    audio: bytes,
    audio_filename: str,
    audio_content_type: str,
    aspect: str = "original",
    captions: list[str] | None = None,
    client: httpx.Client | None = None,
) -> bytes:
    """Call an operator-run HTTP lip-sync engine using the shared multipart contract."""
    base = _external_url()
    if not base.startswith(("http://", "https://")):
        raise VoiceUnavailable("External avatar engine is not configured")
    files = {
        "photo": (photo_filename, photo, photo_content_type),
        "audio": (audio_filename, audio, audio_content_type),
    }
    form: dict[str, str] = {}
    if aspect != "original":
        form["aspect"] = aspect
    if captions:
        form["captions"] = json.dumps(captions, ensure_ascii=False)
    headers: dict[str, str] = {}
    token = _external_token()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    url = f"{base}/v1/lipsync"
    try:
        if client is not None:
            response = client.post(url, files=files, data=form or None, headers=headers)
        else:
            with httpx.Client(timeout=_external_timeout()) as transport_client:
                response = transport_client.post(
                    url, files=files, data=form or None, headers=headers
                )
    except httpx.HTTPError as exc:
        raise VoiceUnavailable(
            f"External avatar engine unreachable ({exc.__class__.__name__})"
        ) from exc
    if response.status_code != 200:
        raise VoiceUnavailable(f"External avatar engine returned HTTP {response.status_code}")
    video = response.content
    if not video:
        raise VoiceUnavailable("External avatar engine returned an empty video")
    return video
