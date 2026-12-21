"""Gaze: local worker-backed geometric gaze adjustment heuristic (MediaPipe iris + OpenCV).

Warps the eye/iris region toward the camera (or a chosen direction) using local iris landmarks.
This is a geometric heuristic, not DeepVOG neural gaze redirection; when the worker is
unavailable the service refuses honestly and never fakes a result.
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

LABEL = "Local gaze adjustment (geometric iris warp heuristic)"
NOTE = "Gaze adjustment uses a local MediaPipe iris landmark + OpenCV warp heuristic; no fake output is produced."
CLIP_MESSAGE = "Eye-contact/gaze redirection needs local gaze/DeepVOG-style worker; no fake gaze-corrected clip was produced."
UNAVAILABLE_NOTE = "Eye-contact/gaze redirection needs local gaze/DeepVOG-style worker; no fake output is produced when it is unavailable."
VIDEO_SUFFIXES = {".mp4": "mp4", ".webm": "webm", ".mov": "mov"}
DIRECTIONS = ("center", "camera", "left", "right", "up", "down")


class GazeUnavailable(RuntimeError):
    """Raised when local gaze adjustment cannot run on this machine."""


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "gaze")
    status["worker_gaze_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    available = bool(worker["worker_gaze_available"])
    return {
        "label": LABEL if available else "Worker-gated gaze redirection",
        "local_only": True,
        "worker_required": True,
        "available": available,
        "needs_local_gaze_worker": not available,
        "worker": worker,
        "optional_engine": (
            "Local geometric gaze warp (MediaPipe iris + OpenCV) on the loopback worker"
            if available
            else "DeepVOG-style gaze correction on the local worker (optional, not enabled)"
        ),
        "media_types": ["video", "image"],
        "directions": list(DIRECTIONS),
        "note": (NOTE if available else UNAVAILABLE_NOTE),
        "endpoints": [
            "GET /api/gaze/info",
            "POST /api/gaze/clips",
            "GET /api/gaze/clips",
            "GET /api/gaze/clips/{clip_id}",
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
        raise ValueError("Upload a video or image for gaze adjustment")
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
    return settings.home / "gaze"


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


def clip_path(settings: Settings, clip_id: str) -> tuple[Path, str]:
    if not re.fullmatch(r"gzc-[a-z0-9]+", str(clip_id or "")):
        raise KeyError("Gaze clip not found")
    directory = _clips_dir(settings)
    for suffix, media_type in ((".png", "image/png"), (".mp4", "video/mp4")):
        path = directory / f"{clip_id}{suffix}"
        if path.is_file():
            return path, media_type
    raise KeyError("Gaze clip not found")


def _call_worker_gaze(
    settings: Settings,
    media_bytes: bytes,
    filename: str,
    media_type: str,
    direction: str,
) -> tuple[bytes, str]:
    base_url = worker_base_url(settings)
    if not base_url:
        raise GazeUnavailable(CLIP_MESSAGE)
    import httpx

    try:
        with httpx.Client(timeout=max(120.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/gaze",
                files={"media": (filename or "media.png", media_bytes, media_type or "application/octet-stream")},
                data={"direction": direction},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        raise GazeUnavailable(f"Local gaze worker is unreachable ({exc.__class__.__name__}); no fake gaze-corrected clip was produced.") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise GazeUnavailable(detail or f"Local gaze worker returned HTTP {response.status_code}; no fake gaze-corrected clip was produced.")
    content_type = (response.headers.get("content-type") or "").split(";")[0].strip().lower()
    if content_type not in {"image/png", "video/mp4"} or len(response.content) < 16:
        raise GazeUnavailable("Local gaze worker returned no valid media; no fake gaze-corrected clip was produced.")
    return response.content, content_type


def create_clip(
    settings: Settings,
    *,
    media_bytes: bytes,
    filename: str = "clip.mp4",
    media_type: str = "",
    direction: str = "center",
) -> dict[str, Any]:
    is_video = _validate_media(media_bytes, filename, media_type)
    if is_video:
        if len(media_bytes) > settings.max_audio_upload_bytes:
            raise ValueError("Video is too large")
    elif len(media_bytes) > settings.max_upload_bytes:
        raise ValueError("Image is too large")
    cleaned_direction = " ".join(str(direction or "center").split()).lower() or "center"
    if cleaned_direction not in DIRECTIONS:
        raise ValueError(f"direction must be one of {', '.join(DIRECTIONS)}")
    worker = worker_status(settings)
    if not worker["worker_gaze_available"]:
        raise GazeUnavailable(CLIP_MESSAGE)
    output, content_type = _call_worker_gaze(settings, media_bytes, filename, media_type, cleaned_direction)
    clip_id = f"gzc-{uuid.uuid4().hex[:10]}"
    directory = _clips_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    video = content_type == "video/mp4"
    suffix = ".mp4" if video else ".png"
    target = directory / f"{clip_id}{suffix}"
    temp = directory / f".{clip_id}.tmp"
    try:
        temp.write_bytes(output)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    record: dict[str, Any] = {
        "id": clip_id,
        "filename": Path(filename or "clip.mp4").name[:200],
        "kind": "video" if video else "image",
        "direction": cleaned_direction,
        "bytes": len(output),
        "format": "mp4" if video else "png",
        "media_url": f"/api/gaze/clips/{clip_id}",
        "download_url": f"/api/gaze/clips/{clip_id}?download=1",
        "label": LABEL,
        "note": (
            "Local heuristic gaze adjustment: MediaPipe iris landmarks guide an OpenCV local eye-region warp toward the "
            "requested direction; geometric heuristic, not DeepVOG neural gaze redirection; no cloud call was made."
        ),
        "local_only": True,
        "created_at": _now_iso(),
    }
    if video:
        record["video_url"] = record["media_url"]
    else:
        record["image_url"] = record["media_url"]
    _write_records(settings, [record, *_read_records(settings)])
    return record
