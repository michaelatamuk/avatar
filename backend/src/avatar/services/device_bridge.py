"""Local companion-device bridge: pairing, offline replies, pet diary and guardian limits (L4)."""

from __future__ import annotations

import base64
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
from avatar.services.voice import VoiceClient, VoiceUnavailable

DEVICE_KINDS = {"plush", "robot", "esp32", "speaker"}
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
STAGES: tuple[tuple[int, str], ...] = (
    (0, "seedling"),
    (5, "sprout"),
    (20, "explorer"),
    (50, "companion"),
)
STAGE_PHRASES = {
    "seedling": "I am still learning about you.",
    "sprout": "I am starting to remember what you like.",
    "explorer": "I enjoy exploring new games with you.",
    "companion": "I am happy to be your everyday companion.",
}


class DeviceNotFound(LookupError):
    """Unknown device id."""


class DeviceAuthError(PermissionError):
    """Missing or invalid device token, or revoked device."""


class DeviceLimitError(RuntimeError):
    """Guardian limit blocked this interaction."""

    def __init__(self, reason: str, message: str, status_code: int) -> None:
        super().__init__(message)
        self.reason = reason
        self.status_code = status_code


def _root(settings: Settings) -> Path:
    return settings.home / "devices"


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


def _load(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_root(settings) / "devices.json", {"devices": []})
    items = payload.get("devices")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save(settings: Settings, devices: list[dict[str, Any]]) -> None:
    _write_json(_root(settings) / "devices.json", {"devices": devices})


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _public(device: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in device.items() if key != "token_hash"}


def _stage_for_xp(xp: int) -> str:
    stage = STAGES[0][1]
    for threshold, label in STAGES:
        if xp >= threshold:
            stage = label
    return stage


def _clean_quiet(start: str, end: str) -> tuple[str, str]:
    clean_start = start.strip()
    clean_end = end.strip()
    if not clean_start and not clean_end:
        return "", ""
    if not clean_start or not clean_end:
        raise ValueError("Provide both quiet_start and quiet_end")
    if not TIME_RE.fullmatch(clean_start) or not TIME_RE.fullmatch(clean_end):
        raise ValueError("Quiet hours must use HH:MM")
    return clean_start, clean_end


def _clean_words(words: list[str] | None) -> list[str]:
    if not words:
        return []
    cleaned: list[str] = []
    for word in words:
        text = " ".join(str(word).split()).lower()[:40]
        if text and text not in cleaned:
            cleaned.append(text)
        if len(cleaned) >= 20:
            break
    return cleaned


def pair_device(
    settings: Settings,
    *,
    name: str,
    kind: str = "plush",
    daily_limit: int = 100,
    quiet_start: str = "",
    quiet_end: str = "",
    blocked_words: list[str] | None = None,
) -> dict[str, Any]:
    """Create a device pairing and return the one-time bridge token."""
    clean_name = " ".join(name.split())
    if not clean_name or len(clean_name) > 60:
        raise ValueError("Device name must be between 1 and 60 characters")
    clean_kind = kind.strip().lower()
    if clean_kind not in DEVICE_KINDS:
        raise ValueError(f"kind must be one of {', '.join(sorted(DEVICE_KINDS))}")
    if daily_limit < 0 or daily_limit > 1000:
        raise ValueError("daily_limit must be between 0 and 1000")
    q_start, q_end = _clean_quiet(quiet_start, quiet_end)
    token = secrets.token_urlsafe(24)
    now = datetime.now(UTC)
    device: dict[str, Any] = {
        "id": f"dev-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}",
        "name": clean_name,
        "kind": clean_kind,
        "token_hash": _hash_token(token),
        "created_at": now.isoformat(timespec="seconds"),
        "revoked": False,
        "guardian": {
            "daily_limit": int(daily_limit),
            "quiet_start": q_start,
            "quiet_end": q_end,
            "blocked_words": _clean_words(blocked_words),
        },
        "usage": {"date": now.date().isoformat(), "messages_today": 0},
        "personality": {
            "stage": "seedling",
            "xp": 0,
            "interactions": 0,
            "traits": {"curiosity": 0, "kindness": 0, "playfulness": 0},
        },
        "diary": [],
    }
    devices = _load(settings)
    devices.append(device)
    _save(settings, devices)
    return {
        "device": _public(device),
        "token": token,
        "bridge": {
            "mode": "offline-local",
            "message_endpoint": f"/api/devices/{device['id']}/bridge",
            "voice_endpoint": f"/api/devices/{device['id']}/bridge/voice",
            "auth_header": "X-Device-Token",
            "note": "Store this token on the device; it is shown once.",
        },
    }


