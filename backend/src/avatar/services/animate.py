"""Animate: local-only image-to-video for Avatar Apps.

Uses the optional local worker video model (diffusers image-to-video) when available and
enabled; otherwise falls back to a deterministic local Pillow + ffmpeg renderer so the app
works offline. A non-loopback worker URL is ignored: photos never leave this machine.
"""

from __future__ import annotations

import io
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
from PIL import Image, ImageDraw, ImageEnhance, ImageFont, ImageOps

from avatar.config import Settings
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

MOTIONS: list[dict[str, str]] = [
    {
        "id": "alive",
        "title": "Alive",
        "description": "Gentle breathing and a soft sway — a living portrait loop.",
        "prompt": ("subtle natural movement, gentle breathing, warm soft smile, living portrait, fixed camera"),
    },
    {
        "id": "nod",
        "title": "Nod",
        "description": "A warm greeting nod.",
        "prompt": "the person gives a warm friendly nod and smiles at the camera",
    },
    {
        "id": "smile",
        "title": "Smile",
        "description": "A bright smile with a slight head tilt.",
        "prompt": "the person breaks into a bright warm smile with a gentle head tilt",
    },
    {
        "id": "turn",
        "title": "Look around",
        "description": "A slow look left and right.",
        "prompt": "the person slowly looks to the left and right, natural head turn, fixed camera",
    },
    {
        "id": "zoom",
        "title": "Cinematic push-in",
        "description": "A slow cinematic push-in on the face.",
        "prompt": "slow cinematic push-in toward the face, soft light, film still",
    },
]
MOTION_BY_ID = {item["id"]: item for item in MOTIONS}

ASPECTS: dict[str, tuple[int, int]] = {
    "1:1": (512, 512),
    "4:5": (512, 640),
    "16:9": (640, 360),
    "9:16": (360, 640),
}

DEFAULT_SECONDS = 4
DEFAULT_FPS = 12
AI_LABEL = "AI-generated"


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id() -> str:
    return f"ani-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _root(settings: Settings) -> Path:
    return settings.home / "animate"


def _videos_dir(settings: Settings) -> Path:
    return _root(settings) / "videos"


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
    items = loaded.get("videos") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_gallery(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _gallery_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"videos": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_motions() -> list[dict[str, str]]:
    return [dict(item) for item in MOTIONS]


def list_aspects() -> list[dict[str, Any]]:
    return [{"id": aspect, "width": size[0], "height": size[1]} for aspect, size in ASPECTS.items()]


def list_videos(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_read_gallery(settings), key=lambda item: str(item.get("created_at", "")), reverse=True)


def video_path(settings: Settings, video_id: str) -> tuple[Path, str]:
    if not re.fullmatch(r"ani-[a-z0-9-]+", video_id):
        raise KeyError("Animation not found")
    for suffix, media_type in (("mp4", "video/mp4"), ("gif", "image/gif")):
        candidate = _videos_dir(settings) / f"{video_id}.{suffix}"
        if candidate.is_file():
            return candidate, media_type
    raise KeyError("Animation not found")


def delete_video(settings: Settings, video_id: str) -> bool:
    items = _read_gallery(settings)
    remaining = [item for item in items if item.get("id") != video_id]
    if len(remaining) == len(items):
        return False
    _write_gallery(settings, remaining)
    if re.fullmatch(r"ani-[a-z0-9-]+", video_id):
        for suffix in ("mp4", "gif"):
            (_videos_dir(settings) / f"{video_id}.{suffix}").unlink(missing_ok=True)
    return True


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "animate")
    status["worker_animate_available"] = status.pop("worker_available")
    return status


