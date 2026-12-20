"""Clean: local-only audio denoise and basic stem separation.

Works offline on WAV audio (or other formats when a local ffmpeg binary is available):
- denoise: gentle high-pass + noise gate filter (built-in deterministic fallback)
- vocals: mid-channel extraction (needs stereo WAV for the basic fallback)
- instrumental: center-channel cancellation (needs stereo WAV for the basic fallback)

No cloud audio service is called. A local separation worker can replace the basic filters
later; the UI and notes label the built-in path as "basic local filter" honestly.
"""

from __future__ import annotations

import array
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import uuid
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from avatar.config import Settings
from avatar.services.local_worker import (
    worker_base_url,
    worker_capability,
    worker_headers,
)

MODES: list[dict[str, str]] = [
    {
        "id": "denoise",
        "title": "Reduce noise",
        "description": "Gently filter hiss and room noise while keeping speech and music.",
    },
    {
        "id": "vocals",
        "title": "Keep vocals (basic)",
        "description": (
            "Mid-channel extraction from a stereo recording; a rough vocal-focused pass."
        ),
    },
    {
        "id": "instrumental",
        "title": "Remove center vocal (basic)",
        "description": (
            "Center-channel cancellation for a karaoke-style instrumental from stereo audio."
        ),
    },
]
MODE_IDS = {item["id"] for item in MODES}
ALLOWED_TYPES = {
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/mpeg",
    "audio/mp3",
    "audio/mp4",
    "audio/ogg",
    "audio/flac",
    "audio/webm",
    "video/webm",
}
AI_LABEL = "Local edit"
NOTE = (
    "Basic local filter: built-in determinism, no neural separation. WAV input works offline; "
    "other audio formats need ffmpeg on this machine for conversion."
)


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id() -> str:
    return f"cln-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _root(settings: Settings) -> Path:
    return settings.home / "clean"


def _clips_dir(settings: Settings) -> Path:
    return _root(settings) / "clips"


def _gallery_path(settings: Settings) -> Path:
    return _root(settings) / "gallery.json"


