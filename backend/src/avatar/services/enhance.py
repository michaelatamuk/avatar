"""Enhance: local photo upscaling and restoration.

Uses the optional local worker enhance model when available; otherwise uses a deterministic
Pillow Lanczos + sharpening fallback so basic upscaling works offline. A non-loopback worker URL
is ignored: photos never leave this machine.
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

import httpx
from PIL import Image, ImageEnhance, ImageFilter

from avatar.config import Settings
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

MODES: list[dict[str, Any]] = [
    {
        "id": "upscale2",
        "title": "Upscale ×2",
        "description": "Double the resolution with crisp edges.",
        "factor": 2,
    },
    {
        "id": "upscale4",
        "title": "Upscale ×4",
        "description": "Quadruple the resolution for print or large screens.",
        "factor": 4,
    },
    {
        "id": "restore",
        "title": "Sharpen & restore",
        "description": "Soften noise, improve contrast and sharpen details.",
        "factor": 1,
    },
    {
        "id": "colorize",
        "title": "Colorize",
        "description": "Add natural color to a black-and-white photo with the local enhance worker.",
        "factor": 1,
        "worker_only": True,
    },
]
MODE_BY_ID = {item["id"]: item for item in MODES}
MAX_OUTPUT_SIDE = 4096


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id() -> str:
    return f"enh-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _root(settings: Settings) -> Path:
    return settings.home / "enhance"


def _images_dir(settings: Settings) -> Path:
    return _root(settings) / "images"


def _gallery_path(settings: Settings) -> Path:
    return _root(settings) / "gallery.json"


def _read_gallery(settings: Settings) -> list[dict[str, Any]]:
    path = _gallery_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("images") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_gallery(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _gallery_path(settings)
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


def list_modes() -> list[dict[str, str]]:
    return [
        {"id": item["id"], "title": item["title"], "description": item["description"]}
        for item in MODES
    ]


def list_images(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_gallery(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )


def image_path(settings: Settings, image_id: str, original: bool = False) -> Path:
    if not re.fullmatch(r"enh-[a-z0-9-]+", image_id):
        raise KeyError("Image not found")
    suffix = "-original.png" if original else ".png"
    path = _images_dir(settings) / f"{image_id}{suffix}"
    if not path.is_file():
        raise KeyError("Image not found")
    return path


def delete_image(settings: Settings, image_id: str) -> bool:
    items = _read_gallery(settings)
    remaining = [item for item in items if item.get("id") != image_id]
    if len(remaining) == len(items):
        return False
    _write_gallery(settings, remaining)
    if re.fullmatch(r"enh-[a-z0-9-]+", image_id):
        for suffix in (".png", "-original.png"):
            (_images_dir(settings) / f"{image_id}{suffix}").unlink(missing_ok=True)
    return True


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "enhance")
    status["worker_enhance_available"] = status.pop("worker_available")
    return status


def _call_worker_enhance(settings: Settings, image_bytes: bytes, mode: str) -> bytes | None:
    base_url = worker_base_url(settings)
    if not base_url:
        return None
    try:
        with httpx.Client(timeout=float(settings.worker_timeout_seconds)) as client:
            response = client.post(
                f"{base_url}/v1/enhance",
                data={"mode": mode},
                files={"image": ("photo.png", image_bytes, "image/png")},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError:
        return None
    if response.status_code != 200 or not response.content:
        return None
    try:
        with Image.open(io.BytesIO(response.content)) as check:
            check.verify()
    except Exception:
        return None
    return response.content


def _pil_enhance(image: Image.Image, mode: str) -> Image.Image:
    spec = MODE_BY_ID[mode]
    rgb = image.convert("RGB")
    width, height = rgb.size
    natural_max = max(width, height)
    factor = float(spec["factor"])
    if factor > 1:
        max_factor = MAX_OUTPUT_SIDE / max(1, natural_max)
        factor = min(factor, max_factor)
        if factor <= 1.01:
            raise ValueError("Image is already at the maximum local size")
        target = (max(1, int(round(width * factor))), max(1, int(round(height * factor))))
        result = rgb.resize(target, Image.Resampling.LANCZOS)
        result = result.filter(ImageFilter.UnsharpMask(radius=1.2, percent=90, threshold=2))
        return result
    # Restore: light denoise, contrast and sharpening.
    result = rgb.filter(ImageFilter.MedianFilter(size=3))
    result = ImageEnhance.Contrast(result).enhance(1.06)
    result = ImageEnhance.Color(result).enhance(1.05)
    result = result.filter(ImageFilter.UnsharpMask(radius=1.4, percent=110, threshold=2))
    return result


def generate_image(
    settings: Settings, *, image_bytes: bytes, mode: str = "upscale2"
) -> dict[str, Any]:
    mode_id = mode.strip().lower()
    if mode_id not in MODE_BY_ID:
        raise ValueError(f"mode must be one of {', '.join(MODE_BY_ID)}")
    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            source.load()
            original = source.convert("RGB")
    except Exception as exc:
        raise ValueError("Picture is not a valid image") from exc
    if max(original.size) > 6000:
        raise ValueError("Picture is larger than 6000 px")
    original_buffer = io.BytesIO()
    original.save(original_buffer, format="PNG")
    original_png = original_buffer.getvalue()
    mode_spec = MODE_BY_ID[mode_id]

    result_png: bytes | None = None
    generator = "local-demo"
    model_name = "local-demo"
    label = "Local edit"
    note = (
        "Basic local enhance (Lanczos resampling and sharpening); enable the local worker for "
        "neural upscaling and face restoration."
    )
    status = worker_status(settings)
    if status["worker_enhance_available"]:
        result_png = _call_worker_enhance(settings, original_png, mode_id)
        if result_png:
            generator = "worker-model"
            model_name = status["worker_model"] or "diffusers"
            if mode_id == "colorize":
                label = "AI-assisted colorize"
                note = "Colourised locally by the worker image model."
            else:
                label = "AI-assisted edit"
                note = "Enhanced locally by the worker image model."
    if not result_png:
        if mode_spec.get("worker_only"):
            raise ValueError(
                "Colorize needs the local enhance worker; enable it to colourise photos. "
                "No fake colorisation is applied."
            )
        try:
            enhanced = _pil_enhance(original, mode_id)
        except ValueError:
            raise
        except Exception as exc:  # pragma: no cover - Pillow safety net
            raise ValueError(f"Could not enhance photo: {exc.__class__.__name__}") from exc
        buffer = io.BytesIO()
        enhanced.save(buffer, format="PNG")
        result_png = buffer.getvalue()
    with Image.open(io.BytesIO(result_png)) as final:
        result_width, result_height = final.size

    image_id = _new_id()
    directory = _images_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    for name, data in (
        (f"{image_id}-original.png", original_png),
        (f"{image_id}.png", result_png),
    ):
        target = directory / name
        temp = directory / f".{name}.tmp"
        try:
            temp.write_bytes(data)
            os.replace(temp, target)
        finally:
            temp.unlink(missing_ok=True)

    record: dict[str, Any] = {
        "id": image_id,
        "mode": mode_id,
        "mode_title": mode_spec["title"],
        "original_width": original.size[0],
        "original_height": original.size[1],
        "width": result_width,
        "height": result_height,
        "generator": generator,
        "model": model_name,
        "label": label,
        "note": note,
        "created_at": _now_iso(),
        "image_url": f"/api/enhance/images/{image_id}",
        "original_url": f"/api/enhance/images/{image_id}/original",
    }
    items = _read_gallery(settings)
    items.insert(0, record)
    _write_gallery(settings, items)
    return record
