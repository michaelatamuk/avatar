"""Erase: worker-gated object removal / inpainting (honest 422, no fake output).

Image and video object removal need a local inpaint/removal worker (LaMa/ProPainter). When the
local worker does not advertise the "erase" capability this service refuses honestly and never
creates a fake erased result or record.
"""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any

from PIL import Image

from avatar.config import Settings
from avatar.services.local_worker import worker_capability

LABEL = "Worker-gated object removal"
NOTE = "Object removal needs local inpaint/removal worker (LaMa/ProPainter) on this machine; no fake erase is produced when it is unavailable."
IMAGE_MESSAGE = "Object removal needs local inpaint/removal worker (LaMa/ProPainter); no fake erased image was produced."
VIDEO_MESSAGE = "Video object removal needs local inpaint/removal worker (LaMa/ProPainter); no fake erased video was produced."
VIDEO_SUFFIXES = {".mp4", ".webm", ".mov"}


class EraseUnavailable(RuntimeError):
    """Raised when local object removal cannot run on this machine."""


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "erase")
    status["worker_erase_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    available = bool(worker["worker_erase_available"])
    return {
        "label": LABEL,
        "local_only": True,
        "worker_required": True,
        "available": available,
        "needs_local_erase_worker": not available,
        "worker": worker,
        "note": ("Local erase worker advertises erase capability; removal runs locally." if available else NOTE),
        "endpoints": [
            "GET /api/erase/info",
            "POST /api/erase/images",
            "POST /api/erase/videos",
        ],
    }


def _validate_image(data: bytes, label: str) -> None:
    if not data:
        raise ValueError(f"{label} is empty")
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.verify()
    except Exception as exc:
        raise ValueError(f"{label} is not a readable image") from exc


def create_image(
    settings: Settings,
    *,
    image_bytes: bytes,
    filename: str = "image.png",
    media_type: str = "",
    mask_bytes: bytes = b"",
    mask_filename: str = "",
    prompt: str = "",
) -> dict[str, Any]:
    del filename, media_type, mask_filename, prompt
    _validate_image(image_bytes, "Image")
    if mask_bytes:
        _validate_image(mask_bytes, "Mask")
    if len(image_bytes) > settings.max_upload_bytes or len(mask_bytes) > settings.max_upload_bytes:
        raise ValueError("Image is too large")
    worker = worker_status(settings)
    if not worker["worker_erase_available"]:
        raise EraseUnavailable(IMAGE_MESSAGE)
    raise EraseUnavailable(
        "Local erase worker advertises the capability but no inpaint inference adapter is configured in the local worker; no fake erased image was produced."
    )


def create_video(
    settings: Settings,
    *,
    video_bytes: bytes,
    filename: str = "clip.mp4",
    media_type: str = "",
    prompt: str = "",
) -> dict[str, Any]:
    del media_type, prompt
    if not video_bytes:
        raise ValueError("Upload a video to erase")
    if len(video_bytes) > settings.max_audio_upload_bytes:
        raise ValueError("Video is too large")
    suffix = Path(filename or "").suffix.lower()
    if suffix not in VIDEO_SUFFIXES:
        raise ValueError("Video must be MP4, WebM or MOV")
    worker = worker_status(settings)
    if not worker["worker_erase_available"]:
        raise EraseUnavailable(VIDEO_MESSAGE)
    raise EraseUnavailable(
        "Local erase worker advertises the capability but no video inpainting inference adapter "
        "is configured in the local worker; no fake erased video was produced."
    )
