"""Erase: local worker-backed object removal for images (LaMa inpainting) + video gate.

Image removal sends the picture and a mask to the loopback worker (/v1/erase, SimpleLama).
The erased PNG is stored under ``<AVATAR_HOME>/erase/images/``. Video removal still needs a
local video inpainting worker (ProPainter); when unavailable the service refuses honestly and
never creates a fake result. No cloud service is called.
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

LABEL = "Worker-gated object removal"
NOTE = "Object removal needs local inpaint/removal worker (LaMa/ProPainter) on this machine; no fake erase is produced when it is unavailable."
IMAGE_MESSAGE = "Object removal needs local inpaint/removal worker (LaMa/ProPainter); no fake erased image was produced."
VIDEO_MESSAGE = "Video object removal needs local inpaint/removal worker (LaMa/ProPainter); no fake erased video was produced."
IMAGE_LABEL = "Local LaMa inpainting"
IMAGE_NOTE = "The marked white mask area was removed locally with SimpleLama (LaMa) on the local worker; no cloud call was made."
MASK_REQUIRED = "A mask image is required: upload a PNG where white marks the area to remove"
VIDEO_SUFFIXES = {".mp4", ".webm", ".mov"}
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


class EraseUnavailable(RuntimeError):
    """Raised when local object removal cannot run on this machine."""


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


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
        "image_available": available,
        "video_available": False,
        "mask_required": True,
        "worker": worker,
        "note": (
            "Local erase worker advertises erase capability; image removal runs locally via SimpleLama/LaMa "
            "when a white mask image is supplied. Video removal still needs a local video inpainting worker."
            if available
            else NOTE
        ),
        "endpoints": [
            "GET /api/erase/info",
            "POST /api/erase/images",
            "GET /api/erase/images",
            "GET /api/erase/images/{image_id}",
            "GET /api/erase/images/{image_id}/download",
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


def _root(settings: Settings) -> Path:
    return settings.home / "erase"


def _images_dir(settings: Settings) -> Path:
    return _root(settings) / "images"


def _records_path(settings: Settings) -> Path:
    return _root(settings) / "images.json"


def _read_records(settings: Settings) -> list[dict[str, Any]]:
    path = _records_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("images") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_records(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _records_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"images": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_images(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_read_records(settings), key=lambda item: str(item.get("created_at", "")), reverse=True)


def image_path(settings: Settings, image_id: str) -> Path:
    if not re.fullmatch(r"ers-[a-z0-9]+", str(image_id or "")):
        raise KeyError("Erased image not found")
    path = _images_dir(settings) / f"{image_id}.png"
    if not path.is_file():
        raise KeyError("Erased image not found")
    return path


def _call_worker_erase(settings: Settings, image_bytes: bytes, mask_bytes: bytes, filename: str, mask_filename: str) -> bytes:
    base_url = worker_base_url(settings)
    if not base_url:
        raise EraseUnavailable(IMAGE_MESSAGE)
    import httpx

    try:
        with httpx.Client(timeout=max(60.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/erase",
                files={
                    "image": (filename or "image.png", image_bytes, "image/png"),
                    "mask": (mask_filename or "mask.png", mask_bytes, "image/png"),
                },
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        raise EraseUnavailable(f"Local erase worker is unreachable ({exc.__class__.__name__}); no fake erased image was produced.") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise EraseUnavailable(detail or f"Local erase worker returned HTTP {response.status_code}; no fake erased image was produced.")
    if len(response.content) < 8 or response.content[:8] != PNG_MAGIC:
        raise EraseUnavailable("Local erase worker returned no valid PNG image; no fake erased image was produced.")
    return response.content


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
    del media_type, prompt
    _validate_image(image_bytes, "Image")
    if mask_bytes:
        _validate_image(mask_bytes, "Mask")
    if len(image_bytes) > settings.max_upload_bytes or len(mask_bytes) > settings.max_upload_bytes:
        raise ValueError("Image is too large")
    worker = worker_status(settings)
    if not worker["worker_erase_available"]:
        raise EraseUnavailable(IMAGE_MESSAGE)
    if not mask_bytes:
        raise ValueError(MASK_REQUIRED)
    png = _call_worker_erase(settings, image_bytes, mask_bytes, filename, mask_filename)
    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            width, height = source.size
    except Exception:
        width, height = 0, 0
    image_id = f"ers-{uuid.uuid4().hex[:10]}"
    directory = _images_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{image_id}.png"
    temp = directory / f".{image_id}.tmp"
    try:
        temp.write_bytes(png)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    record: dict[str, Any] = {
        "id": image_id,
        "filename": Path(filename or "image.png").name[:200],
        "width": width,
        "height": height,
        "bytes": len(png),
        "format": "png",
        "image_url": f"/api/erase/images/{image_id}",
        "download_url": f"/api/erase/images/{image_id}/download",
        "label": IMAGE_LABEL,
        "note": IMAGE_NOTE,
        "local_only": True,
        "created_at": _now_iso(),
    }
    _write_records(settings, [record, *_read_records(settings)])
    return record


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
