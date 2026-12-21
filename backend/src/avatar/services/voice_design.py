"""Voice Design / Direct: saved described voices, acting directions and local TTS render.

Voice designs are saved locally as metadata (no model weights are needed). Rendering uses the
configured local TTS voice (``Depends(get_voice)``) with a mapped preset voice_id and sends the
acting direction as a short style instruction (Qwen3-TTS CustomVoice ``instruct``).
"""

from __future__ import annotations

import json
import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

LABEL = "Local voice design (Qwen3-TTS instruct)"
NOTE = (
    "Saved voice designs are stored locally with no model weights needed; acting direction is "
    "passed as a short style instruction to the local Qwen3-TTS CustomVoice worker and applied "
    "as local TTS style control."
)
DIRECTION_NOTE = "direction applied as a local TTS style instruction (Qwen3-TTS CustomVoice instruct)"
MAX_NAME = 80
MAX_DESCRIPTION = 300
MAX_TEXT = 2000
VOICES: list[dict[str, Any]] = [
    {
        "id": "calm-narrator",
        "name": "Calm narrator",
        "description": "Relaxed, even storyteller with gentle pacing.",
        "voice_id": "serena",
        "default_direction": "calm",
    },
    {
        "id": "warm-storyteller",
        "name": "Warm storyteller",
        "description": "Close, friendly voice for cosy stories and memoirs.",
        "voice_id": "vivian",
        "default_direction": "warm",
    },
    {
        "id": "bright-host",
        "name": "Bright host",
        "description": "Upbeat, clear presenter for promos and explainers.",
        "voice_id": "aiden",
        "default_direction": "excited",
    },
    {
        "id": "deep-documentary",
        "name": "Deep documentary",
        "description": "Measured, steady narrator for documentaries.",
        "voice_id": "ryan",
        "default_direction": "calm",
    },
]
VOICES_BY_ID = {voice["id"]: voice for voice in VOICES}
DIRECTION_ORDER = ("calm", "warm", "excited", "whisper", "dramatic")
DIRECTIONS: dict[str, dict[str, str]] = {
    "calm": {
        "id": "calm",
        "title": "Calm",
        "description": "Steady, relaxed pacing and soft delivery.",
        "instruct": "Speak calmly and softly, with steady relaxed pacing.",
    },
    "warm": {
        "id": "warm",
        "title": "Warm",
        "description": "Friendly, close and reassuring.",
        "instruct": "Speak warmly and kindly, close and reassuring.",
    },
    "excited": {
        "id": "excited",
        "title": "Excited",
        "description": "Bright, energetic and quick.",
        "instruct": "Speak with bright excited energy and a quicker lively pace.",
    },
    "whisper": {
        "id": "whisper",
        "title": "Whisper",
        "description": "Hushed, intimate and quiet.",
        "instruct": "Speak in a quiet hushed whisper, intimate and gentle.",
    },
    "dramatic": {
        "id": "dramatic",
        "title": "Dramatic",
        "description": "Slower with deliberate pauses and weight.",
        "instruct": "Speak slowly and dramatically with deliberate pauses and weight.",
    },
}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def list_presets() -> list[dict[str, Any]]:
    return [
        {
            "id": voice["id"],
            "name": voice["name"],
            "description": voice["description"],
            "voice_id": voice["voice_id"],
            "default_direction": voice["default_direction"],
        }
        for voice in VOICES
    ]


def list_directions() -> list[dict[str, str]]:
    return [dict(DIRECTIONS[direction_id]) for direction_id in DIRECTION_ORDER]


def info() -> dict[str, Any]:
    return {
        "presets": list_presets(),
        "directions": list_directions(),
        "label": LABEL,
        "local_only": True,
        "worker_required": False,
        "available": True,
        "model_weights_required": False,
        "direction_applied": True,
        "direction_note": DIRECTION_NOTE,
        "note": NOTE,
    }


def _root(settings: Settings) -> Path:
    return settings.home / "voice-design"


def _voices_path(settings: Settings) -> Path:
    return _root(settings) / "voices.json"


def _renders_path(settings: Settings) -> Path:
    return _root(settings) / "renders.json"


def _audio_dir(settings: Settings) -> Path:
    return _root(settings) / "audio"