def _call_worker_animate(
    settings: Settings,
    *,
    reference_image: bytes,
    prompt: str,
    width: int,
    height: int,
    frames: int,
    fps: int,
) -> bytes | None:
    base_url = worker_base_url(settings)
    if not base_url:
        return None
    try:
        with httpx.Client(timeout=float(settings.worker_timeout_seconds)) as client:
            response = client.post(
                f"{base_url}/v1/animate",
                data={
                    "prompt": prompt,
                    "width": str(width),
                    "height": str(height),
                    "frames": str(frames),
                    "fps": str(fps),
                },
                files={"reference": ("reference.png", reference_image, "image/png")},
                headers=worker_headers(settings),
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


def _label(image: Image.Image) -> Image.Image:
    draw = ImageDraw.Draw(image, "RGBA")
    text_value = "AI-generated · Avatar Animate"
    font = _font(max(10, image.width // 34))
    try:
        box = draw.textbbox((0, 0), text_value, font=font)
        text_width = box[2] - box[0]
    except Exception:
        text_width = int(len(text_value) * font.size * 0.55)
    pad = max(6, image.width // 70)
    x = image.width - text_width - pad * 2
    y = image.height - pad * 2 - max(12, image.height // 42)
    draw.rounded_rectangle(
        (x - pad, y - pad // 2, image.width - pad // 2, y + max(16, image.height // 40)),
        radius=pad,
        fill=(10, 8, 16, 150),
    )
    draw.text((x, y), text_value, font=font, fill=(255, 246, 252, 230))
    return image


def _motion_state(motion_id: str, t: float, width: int, height: int) -> dict[str, float]:
    phase = 2.0 * math.pi * t
    if motion_id == "nod":
        return {
            "zoom": 1.08 + 0.008 * math.sin(phase),
            "angle": 1.1 * math.sin(phase),
            "dx": 0.0,
            "dy": 0.028 * math.sin(phase),
            "warmth": 0.0,
            "bright": 1.0 + 0.015 * math.sin(phase),
        }
    if motion_id == "smile":
        progress = 0.5 - 0.5 * math.cos(phase)
        return {
            "zoom": 1.07 + 0.045 * progress,
            "angle": 0.9 * math.sin(phase),
            "dx": 0.008 * math.sin(phase),
            "dy": -0.008 * progress,
            "warmth": 0.55 * progress,
            "bright": 1.0 + 0.035 * progress,
        }
    if motion_id == "turn":
        return {
            "zoom": 1.13 + 0.01 * math.cos(phase),
            "angle": 0.6 * math.sin(phase),
            "dx": 0.042 * math.sin(phase),
            "dy": 0.004 * math.cos(phase),
            "warmth": 0.0,
            "bright": 1.0,
        }
    if motion_id == "zoom":
        progress = 0.5 - 0.5 * math.cos(phase)
        return {
            "zoom": 1.06 + 0.1 * progress,
            "angle": 0.0,
            "dx": 0.0,
            "dy": -0.02 * progress,
            "warmth": 0.12 * progress,
            "bright": 1.0 + 0.02 * progress,
        }
    # alive (default)
    return {
        "zoom": 1.085 + 0.022 * math.sin(phase),
        "angle": 0.8 * math.sin(phase),
        "dx": 0.014 * math.sin(phase + 0.8),
        "dy": 0.012 * math.sin(phase + 0.4),
        "warmth": 0.08 + 0.05 * math.sin(phase),
        "bright": 1.0 + 0.022 * math.sin(phase),
    }


def _render_frames(
    reference_image: bytes,
    *,
    motion_id: str,
    width: int,
    height: int,
    frames: int,
    fps: int,
) -> list[Image.Image]:
    with Image.open(io.BytesIO(reference_image)) as source:
        base = ImageOps.fit(
            source.convert("RGB"),
            (width, height),
            method=Image.Resampling.LANCZOS,
            centering=(0.5, 0.32),
        )
    average_color = base.resize((1, 1)).getpixel((0, 0))
    if not isinstance(average_color, tuple):
        average_color = (24, 18, 34)
    average_rgb = tuple(int(channel) for channel in average_color[:3])
    rendered: list[Image.Image] = []
    for index in range(frames):
        t = index / max(1, frames)
        state = _motion_state(motion_id, t, width, height)
        angle = state["angle"]
        rotated = base.rotate(
            angle,
            resample=Image.Resampling.BICUBIC,
            expand=False,
            fillcolor=average_rgb,
        )
        zoom = max(1.05, state["zoom"])
        crop_w = width / zoom
        crop_h = height / zoom
        center_x = width / 2 + state["dx"] * width
        center_y = height / 2 + state["dy"] * height
        center_x = min(max(center_x, crop_w / 2), width - crop_w / 2)
        center_y = min(max(center_y, crop_h / 2), height - crop_h / 2)
        box = (
            center_x - crop_w / 2,
            center_y - crop_h / 2,
            center_x + crop_w / 2,
            center_y + crop_h / 2,
        )
        frame = rotated.crop(box).resize((width, height), Image.Resampling.LANCZOS)
        frame = ImageEnhance.Brightness(frame).enhance(state["bright"])
        if state["warmth"] > 0.01:
            overlay = Image.new("RGB", (width, height), (255, 176, 112))
            frame = Image.blend(frame, overlay, min(0.12, state["warmth"] * 0.16))
        rendered.append(_label(frame))
    return rendered


def _ffmpeg_binary(settings: Settings) -> str:
    configured = settings.ffmpeg_path.strip()
    if configured and Path(configured).is_file():
        return configured
    if configured:
        found = shutil.which(configured)
        if found:
            return found
    return shutil.which("ffmpeg") or ""


def _encode_mp4(settings: Settings, frames: list[Image.Image], fps: int, target: Path) -> bool:
    ffmpeg = _ffmpeg_binary(settings)
    if not ffmpeg:
        return False
    with tempfile.TemporaryDirectory(prefix="avatar-animate-") as temp_dir:
        folder = Path(temp_dir)
        for index, frame in enumerate(frames):
            frame.save(folder / f"frame_{index:04d}.jpg", format="JPEG", quality=88)
        command = [
            ffmpeg,
            "-y",
            "-loglevel",
            "error",
            "-framerate",
            str(fps),
            "-i",
            str(folder / "frame_%04d.jpg"),
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-metadata",
            f"comment={AI_LABEL} video - Avatar Animate (local)",
            "-metadata",
            "title=Avatar Animate",
            "-f",
            "mp4",
            str(target),
        ]
        try:
            result = subprocess.run(
                command,
                capture_output=True,
                timeout=120,
                check=False,
            )
        except (OSError, subprocess.SubprocessError):
            return False
    return result.returncode == 0 and target.is_file() and target.stat().st_size > 0


def _encode_gif(frames: list[Image.Image], fps: int, target: Path) -> bool:
    duration = max(40, int(round(1000 / max(1, fps))))
    try:
        frames[0].save(
            target,
            format="GIF",
            save_all=True,
            append_images=frames[1:],
            duration=duration,
            loop=0,
            disposal=2,
        )
    except OSError:
        return False
    return target.is_file() and target.stat().st_size > 0


def generate_video(
    settings: Settings,
    *,
    motion: str,
    aspect: str = "1:1",
    persona_id: str = "",
    reference_image: bytes | None = None,
    sound_id: str = "",
) -> dict[str, Any]:
    motion_id = motion.strip().lower()
    if motion_id not in MOTION_BY_ID:
        raise ValueError(f"motion must be one of {', '.join(MOTION_BY_ID)}")
    aspect_id = aspect.strip()
    if aspect_id not in ASPECTS:
        raise ValueError(f"aspect must be one of {', '.join(ASPECTS)}")
    if not reference_image:
        raise ValueError("Choose a photo to animate")
    try:
        with Image.open(io.BytesIO(reference_image)) as check:
            check.verify()
    except Exception as exc:
        raise ValueError("Reference photo is not a valid image") from exc

    width, height = ASPECTS[aspect_id]
    fps = DEFAULT_FPS
    # 4k+1 and 8k+1 friendly for common image-to-video pipelines (48 steps + 1).
    frames = DEFAULT_SECONDS * fps + 1
    motion_spec = MOTION_BY_ID[motion_id]

    generator = "local-demo"
    model_name = "local-demo"
    fmt = "mp4"
    note = "Local demo motion; enable the GPU video worker for real image-to-video animation."
    payload: bytes | None = None

    status = worker_status(settings)
    if status["worker_animate_available"]:
        payload = _call_worker_animate(
            settings,
            reference_image=reference_image,
            prompt=str(motion_spec["prompt"]),
            width=width,
            height=height,
            frames=frames,
            fps=fps,
        )
        if payload:
            generator = "worker-model"
            model_name = status["worker_model"] or "diffusers"
            note = "Generated locally by the worker video model."

    video_id = _new_id()
    directory = _videos_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)

    if payload:
        target = directory / f"{video_id}.mp4"
        temp = directory / f".{video_id}.mp4.tmp"
        try:
            temp.write_bytes(payload)
            os.replace(temp, target)
        finally:
            temp.unlink(missing_ok=True)
    else:
        try:
            rendered = _render_frames(
                reference_image,
                motion_id=motion_id,
                width=width,
                height=height,
                frames=frames,
                fps=fps,
            )
        except Exception as exc:  # pragma: no cover - Pillow safety net
            raise ValueError(f"Could not animate photo: {exc.__class__.__name__}") from exc
        target = directory / f"{video_id}.mp4"
        temp_mp4 = directory / f".{video_id}.mp4.tmp"
        try:
            encoded = _encode_mp4(settings, rendered, fps, temp_mp4)
            if encoded:
                os.replace(temp_mp4, target)
            else:
                temp_mp4.unlink(missing_ok=True)
                fmt = "gif"
                target = directory / f"{video_id}.gif"
                temp_gif = directory / f".{video_id}.gif.tmp"
                try:
                    if not _encode_gif(rendered, fps, temp_gif):
                        raise ValueError("Could not encode the animation")
                    os.replace(temp_gif, target)
                finally:
                    temp_gif.unlink(missing_ok=True)
                note = "Local demo motion (GIF; ffmpeg not found); enable the GPU video worker for real image-to-video animation."
        finally:
            temp_mp4.unlink(missing_ok=True)

    sound_mixed = False
    sound_note = ""
    cleaned_sound = str(sound_id or "").strip()
    if cleaned_sound:
        try:
            from avatar.services import sound as sound_service

            bed = sound_service.audio_path(settings, cleaned_sound)
            ffmpeg = _ffmpeg_binary(settings)
            if fmt == "mp4" and ffmpeg and bed.is_file():
                mixed = directory / f".{video_id}-bed.mp4"
                try:
                    cmd = [
                        ffmpeg,
                        "-y",
                        "-loglevel",
                        "error",
                        "-i",
                        str(target),
                        "-i",
                        str(bed),
                        "-c:v",
                        "copy",
                        "-c:a",
                        "aac",
                        "-shortest",
                        str(mixed),
                    ]
                    import subprocess

                    res = subprocess.run(cmd, capture_output=True, timeout=120, check=False)
                    if res.returncode == 0 and mixed.is_file() and mixed.stat().st_size > 0:
                        os.replace(mixed, target)
                        sound_mixed = True
                        sound_note = "Sound ambience mixed locally as the audio bed."
                    else:
                        sound_note = "Sound ambience selected, but local ffmpeg could not mix it."
                finally:
                    mixed.unlink(missing_ok=True)
            else:
                sound_note = "Sound ambience selected, but audio cannot be muxed into this format without local ffmpeg."
        except KeyError:
            sound_note = "Selected Sound clip was not found."
    record: dict[str, Any] = {
        "id": video_id,
        "motion": motion_id,
        "motion_title": motion_spec["title"],
        "aspect": aspect_id,
        "width": width,
        "height": height,
        "seconds": DEFAULT_SECONDS,
        "fps": fps,
        "frames": frames,
        "format": fmt,
        "generator": generator,
        "model": model_name,
        "label": AI_LABEL,
        "note": note,
        "persona_id": persona_id.strip(),
        "reference_used": True,
        "created_at": _now_iso(),
        "video_url": f"/api/animate/videos/{video_id}",
        "sound_id": cleaned_sound,
        "sound_mixed": sound_mixed,
        "sound_note": sound_note,
    }
    items = _read_gallery(settings)
    items.insert(0, record)
    _write_gallery(settings, items)
    return record
