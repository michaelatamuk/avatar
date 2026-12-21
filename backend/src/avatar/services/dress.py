"""Dress: local worker-backed try-on heuristic (rembg cutout overlay + MediaPipe pose).

The worker cuts the garment out and places it over the person photo using pose landmarks.
This is a geometric overlay try-on, not a neural try-on model (IDM-VTON/CatVTON); when the
local worker is unavailable the service refuses honestly and never fakes a result.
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

LABEL = "Local cutout overlay try-on (geometric heuristic)"
NOTE = (
    "Dress try-on needs local try-on worker (cutout overlay + pose heuristic on the loopback worker). "
    "This is a geometric garment overlay, not a neural try-on model; no cloud call is made."
)
UNAVAILABLE_NOTE = (
    "Dress try-on needs local try-on worker (e.g. IDM-VTON/CatVTON or the local cutout/pose heuristic worker) on this machine. "
    "No fake try-on is produced and no records are created when it is unavailable."
)
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


class TryOnUnavailable(RuntimeError):
    """Raised when the local try-on worker is not available or cannot produce a result."""


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "dress")
    status["worker_dress_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    available = bool(worker["worker_dress_available"])
    return {
        "label": LABEL if available else "Worker-gated virtual try-on",
        "local_only": True,
        "available": available,
        "needs_local_tryon_worker": not available,
        "worker": worker,
        "note": NOTE if available else UNAVAILABLE_NOTE,
        "endpoints": [
            "GET /api/dress/info",
            "POST /api/dress/tryons",
            "GET /api/dress/tryons",
            "GET /api/dress/tryons/{tryon_id}",
        ],
    }


def _validate_image(data: bytes, label: str) -> None:
    if not data:
        raise ValueError(f"{label} image is empty")
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.verify()
    except Exception as exc:
        raise ValueError(f"{label} is not a readable image") from exc


def _root(settings: Settings) -> Path:
    return settings.home / "dress"


def _tryons_dir(settings: Settings) -> Path:
    return _root(settings) / "tryons"


def _records_path(settings: Settings) -> Path:
    return _root(settings) / "tryons.json"


def _read_records(settings: Settings) -> list[dict[str, Any]]:
    path = _records_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("tryons") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_records(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _records_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps({"tryons": items[:100]}, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_tryons(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_read_records(settings), key=lambda item: str(item.get("created_at", "")), reverse=True)


def tryon_path(settings: Settings, tryon_id: str) -> Path:
    if not re.fullmatch(r"drt-[a-z0-9]+", str(tryon_id or "")):
        raise KeyError("Try-on result not found")
    path = _tryons_dir(settings) / f"{tryon_id}.png"
    if not path.is_file():
        raise KeyError("Try-on result not found")
    return path


def _call_worker_dress(
    settings: Settings,
    person_bytes: bytes,
    garment_bytes: bytes,
    person_filename: str,
    garment_filename: str,
) -> bytes:
    base_url = worker_base_url(settings)
    if not base_url:
        raise TryOnUnavailable("Virtual try-on needs local try-on worker; no fake try-on was produced and no record was created")
    import httpx

    try:
        with httpx.Client(timeout=max(120.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/dress",
                files={
                    "person": (person_filename or "person.png", person_bytes, "image/png"),
                    "garment": (garment_filename or "garment.png", garment_bytes, "image/png"),
                },
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        raise TryOnUnavailable(f"Local try-on worker is unreachable ({exc.__class__.__name__}); no fake try-on was produced and no record was created") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise TryOnUnavailable(detail or f"Local try-on worker returned HTTP {response.status_code}; no fake try-on was produced and no record was created")
    if len(response.content) < 8 or response.content[:8] != PNG_MAGIC:
        raise TryOnUnavailable("Local try-on worker returned no valid PNG image; no fake try-on was produced and no record was created")
    return response.content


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
        raise TryOnUnavailable("Virtual try-on needs local try-on worker; no fake try-on was produced and no record was created")
    png = _call_worker_dress(settings, person_bytes, garment_bytes, person_filename, garment_filename)
    try:
        with Image.open(io.BytesIO(person_bytes)) as source:
            width, height = source.size
    except Exception:
        width, height = 0, 0
    tryon_id = f"drt-{uuid.uuid4().hex[:10]}"
    directory = _tryons_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{tryon_id}.png"
    temp = directory / f".{tryon_id}.tmp"
    try:
        temp.write_bytes(png)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    record: dict[str, Any] = {
        "id": tryon_id,
        "filename": Path(person_filename or "person.png").name[:200],
        "garment_filename": Path(garment_filename or "garment.png").name[:200],
        "width": width,
        "height": height,
        "bytes": len(png),
        "format": "png",
        "image_url": f"/api/dress/tryons/{tryon_id}",
        "download_url": f"/api/dress/tryons/{tryon_id}?download=1",
        "label": LABEL,
        "note": NOTE,
        "local_only": True,
        "created_at": _now_iso(),
    }
    _write_records(settings, [record, *_read_records(settings)])
    return record
