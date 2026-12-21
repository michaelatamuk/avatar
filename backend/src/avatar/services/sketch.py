"""Sketch: local cleaned lineart preview and worker-gated sketch-conditioned generation.

The preview is a real deterministic Pillow edge/threshold pass stored under
``<AVATAR_HOME>/sketch/previews/``. Generating a picture from a sketch needs a local
sketch/ControlNet worker capability; when it is missing the service refuses honestly and never
fakes a generated image. No cloud service is called.
"""

from __future__ import annotations

import io
import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageFilter, ImageOps

from avatar.config import Settings
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

LABEL = "Sketch preview only"
NOTE = "Sketch preview only; generated image needs local sketch/ControlNet worker"
RENDER_NOTE = "Sketch-conditioned image generation needs local sketch/ControlNet worker; no fake generated image was produced."
RENDER_LABEL = "Local sketch render (ControlNet)"
RENDER_READY_NOTE = "Local sketch/ControlNet worker is ready; sketch-conditioned generation runs locally."
RENDER_STORED_NOTE = "Rendered locally from the sketch with lineart ControlNet on the local worker; no cloud call was made."
MAX_PIXELS = 6000
MAX_PREVIEW_SIDE = 1400
MAX_PROMPT = 1000
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


class SketchUnavailable(RuntimeError):
    """Raised when sketch-conditioned generation cannot run on this machine."""


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "sketch")
    status["worker_sketch_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    available = bool(worker["worker_sketch_available"])
    return {
        "label": LABEL,
        "local_only": True,
        "worker_required": True,
        "available": available,
        "preview_available": True,
        "needs_local_sketch_worker": not available,
        "worker": worker,
        "note": NOTE,
        "render_note": (RENDER_READY_NOTE if available else RENDER_NOTE),
        "endpoints": [
            "GET /api/sketch/info",
            "POST /api/sketch/preview",
            "POST /api/sketch/render",
            "GET /api/sketch/renders/{render_id}",
            "GET /api/sketch/renders/{render_id}/download",
        ],
    }


def _previews_dir(settings: Settings) -> Path:
    return settings.home / "sketch" / "previews"


def _open_image(image_bytes: bytes, label: str) -> Image.Image:
    if not image_bytes:
        raise ValueError(f"{label} is empty")
    try:
        with Image.open(io.BytesIO(image_bytes)) as probe:
            probe.verify()
        with Image.open(io.BytesIO(image_bytes)) as source:
            source.load()
            return source.convert("RGB")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"{label} is not a readable image") from exc


def _lineart(image: Image.Image) -> Image.Image:
    gray = ImageOps.grayscale(image)
    if max(gray.size) > MAX_PREVIEW_SIDE:
        scale = MAX_PREVIEW_SIDE / max(gray.size)
        target = (max(1, int(round(gray.width * scale))), max(1, int(round(gray.height * scale))))
        gray = gray.resize(target, Image.Resampling.LANCZOS)
    edges = gray.filter(ImageFilter.FIND_EDGES)
    edges = ImageOps.autocontrast(edges)
    inverted = ImageOps.invert(edges)
    # Edges are dark lines on a clean white background after thresholding.
    return inverted.point(lambda value: 0 if value < 200 else 255).convert("RGB")


def preview_sketch(
    settings: Settings,
    *,
    image_bytes: bytes,
    filename: str = "sketch.png",
    media_type: str = "",
) -> dict[str, Any]:
    del media_type
    if not image_bytes:
        raise ValueError("Upload a sketch image to preview")
    if len(image_bytes) > settings.max_upload_bytes:
        raise ValueError("Sketch image is too large")
    source = _open_image(image_bytes, "Sketch")
    if max(source.size) > MAX_PIXELS:
        raise ValueError(f"Sketch is larger than {MAX_PIXELS} px")
    cleaned = _lineart(source)
    buffer = io.BytesIO()
    cleaned.save(buffer, format="PNG")
    png = buffer.getvalue()
    preview_id = f"skp-{uuid.uuid4().hex[:10]}"
    directory = _previews_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{preview_id}.png"
    temp = directory / f".{preview_id}.tmp"
    try:
        temp.write_bytes(png)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    return {
        "id": preview_id,
        "filename": Path(filename or "sketch.png").name[:200],
        "source_width": source.size[0],
        "source_height": source.size[1],
        "width": cleaned.size[0],
        "height": cleaned.size[1],
        "bytes": len(png),
        "format": "png",
        "preview_url": f"/api/sketch/previews/{preview_id}",
        "download_url": f"/api/sketch/previews/{preview_id}/download",
        "label": LABEL,
        "note": NOTE,
        "local_only": True,
        "created_at": _now_iso(),
    }


