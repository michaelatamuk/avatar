"""Express: worker-gated audio-driven full-face expression and micro-expressions.

Audio-driven full-face emotion, micro-expressions and expression beyond lips need a local
expression/EMO-style worker. When the local worker does not advertise the "express" capability
this service refuses honestly (422) and never creates a fake expression clip or record.
"""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any

from PIL import Image

from avatar.config import Settings
from avatar.services.local_worker import worker_capability

LABEL = "Worker-gated expression animation"
NOTE = "Expression and micro-expression animation needs local expression/EMO-style worker; no fake output is produced when it is unavailable."
CLIP_MESSAGE = "Expression and micro-expression animation needs local expression/EMO-style worker; no fake expression clip was produced."
VIDEO_SUFFIXES = {".mp4", ".webm", ".mov"}


class ExpressUnavailable(RuntimeError):
    """Raised when local expression animation cannot run on this machine."""


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "express")
    status["worker_express_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    available = bool(worker["worker_express_available"])
    return {
        "label": LABEL,
        "local_only": True,
        "worker_required": True,
        "available": available,
        "needs_local_express_worker": not available,
        "worker": worker,
        "optional_engine": "EMO / JoyVASA / Hallo or local expression model (optional, not enabled)",
        "media_types": ["video", "image"],
        "note": ("Local express worker advertises the express capability; expression animation runs locally." if available else NOTE),
        "endpoints": [
            "GET /api/express/info",
            "POST /api/express/clips",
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


def create_clip(
    settings: Settings,
    *,
    media_bytes: bytes,
    filename: str = "clip.mp4",
    media_type: str = "",
    prompt: str = "",
) -> dict[str, Any]:
    del prompt
    is_video = _validate_media(media_bytes, filename, media_type)
    if is_video:
        if len(media_bytes) > settings.max_audio_upload_bytes:
            raise ValueError("Video is too large")
    elif len(media_bytes) > settings.max_upload_bytes:
        raise ValueError("Image is too large")
    worker = worker_status(settings)
    if not worker["worker_express_available"]:
        raise ExpressUnavailable(CLIP_MESSAGE)
    raise ExpressUnavailable(
        "Local express worker advertises the capability but no expression inference adapter is configured in the local worker; "
        "no fake expression clip was produced."
    )