def _read_list(path: Path, key: str) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get(key) if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_list(path: Path, key: str, items: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({key: items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_voices(settings: Settings) -> list[dict[str, Any]]:
    return _read_list(_voices_path(settings), "voices")


def _find_voice(settings: Settings, design_id: str) -> dict[str, Any] | None:
    for item in list_voices(settings):
        if str(item.get("id", "")) == design_id:
            return item
    return None


def create_voice(
    settings: Settings,
    *,
    name: str,
    preset: str,
    direction: str = "",
    description: str = "",
) -> dict[str, Any]:
    cleaned_name = " ".join(str(name or "").split())
    if not cleaned_name:
        raise ValueError("Voice design name cannot be empty")
    if len(cleaned_name) > MAX_NAME:
        raise ValueError(f"Voice design name is too long (max {MAX_NAME} characters)")
    preset_id = str(preset or "").strip().lower()
    if preset_id not in VOICES_BY_ID:
        raise ValueError(f"preset must be one of {', '.join(VOICES_BY_ID)}")
    preset_data = VOICES_BY_ID[preset_id]
    direction_id = str(direction or "").strip().lower() or str(preset_data["default_direction"])
    if direction_id not in DIRECTIONS:
        raise ValueError(f"direction must be one of {', '.join(DIRECTION_ORDER)}")
    cleaned_description = " ".join(str(description or "").split())
    if len(cleaned_description) > MAX_DESCRIPTION:
        raise ValueError(f"Description is too long (max {MAX_DESCRIPTION} characters)")
    if not cleaned_description:
        cleaned_description = str(preset_data["description"])
    design_id = f"vd-{uuid.uuid4().hex[:10]}"
    record: dict[str, Any] = {
        "id": design_id,
        "name": cleaned_name,
        "preset": preset_id,
        "preset_title": str(preset_data["name"]),
        "voice_id": str(preset_data["voice_id"]),
        "direction": direction_id,
        "direction_title": DIRECTIONS[direction_id]["title"],
        "description": cleaned_description,
        "label": "Saved local voice design",
        "note": "Stored locally with no model weights needed. Direction is saved and sent as a TTS style instruction on render.",
        "created_at": _now_iso(),
    }
    items = list_voices(settings)
    _write_list(_voices_path(settings), "voices", [record, *items])
    return record


def render(
    settings: Settings,
    voice: Any,
    *,
    text: str,
    voice_design_id: str = "",
    preset: str = "",
    direction: str = "",
    language: str = "en",
) -> dict[str, Any]:
    cleaned_text = " ".join(str(text or "").split())
    if not cleaned_text:
        raise ValueError("Text cannot be empty")
    if len(cleaned_text) > MAX_TEXT:
        raise ValueError(f"Text is too long (max {MAX_TEXT} characters)")
    language_code = str(language or "en").strip().lower()[:16] or "en"
    design: dict[str, Any] | None = None
    design_id = str(voice_design_id or "").strip()
    if design_id:
        design = _find_voice(settings, design_id)
        if design is None:
            raise KeyError("Voice design not found")
    preset_id = str(design["preset"] if design else preset or "").strip().lower()
    if not preset_id:
        raise ValueError("Choose a voice preset or saved voice design")
    if preset_id not in VOICES_BY_ID:
        raise ValueError(f"preset must be one of {', '.join(VOICES_BY_ID)}")
    preset_data = VOICES_BY_ID[preset_id]
    direction_id = str(direction or (design["direction"] if design else "") or "").strip().lower()
    if not direction_id:
        direction_id = str(preset_data["default_direction"])
    if direction_id not in DIRECTIONS:
        raise ValueError(f"direction must be one of {', '.join(DIRECTION_ORDER)}")
    mapped_voice_id = str(preset_data["voice_id"] or "default")
    style_instruction = str(DIRECTIONS[direction_id]["instruct"])
    audio = voice.synthesize(
        cleaned_text,
        language=language_code,
        voice_id=mapped_voice_id,
        instruct=style_instruction,
    )
    if not audio:
        raise ValueError("Voice worker returned empty audio")
    render_id = f"vdr-{uuid.uuid4().hex[:10]}"
    directory = _audio_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{render_id}.wav"
    temp = directory / f".{render_id}.tmp"
    try:
        temp.write_bytes(audio)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    record: dict[str, Any] = {
        "id": render_id,
        "text": cleaned_text,
        "preset": preset_id,
        "preset_title": str(preset_data["name"]),
        "voice_id": mapped_voice_id,
        "direction": direction_id,
        "direction_title": DIRECTIONS[direction_id]["title"],
        "direction_applied": True,
        "style_instruction": style_instruction,
        "voice_design_id": design["id"] if design else None,
        "voice_design_name": design["name"] if design else None,
        "language": language_code,
        "bytes": len(audio),
        "format": "wav",
        "audio_url": f"/api/voice-design/renders/{render_id}",
        "download_url": f"/api/voice-design/renders/{render_id}/download",
        "label": LABEL,
        "note": (f"Rendered locally with TTS voice '{mapped_voice_id}' and style instruction '{style_instruction}'; no cloud service is called."),
        "created_at": _now_iso(),
    }
    items = _read_list(_renders_path(settings), "renders")
    _write_list(_renders_path(settings), "renders", [record, *items])
    return record


def render_path(settings: Settings, render_id: str) -> Path:
    if not re.fullmatch(r"vdr-[a-z0-9]+", str(render_id or "")):
        raise KeyError("Voice design render not found")
    path = _audio_dir(settings) / f"{render_id}.wav"
    if not path.is_file():
        raise KeyError("Voice design render not found")
    return path
