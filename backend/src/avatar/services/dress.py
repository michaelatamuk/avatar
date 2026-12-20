"""Dress: worker-gated virtual try-on (honest 422, no fake try-on, no records created)."""

from __future__ import annotations

import io
from typing import Any

from PIL import Image

from avatar.config import Settings
from avatar.services.local_worker import worker_capability


class TryOnUnavailable(RuntimeError):
    """Raised when the local try-on worker is not available or cannot produce a result."""


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "dress")
    status["worker_dress_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    return {
        "label": "Worker-gated virtual try-on",
        "local_only": True,
        "available": bool(worker["worker_dress_available"]),
        "needs_local_tryon_worker": not bool(worker["worker_dress_available"]),
        "worker": worker,
        "note": (
            "Dress try-on needs local try-on worker (e.g. IDM-VTON/CatVTON) on this machine. "
            "No fake try-on is produced and no records are created when it is unavailable."
        ),
    }


def _validate_image(data: bytes, label: str) -> None:
    if not data:
        raise ValueError(f"{label} image is empty")
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.verify()
    except Exception as exc:
        raise ValueError(f"{label} is not a readable image") from exc


def create_tryon(
    settings: Settings,
    *,
    person_bytes: bytes,
    garment_bytes: bytes,
    person_filename: str = "person.png",
    garment_filename: str = "garment.png",
) -> dict[str, Any]:
    _validate_image(person_bytes, "Person")
    _validate_image(garment_bytes, "Garment")
    if len(person_bytes) > settings.max_upload_bytes or len(garment_bytes) > settings.max_upload_bytes:
        raise ValueError("Image is too large")
    worker = worker_status(settings)
    if not worker["worker_dress_available"]:
        raise TryOnUnavailable(
            "Virtual try-on needs local try-on worker; no fake try-on was produced and no "
            "record was created"
        )
    raise TryOnUnavailable(
        "Local try-on worker advertises the capability but no inference adapter is configured "
        "in Avatar; no fake try-on was produced and no record was created"
    )
