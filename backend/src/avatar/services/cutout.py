"""Cutout: local background removal / segmentation.

Uses the optional local worker segmentation model when available; otherwise falls back to a
deterministic Pillow cutout that removes uniform backgrounds. A non-loopback worker URL is
ignored: photos never leave this machine.
"""

from __future__ import annotations

import io
import json
import math
import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
from PIL import Image

from avatar.config import Settings
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

MODES: list[dict[str, str]] = [
    {
        "id": "remove",
        "title": "Remove background",
        "description": "Make the background transparent and keep the subject.",
    }
]
MAX_FALLBACK_SIDE = 1600


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id() -> str:
    return f"cut-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _root(settings: Settings) -> Path:
    return settings.home / "cutout"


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
    return [dict(item) for item in MODES]


def list_images(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_gallery(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )


def image_path(settings: Settings, image_id: str, original: bool = False) -> Path:
    if not re.fullmatch(r"cut-[a-z0-9-]+", image_id):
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
    if re.fullmatch(r"cut-[a-z0-9-]+", image_id):
        for suffix in (".png", "-original.png"):
            (_images_dir(settings) / f"{image_id}{suffix}").unlink(missing_ok=True)
    return True


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "cutout")
    status["worker_cutout_available"] = status.pop("worker_available")
    return status


def _call_worker_cutout(settings: Settings, image_bytes: bytes) -> bytes | None:
    base_url = worker_base_url(settings)
    if not base_url:
        return None
    try:
        with httpx.Client(timeout=float(settings.worker_timeout_seconds)) as client:
            response = client.post(
                f"{base_url}/v1/cutout",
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


def _corner_colors(
    pixels: list[tuple[int, int, int, int]], width: int, height: int
) -> list[tuple[int, int, int]]:
    corners = [
        pixels[0],
        pixels[width - 1],
        pixels[(height - 1) * width],
        pixels[height * width - 1],
    ]
    colors: list[tuple[int, int, int]] = []
    for pixel in corners:
        color = (pixel[0], pixel[1], pixel[2])
        if all(
            sum((color[i] - existing[i]) ** 2 for i in range(3)) > 24 * 24
            for existing in colors
        ):
            colors.append(color)
    return colors


def _pil_cutout(image: Image.Image) -> Image.Image:
    rgba = image.convert("RGBA")
    width, height = rgba.size
    if max(width, height) > MAX_FALLBACK_SIDE:
        scale = MAX_FALLBACK_SIDE / max(width, height)
        rgba = rgba.resize(
            (max(1, int(width * scale)), max(1, int(height * scale))),
            Image.Resampling.LANCZOS,
        )
        width, height = rgba.size
    pixels = list(rgba.getdata())
    colors = _corner_colors(pixels, width, height)
    tolerance = 52.0
    soft_start = tolerance * 0.62
    out: list[tuple[int, int, int, int]] = []
    for pixel in pixels:
        r, g, b, a = pixel
        if a == 0:
            out.append(pixel)
            continue
        # Pixels close to a corner background colour become transparent with a soft edge.
        distance = min(
            math.sqrt((r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2) for cr, cg, cb in colors
        )
        if distance <= soft_start:
            out.append((r, g, b, 0))
        elif distance < tolerance:
            keep = int(255 * (distance - soft_start) / (tolerance - soft_start))
            out.append((r, g, b, min(a, keep)))
        else:
            out.append(pixel)
    result = Image.new("RGBA", (width, height))
    result.putdata(out)
    return result


def generate_image(settings: Settings, *, image_bytes: bytes) -> dict[str, Any]:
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

    result_png: bytes | None = None
    generator = "local-demo"
    model_name = "local-demo"
    label = "Local edit"
    note = (
        "Local demo cutout removes uniform backgrounds; enable the local cutout worker "
        "(rembg / SAM 2) for photos with complex backgrounds."
    )
    status = worker_status(settings)
    if status["worker_cutout_available"]:
        result_png = _call_worker_cutout(settings, original_png)
        if result_png:
            generator = "worker-model"
            model_name = status["worker_model"] or "rembg"
            label = "AI-assisted edit"
            note = "Background removed locally by the worker segmentation model."
    if not result_png:
        try:
            cut = _pil_cutout(original)
        except Exception as exc:  # pragma: no cover - Pillow safety net
            raise ValueError(f"Could not cut out photo: {exc.__class__.__name__}") from exc
        buffer = io.BytesIO()
        cut.save(buffer, format="PNG")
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
        "mode": "remove",
        "mode_title": "Remove background",
        "original_width": original.size[0],
        "original_height": original.size[1],
        "width": result_width,
        "height": result_height,
        "generator": generator,
        "model": model_name,
        "label": label,
        "note": note,
        "created_at": _now_iso(),
        "image_url": f"/api/cutout/images/{image_id}",
        "original_url": f"/api/cutout/images/{image_id}/original",
    }
    items = _read_gallery(settings)
    items.insert(0, record)
    _write_gallery(settings, items)
    return record