def _read_gallery(settings: Settings) -> list[dict[str, Any]]:
    path = _gallery_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("clips") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_gallery(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _gallery_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"clips": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_modes() -> list[dict[str, str]]:
    return [dict(item) for item in MODES]


def list_clips(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_gallery(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )


def audio_path(settings: Settings, clip_id: str, original: bool = False) -> Path:
    if not re.fullmatch(r"cln-[a-z0-9-]+", clip_id):
        raise KeyError("Clip not found")
    suffix = "-original.wav" if original else ".wav"
    path = _clips_dir(settings) / f"{clip_id}{suffix}"
    if not path.is_file():
        raise KeyError("Clip not found")
    return path


def delete_clip(settings: Settings, clip_id: str) -> bool:
    items = _read_gallery(settings)
    remaining = [item for item in items if item.get("id") != clip_id]
    if len(remaining) == len(items):
        return False
    _write_gallery(settings, remaining)
    if re.fullmatch(r"cln-[a-z0-9-]+", clip_id):
        for suffix in (".wav", "-original.wav"):
            (_clips_dir(settings) / f"{clip_id}{suffix}").unlink(missing_ok=True)
    return True


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "clean")
    status["worker_clean_available"] = bool(status.pop("worker_available"))
    return status


def _call_worker_clean(settings: Settings, wav_data: bytes, mode: str) -> bytes | None:
    base_url = worker_base_url(settings)
    if not base_url:
        return None
    try:
        with httpx.Client(timeout=float(settings.worker_timeout_seconds)) as client:
            response = client.post(
                f"{base_url}/v1/clean",
                data={"mode": mode},
                files={"audio": ("audio.wav", wav_data, "audio/wav")},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError:
        return None
    if response.status_code != 200 or not response.content:
        return None
    if response.content[:4] != b"RIFF":
        return None
    try:
        with wave.open(io.BytesIO(response.content), "rb") as reader:
            if reader.getnframes() <= 0:
                return None
    except Exception:
        return None
    return response.content


def _ffmpeg_binary(settings: Settings) -> str:
    configured = settings.ffmpeg_path.strip()
    if configured and Path(configured).is_file():
        return configured
    if configured:
        found = shutil.which(configured)
        if found:
            return found
    return shutil.which("ffmpeg") or ""


def _decode_wav(data: bytes) -> tuple[int, int, int, array.array]:
    try:
        with wave.open(io.BytesIO(data), "rb") as reader:
            channels = reader.getnchannels()
            rate = reader.getframerate()
            width = reader.getsampwidth()
            frames = reader.getnframes()
            if width != 2:
                raise ValueError("Clean fallback supports 16-bit PCM WAV audio")
            raw = reader.readframes(frames)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("Upload is not a readable WAV file") from exc
    if channels not in (1, 2):
        raise ValueError("Clean fallback supports mono or stereo WAV audio")
    samples = array.array("h")
    samples.frombytes(raw)
    return channels, rate, frames, samples


def _wav_bytes(channels: int, rate: int, samples: array.array) -> bytes:
    pcm = array.array(
        "h", (max(-32768, min(32767, int(value))) for value in samples)
    )
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(channels)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(pcm.tobytes())
    return buffer.getvalue()


def _denoise_samples(samples: list[int]) -> list[int]:
    if not samples:
        return []
    peak = max(1, max(abs(value) for value in samples))
    threshold = max(90, int(peak * 0.04))
    low = 0.0
    output: list[int] = []
    for value in samples:
        low = low * 0.945 + value * 0.055
        cleaned = value - low * 0.72
        if abs(cleaned) < threshold:
            cleaned *= 0.45
        output.append(int(max(-32768, min(32767, cleaned))))
    return output


def _process(mode: str, channels: int, samples: array.array) -> list[int]:
    values = list(samples)
    if mode == "denoise":
        if channels == 1:
            return _denoise_samples(values)
        left = _denoise_samples(values[0::2])
        right = _denoise_samples(values[1::2])
        out: list[int] = []
        for l_value, r_value in zip(left, right, strict=False):
            out.extend((l_value, r_value))
        return out
    if channels != 2:
        raise ValueError(
            "Basic vocal/instrumental separation needs a stereo WAV recording; upload stereo "
            "audio or use the denoise mode."
        )
    out = []
    for index in range(0, len(values) - 1, 2):
        left = values[index]
        right = values[index + 1]
        if mode == "vocals":
            mid = int((left + right) * 0.5)
            out.extend((mid, mid))
        else:
            side = int((left - right) * 0.5)
            out.extend((side, -side))
    return out


def _convert_to_wav(settings: Settings, data: bytes, suffix: str) -> bytes:
    if data[:4] == b"RIFF":
        return data
    ffmpeg = _ffmpeg_binary(settings)
    if not ffmpeg:
        raise ValueError(
            "The built-in Clean filter reads WAV offline. Convert this file to WAV or make "
            "ffmpeg available on this machine."
        )
    with tempfile.TemporaryDirectory(prefix="avatar-clean-") as folder:
        root = Path(folder)
        source = root / f"input.{suffix or 'bin'}"
        target = root / "output.wav"
        source.write_bytes(data)
        try:
            result = subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-loglevel",
                    "error",
                    "-i",
                    str(source),
                    "-ac",
                    "2",
                    "-ar",
                    "44100",
                    "-sample_fmt",
                    "s16",
                    str(target),
                ],
                capture_output=True,
                timeout=90,
                check=False,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            raise ValueError("Could not convert this audio with local ffmpeg") from exc
        if result.returncode != 0 or not target.is_file() or target.stat().st_size == 0:
            raise ValueError("Local ffmpeg could not decode this audio file")
        return target.read_bytes()


def create_clip(
    settings: Settings,
    *,
    audio_bytes: bytes,
    filename: str,
    mode: str,
) -> dict[str, Any]:
    cleaned_mode = str(mode or "denoise").strip().lower()
    if cleaned_mode not in MODE_IDS:
        raise ValueError(f"mode must be one of {', '.join(sorted(MODE_IDS))}")
    if not audio_bytes:
        raise ValueError("Audio is empty")
    suffix = Path(filename or "audio.wav").suffix.lower().lstrip(".")[:8] or "wav"
    wav_data = _convert_to_wav(settings, audio_bytes, suffix)
    channels, rate, frames, samples = _decode_wav(wav_data)
    if frames <= 0:
        raise ValueError("Audio has no frames")
    processed = _process(cleaned_mode, channels, samples)
    out_bytes = _wav_bytes(channels, rate, array.array("h", processed))
    output_channels = channels
    generator = "local-demo"
    model_name = "local-demo"
    note = NOTE
    status = worker_status(settings)
    if status["worker_clean_available"]:
        worker_wav = _call_worker_clean(settings, wav_data, cleaned_mode)
        if worker_wav:
            try:
                w_channels, w_rate, w_frames, _ = _decode_wav(worker_wav)
            except ValueError:
                pass
            else:
                out_bytes = worker_wav
                output_channels = w_channels
                rate = w_rate
                frames = w_frames
                generator = "worker-model"
                model_name = status["worker_model"] or "demucs"
                note = "Separated locally by the worker audio model."
    clip_id = _new_id()
    directory = _clips_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    for name, payload in ((f"{clip_id}.wav", out_bytes), (f"{clip_id}-original.wav", wav_data)):
        target = directory / name
        temp = directory / f".{name}.tmp"
        try:
            temp.write_bytes(payload)
            os.replace(temp, target)
        finally:
            temp.unlink(missing_ok=True)
    mode_title = next(item["title"] for item in MODES if item["id"] == cleaned_mode)
    record: dict[str, Any] = {
        "id": clip_id,
        "title": Path(filename or "audio").stem[:120] or "Audio clip",
        "mode": cleaned_mode,
        "mode_title": mode_title,
        "original_bytes": len(wav_data),
        "bytes": len(out_bytes),
        "duration_seconds": round(frames / float(rate), 2) if rate else 0.0,
        "sample_rate": rate,
        "channels": output_channels,
        "generator": generator,
        "model": model_name,
        "label": AI_LABEL,
        "note": note,
        "created_at": _now_iso(),
        "audio_url": f"/api/clean/clips/{clip_id}",
        "original_url": f"/api/clean/clips/{clip_id}/original",
    }
    items = _read_gallery(settings)
    items.insert(0, record)
    _write_gallery(settings, items)
    return record
