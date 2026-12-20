"""Mix / Master: local ffmpeg loudness and peak normalisation presets.

Uses a local ffmpeg binary (``settings.ffmpeg_path`` or auto-detected ``ffmpeg`` on PATH) to
apply a loudness normalisation, gentle clean-up or peak-normalisation filter and stores a WAV
under ``<AVATAR_HOME>/mix-master/``. If ffmpeg is missing or the audio cannot be read the service
raises an honest error instead of faking a master. No cloud or neural mastering model is called.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

LABEL = "Local audio master"
PRESET_ORDER = ("clean", "loudness", "podcast", "broadcast", "peak")
PRESETS: dict[str, dict[str, str]] = {
    "clean": {
        "id": "clean",
        "title": "Clean and level",
        "description": "Gentle high-pass, light compression and limiter for a tidy starting point.",
        "target": "Tidy clean-up + safety limiter",
        "filter": ("highpass=f=70,acompressor=threshold=-18dB:ratio=2:attack=20:release=200:makeup=2,alimiter=limit=0.95"),
        "mode": "filter",
    },
    "loudness": {
        "id": "loudness",
        "title": "Loudness -14 LUFS",
        "description": "Streaming loudness normalisation to -14 LUFS with a -1.5 dBTP ceiling.",
        "target": "-14 LUFS",
        "filter": "loudnorm=I=-14:TP=-1.5:LRA=11",
        "mode": "filter",
    },
    "podcast": {
        "id": "podcast",
        "title": "Podcast -16 LUFS",
        "description": "Spoken-word loudness normalisation to -16 LUFS with a -1.5 dBTP ceiling.",
        "target": "-16 LUFS",
        "filter": "loudnorm=I=-16:TP=-1.5:LRA=11",
        "mode": "filter",
    },
    "broadcast": {
        "id": "broadcast",
        "title": "Broadcast -23 LUFS",
        "description": "Stricter broadcast loudness normalisation to -23 LUFS and -2 dBTP.",
        "target": "-23 LUFS",
        "filter": "loudnorm=I=-23:TP=-2:LRA=7",
        "mode": "filter",
    },
    "peak": {
        "id": "peak",
        "title": "Peak normalize (-1 dBFS)",
        "description": "Measures the loudest peak and scales the clip to -1 dBFS.",
        "target": "-1 dBFS peak",
        "filter": "",
        "mode": "peak",
    },
}
PEAK_TARGET_DB = -1.0
AUDIO_TYPES = {
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/wave": ".wav",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/aac": ".aac",
    "audio/ogg": ".ogg",
    "audio/opus": ".opus",
    "audio/flac": ".flac",
    "audio/webm": ".webm",
    "audio/x-flac": ".flac",
}
AUDIO_SUFFIXES = {".wav", ".mp3", ".m4a", ".aac", ".ogg", ".opus", ".flac", ".webm", ".mp4"}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def list_presets() -> list[dict[str, str]]:
    return [{key: PRESETS[preset_id][key] for key in ("id", "title", "description", "target")} for preset_id in PRESET_ORDER]


def _ffmpeg(settings: Settings) -> str:
    configured = settings.ffmpeg_path.strip()
    if configured and Path(configured).is_file():
        return configured
    if configured:
        found = shutil.which(configured)
        if found:
            return found
    return shutil.which("ffmpeg") or ""


def ffmpeg_available(settings: Settings) -> bool:
    return bool(_ffmpeg(settings))


def info(settings: Settings) -> dict[str, Any]:
    available = ffmpeg_available(settings)
    if available:
        note = (
            "Local ffmpeg loudness/peak normalisation presets (basic mastering) run on this "
            "machine; no cloud audio service is called. Matchering/DeepAFx optional later."
        )
    else:
        note = "Local ffmpeg was not found, so Mix/Master is disabled and no fake master is produced. Install ffmpeg or set AVATAR_FFMPEG_PATH on this machine."
    return {
        "presets": list_presets(),
        "ffmpeg_available": available,
        "label": LABEL,
        "local_only": True,
        "worker_required": False,
        "note": note,
    }


def _clips_dir(settings: Settings) -> Path:
    return settings.home / "mix-master" / "clips"


def _records_path(settings: Settings) -> Path:
    return settings.home / "mix-master" / "clips.json"


def _read_records(settings: Settings) -> list[dict[str, Any]]:
    path = _records_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("clips") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_records(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _records_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps({"clips": items[:100]}, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_clips(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_read_records(settings), key=lambda item: str(item.get("created_at", "")), reverse=True)


def clip_path(settings: Settings, clip_id: str) -> Path:
    if not re.fullmatch(r"mix-[a-z0-9]+", str(clip_id or "")):
        raise KeyError("Mastered clip not found")
    path = _clips_dir(settings) / f"{clip_id}.wav"
    if not path.is_file():
        raise KeyError("Mastered clip not found")
    return path


def _run_ffmpeg(ffmpeg: str, args: list[str], timeout: int = 120) -> subprocess.CompletedProcess[bytes]:
    try:
        return subprocess.run([ffmpeg, *args], capture_output=True, timeout=timeout, check=False)
    except (OSError, subprocess.SubprocessError) as exc:
        raise ValueError(f"Local ffmpeg could not run ({exc.__class__.__name__})") from exc


def _measure(ffmpeg: str, path: Path) -> dict[str, float | None]:
    result = _run_ffmpeg(
        ffmpeg,
        ["-hide_banner", "-nostats", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"],
        timeout=60,
    )
    if result.returncode != 0:
        return {"mean_volume_db": None, "max_volume_db": None}
    text = (result.stderr or b"").decode("utf-8", "replace")

    def parse(label: str) -> float | None:
        match = re.search(rf"{label}:\s*(-?\d+(?:\.\d+)?)\s*dB", text, re.IGNORECASE)
        if not match:
            return None
        return round(float(match.group(1)), 2)

    return {"mean_volume_db": parse("mean_volume"), "max_volume_db": parse("max_volume")}


def _resolve_suffix(filename: str, media_type: str) -> str:
    suffix = Path(filename or "").suffix.lower()
    if suffix in AUDIO_SUFFIXES:
        return suffix
    ctype = (media_type or "").split(";")[0].strip().lower()
    resolved = AUDIO_TYPES.get(ctype, "")
    if resolved:
        return resolved
    raise ValueError("Upload WAV, MP3, M4A, AAC, OGG, FLAC or WebM audio")


def create_clip(
    settings: Settings,
    *,
    audio_bytes: bytes,
    filename: str = "audio.wav",
    media_type: str = "",
    preset: str = "podcast",
) -> dict[str, Any]:
    if not audio_bytes:
        raise ValueError("Upload audio to master")
    if len(audio_bytes) > settings.max_audio_upload_bytes:
        raise ValueError("Audio upload is too large")
    preset_id = str(preset or "").strip().lower()
    if preset_id not in PRESETS:
        raise ValueError(f"preset must be one of {', '.join(PRESET_ORDER)}")
    suffix = _resolve_suffix(filename, media_type)
    ffmpeg = _ffmpeg(settings)
    if not ffmpeg:
        raise ValueError("Mix/Master needs local ffmpeg to normalise audio; ffmpeg was not found on this machine.")
    preset_config = PRESETS[preset_id]
    with tempfile.TemporaryDirectory(prefix="avatar-mix-master-") as folder:
        root = Path(folder)
        source = root / f"input{suffix}"
        target = root / "output.wav"
        source.write_bytes(audio_bytes)
        measured_input = _measure(ffmpeg, source)
        if preset_config["mode"] == "peak":
            peak = measured_input.get("max_volume_db")
            if peak is None:
                raise ValueError("Local ffmpeg could not read this audio file; upload a valid audio clip.")
            gain = max(-40.0, min(40.0, PEAK_TARGET_DB - float(peak)))
            filter_expr = f"volume={gain:.2f}dB"
        else:
            filter_expr = preset_config["filter"]
        result = _run_ffmpeg(
            ffmpeg,
            [
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(source),
                "-vn",
                "-af",
                filter_expr,
                "-ar",
                "44100",
                "-c:a",
                "pcm_s16le",
                str(target),
            ],
        )
        if result.returncode != 0 or not target.is_file() or target.stat().st_size <= 44:
            detail = (result.stderr or b"").decode("utf-8", "replace").strip()
            detail = " ".join(detail.split())[-240:]
            raise ValueError("Local ffmpeg could not read or normalise this audio file" + (f": {detail}" if detail else "."))
        output = target.read_bytes()
        measured_output = _measure(ffmpeg, target)
    if len(output) <= 44:
        raise ValueError("Local ffmpeg returned an empty audio file")
    directory = _clips_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    clip_id = f"mix-{uuid.uuid4().hex[:10]}"
    stored_path = directory / f"{clip_id}.wav"
    temp_path = directory / f".{clip_id}.tmp"
    try:
        temp_path.write_bytes(output)
        os.replace(temp_path, stored_path)
    finally:
        temp_path.unlink(missing_ok=True)
    record: dict[str, Any] = {
        "id": clip_id,
        "preset": preset_id,
        "preset_title": preset_config["title"],
        "preset_target": preset_config["target"],
        "filename": Path(filename or "audio.wav").name[:200],
        "input_bytes": len(audio_bytes),
        "bytes": len(output),
        "format": "wav",
        "label": LABEL,
        "note": (
            f"Normalised locally with ffmpeg ({preset_config['title']}); basic loudness/peak mastering only - no cloud or neural mastering model is used."
        ),
        "measured": {
            "input": measured_input,
            "output": measured_output,
            "preset_target": preset_config["target"],
        },
        "created_at": _now_iso(),
        "audio_url": f"/api/mix-master/clips/{clip_id}",
        "download_url": f"/api/mix-master/clips/{clip_id}/download",
    }
    records = _read_records(settings)
    _write_records(settings, [record, *records])
    return record