def preview_path(settings: Settings, preview_id: str) -> Path:
    if not re.fullmatch(r"skp-[a-z0-9]+", str(preview_id or "")):
        raise KeyError("Sketch preview not found")
    path = _previews_dir(settings) / f"{preview_id}.png"
    if not path.is_file():
        raise KeyError("Sketch preview not found")
    return path


def _renders_dir(settings: Settings) -> Path:
    return settings.home / "sketch" / "renders"


def render_path(settings: Settings, render_id: str) -> Path:
    if not re.fullmatch(r"skr-[a-z0-9]+", str(render_id or "")):
        raise KeyError("Sketch render not found")
    path = _renders_dir(settings) / f"{render_id}.png"
    if not path.is_file():
        raise KeyError("Sketch render not found")
    return path


def _call_worker_sketch(settings: Settings, sketch_bytes: bytes, prompt: str, filename: str) -> bytes:
    base_url = worker_base_url(settings)
    if not base_url:
        raise SketchUnavailable(RENDER_NOTE)
    import httpx

    try:
        with httpx.Client(timeout=max(120.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/sketch",
                files={"sketch": (filename or "sketch.png", sketch_bytes, "image/png")},
                data={"prompt": prompt},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        raise SketchUnavailable(f"Local sketch worker is unreachable ({exc.__class__.__name__}); no fake generated image was produced.") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise SketchUnavailable(detail or f"Local sketch worker returned HTTP {response.status_code}; no fake generated image was produced.")
    if len(response.content) < 8 or response.content[:8] != PNG_MAGIC:
        raise SketchUnavailable("Local sketch worker returned no valid PNG image; no fake generated image was produced.")
    return response.content


def render_sketch(
    settings: Settings,
    *,
    sketch_bytes: bytes,
    filename: str = "sketch.png",
    media_type: str = "",
    prompt: str = "",
) -> dict[str, Any]:
    del media_type
    if not sketch_bytes:
        raise ValueError("Upload a sketch image to render")
    if len(sketch_bytes) > settings.max_upload_bytes:
        raise ValueError("Sketch image is too large")
    _open_image(sketch_bytes, "Sketch")
    cleaned_prompt = " ".join(str(prompt or "").split())
    if not cleaned_prompt:
        raise ValueError("Prompt cannot be empty")
    if len(cleaned_prompt) > MAX_PROMPT:
        raise ValueError(f"Prompt is too long (max {MAX_PROMPT} characters)")
    worker = worker_status(settings)
    if not worker["worker_sketch_available"]:
        raise SketchUnavailable(RENDER_NOTE)
    png = _call_worker_sketch(settings, sketch_bytes, cleaned_prompt, filename)
    try:
        with Image.open(io.BytesIO(png)) as rendered:
            width, height = rendered.size
    except Exception as exc:
        raise SketchUnavailable("Local sketch worker returned an unreadable image; no fake generated image was produced.") from exc
    render_id = f"skr-{uuid.uuid4().hex[:10]}"
    directory = _renders_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{render_id}.png"
    temp = directory / f".{render_id}.tmp"
    try:
        temp.write_bytes(png)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    return {
        "id": render_id,
        "filename": Path(filename or "sketch.png").name[:200],
        "prompt": cleaned_prompt,
        "width": width,
        "height": height,
        "bytes": len(png),
        "format": "png",
        "image_url": f"/api/sketch/renders/{render_id}",
        "download_url": f"/api/sketch/renders/{render_id}/download",
        "label": RENDER_LABEL,
        "note": RENDER_STORED_NOTE,
        "local_only": True,
        "created_at": _now_iso(),
    }
