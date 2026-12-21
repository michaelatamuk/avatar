"""Relight: real local Pillow brightness / colour-grade presets.

Applies a deterministic Pillow colour grade to an uploaded image and stores a PNG under
``<AVATAR_HOME>/relight/images/``. This is a basic local grade, not a neural relighting model:
real scene relighting needs an optional local IC-Light/SwitchLight worker. No cloud call is made.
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

from PIL import Image, ImageEnhance, ImageOps

from avatar.config import Settings

LABEL = "Local relight (basic grade)"
NOTE = "Pillow colour grade; real relighting needs local IC-Light/SwitchLight worker"
PRESET_ORDER = ("warm", "cool", "golden", "soft-studio", "noir")
PRESETS: dict[str, dict[str, Any]] = {
    "warm": {
        "id": "warm",
        "title": "Warm",
        "description": "Gentle amber warmth with a soft lift.",
        "brightness": 1.03,
        "contrast": 1.04,
        "color": 1.12,
        "tint": (1.07, 1.0, 0.91),
        "grayscale": False,
    },
    "cool": {
        "id": "cool",
        "title": "Cool",
        "description": "Clean blue-hour coolness with a light contrast lift.",
        "brightness": 1.0,
        "contrast": 1.05,
        "color": 0.98,
        "tint": (0.92, 1.0, 1.09),
        "grayscale": False,
    },
    "golden": {
        "id": "golden",
        "title": "Golden hour",
        "description": "Richer golden sunlight with warmer highlights.",
        "brightness": 1.07,
        "contrast": 1.06,
        "color": 1.18,
        "tint": (1.13, 1.03, 0.82),
        "grayscale": False,
    },
    "soft-studio": {
        "id": "soft-studio",
        "title": "Soft studio",
        "description": "Bright, even studio light with lower contrast.",
        "brightness": 1.06,
        "contrast": 0.94,
        "color": 1.02,
        "tint": (1.01, 1.01, 1.02),
        "grayscale": False,
    },
    "noir": {
        "id": "noir",
        "title": "Noir",
        "description": "Black-and-white with stronger contrast.",
        "brightness": 0.98,
        "contrast": 1.25,
        "color": 1.0,
        "tint": (0.97, 0.97, 0.97),
        "grayscale": True,
    },
}
MAX_PIXELS = 6000


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def list_presets() -> list[dict[str, str]]:
    return [{key: PRESETS[preset_id][key] for key in ("id", "title", "description")} for preset_id in PRESET_ORDER]


def info(settings: Settings) -> dict[str, Any]:
    del settings
    return {
        "presets": list_presets(),
        "label": LABEL,
        "local_only": True,
        "worker_required": False,
        "available": True,
        "optional_engine": "IC-Light/SwitchLight (optional, not enabled)",
        "note": NOTE,
    }


def _root(settings: Settings) -> Path:
    return settings.home / "relight"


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


def _clamp_channel(value: float) -> int:
    return max(0, min(255, int(round(value))))


def _grade(image: Image.Image, spec: dict[str, Any]) -> Image.Image:
    rgb = image.convert("RGB")
    if spec.get("grayscale"):
        gray = ImageOps.grayscale(rgb)
        rgb = Image.merge("RGB", (gray, gray, gray))
    red, green, blue = rgb.split()
    tr, tg, tb = spec["tint"]
    red = red.point(lambda value: _clamp_channel(value * tr))
    green = green.point(lambda value: _clamp_channel(value * tg))
    blue = blue.point(lambda value: _clamp_channel(value * tb))
    graded = Image.merge("RGB", (red, green, blue))
    graded = ImageEnhance.Brightness(graded).enhance(float(spec["brightness"]))
    graded = ImageEnhance.Contrast(graded).enhance(float(spec["contrast"]))
    if spec.get("grayscale"):
        # Keep the noir preset monochrome even after enhancement.
        gray = ImageOps.grayscale(graded)
        graded = Image.merge("RGB", (gray, gray, gray))
    else:
        graded = ImageEnhance.Color(graded).enhance(float(spec["color"]))
    return graded


def create_image(
    settings: Settings,
    *,
    image_bytes: bytes,
    filename: str = "image.png",
    media_type: str = "",
    preset: str = "warm",
) -> dict[str, Any]:
    del media_type
    if not image_bytes:
        raise ValueError("Upload an image to relight")
    if len(image_bytes) > settings.max_upload_bytes:
        raise ValueError("Image is too large")
    preset_id = str(preset or "").strip().lower()
    if preset_id not in PRESETS:
        raise ValueError(f"preset must be one of {', '.join(PRESET_ORDER)}")
    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            source.load()
            original = source.convert("RGB")
    except Exception as exc:
        raise ValueError("Image is not a readable image") from exc
    if max(original.size) > MAX_PIXELS:
        raise ValueError(f"Image is larger than {MAX_PIXELS} px")
    spec = PRESETS[preset_id]
    graded = _grade(original, spec)
    buffer = io.BytesIO()
    graded.save(buffer, format="PNG")
    png = buffer.getvalue()
    image_id = f"rlt-{uuid.uuid4().hex[:10]}"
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
        "preset": preset_id,
        "preset_title": spec["title"],
        "filename": Path(filename or "image.png").name[:200],
        "source_width": original.size[0],
        "source_height": original.size[1],
        "width": graded.size[0],
        "height": graded.size[1],
        "bytes": len(png),
        "format": "png",
        "image_url": f"/api/relight/images/{image_id}",
        "download_url": f"/api/relight/images/{image_id}/download",
        "label": LABEL,
        "note": NOTE,
        "local_only": True,
        "created_at": _now_iso(),
    }
    records = _read_records(settings)
    _write_records(settings, [record, *records])
    return record


def image_path(settings: Settings, image_id: str) -> Path:
    if not re.fullmatch(r"rlt-[a-z0-9]+", str(image_id or "")):
        raise KeyError("Relit image not found")
    path = _images_dir(settings) / f"{image_id}.png"
    if not path.is_file():
        raise KeyError("Relit image not found")
    return path
