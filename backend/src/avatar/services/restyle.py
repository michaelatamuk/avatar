"""Restyle: simple local ffmpeg colour-grade presets (not an AI video restyle).

Applies an ffmpeg filter (eq/colorbalance/hue) to an uploaded short video and stores an MP4.
If local ffmpeg is not available the service refuses honestly instead of faking output.
"""

from __future__ import annotations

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
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

VIDEO_SUFFIXES = {".mp4": "mp4", ".webm": "webm", ".mov": "mov"}
VIDEO_TYPES = {
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
}

PRESETS: dict[str, dict[str, str]] = {
    "warm": {
        "id": "warm",
        "title": "Warm",
        "description": "Gentle golden warmth with slightly boosted saturation.",
        "filter": "eq=saturation=1.15:gamma=1.04,colorbalance=rs=0.08:gs=0.02:bs=-0.06",
    },
    "cool": {
        "id": "cool",
        "title": "Cool",
        "description": "Cooler blue tones with a slight contrast lift.",
        "filter": "eq=saturation=0.95:contrast=1.03,colorbalance=rs=-0.06:gs=0.01:bs=0.1",
    },
    "noir": {
        "id": "noir",
        "title": "Noir",
        "description": "Black-and-white with stronger contrast.",
        "filter": "hue=s=0,eq=contrast=1.25:brightness=-0.03",
    },
}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def list_presets() -> list[dict[str, str]]:
    return [{key: preset[key] for key in ("id", "title", "description")} for preset in PRESETS.values()]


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


def ai_worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "restyle")
    status["worker_restyle_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    available = ffmpeg_available(settings)
    ai_worker = ai_worker_status(settings)
    ai_available = bool(ai_worker["worker_restyle_available"])
    note = (
        "Simple local ffmpeg colour filter presets (warm, cool, noir) - not an AI video restyle by "
        "themselves; optional local AI restyle runs through the loopback worker (frame-wise "
        "diffusers img2img). No cloud service is called."
        if available
        else "Local ffmpeg was not found, so Restyle clips are disabled (not an AI video restyle); no fake restyle is produced."
    )
    return {
        "presets": list_presets(),
        "ffmpeg_available": available,
        "label": "Local colour filter + optional AI restyle",
        "local_only": True,
        "ai_generated": ai_available,
        "ai_available": ai_available,
        "ai_worker": ai_worker,
        "ai_note": (
            "Local AI video restyle runs frame-wise diffusers img2img on the loopback worker and may show temporal flicker; no cloud service is called."
            if ai_available
            else "AI video restyle needs local restyle worker (diffusers + ffmpeg); no fake AI restyle is produced."
        ),
        "note": note,
    }


def _clips_dir(settings: Settings) -> Path:
    return settings.home / "restyle" / "clips"


def _metadata_path(settings: Settings) -> Path:
    return settings.home / "restyle" / "clips.json"


def _apply_filter(
    settings: Settings,
    *,
    video_bytes: bytes,
    suffix: str,
    filter_expr: str,
) -> bytes:
    ffmpeg = _ffmpeg(settings)
    if not ffmpeg:
        raise ValueError("Restyle needs local ffmpeg to apply the colour filter; ffmpeg was not found on this machine.")
    with tempfile.TemporaryDirectory(prefix="avatar-restyle-") as folder:
        root = Path(folder)
        source = root / f"input.{suffix}"
        target = root / "output.mp4"
        source.write_bytes(video_bytes)
        command = [
            ffmpeg,
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(source),
            "-vf",
            filter_expr,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "23",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            str(target),
        ]
        try:
            result = subprocess.run(command, capture_output=True, timeout=120, check=False)
        except (OSError, subprocess.SubprocessError) as exc:
            raise ValueError(f"Local ffmpeg could not run ({exc.__class__.__name__})") from exc
        if result.returncode != 0 or not target.is_file():
            detail = (result.stderr or b"").decode("utf-8", "replace").strip()[:300]
            raise ValueError("Local ffmpeg could not apply the colour filter" + (f": {detail}" if detail else ""))
        output = target.read_bytes()
        if not output:
            raise ValueError("Local ffmpeg returned an empty video")
        return output


def create_clip(
    settings: Settings,
    *,
    video_bytes: bytes,
    filename: str = "clip.mp4",
    media_type: str = "video/mp4",
    preset: str = "warm",
) -> dict[str, Any]:
    if not video_bytes:
        raise ValueError("Upload a video to restyle")
    if len(video_bytes) > settings.max_audio_upload_bytes:
        raise ValueError("Video is too large")
    preset_id = str(preset or "").strip().lower()
    if preset_id not in PRESETS:
        raise ValueError(f"preset must be one of {', '.join(PRESETS)}")
    ctype = (media_type or "").split(";")[0].strip().lower()
    suffix = Path(filename or "").suffix.lower()
    suffix_id = suffix.lstrip(".")
    if suffix_id not in VIDEO_SUFFIXES.values():
        suffix_id = VIDEO_TYPES.get(ctype, "")
    if suffix_id not in VIDEO_SUFFIXES.values():
        raise ValueError("Video must be MP4, WebM or MOV")
    if not ffmpeg_available(settings):
        raise ValueError("Restyle needs local ffmpeg to apply the colour filter; ffmpeg was not found on this machine.")
    output = _apply_filter(
        settings,
        video_bytes=video_bytes,
        suffix=suffix_id,
        filter_expr=PRESETS[preset_id]["filter"],
    )
    directory = _clips_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    clip_id = f"rst-{uuid.uuid4().hex[:10]}"
    target = directory / f"{clip_id}.mp4"
    temp = directory / f".{clip_id}.tmp"
    try:
        temp.write_bytes(output)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    record: dict[str, Any] = {
        "id": clip_id,
        "preset": preset_id,
        "preset_title": PRESETS[preset_id]["title"],
        "filename": Path(filename or "clip.mp4").name[:200],
        "bytes": len(output),
        "video_url": f"/api/restyle/clips/{clip_id}",
        "download_url": f"/api/restyle/clips/{clip_id}?download=1",
        "label": "Local filter edit (not AI model restyle)",
        "note": ("Simple local ffmpeg colour filter applied on this machine - not an AI video restyle; no cloud service is called."),
        "created_at": _now_iso(),
    }
    try:
        import json

        path = _metadata_path(settings)
        items: list[dict[str, Any]] = []
        if path.is_file():
            loaded = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict) and isinstance(loaded.get("clips"), list):
                items = [item for item in loaded["clips"] if isinstance(item, dict)]
        items.insert(0, record)
        path.write_text(json.dumps({"clips": items[:100]}, ensure_ascii=False, indent=2), encoding="utf-8")
    except (OSError, ValueError):
        pass
    return record


