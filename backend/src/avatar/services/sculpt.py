"""Sculpt: local-only image-to-3D and 2.5D turntable previews.

Two modes:
- turntable: deterministic Pillow 2.5D card-flip GIF that works offline and says honestly that
  it is not a real 3D mesh.
- model: requires the optional local worker sculpt engine (TripoSR by default) returning a GLB.
  A non-loopback worker URL is ignored: photos never leave this machine.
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
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

from avatar.config import Settings
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

MODES: list[dict[str, str]] = [
    {
        "id": "turntable",
        "title": "2.5D turntable preview",
        "description": "Animated card-flip turntable GIF made locally with Pillow (not a 3D mesh).",
    },
    {
        "id": "model",
        "title": "3D model (GLB)",
        "description": "Real 3D mesh from the local TripoSR worker; disabled offline.",
    },
]
MODE_IDS = {item["id"] for item in MODES}
FRAMES = 16
SIZE = 360
AI_LABEL = "Local demo 2.5D"


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id() -> str:
    return f"scl-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _root(settings: Settings) -> Path:
    return settings.home / "sculpt"


def _files_dir(settings: Settings) -> Path:
    return _root(settings) / "files"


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
    items = loaded.get("models") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_gallery(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _gallery_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"models": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_modes() -> list[dict[str, str]]:
    return [dict(item) for item in MODES]


def list_models(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_gallery(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )


def model_path(settings: Settings, model_id: str, original: bool = False) -> Path:
    if not re.fullmatch(r"scl-[a-z0-9-]+", model_id):
        raise KeyError("Sculpt item not found")
    if original:
        path = _files_dir(settings) / f"{model_id}-original.png"
        if not path.is_file():
            raise KeyError("Sculpt item not found")
        return path
    record = next((item for item in _read_gallery(settings) if item.get("id") == model_id), None)
    if record is None:
        raise KeyError("Sculpt item not found")
    path = _files_dir(settings) / str(record.get("filename") or "")
    if not path.is_file():
        raise KeyError("Sculpt item not found")
    return path


def model_record(settings: Settings, model_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_gallery(settings) if item.get("id") == model_id), None)


def delete_model(settings: Settings, model_id: str) -> bool:
    items = _read_gallery(settings)
    record = next((item for item in items if item.get("id") == model_id), None)
    remaining = [item for item in items if item.get("id") != model_id]
    if len(remaining) == len(items):
        return False
    _write_gallery(settings, remaining)
    if record is not None and re.fullmatch(r"scl-[a-z0-9-]+", model_id):
        (_files_dir(settings) / str(record.get("filename") or "")).unlink(missing_ok=True)
        (_files_dir(settings) / f"{model_id}-original.png").unlink(missing_ok=True)
    return True


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "sculpt")
    status["worker_sculpt_available"] = bool(status.pop("worker_available"))
    return status


def _call_worker_sculpt(settings: Settings, image_bytes: bytes) -> bytes | None:
    base_url = worker_base_url(settings)
    if not base_url:
        return None
    try:
        with httpx.Client(timeout=float(settings.worker_timeout_seconds)) as client:
            response = client.post(
                f"{base_url}/v1/sculpt",
                files={"image": ("source.png", image_bytes, "image/png")},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError:
        return None
    if response.status_code != 200 or len(response.content) < 8:
        return None
    if response.content[:4] != b"glTF":
        return None
    return response.content


def _font(size: int) -> Any:
    for candidate in ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"):
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def _turntable_gif(original: Image.Image) -> tuple[bytes, int, int, int]:
    card_w, card_h = 240, 280
    square = ImageOps.fit(
        original.convert("RGB"), (card_w, card_h), method=Image.Resampling.LANCZOS
    )
    frames: list[Image.Image] = []
    for index in range(FRAMES):
        angle = 2 * math.pi * index / FRAMES
        cosine = math.cos(angle)
        width_factor = max(0.16, abs(cosine))
        squeezed_w = max(16, int(card_w * width_factor))
        face = ImageOps.mirror(square) if cosine < 0 else square
        squeezed = face.resize((squeezed_w, card_h), Image.Resampling.BICUBIC)
        canvas = Image.new("RGB", (SIZE, SIZE), (20, 17, 34))
        draw = ImageDraw.Draw(canvas)
        for y in range(SIZE):
            ratio = y / max(1, SIZE - 1)
            color = (
                int(28 * (1 - ratio) + 54 * ratio),
                int(22 * (1 - ratio) + 34 * ratio),
                int(52 * (1 - ratio) + 88 * ratio),
            )
            draw.line([(0, y), (SIZE, y)], fill=color)
        bob = int(math.sin(angle * 2) * 4)
        shadow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
        shadow_draw = ImageDraw.Draw(shadow)
        shadow_draw.ellipse([96, 300 + bob, 264, 330 + bob], fill=(0, 0, 0, 120))
        shadow = shadow.filter(ImageFilter.GaussianBlur(8))
        canvas = Image.alpha_composite(canvas.convert("RGBA"), shadow).convert("RGB")
        left = (SIZE - squeezed_w) // 2
        top = 32 + bob
        canvas.paste(squeezed, (left, top))
        draw = ImageDraw.Draw(canvas)
        draw.rectangle([0, SIZE - 24, SIZE, SIZE], fill=(10, 8, 20))
        label = "Local demo 2.5D turntable - not a 3D mesh"
        box = draw.textbbox((0, 0), label, font=_font(10))
        draw.text(
            ((SIZE - (box[2] - box[0])) // 2, SIZE - 19),
            label,
            font=_font(10),
            fill=(255, 255, 255),
        )
        frames.append(canvas)
    buffer = io.BytesIO()
    frames[0].save(
        buffer,
        format="GIF",
        save_all=True,
        append_images=frames[1:],
        duration=110,
        loop=0,
        optimize=False,
    )
    return buffer.getvalue(), SIZE, SIZE, len(frames)


def create_model(
    settings: Settings,
    *,
    image_bytes: bytes,
    mode: str = "turntable",
) -> dict[str, Any]:
    cleaned_mode = str(mode or "turntable").strip().lower()
    if cleaned_mode not in MODE_IDS:
        raise ValueError(f"mode must be one of {', '.join(sorted(MODE_IDS))}")
    if not image_bytes:
        raise ValueError("Photo is empty")
    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            source.load()
            original = source.convert("RGB")
    except Exception as exc:
        raise ValueError("Upload is not a valid image") from exc
    if max(original.size) > 6000:
        raise ValueError("Photo is larger than 6000 px")
    original_buffer = io.BytesIO()
    original.save(original_buffer, format="PNG")
    original_png = original_buffer.getvalue()
    model_id = _new_id()
    directory = _files_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    original_name = f"{model_id}-original.png"
    target_original = directory / original_name
    temp = directory / f".{original_name}.tmp"
    try:
        temp.write_bytes(original_png)
        os.replace(temp, target_original)
    finally:
        temp.unlink(missing_ok=True)

    worker = worker_status(settings)
    generator = "local-demo"
    model_name = "local-demo"
    label = AI_LABEL
    note = (
        "Built-in 2.5D turntable preview (Pillow card-flip); it is an animated impression of the "
        "photo, not a real 3D mesh. Enable the local sculpt worker (TripoSR) for a GLB model."
    )
    if cleaned_mode == "model":
        if not worker["worker_sculpt_available"]:
            raise ValueError(
                "3D model generation needs the local sculpt worker (TripoSR) on this machine; "
                "the built-in renderer only makes a 2.5D turntable preview."
            )
        glb = _call_worker_sculpt(settings, original_png)
        if not glb:
            raise ValueError("The local sculpt worker did not return a valid GLB model")
        model_id = _new_id()
        filename = f"{model_id}.glb"
        target = directory / filename
        temp = directory / f".{filename}.tmp"
        try:
            temp.write_bytes(glb)
            os.replace(temp, target)
        finally:
            temp.unlink(missing_ok=True)
        # keep original file name aligned with the final id
        old_original = directory / original_name
        new_original = directory / f"{model_id}-original.png"
        if old_original.is_file():
            os.replace(old_original, new_original)
        format_name = "glb"
        media_type = "model/gltf-binary"
        width = original.size[0]
        height = original.size[1]
        frames = 1
        generator = "worker-model"
        model_name = worker["worker_model"] or "triposr"
        label = "AI-generated 3D"
        note = "3D model generated locally by the worker sculpt model (TripoSR)."
        bytes_count = len(glb)
    else:
        gif, width, height, frames = _turntable_gif(original)
        filename = f"{model_id}.gif"
        target = directory / filename
        temp = directory / f".{filename}.tmp"
        try:
            temp.write_bytes(gif)
            os.replace(temp, target)
        finally:
            temp.unlink(missing_ok=True)
        format_name = "gif"
        media_type = "image/gif"
        bytes_count = len(gif)

    record: dict[str, Any] = {
        "id": model_id,
        "mode": cleaned_mode,
        "mode_title": next(item["title"] for item in MODES if item["id"] == cleaned_mode),
        "format": format_name,
        "media_type": media_type,
        "filename": filename,
        "bytes": bytes_count,
        "width": width,
        "height": height,
        "frames": frames,
        "generator": generator,
        "model": model_name,
        "label": label,
        "note": note,
        "created_at": _now_iso(),
        "download_url": f"/api/sculpt/models/{model_id}/file",
        "original_url": f"/api/sculpt/models/{model_id}/original",
    }
    items = _read_gallery(settings)
    items.insert(0, record)
    _write_gallery(settings, items)
    return record