def list_devices(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        (_public(item) for item in _load(settings)),
        key=lambda item: str(item.get("created_at", "")),
        reverse=True,
    )


def update_guardian(
    settings: Settings,
    device_id: str,
    changes: dict[str, Any],
) -> dict[str, Any]:
    devices = _load(settings)
    target = next((item for item in devices if item.get("id") == device_id), None)
    if target is None:
        raise DeviceNotFound(device_id)
    guardian = dict(target.get("guardian", {}))
    if changes.get("daily_limit") is not None:
        limit = int(changes["daily_limit"])
        if limit < 0 or limit > 1000:
            raise ValueError("daily_limit must be between 0 and 1000")
        guardian["daily_limit"] = limit
    if changes.get("quiet_start") is not None or changes.get("quiet_end") is not None:
        q_start, q_end = _clean_quiet(
            str(changes.get("quiet_start") or ""), str(changes.get("quiet_end") or "")
        )
        guardian["quiet_start"] = q_start
        guardian["quiet_end"] = q_end
    if changes.get("blocked_words") is not None:
        guardian["blocked_words"] = _clean_words(changes["blocked_words"])
    target["guardian"] = guardian
    _save(settings, devices)
    return _public(target)


def revoke_device(settings: Settings, device_id: str) -> bool:
    devices = _load(settings)
    target = next((item for item in devices if item.get("id") == device_id), None)
    if target is None or target.get("revoked"):
        return False
    target["revoked"] = True
    _save(settings, devices)
    return True


def _authenticate(devices: list[dict[str, Any]], device_id: str, token: str) -> dict[str, Any]:
    target = next((item for item in devices if item.get("id") == device_id), None)
    if target is None:
        raise DeviceNotFound(device_id)
    if target.get("revoked"):
        raise DeviceAuthError("This device pairing has been revoked")
    expected = str(target.get("token_hash", ""))
    if not token or not secrets.compare_digest(expected, _hash_token(token)):
        raise DeviceAuthError("Invalid device token")
    return target


def _in_quiet_hours(start: str, end: str, now: datetime) -> bool:
    if not start or not end:
        return False
    current = now.strftime("%H:%M")
    if start <= end:
        return start <= current < end
    return current >= start or current < end


def get_diary(settings: Settings, device_id: str) -> dict[str, Any]:
    target = next((item for item in _load(settings) if item.get("id") == device_id), None)
    if target is None:
        raise DeviceNotFound(device_id)
    return {
        "device_id": device_id,
        "name": target.get("name"),
        "kind": target.get("kind"),
        "personality": target.get("personality"),
        "guardian": target.get("guardian"),
        "usage": target.get("usage"),
        "diary": target.get("diary", []),
    }


def _local_reply(stage: str, traits: dict[str, int], text: str) -> dict[str, Any]:
    lower = text.lower()
    playful = any(word in lower for word in ("play", "game", "joke", "fun", "tickle"))
    kind = any(word in lower for word in ("thank", "share", "help", "kind", "hug", "love"))
    curious = "?" in text or any(word in lower for word in ("why", "what", "how", "where", "who"))
    tired = any(word in lower for word in ("tired", "sad", "scared", "upset", "lonely"))
    if tired:
        reply = (
            "I am here with you. Let us take one slow breath together, then tell me what you need."
        )
    elif playful:
        reply = "That sounds fun! Let us invent a tiny game: you say one word, and I add the next."
    elif kind:
        reply = "That was kind of you. I will remember that warm feeling in my diary."
    elif curious:
        reply = "What a good question! Let us look around and find one clue together."
    elif any(word in lower for word in ("hello", "hi", "hey")):
        reply = "Hello! I am glad you are here."
    else:
        reply = f"I hear you: {text[:60]}. Tell me a little more."
    reply = f"{reply} {STAGE_PHRASES.get(stage, '')}".strip()
    return {
        "reply": reply,
        "signals": {"playful": playful, "kind": kind, "curious": curious, "tired": tired},
    }