def _store_record(settings: Settings, record: dict[str, Any]) -> None:
    path = _metadata_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    items: list[dict[str, Any]] = []
    if path.is_file():
        try:
            import json

            loaded = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict) and isinstance(loaded.get("clips"), list):
                items = [item for item in loaded["clips"] if isinstance(item, dict)]
        except (OSError, ValueError):
            items = []
    items.insert(0, record)
    import json

    path.write_text(json.dumps({"clips": items[:100]}, ensure_ascii=False, indent=2), encoding="utf-8")


def create_ai_clip(
    settings: Settings,
    *,
    video_bytes: bytes,
    filename: str = "clip.mp4",
    media_type: str = "video/mp4",
    prompt: str = "",
    strength: float = 0.35,
    seed: int | None = None,
) -> dict[str, Any]:
    if not video_bytes:
        raise ValueError("Upload a video to restyle")
    if len(video_bytes) > settings.max_audio_upload_bytes:
        raise ValueError("Video is too large")
    cleaned_prompt = " ".join(str(prompt or "").split())
    if not cleaned_prompt:
        raise ValueError("Restyle prompt cannot be empty")
    if len(cleaned_prompt) > 600:
        raise ValueError("Restyle prompt is too long (max 600 characters)")
    if strength <= 0 or strength > 1:
        raise ValueError("strength must be greater than 0 and at most 1")
    ctype = (media_type or "").split(";")[0].strip().lower()
    suffix = Path(filename or "").suffix.lower()
    suffix_id = suffix.lstrip(".")
    if suffix_id not in VIDEO_SUFFIXES.values():
        suffix_id = VIDEO_TYPES.get(ctype, "")
    if suffix_id not in VIDEO_SUFFIXES.values():
        raise ValueError("Video must be MP4, WebM or MOV")
    worker = ai_worker_status(settings)
    base_url = worker_base_url(settings)
    if not worker["worker_restyle_available"] or not base_url:
        raise ValueError("AI video restyle needs local restyle worker (diffusers + ffmpeg); no fake AI restyle was produced.")
    import httpx

    data: dict[str, str] = {"prompt": cleaned_prompt, "strength": str(max(0.05, min(0.95, float(strength))))}
    if seed is not None:
        data["seed"] = str(int(seed))
    try:
        with httpx.Client(timeout=max(300.0, float(settings.worker_timeout_seconds) * 2)) as client:
            response = client.post(
                f"{base_url}/v1/restyle",
                files={"video": (filename or "clip.mp4", video_bytes, media_type or "video/mp4")},
                data=data,
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        raise ValueError(f"Local AI restyle worker is unreachable ({exc.__class__.__name__}); no fake AI restyle was produced.") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise ValueError(detail or f"Local AI restyle worker returned HTTP {response.status_code}; no fake AI restyle was produced.")
    output = response.content
    if len(output) < 100:
        raise ValueError("Local AI restyle worker returned no video; no fake AI restyle was produced.")
    directory = _clips_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    clip_id = f"rst-{uuid.uuid4().hex[:10]}"
    target = directory / f"{clip_id}.mp4"
    temp = directory / f".{clip_id}.tmp"
    try:
        temp.write_bytes(output)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    record: dict[str, Any] = {
        "id": clip_id,
        "mode": "ai",
        "preset": "ai",
        "preset_title": cleaned_prompt[:120],
        "prompt": cleaned_prompt,
        "strength": round(float(strength), 3),
        "filename": Path(filename or "clip.mp4").name[:200],
        "bytes": len(output),
        "video_url": f"/api/restyle/clips/{clip_id}",
        "download_url": f"/api/restyle/clips/{clip_id}?download=1",
        "label": "Local AI video restyle (frame-wise img2img)",
        "note": (
            "Rendered locally on the loopback worker with frame-wise diffusers img2img then encoded with ffmpeg; "
            "may show temporal flicker; no cloud service is called."
        ),
        "created_at": _now_iso(),
    }
    _store_record(settings, record)
    return record


def clip_path(settings: Settings, clip_id: str) -> Path:
    if not re.fullmatch(r"rst-[a-z0-9]+", clip_id):
        raise KeyError(clip_id)
    path = _clips_dir(settings) / f"{clip_id}.mp4"
    if not path.is_file():
        raise KeyError(clip_id)
    return path
