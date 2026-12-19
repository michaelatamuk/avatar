"""Presenter brand kit (plan D3): local brand badge overlaid on renders and poster thumbnails."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import Any

from avatar.config import Settings

BRAND_FILENAME = "brand_kit.json"
DEFAULT_ACCENT = "#8FE3C8"
ACCENT_PATTERN = re.compile(r"^#[0-9A-Fa-f]{6}$")
DEFAULT_BRAND_KIT: dict[str, Any] = {
    "enabled": False,
    "brand_name": "",
    "tagline": "",
    "accent_color": DEFAULT_ACCENT,
}


def validate_brand_kit(data: dict[str, Any]) -> dict[str, Any]:
    enabled = bool(data.get("enabled", False))
    name = " ".join(str(data.get("brand_name") or "").split())[:32]
    tagline = " ".join(str(data.get("tagline") or "").split())[:48]
    accent = str(data.get("accent_color") or DEFAULT_ACCENT).strip()
    if not ACCENT_PATTERN.match(accent):
        raise ValueError("Accent color must be a hex value like #8fe3c8")
    return {
        "enabled": enabled,
        "brand_name": name,
        "tagline": tagline,
        "accent_color": accent.upper(),
    }


def brand_kit_path(settings: Settings) -> Path:
    return settings.home / BRAND_FILENAME


def load_brand_kit(settings: Settings) -> dict[str, Any]:
    path = brand_kit_path(settings)
    data: dict[str, Any] = {}
    if path.is_file():
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                data = raw
        except (OSError, ValueError):
            data = {}
    try:
        return validate_brand_kit({**DEFAULT_BRAND_KIT, **data})
    except ValueError:
        return validate_brand_kit(DEFAULT_BRAND_KIT)


def save_brand_kit(settings: Settings, data: dict[str, Any]) -> dict[str, Any]:
    kit = validate_brand_kit(data)
    path = brand_kit_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps(kit, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)
    return kit


def find_ffmpeg(settings: Settings) -> str | None:
    repo_root = Path(__file__).resolve().parents[4]
    candidates = [
        getattr(settings, "ffmpeg_path", "") or "",
        os.environ.get("AVATAR_FFMPEG_PATH", ""),
        os.environ.get("FFMPEG_PATH", ""),
        shutil.which("ffmpeg") or "",
        str(repo_root / "third_party" / "MuseTalk" / "ffmpeg-static" / "ffmpeg"),
        str(repo_root / "third_party" / "MuseTalk" / "ffmpeg-static" / "ffmpeg.exe"),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return candidate
    return None


def find_brand_font(settings: Settings) -> str | None:
    candidates: list[str] = []
    configured = getattr(settings, "brand_font_path", "") or ""
    if configured:
        candidates.append(configured)
    env_font = os.environ.get("AVATAR_BRAND_FONT", "")
    if env_font:
        candidates.append(env_font)
    candidates.extend(
        [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
            "C:/Windows/Fonts/arialbd.ttf",
            "C:/Windows/Fonts/arial.ttf",
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        ]
    )
    for candidate in candidates:
        path = Path(candidate).expanduser()
        if path.is_file():
            return str(path)
    return None


def overlay_available(settings: Settings) -> bool:
    return find_ffmpeg(settings) is not None and find_brand_font(settings) is not None


def _escape_drawtext(text_value: str) -> str:
    return text_value.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")


def brand_filters(brand_kit: dict[str, Any], font_path: str | None) -> list[str]:
    """Build ffmpeg drawbox/drawtext filters for the top-left brand badge."""
    if not brand_kit.get("enabled"):
        return []
    name = str(brand_kit.get("brand_name") or "").strip()[:32]
    if not name or not font_path:
        return []
    accent = str(brand_kit.get("accent_color") or DEFAULT_ACCENT).lstrip("#")
    font_filter = font_path.replace("\\", "/").replace(":", "\\:")
    filters = [f"drawbox=x=18:y=18:w=5:h=32:color=0x{accent}@0.95:t=fill"]
    filters.append(
        f"drawtext=fontfile='{font_filter}':text='{_escape_drawtext(name)}':"
        "expansion=none:fontcolor=white@0.95:fontsize=18:box=1:boxcolor=black@0.5:"
        "boxborderw=6:x=32:y=18"
    )
    tagline = str(brand_kit.get("tagline") or "").strip()[:48]
    if tagline:
        filters.append(
            f"drawtext=fontfile='{font_filter}':text='{_escape_drawtext(tagline)}':"
            "expansion=none:fontcolor=white@0.85:fontsize=12:box=1:boxcolor=black@0.4:"
            "boxborderw=4:x=32:y=44"
        )
    return filters


def apply_brand_overlay(
    settings: Settings,
    video: bytes,
    brand_kit: dict[str, Any] | None = None,
) -> tuple[bytes, bool]:
    """Overlay the enabled brand badge on an MP4; returns (video, applied)."""
    kit = brand_kit if brand_kit is not None else load_brand_kit(settings)
    if not kit.get("enabled") or not str(kit.get("brand_name") or "").strip():
        return video, False
    ffmpeg = find_ffmpeg(settings)
    font = find_brand_font(settings)
    filters = brand_filters(kit, font)
    if ffmpeg is None or not filters:
        return video, False
    filter_graph = ",".join(filters)
    try:
        with tempfile.TemporaryDirectory(prefix="avatar-brand-") as tmp:
            source = Path(tmp) / "source.mp4"
            target = Path(tmp) / "branded.mp4"
            source.write_bytes(video)
            proc = subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(source),
                    "-vf",
                    filter_graph,
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "20",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "copy",
                    "-movflags",
                    "+faststart",
                    str(target),
                ],
                capture_output=True,
                text=True,
                timeout=90,
                check=False,
            )
            if proc.returncode == 0 and target.is_file() and target.stat().st_size > 0:
                return target.read_bytes(), True
            return video, False
    except (OSError, subprocess.SubprocessError):
        return video, False