def bridge_message(
    settings: Settings,
    device_id: str,
    token: str,
    *,
    text: str,
    mode: str = "offline",
    want_audio: bool = False,
    voice: VoiceClient | None = None,
) -> dict[str, Any]:
    """Process one local device message with guardian checks, diary growth and optional TTS."""
    devices = _load(settings)
    target = _authenticate(devices, device_id, token)
    if mode.strip().lower() not in {"offline", "local", ""}:
        raise ValueError("Only offline local mode is supported")
    clean_text = " ".join(text.split())[:500]
    if not clean_text:
        raise ValueError("Message text cannot be empty")
    guardian = target.get("guardian", {})
    now = datetime.now(UTC)
    local_now = datetime.now()
    blocked = guardian.get("blocked_words") or []
    lower = clean_text.lower()
    for word in blocked:
        if word and word in lower:
            raise DeviceLimitError("blocked_word", "A guardian-blocked word was used", 403)
    if _in_quiet_hours(
        str(guardian.get("quiet_start") or ""), str(guardian.get("quiet_end") or ""), local_now
    ):
        raise DeviceLimitError("quiet_hours", "Quiet hours are active for this device", 403)
    usage = dict(target.get("usage") or {"date": now.date().isoformat(), "messages_today": 0})
    if usage.get("date") != now.date().isoformat():
        usage = {"date": now.date().isoformat(), "messages_today": 0}
    limit = int(guardian.get("daily_limit", 0))
    if limit > 0 and int(usage.get("messages_today", 0)) >= limit:
        raise DeviceLimitError("daily_limit", "Daily message limit reached for this device", 429)
    personality = dict(target.get("personality") or {})
    traits = dict(personality.get("traits") or {"curiosity": 0, "kindness": 0, "playfulness": 0})
    stage = str(personality.get("stage") or "seedling")
    result = _local_reply(stage, traits, clean_text)
    signals = result["signals"]
    if signals["curious"]:
        traits["curiosity"] = min(100, int(traits.get("curiosity", 0)) + 1)
    if signals["kind"]:
        traits["kindness"] = min(100, int(traits.get("kindness", 0)) + 1)
    if signals["playful"]:
        traits["playfulness"] = min(100, int(traits.get("playfulness", 0)) + 1)
    xp = int(personality.get("xp", 0)) + 1
    interactions = int(personality.get("interactions", 0)) + 1
    new_stage = _stage_for_xp(xp)
    personality = {
        "stage": new_stage,
        "xp": xp,
        "interactions": interactions,
        "traits": traits,
        "stage_changed": new_stage != stage,
    }
    usage["messages_today"] = int(usage.get("messages_today", 0)) + 1
    diary = list(target.get("diary") or [])
    diary.append(
        {
            "at": now.isoformat(timespec="seconds"),
            "said": clean_text[:80],
            "replied": str(result["reply"])[:160],
            "stage": new_stage,
        }
    )
    target["personality"] = {
        key: value for key, value in personality.items() if key != "stage_changed"
    }
    target["usage"] = usage
    target["diary"] = diary[-100:]
    _save(settings, devices)
    payload: dict[str, Any] = {
        "device_id": device_id,
        "mode": "offline-local",
        "reply": result["reply"],
        "personality": personality,
        "usage": usage,
        "stage_changed": personality["stage_changed"],
        "diary_entries": len(target["diary"]),
        "audio_base64": None,
    }
    if want_audio and voice is not None and getattr(voice, "configured", False):
        try:
            audio = voice.synthesize(result["reply"], language="en", voice_id="default")
        except VoiceUnavailable as exc:
            payload["audio_error"] = str(exc)
        else:
            payload["audio_base64"] = base64.b64encode(audio).decode("ascii")
            payload["audio_mime"] = "audio/wav"
    return payload


def bridge_voice_message(
    settings: Settings,
    device_id: str,
    token: str,
    *,
    audio: bytes,
    filename: str,
    content_type: str,
    voice: VoiceClient,
    want_audio: bool = False,
) -> dict[str, Any]:
    """Transcribe a device voice clip locally, then run the same offline bridge."""
    devices = _load(settings)
    _authenticate(devices, device_id, token)
    if not audio:
        raise ValueError("Audio upload is empty")
    try:
        result = voice.transcribe(
            audio,
            filename=filename[:80] or "device.webm",
            content_type=content_type or "application/octet-stream",
        )
    except VoiceUnavailable as exc:
        raise DeviceLimitError("stt_unavailable", str(exc), 503) from exc
    transcript = " ".join(str(result.get("text") or "").split())
    if not transcript:
        raise ValueError("Speech recognition returned no text")
    payload = bridge_message(
        settings,
        device_id,
        token,
        text=transcript,
        mode="offline",
        want_audio=want_audio,
        voice=voice,
    )
    return {"transcript": transcript, **payload}
