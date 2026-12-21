"""Express: local worker-backed expression animation heuristic (MediaPipe landmarks + OpenCV warp).

The loopback worker animates a photo or clip with audio-driven mouth/jaw movement, smile/frown
corner motion and periodic blinks. This is a geometric landmark warp heuristic, not a neural
EMO/JoyVASA/Hallo model; when the worker is unavailable the service refuses honestly.
"""

from __future__ import annotations

import io
import json
import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image

from avatar.config import Settings
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

LABEL = "Local expression animation (landmark warp heuristic)"
NOTE = (
    "Expression animation uses a local MediaPipe landmark + OpenCV warp heuristic (audio-driven mouth/jaw, smile/frown and blinks); no fake output is produced."
)
CLIP_MESSAGE = "Expression and micro-expression animation needs local expression/EMO-style worker; no fake expression clip was produced."
UNAVAILABLE_NOTE = "Expression and micro-expression animation needs local expression/EMO-style worker; no fake output is produced when it is unavailable."
VIDEO_SUFFIXES = {".mp4", ".webm", ".mov"}


class ExpressUnavailable(RuntimeError):
    """Raised when local expression animation cannot run on this machine."""


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "express")
    status["worker_express_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    available = bool(worker["worker_express_available"])
    return {
        "label": LABEL if available else "Worker-gated expression animation",
        "local_only": True,
        "worker_required": True,
        "available": available,
        "needs_local_express_worker": not available,
        "worker": worker,
        "optional_engine": (
            "Local landmark expression warp (MediaPipe + OpenCV + ffmpeg) on the loopback worker"
            if available
            else "EMO / JoyVASA / Hallo or local expression model (optional, not enabled)"
        ),
        "media_types": ["video", "image"],
        "note": (NOTE if available else UNAVAILABLE_NOTE),
        "endpoints": [
            "GET /api/express/info",
            "POST /api/express/clips",
            "GET /api/express/clips",
            "GET /api/express/clips/{clip_id}",
        ],
    }


def _is_video(filename: str, media_type: str) -> bool:
    if (media_type or "").lower().startswith("video/"):
        return True
    if (media_type or "").lower().startswith("image/"):
        return False
    return Path(filename or "").suffix.lower() in VIDEO_SUFFIXES


def _validate_media(data: bytes, filename: str, media_type: str) -> bool:
    if not data:
        raise ValueError("Upload a video or image to animate")
    if _is_video(filename, media_type):
        suffix = Path(filename or "").suffix.lower()
        if suffix not in VIDEO_SUFFIXES:
            raise ValueError("Video must be MP4, WebM or MOV (or upload a PNG/JPEG/WebP image)")
        return True
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.verify()
    except Exception as exc:
        raise ValueError("Media is not a readable image or video") from exc
    return False


def _root(settings: Settings) -> Path:
    return settings.home / "express"


def _clips_dir(settings: Settings) -> Path:
    return _root(settings) / "clips"


def _records_path(settings: Settings) -> Path:
    return _root(settings) / "clips.json"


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
    if not re.fullmatch(r"exp-[a-z0-9]+", str(clip_id or "")):
        raise KeyError("Expression clip not found")
    path = _clips_dir(settings) / f"{clip_id}.mp4"
    if not path.is_file():
        raise KeyError("Expression clip not found")
    return path


def _call_worker_express(
    settings: Settings,
    media_bytes: bytes,
    filename: str,
    media_type: str,
    prompt: str,
    audio_bytes: bytes,
    audio_filename: str,
    audio_media_type: str,
) -> bytes:
    base_url = worker_base_url(settings)
    if not base_url:
        raise ExpressUnavailable(CLIP_MESSAGE)
    import httpx

    files: dict[str, tuple[str, bytes, str]] = {
        "media": (filename or "clip.mp4", media_bytes, media_type or "application/octet-stream"),
    }
    if audio_bytes:
        files["audio"] = (audio_filename or "audio.wav", audio_bytes, audio_media_type or "audio/wav")
    try:
        with httpx.Client(timeout=max(120.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/express",
                files=files,
                data={"prompt": prompt},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        raise ExpressUnavailable(f"Local expression worker is unreachable ({exc.__class__.__name__}); no fake expression clip was produced.") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise ExpressUnavailable(detail or f"Local expression worker returned HTTP {response.status_code}; no fake expression clip was produced.")
    if len(response.content) < 100:
        raise ExpressUnavailable("Local expression worker returned no video; no fake expression clip was produced.")
    return response.content


def create_clip(
    settings: Settings,
    *,
    media_bytes: bytes,
    filename: str = "clip.mp4",
    media_type: str = "",
    prompt: str = "",
    audio_bytes: bytes = b"",
    audio_filename: str = "",
    audio_media_type: str = "",
) -> dict[str, Any]:
    is_video = _validate_media(media_bytes, filename, media_type)
    if is_video:
        if len(media_bytes) > settings.max_audio_upload_bytes:
            raise ValueError("Video is too large")
    elif len(media_bytes) > settings.max_upload_bytes:
        raise ValueError("Image is too large")
    cleaned_prompt = " ".join(str(prompt or "").split())[:300]
    worker = worker_status(settings)
    if not worker["worker_express_available"]:
        raise ExpressUnavailable(CLIP_MESSAGE)
    output = _call_worker_express(
        settings,
        media_bytes,
        filename,
        media_type,
        cleaned_prompt,
        audio_bytes,
        audio_filename,
        audio_media_type,
    )
    clip_id = f"exp-{uuid.uuid4().hex[:10]}"
    directory = _clips_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{clip_id}.mp4"
    temp = directory / f".{clip_id}.tmp"
    try:
        temp.write_bytes(output)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    record: dict[str, Any] = {
        "id": clip_id,
        "filename": Path(filename or "clip.mp4").name[:200],
        "source_kind": "video" if is_video else "image",
        "prompt": cleaned_prompt,
        "audio_muxed": bool(audio_bytes and not is_video),
        "bytes": len(output),
        "format": "mp4",
        "video_url": f"/api/express/clips/{clip_id}",
        "download_url": f"/api/express/clips/{clip_id}?download=1",
        "label": LABEL,
        "note": (
            "Local heuristic expression animation: MediaPipe face landmarks drive a mouth/jaw, smile/frown and blink warp "
            "with OpenCV + ffmpeg; not a neural EMO model; no cloud call was made."
        ),
        "local_only": True,
        "created_at": _now_iso(),
    }
    _write_records(settings, [record, *_read_records(settings)])
    return record
