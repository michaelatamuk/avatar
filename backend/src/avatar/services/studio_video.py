"""Local slideshow MP4 renderer shared by studio storyboard/video outputs.

Uses Pillow for frames and local ffmpeg for H.264 encoding. This is deliberately labelled as a
local slideshow/storyboard video, not a neural talking-head or character animation model.
"""

from __future__ import annotations

import re
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from avatar.config import Settings
from avatar.services.animate import _encode_mp4


def _root(settings: Settings) -> Path:
    return settings.home / "studio-videos"


def video_path(settings: Settings, video_id: str) -> Path:
    if not re.fullmatch(r"vid-[a-f0-9]+", str(video_id or "")):
        raise KeyError("Video not found")
    path = _root(settings) / f"{video_id}.mp4"
    if not path.is_file():
        raise KeyError("Video not found")
    return path


def _font(size: int) -> Any:
    for candidate in (
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ):
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def _wrap(draw: Any, text: str, font: Any, width: int) -> list[str]:
    lines: list[str] = []
    for paragraph in str(text or "").splitlines() or [""]:
        words = paragraph.split()
        if not words:
            lines.append("")
            continue
        current = words[0]
        for word in words[1:]:
            trial = f"{current} {word}"
            if draw.textlength(trial, font=font) <= width:
                current = trial
            else:
                lines.append(current)
                current = word
        lines.append(current)
    return lines[:12]


def _slide_image(title: str, heading: str, body: str, accent: str, index: int, total: int) -> Image.Image:
    width, height = 960, 540
    image = Image.new("RGB", (width, height), (20, 18, 35))
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, width, 12), fill=accent)
    font_title = _font(24)
    font_heading = _font(42)
    font_body = _font(28)
    font_small = _font(18)
    draw.text((48, 36), title[:70], font=font_title, fill=(220, 214, 255))
    y = 120
    for line in _wrap(draw, heading, font_heading, width - 96):
        draw.text((48, y), line, font=font_heading, fill=(255, 255, 255))
        y += 52
    y += 18
    for line in _wrap(draw, body, font_body, width - 96):
        draw.text((48, y), line, font=font_body, fill=(224, 220, 245))
        y += 38
    draw.text((48, height - 42), f"Local storyboard video - slide {index + 1}/{total}", font=font_small, fill=(160, 152, 190))
    draw.text((width - 240, height - 42), "AI-generated slideshow", font=font_small, fill=(255, 217, 138))
    return image


def render_talking_presenter(
    settings: Settings,
    *,
    voice: Any,
    text: str,
    title: str,
) -> dict[str, Any]:
    """Generate a local presenter portrait, TTS speech and lip-synced MP4 via the local worker."""
    if voice is None or not bool(getattr(voice, "configured", True)):
        raise ValueError("Local voice/lipsync worker is not configured")
    cleaned = " ".join(str(text or "").split())
    if not cleaned:
        raise ValueError("Presenter script is empty")
    from avatar.services import imagine as imagine_service

    portrait = imagine_service.generate_image(
        settings,
        prompt="friendly studio presenter, upper body portrait, looking at camera, soft neutral background",
        style="portrait",
        aspect="1:1",
    )
    photo_path = imagine_service.image_path(settings, str(portrait.get("id") or ""))
    photo_bytes = photo_path.read_bytes()
    wav = voice.synthesize(cleaned[:4000], language="en", voice_id="default")
    if not wav:
        raise ValueError("Local TTS returned no audio")
    payload = voice.lipsync(
        photo_bytes,
        "presenter.png",
        "image/png",
        wav,
        "speech.wav",
        "audio/wav",
    )
    if not payload:
        raise ValueError("Local lipsync worker returned no video")
    video_id = f"vid-{uuid.uuid4().hex[:10]}"
    directory = _root(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{video_id}.mp4"
    temp = directory / f".{video_id}.mp4.tmp"
    try:
        temp.write_bytes(payload)
        temp.replace(target)
    finally:
        temp.unlink(missing_ok=True)
    return {
        "id": video_id,
        "filename": f"{video_id}.mp4",
        "bytes": target.stat().st_size,
        "seconds": 0,
        "slide_count": 0,
        "voiced": True,
        "video_url": f"/api/studio-videos/{video_id}.mp4",
        "label": "Local lip-synced talking presenter (local portrait + TTS + lipsync)",
        "generator": "worker-lipsync",
        "note": "Presenter portrait generated locally, synthetic local TTS speech and local lipsync worker video; no cloud call.",
    }


def render_slideshow(
    settings: Settings,
    *,
    title: str,
    slides: list[dict[str, str]],
    accent: str = "#7c5cff",
    seconds_per_slide: float = 2.5,
    fps: int = 6,
    audio_bytes: bytes | None = None,
) -> dict[str, Any]:
    cleaned = [
        {
            "heading": str(slide.get("heading") or "").strip() or f"Slide {index + 1}",
            "body": str(slide.get("body") or "").strip(),
        }
        for index, slide in enumerate(slides[:12])
        if isinstance(slide, dict)
    ]
    if not cleaned:
        raise ValueError("Add content before rendering a video")
    frames_per_slide = max(2, int(round(seconds_per_slide * fps)))
    frames: list[Image.Image] = []
    for index, slide in enumerate(cleaned):
        frame = _slide_image(title, slide["heading"], slide["body"], accent, index, len(cleaned))
        frames.extend([frame] * frames_per_slide)
    video_id = f"vid-{uuid.uuid4().hex[:10]}"
    directory = _root(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{video_id}.mp4"
    temp = directory / f".{video_id}.mp4.tmp"
    voiced = False
    try:
        if not _encode_mp4(settings, frames, fps, temp):
            raise ValueError("Local ffmpeg is needed to render a slideshow video")
        if audio_bytes:
            from avatar.services.brand_kit import find_ffmpeg

            ffmpeg = find_ffmpeg(settings)
            if ffmpeg:
                with tempfile.TemporaryDirectory(prefix="avatar-studio-audio-") as audio_dir:
                    wav_path = Path(audio_dir) / "narration.wav"
                    wav_path.write_bytes(audio_bytes)
                    command = [
                        ffmpeg,
                        "-y",
                        "-loglevel",
                        "error",
                        "-i",
                        str(temp),
                        "-i",
                        str(wav_path),
                        "-c:v",
                        "copy",
                        "-c:a",
                        "aac",
                        "-shortest",
                        "-movflags",
                        "+faststart",
                        str(target),
                    ]
                    result = subprocess.run(command, capture_output=True, timeout=120, check=False)
                    voiced = result.returncode == 0 and target.is_file() and target.stat().st_size > 0
        if not voiced:
            temp.replace(target)
    finally:
        temp.unlink(missing_ok=True)
    seconds = round(len(cleaned) * seconds_per_slide, 1)
    return {
        "id": video_id,
        "filename": f"{video_id}.mp4",
        "bytes": target.stat().st_size,
        "seconds": seconds,
        "slide_count": len(cleaned),
        "voiced": voiced,
        "video_url": f"/api/studio-videos/{video_id}.mp4",
        "label": "Local voiced storyboard video (Pillow + ffmpeg)" if voiced else "Local storyboard/slideshow video (Pillow + ffmpeg)",
        "generator": "local-slideshow",
        "note": (
            "Local slideshow video rendered with Pillow frames and ffmpeg with synthetic local TTS narration muxed in; "
            "not neural talking-head video or puppet character animation."
            if voiced
            else "Local slideshow video rendered with Pillow frames and ffmpeg; not neural talking-head video or puppet character animation."
        ),
    }
