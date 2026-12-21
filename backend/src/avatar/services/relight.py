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
from avatar.services.local_worker import (
    worker_base_url,
    worker_capability,
    worker_headers,
)

LABEL = "Local relight (basic grade)"
NOTE = "Pillow colour grade; real relighting needs local IC-Light/SwitchLight worker"
NEURAL_LABEL = "Local IC-Light SD1.5 relight"
NEURAL_NOTE = "Relit locally on this worker with the IC-Light SD1.5 offset checkpoint (img2img condition) and an SD1.5 base; no cloud call is made."
PROMPT_BY_PRESET: dict[str, str] = {
    "warm": "warm golden sunlight from the left, cozy soft atmosphere",
    "cool": "cool blue window light, soft cinematic illumination",
    "golden": "golden hour sunlight, warm rim light, glowing highlights",
    "soft-studio": "soft studio lighting, even softbox light, gentle shadows",
    "noir": "dramatic black and white film noir lighting, high contrast, hard shadows",
}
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


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "relight")
    status["worker_relight_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    neural = bool(worker["worker_relight_available"])
    return {
        "presets": list_presets(),
        "label": NEURAL_LABEL if neural else LABEL,
        "local_only": True,
        "worker_required": False,
        "available": True,
        "neural_available": neural,
        "worker": worker,
        "optional_engine": "IC-Light SD1.5 (local worker)" if neural else "IC-Light/SwitchLight (optional, not enabled)",
        "note": NEURAL_NOTE if neural else NOTE,
    }


def _call_worker_relight(
    settings: Settings,
    image_bytes: bytes,
    *,
    filename: str,
    media_type: str,
    preset: str,
    prompt: str,
) -> bytes:
    base_url = worker_base_url(settings)
    if not base_url:
        raise RuntimeError("Local relight worker is not configured")
    import httpx

    data = {"preset": preset, "prompt": prompt}
    try:
        with httpx.Client(timeout=max(180.0, float(settings.worker_timeout_seconds) * 2)) as client:
            response = client.post(
                f"{base_url}/v1/relight",
                data=data,
                files={"image": (filename or "image.png", image_bytes, media_type or "image/png")},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        raise RuntimeError(f"Local relight worker is unreachable ({exc.__class__.__name__})") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise RuntimeError(detail or f"Local relight worker returned HTTP {response.status_code}")
    if len(response.content) < 8 or not response.content.startswith(b"\x89PNG\r\n\x1a\n"):
        raise RuntimeError("Local relight worker returned no PNG image")
    return response.content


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
    prompt: str = "",
) -> dict[str, Any]:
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
    worker = worker_status(settings)
    neural_used = False
    worker_error: str | None = None
    graded: Image.Image | None = None
    png = b""
    method = "pillow-grade"
    label = LABEL
    note = NOTE
    if worker["worker_relight_available"]:
        try:
            png = _call_worker_relight(
                settings,
                image_bytes,
                filename=filename,
                media_type=media_type,
                preset=preset_id,
                prompt=(prompt or "").strip() or PROMPT_BY_PRESET.get(preset_id, ""),
            )
            try:
                with Image.open(io.BytesIO(png)) as relit_source:
                    relit_source.load()
                    graded = relit_source.convert("RGB")
            except Exception as exc:
                raise RuntimeError("IC-Light worker returned an unreadable image") from exc
            neural_used = True
            method = "iclight"
            label = NEURAL_LABEL
            note = NEURAL_NOTE
        except Exception as exc:
            worker_error = str(exc)[:200]
            graded = None
            png = b""
    if not neural_used:
        graded = _grade(original, spec)
        buffer = io.BytesIO()
        graded.save(buffer, format="PNG")
        png = buffer.getvalue()
        if worker_error:
            note = f"{NOTE} (IC-Light worker fallback: {worker_error})"
    assert graded is not None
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
        "method": method,
        "prompt": (prompt or "").strip() or PROMPT_BY_PRESET.get(preset_id, ""),
        "label": label,
        "note": note,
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
