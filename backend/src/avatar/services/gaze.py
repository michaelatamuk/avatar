"""Gaze: worker-gated eye-contact / gaze redirection for presenter clips.

Gaze redirection needs a local DeepVOG-style gaze worker. When the local worker does not
advertise the "gaze" capability this service refuses honestly (422) and never creates a fake
gaze-corrected clip or record.
"""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any

from PIL import Image

from avatar.config import Settings
from avatar.services.local_worker import worker_capability

LABEL = "Worker-gated gaze redirection"
NOTE = "Eye-contact/gaze redirection needs local gaze/DeepVOG-style worker; no fake output is produced when it is unavailable."
CLIP_MESSAGE = "Eye-contact/gaze redirection needs local gaze/DeepVOG-style worker; no fake gaze-corrected clip was produced."
VIDEO_SUFFIXES = {".mp4", ".webm", ".mov"}


class GazeUnavailable(RuntimeError):
    """Raised when local gaze redirection cannot run on this machine."""


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "gaze")
    status["worker_gaze_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    available = bool(worker["worker_gaze_available"])
    return {
        "label": LABEL,
        "local_only": True,
        "worker_required": True,
        "available": available,
        "needs_local_gaze_worker": not available,
        "worker": worker,
        "optional_engine": "DeepVOG-style gaze correction on the local worker (optional, not enabled)",
        "media_types": ["video", "image"],
        "note": ("Local gaze worker advertises the gaze capability; gaze redirection runs locally." if available else NOTE),
        "endpoints": [
            "GET /api/gaze/info",
            "POST /api/gaze/clips",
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
        raise ValueError("Upload a video or image for gaze redirection")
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


def create_clip(
    settings: Settings,
    *,
    media_bytes: bytes,
    filename: str = "clip.mp4",
    media_type: str = "",
) -> dict[str, Any]:
    is_video = _validate_media(media_bytes, filename, media_type)
    if is_video:
        if len(media_bytes) > settings.max_audio_upload_bytes:
            raise ValueError("Video is too large")
    elif len(media_bytes) > settings.max_upload_bytes:
        raise ValueError("Image is too large")
    worker = worker_status(settings)
    if not worker["worker_gaze_available"]:
        raise GazeUnavailable(CLIP_MESSAGE)
    raise GazeUnavailable(
        "Local gaze worker advertises the capability but no gaze inference adapter is configured in the local worker; no fake gaze-corrected clip was produced."
    )
