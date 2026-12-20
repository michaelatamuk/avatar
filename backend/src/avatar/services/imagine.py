"""Imagine: local-only image generation for Avatar Apps.

Uses the optional local worker image model (diffusers) when available and enabled;
otherwise falls back to a deterministic local Pillow renderer so the app works offline.
No external image service is ever called: a non-loopback worker URL is ignored.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import random
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps, PngImagePlugin

from avatar.config import Settings

STYLES: list[dict[str, str]] = [
    {
        "id": "portrait",
        "title": "Portrait",
        "prompt": "studio portrait, soft window light, natural colors, shallow depth of field",
    },
    {
        "id": "poster",
        "title": "Poster",
        "prompt": "bold graphic poster art, screen-print texture, strong shapes, duotone contrast",
    },
    {
        "id": "neon",
        "title": "Neon",
        "prompt": "neon night lighting, magenta and cyan glow, cinematic bokeh",
    },
    {
        "id": "watercolor",
        "title": "Watercolor",
        "prompt": "soft watercolor painting, paper texture, pastel washes, gentle brush strokes",
    },
    {
        "id": "cinematic",
        "title": "Cinematic",
        "prompt": "cinematic film still, dramatic rim light, teal and orange grade, 35mm lens",
    },
]
STYLE_BY_ID = {item["id"]: item for item in STYLES}

ASPECTS: dict[str, tuple[int, int]] = {
    "1:1": (768, 768),
    "4:5": (768, 960),
    "16:9": (1024, 576),
    "9:16": (576, 1024),
}

AI_LABEL = "AI-generated"

LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1", "0.0.0.0"}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id() -> str:
    return f"img-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _root(settings: Settings) -> Path:
    return settings.home / "imagine"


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


def list_styles() -> list[dict[str, str]]:
    return [{"id": item["id"], "title": item["title"]} for item in STYLES]


def list_aspects() -> list[dict[str, Any]]:
    return [
        {"id": aspect, "width": size[0], "height": size[1]} for aspect, size in ASPECTS.items()
    ]


def list_images(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_gallery(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )


def image_path(settings: Settings, image_id: str) -> Path:
    if not re.fullmatch(r"img-[a-z0-9-]+", image_id):
        raise KeyError("Image not found")
    path = _images_dir(settings) / f"{image_id}.png"
    if not path.is_file():
        raise KeyError("Image not found")
    return path


def delete_image(settings: Settings, image_id: str) -> bool:
    items = _read_gallery(settings)
    remaining = [item for item in items if item.get("id") != image_id]
    if len(remaining) == len(items):
        return False
    _write_gallery(settings, remaining)
    if re.fullmatch(r"img-[a-z0-9-]+", image_id):
        (_images_dir(settings) / f"{image_id}.png").unlink(missing_ok=True)
    return True


def _worker_headers(settings: Settings) -> dict[str, str]:
    headers: dict[str, str] = {}
    if settings.worker_token:
        headers["X-Avatar-Token"] = settings.worker_token
    return headers


def _worker_base_url(settings: Settings) -> str:
    """Return the worker base URL only when it points at this machine."""
    raw = settings.worker_url.strip().rstrip("/")
    if not raw:
        return ""
    try:
        parsed = urlparse(raw)
        host = (parsed.hostname or "").strip().lower()
    except ValueError:
        return ""
    if parsed.scheme not in {"http", "https"} or host not in LOOPBACK_HOSTS:
        return ""
    return raw


def worker_status(settings: Settings) -> dict[str, Any]:
    """Check whether the optional local worker has the image model available."""
    result: dict[str, Any] = {
        "worker_configured": bool(settings.worker_configured),
        "worker_local": False,
        "worker_image_available": False,
        "worker_model": "",
        "worker_error": None,
    }
    if not settings.worker_configured:
        return result
    base_url = _worker_base_url(settings)
    if not base_url:
        result["worker_error"] = "Imagine only uses a local worker on this machine"
        return result
    result["worker_local"] = True
    try:
        with httpx.Client(timeout=6.0) as client:
            response = client.get(f"{base_url}/health", headers=_worker_headers(settings))
    except httpx.HTTPError as exc:
        result["worker_error"] = f"Worker unreachable ({exc.__class__.__name__})"
        return result
    if response.status_code != 200:
        result["worker_error"] = f"Worker returned HTTP {response.status_code}"
        return result
    try:
        body = response.json()
    except ValueError:
        result["worker_error"] = "Worker returned an invalid response"
        return result
    capabilities = body.get("capabilities", {}) if isinstance(body, dict) else {}
    models = body.get("models", {}) if isinstance(body, dict) else {}
    image_info = models.get("image", {}) if isinstance(models, dict) else {}
    result["worker_image_available"] = bool(capabilities.get("image", False))
    result["worker_model"] = (
        str(image_info.get("model", "")) if isinstance(image_info, dict) else ""
    )
    return result


def _call_worker_image(
    settings: Settings,
    *,
    prompt: str,
    negative_prompt: str,
    width: int,
    height: int,
    seed: int,
    reference_image: bytes | None = None,
) -> bytes | None:
    base_url = _worker_base_url(settings)
    if not base_url:
        return None
    data = {
        "prompt": prompt,
        "negative_prompt": negative_prompt,
        "width": str(width),
        "height": str(height),
        "steps": "0",
        "guidance": "-1",
        "seed": str(seed),
    }
    files: dict[str, tuple[str, bytes, str]] | None = None
    if reference_image:
        data["strength"] = "0.55"
        files = {"reference": ("reference.png", reference_image, "image/png")}
    try:
        with httpx.Client(timeout=float(settings.worker_timeout_seconds)) as client:
            response = client.post(
                f"{base_url}/v1/image",
                data=data,
                files=files,
                headers=_worker_headers(settings),
            )
    except httpx.HTTPError:
        return None
    if response.status_code != 200 or not response.content:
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


def _cover(image: Image.Image, width: int, height: int) -> Image.Image:
    return ImageOps.fit(
        image.convert("RGB"),
        (width, height),
        method=Image.Resampling.LANCZOS,
        centering=(0.5, 0.35),
    )


def _linear_overlay(
    image: Image.Image,
    top: tuple[int, int, int],
    bottom: tuple[int, int, int],
    alpha: float,
    horizontal: bool = False,
) -> Image.Image:
    width, height = image.size
    overlay = Image.new("RGB", (width, height))
    draw = ImageDraw.Draw(overlay)
    span = width if horizontal else height
    for index in range(span):
        ratio = index / max(1, span - 1)
        color = tuple(
            int(top[channel] * (1 - ratio) + bottom[channel] * ratio) for channel in range(3)
        )
        if horizontal:
            draw.line([(index, 0), (index, height)], fill=color)
        else:
            draw.line([(0, index), (width, index)], fill=color)
    return Image.blend(image, overlay, alpha)


def _vignette(image: Image.Image, strength: float = 0.45) -> Image.Image:
    width, height = image.size
    mask = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(mask)
    steps = 40
    for step in range(steps):
        ratio = step / steps
        inset_x = int(width * 0.5 * ratio)
        inset_y = int(height * 0.5 * ratio)
        draw.ellipse(
            (
                inset_x - width * 0.15,
                inset_y - height * 0.15,
                width - inset_x + width * 0.15,
                height - inset_y + height * 0.15,
            ),
            fill=int(255 * (1 - ratio)),
        )
    mask = mask.filter(ImageFilter.GaussianBlur(radius=max(width, height) // 8))
    dark = ImageEnhance.Brightness(image).enhance(0.35)
    point = mask.point(lambda value: int(255 - (255 - value) * strength))
    return Image.composite(image, dark, point)


def _add_glow_shapes(image: Image.Image, style_id: str, seed: int, photo: bool) -> Image.Image:
    rng = random.Random(seed)
    width, height = image.size
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    palette = {
        "portrait": [(255, 196, 120), (255, 120, 150), (255, 230, 200)],
        "poster": [(255, 93, 143), (179, 166, 255), (255, 196, 107)],
        "neon": [(255, 60, 172), (0, 229, 255), (138, 92, 255)],
        "watercolor": [(255, 183, 197), (179, 229, 252), (255, 236, 179)],
        "cinematic": [(255, 170, 110), (70, 170, 190), (255, 214, 160)],
    }[style_id]
    count = 7 if style_id != "watercolor" else 11
    if photo:
        count = 4 if style_id != "watercolor" else 6
    for _ in range(count):
        color = rng.choice(palette)
        radius = rng.randint(max(30, width // 16), max(60, width // 5))
        if photo:
            radius = rng.randint(max(24, width // 14), max(48, width // 7))
        cx = rng.randint(-radius // 2, width + radius // 2)
        cy = rng.randint(-radius // 2, height + radius // 2)
        low, high = (22, 58) if photo else (30, 80)
        if style_id == "watercolor":
            low, high = (36, 78) if photo else (45, 100)
        alpha_value = rng.randint(low, high)
        draw.ellipse(
            (cx - radius, cy - radius, cx + radius, cy + radius),
            fill=(*color, alpha_value),
        )
    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=max(12, width // 22)))
    return Image.alpha_composite(image.convert("RGBA"), overlay).convert("RGB")


def _illustration(width: int, height: int, style_id: str, seed: int) -> Image.Image:
    """Procedural local poster: gradient scene, stars and an abstract character silhouette."""
    rng = random.Random(seed)
    palettes = {
        "portrait": ((32, 22, 48), (94, 46, 92), (255, 170, 140), (255, 220, 190)),
        "poster": ((24, 14, 40), (80, 32, 120), (255, 93, 143), (255, 196, 107)),
        "neon": ((8, 10, 30), (36, 20, 84), (255, 60, 172), (0, 220, 255)),
        "watercolor": ((242, 233, 255), (205, 225, 255), (255, 183, 197), (255, 240, 200)),
        "cinematic": ((12, 24, 36), (18, 46, 62), (255, 150, 90), (255, 210, 150)),
    }
    bg1, bg2, accent1, accent2 = palettes[style_id]
    image = Image.new("RGB", (width, height), bg1)
    draw = ImageDraw.Draw(image)
    for y in range(height):
        ratio = y / max(1, height - 1)
        color = tuple(int(bg1[c] * (1 - ratio) + bg2[c] * ratio) for c in range(3))
        draw.line([(0, y), (width, y)], fill=color)
    cx, cy = width // 2, int(height * 0.42)
    for ring_radius, alpha in ((width * 0.46, 28), (width * 0.36, 38), (width * 0.27, 52)):
        ring = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        ring_draw = ImageDraw.Draw(ring)
        r = int(ring_radius)
        ring_draw.ellipse(
            (cx - r, cy - r, cx + r, cy + r),
            outline=(*accent2, alpha),
            width=max(2, width // 180),
        )
        image = Image.alpha_composite(image.convert("RGBA"), ring).convert("RGB")
    draw = ImageDraw.Draw(image)
    for _ in range(26):
        x = rng.randint(0, width)
        y = rng.randint(0, int(height * 0.55))
        radius = rng.choice([1, 2, 2, 3, 4])
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=accent2)
    # Abstract portrait: shoulders + head with simple friendly face.
    shoulder_w = int(width * 0.56)
    shoulder_top = int(height * 0.64)
    draw.ellipse(
        (cx - shoulder_w // 2, shoulder_top, cx + shoulder_w // 2, height + int(height * 0.35)),
        fill=accent1,
    )
    head_r = int(min(width, height) * 0.15)
    head_cy = int(height * 0.44)
    draw.ellipse(
        (cx - head_r, head_cy - head_r, cx + head_r, head_cy + head_r), fill=(255, 224, 196)
    )
    draw.pieslice(
        (
            cx - int(head_r * 1.08),
            head_cy - int(head_r * 1.12),
            cx + int(head_r * 1.08),
            head_cy + int(head_r * 0.55),
        ),
        180,
        360,
        fill=(42, 32, 54) if style_id != "watercolor" else (120, 84, 110),
    )
    eye_r = max(3, int(head_r * 0.1))
    for offset in (-int(head_r * 0.36), int(head_r * 0.36)):
        draw.ellipse(
            (cx + offset - eye_r, head_cy - eye_r, cx + offset + eye_r, head_cy + eye_r),
            fill=(38, 28, 46),
        )
        draw.ellipse(
            (cx + offset - eye_r // 2, head_cy - eye_r // 2, cx + offset, head_cy),
            fill=(255, 255, 255),
        )
    draw.arc(
        (
            cx - int(head_r * 0.36),
            head_cy + int(head_r * 0.1),
            cx + int(head_r * 0.36),
            head_cy + int(head_r * 0.55),
        ),
        15,
        165,
        fill=(150, 72, 82),
        width=max(2, width // 220),
    )
    return image


def _label(image: Image.Image) -> Image.Image:
    draw = ImageDraw.Draw(image, "RGBA")
    text_value = "AI-generated · Avatar Imagine"
    font = _font(max(11, image.width // 48))
    try:
        box = draw.textbbox((0, 0), text_value, font=font)
        text_width = box[2] - box[0]
    except Exception:
        text_width = int(len(text_value) * font.size * 0.55)
    pad = max(8, image.width // 100)
    x = image.width - text_width - pad * 2
    y = image.height - pad * 2 - max(14, image.height // 40)
    draw.rounded_rectangle(
        (x - pad, y - pad // 2, image.width - pad // 2, y + max(18, image.height // 38)),
        radius=pad,
        fill=(10, 8, 16, 150),
    )
    draw.text((x, y), text_value, font=font, fill=(255, 246, 252, 230))
    return image


def _style_image(image: Image.Image, style_id: str, seed: int, photo: bool) -> Image.Image:
    image = _add_glow_shapes(image, style_id, seed, photo)
    if style_id == "portrait":
        image = ImageEnhance.Color(image).enhance(1.08)
        image = ImageEnhance.Contrast(image).enhance(1.05)
        image = _linear_overlay(image, (255, 196, 140), (60, 36, 70), 0.16)
    elif style_id == "poster":
        gray = ImageOps.grayscale(image)
        gray = ImageOps.autocontrast(gray)
        image = ImageOps.colorize(gray, black="#1c1030", white="#ffd2df", mid="#ff5d8f")
        image = ImageEnhance.Contrast(image).enhance(1.2)
    elif style_id == "neon":
        image = ImageEnhance.Color(image).enhance(1.35)
        image = ImageEnhance.Contrast(image).enhance(1.15)
        image = _linear_overlay(image, (0, 210, 255), (255, 50, 170), 0.28, horizontal=True)
    elif style_id == "watercolor":
        image = image.filter(ImageFilter.GaussianBlur(radius=1.2))
        image = ImageEnhance.Color(image).enhance(0.85)
        image = _linear_overlay(image, (255, 250, 245), (255, 220, 235), 0.32)
    elif style_id == "cinematic":
        image = ImageEnhance.Contrast(image).enhance(1.14)
        image = _linear_overlay(image, (255, 170, 100), (20, 80, 110), 0.24)
    return _vignette(image, 0.42 if style_id != "watercolor" else 0.2)


def _demo_png(
    *,
    width: int,
    height: int,
    style_id: str,
    seed: int,
    reference_image: bytes | None,
) -> bytes:
    photo = False
    if reference_image:
        try:
            with Image.open(io.BytesIO(reference_image)) as source:
                base = _cover(source, width, height)
            photo = True
        except Exception:
            base = _illustration(width, height, style_id, seed)
    else:
        base = _illustration(width, height, style_id, seed)
    styled = _style_image(base, style_id, seed, photo)
    if style_id == "cinematic":
        draw = ImageDraw.Draw(styled)
        bar = max(12, int(height * 0.07))
        draw.rectangle((0, 0, width, bar), fill=(8, 8, 12))
        draw.rectangle((0, height - bar, width, height), fill=(8, 8, 12))
    styled = _label(styled)
    buffer = io.BytesIO()
    styled.save(buffer, format="PNG")
    return buffer.getvalue()


def _seed_for(prompt: str, style_id: str, seed: int | None) -> int:
    if seed is not None:
        return int(seed) & 0x7FFFFFFF
    digest = hashlib.sha256(f"{prompt}|{style_id}".encode()).hexdigest()
    return int(digest[:8], 16) & 0x7FFFFFFF


def generate_image(
    settings: Settings,
    *,
    prompt: str,
    style: str = "portrait",
    aspect: str = "1:1",
    persona_id: str = "",
    reference_image: bytes | None = None,
    seed: int | None = None,
) -> dict[str, Any]:
    cleaned = " ".join(prompt.split())
    if not cleaned:
        raise ValueError("Prompt cannot be empty")
    if len(cleaned) > 800:
        raise ValueError("Prompt cannot exceed 800 characters")
    style_id = style.strip().lower()
    if style_id not in STYLE_BY_ID:
        raise ValueError(f"style must be one of {', '.join(STYLE_BY_ID)}")
    aspect_id = aspect.strip()
    if aspect_id not in ASPECTS:
        raise ValueError(f"aspect must be one of {', '.join(ASPECTS)}")
    width, height = ASPECTS[aspect_id]
    style_spec = STYLE_BY_ID[style_id]
    effective_seed = _seed_for(cleaned, style_id, seed)

    reference_used = False
    if reference_image:
        try:
            with Image.open(io.BytesIO(reference_image)) as reference:
                reference.verify()
            reference_used = True
        except Exception as exc:
            raise ValueError("Reference photo is not a valid image") from exc

    generator = "local-demo"
    model_name = "local-demo"
    note = "Local demo artwork; enable the GPU image model for full diffusion generation."
    png: bytes | None = None

    worker_info = worker_status(settings)
    if worker_info["worker_image_available"]:
        full_prompt = f"{cleaned}, {style_spec['prompt']}"
        png = _call_worker_image(
            settings,
            prompt=full_prompt,
            negative_prompt="blurry, distorted, text, watermark, low quality, extra limbs",
            width=width,
            height=height,
            seed=effective_seed,
            reference_image=reference_image if reference_used else None,
        )
        if png:
            generator = "worker-model"
            model_name = worker_info["worker_model"] or "diffusers"
            note = "Generated locally by the worker image model."

    if not png:
        try:
            png = _demo_png(
                width=width,
                height=height,
                style_id=style_id,
                seed=effective_seed,
                reference_image=reference_image if reference_used else None,
            )
        except Exception as exc:  # pragma: no cover - Pillow safety net
            raise ValueError(f"Could not generate image: {exc.__class__.__name__}") from exc

    # Add AI metadata inside the PNG and normalise through Pillow for both generator paths.
    try:
        with Image.open(io.BytesIO(png)) as rendered:
            image = rendered.convert("RGB")
            if image.size != (width, height):
                image = image.resize((width, height), Image.Resampling.LANCZOS)
            meta = PngImagePlugin.PngInfo()
            meta.add_text("Software", "Avatar Imagine (local)")
            meta.add_text("Comment", f"{AI_LABEL} image")
            meta.add_text("Title", cleaned[:200])
            meta.add_text("Style", style_spec["title"])
            meta.add_text("Generator", generator)
            buffer = io.BytesIO()
            image.save(buffer, format="PNG", pnginfo=meta)
            final_png = buffer.getvalue()
    except Exception as exc:
        raise ValueError(f"Could not encode generated image: {exc.__class__.__name__}") from exc

    image_id = _new_id()
    directory = _images_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{image_id}.png"
    temp = directory / f".{image_id}.tmp"
    try:
        temp.write_bytes(final_png)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)

    record: dict[str, Any] = {
        "id": image_id,
        "mode": "create",
        "prompt": cleaned,
        "style": style_id,
        "style_title": style_spec["title"],
        "aspect": aspect_id,
        "width": width,
        "height": height,
        "generator": generator,
        "model": model_name,
        "label": AI_LABEL,
        "note": note,
        "persona_id": persona_id.strip(),
        "reference_used": reference_used,
        "created_at": _now_iso(),
        "image_url": f"/api/imagine/images/{image_id}",
    }
    items = _read_gallery(settings)
    items.insert(0, record)
    _write_gallery(settings, items)
    return record


def _call_worker_edit(
    settings: Settings,
    *,
    image_bytes: bytes,
    instruction: str,
    strength: float,
    seed: int,
) -> bytes | None:
    base_url = _worker_base_url(settings)
    if not base_url:
        return None
    data = {
        "prompt": instruction,
        "strength": str(strength),
        "seed": str(seed),
    }
    try:
        with httpx.Client(timeout=float(settings.worker_timeout_seconds)) as client:
            response = client.post(
                f"{base_url}/v1/image/edit",
                data=data,
                files={"image": ("source.png", image_bytes, "image/png")},
                headers=_worker_headers(settings),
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


def edit_image(
    settings: Settings,
    *,
    instruction: str,
    image_bytes: bytes,
    strength: float = 0.6,
    seed: int | None = None,
) -> dict[str, Any]:
    cleaned = " ".join(str(instruction or "").split())
    if not cleaned:
        raise ValueError("Edit instruction cannot be empty")
    if len(cleaned) > 800:
        raise ValueError("Edit instruction cannot exceed 800 characters")
    try:
        strength_value = float(strength)
    except (TypeError, ValueError) as exc:
        raise ValueError("Strength must be a number between 0.05 and 0.95") from exc
    if strength_value < 0.05 or strength_value > 0.95:
        raise ValueError("Strength must be between 0.05 and 0.95")
    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            source.load()
            original = source.convert("RGB")
    except Exception as exc:
        raise ValueError("Source picture is not a valid image") from exc
    source_buffer = io.BytesIO()
    original.save(source_buffer, format="PNG")
    source_png = source_buffer.getvalue()
    effective_seed = _seed_for(cleaned, "edit", seed)

    worker_info = worker_status(settings)
    result_png: bytes | None = None
    generator = "worker-model"
    model_name = worker_info["worker_model"] or "diffusers"
    note = "Edited locally by the worker image model."
    if worker_info["worker_image_available"]:
        result_png = _call_worker_edit(
            settings,
            image_bytes=source_png,
            instruction=cleaned,
            strength=strength_value,
            seed=effective_seed,
        )
    if not result_png:
        raise ValueError(
            "Image editing needs the local image worker on this machine; the built-in "
            "Pillow renderer cannot edit photos."
        )

    try:
        with Image.open(io.BytesIO(result_png)) as rendered:
            image = rendered.convert("RGB")
            width, height = image.size
            meta = PngImagePlugin.PngInfo()
            meta.add_text("Software", "Avatar Imagine edit (local)")
            meta.add_text("Comment", f"{AI_LABEL} image")
            meta.add_text("Title", cleaned[:200])
            meta.add_text("Style", "Edit")
            meta.add_text("Generator", generator)
            buffer = io.BytesIO()
            image.save(buffer, format="PNG", pnginfo=meta)
            final_png = buffer.getvalue()
    except Exception as exc:
        raise ValueError(f"Could not encode edited image: {exc.__class__.__name__}") from exc

    image_id = _new_id()
    directory = _images_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{image_id}.png"
    temp = directory / f".{image_id}.tmp"
    try:
        temp.write_bytes(final_png)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)

    record: dict[str, Any] = {
        "id": image_id,
        "mode": "edit",
        "prompt": cleaned,
        "style": "edit",
        "style_title": "Edit",
        "aspect": "original",
        "width": width,
        "height": height,
        "generator": generator,
        "model": model_name,
        "label": AI_LABEL,
        "note": note,
        "persona_id": "",
        "reference_used": True,
        "created_at": _now_iso(),
        "image_url": f"/api/imagine/images/{image_id}",
    }
    items = _read_gallery(settings)
    items.insert(0, record)
    _write_gallery(settings, items)
    return record


def enhance_existing_image(
    settings: Settings, image_id: str, *, mode: str = "upscale2"
) -> dict[str, Any] | None:
    from avatar.services import enhance as enhance_service

    items = _read_gallery(settings)
    source = next((item for item in items if item.get("id") == image_id), None)
    if source is None:
        return None
    try:
        data = (_images_dir(settings) / f"{image_id}.png").read_bytes()
    except OSError as exc:
        raise ValueError("Image file is missing") from exc
    result = enhance_service.generate_image(settings, image_bytes=data, mode=mode)
    try:
        enhanced = enhance_service.image_path(settings, result["id"]).read_bytes()
    finally:
        enhance_service.delete_image(settings, result["id"])
    new_id = _new_id()
    directory = _images_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{new_id}.png"
    temp = directory / f".{new_id}.tmp"
    try:
        temp.write_bytes(enhanced)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    record = dict(source)
    record.update({
        "id": new_id,
        "prompt": f"{source.get('prompt', 'Image')} (enhanced)",
        "mode": "enhance",
        "width": int(result.get("width") or source.get("width") or 0),
        "height": int(result.get("height") or source.get("height") or 0),
        "generator": result.get("generator", "local-demo"),
        "model": result.get("model", "local-demo"),
        "label": AI_LABEL,
        "note": result.get("note", ""),
        "created_at": _now_iso(),
        "image_url": f"/api/imagine/images/{new_id}",
    })
    items.insert(0, record)
    _write_gallery(settings, items)
    return record
