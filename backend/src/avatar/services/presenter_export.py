"""Presenter export pack helpers (plan E4): thumbnails and batch ZIP exports."""

from __future__ import annotations

import hashlib
import importlib
import io
import json
import os
import re
import shutil
import subprocess
import uuid
import zipfile
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from avatar import APP_NAME, __version__
from avatar.config import Settings
from avatar.models import Persona, RenderJob
from avatar.services.aigc import (
    build_aigc_metadata,
    embed_aigc_in_png,
    extract_aigc_from_png,
    png_bytes_without_aigc,
)
from avatar.services.brand_kit import load_brand_kit
from avatar.services.presenter import PresenterError, generate_subtitles, render_job_path
from avatar.services.provenance import AI_LABEL, build_persona_manifest

THUMBNAIL_WIDTH = 640
THUMBNAIL_QUALITY = 82
THUMBNAIL_LABEL = AI_LABEL
MAX_EXPORT_JOBS = 10


def safe_export_name(value: str, fallback: str = "clip") -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "-", value).strip("-.")[:50].strip("-.")
    return cleaned or fallback


def thumbnail_path(settings: Settings, job_id: str, format: str = "jpeg") -> Path:
    suffix = ".png" if format == "png" else ".jpg"
    return settings.home / "renders" / f"{job_id}{suffix}"


def find_ffmpeg(settings: Settings) -> str | None:
    """Locate an ffmpeg binary for frame extraction, if one is available."""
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


def _poster_size(aspect: str, source: tuple[int, int]) -> tuple[int, int]:
    if aspect == "16:9":
        return (640, 360)
    if aspect == "9:16":
        return (360, 640)
    width, height = source
    if width <= 0 or height <= 0:
        return (640, 640)
    if width > THUMBNAIL_WIDTH:
        return (THUMBNAIL_WIDTH, max(1, round(height * THUMBNAIL_WIDTH / width)))
    return (width, height)


def _draw_brand_badge(
    draw: Any,
    target: tuple[int, int],
    brand: dict[str, Any] | None,
    ImageFont: Any,
) -> None:
    if not brand or not brand.get("enabled"):
        return
    name = str(brand.get("brand_name") or "").strip()[:32]
    if not name:
        return
    tagline = str(brand.get("tagline") or "").strip()[:48]
    accent_hex = str(brand.get("accent_color") or "#8FE3C8").lstrip("#")
    try:
        accent = tuple(int(accent_hex[index : index + 2], 16) for index in (0, 2, 4))
    except (ValueError, IndexError):
        accent = (143, 227, 200)
    short_side = min(target)
    name_size = max(11, round(short_side * 0.055))
    tag_size = max(9, round(short_side * 0.033))
    try:
        name_font = ImageFont.load_default(size=name_size)
    except TypeError:  # pragma: no cover - very old Pillow
        name_font = ImageFont.load_default()
    try:
        tag_font = ImageFont.load_default(size=tag_size)
    except TypeError:  # pragma: no cover - very old Pillow
        tag_font = ImageFont.load_default()
    left, top = 16, 16
    nx0, ny0, nx1, ny1 = draw.textbbox((0, 0), name, font=name_font)
    name_height = ny1 - ny0
    bar_height = max(name_height + 6, 24)
    draw.rectangle([left, top, left + 5, top + bar_height], fill=(*accent, 240))
    text_x = left + 14
    tx, ty = text_x - nx0, top - ny0
    draw.rectangle(
        [tx + nx0 - 5, ty + ny0 - 2, tx + nx1 + 5, ty + ny1 + 2],
        fill=(0, 0, 0, 140),
    )
    draw.text((tx, ty), name, fill=(255, 255, 255, 240), font=name_font)
    if tagline:
        gx0, gy0, gx1, gy1 = draw.textbbox((0, 0), tagline, font=tag_font)
        tag_top = top + name_height + 10
        gx, gy = text_x - gx0, tag_top - gy0
        draw.rectangle(
            [gx + gx0 - 4, gy + gy0 - 1, gx + gx1 + 4, gy + gy1 + 1],
            fill=(0, 0, 0, 120),
        )
        draw.text((gx, gy), tagline, fill=(255, 255, 255, 220), font=tag_font)


def _poster_thumbnail(
    photo_path: Path,
    aspect: str,
    format: str = "jpeg",
    brand: dict[str, Any] | None = None,
) -> bytes:
    """Build a labeled poster image (JPEG, or PNG with AIGC metadata) from the persona photo."""
    Image = importlib.import_module("PIL.Image")
    ImageDraw = importlib.import_module("PIL.ImageDraw")
    ImageFont = importlib.import_module("PIL.ImageFont")
    ImageOps = importlib.import_module("PIL.ImageOps")

    with Image.open(photo_path) as raw:
        image = ImageOps.exif_transpose(raw).convert("RGB")
        target = _poster_size(aspect, image.size)
        thumb = ImageOps.fit(
            image,
            target,
            method=Image.Resampling.LANCZOS,
            centering=(0.5, 0.5),
        )
    draw = ImageDraw.Draw(thumb, "RGBA")
    font_size = max(12, min(22, round(min(target) * 0.05)))
    try:
        font = ImageFont.load_default(size=font_size)
    except TypeError:  # pragma: no cover - very old Pillow
        font = ImageFont.load_default()
    pad = max(8, font_size // 2)
    bx0, by0, bx1, by1 = draw.textbbox((0, 0), THUMBNAIL_LABEL, font=font)
    text_w, text_h = bx1 - bx0, by1 - by0
    x = target[0] - text_w - pad * 2 - bx0
    y = target[1] - text_h - pad * 2 - by0
    draw.rectangle(
        [x + bx0 - pad, y + by0 - pad // 2, x + bx1 + pad, y + by1 + pad // 2],
        fill=(0, 0, 0, 150),
    )
    draw.text((x, y), THUMBNAIL_LABEL, fill=(255, 255, 255, 235), font=font)
    _draw_brand_badge(draw, target, brand, ImageFont)
    out = io.BytesIO()
    if format == "png":
        thumb.save(out, format="PNG", optimize=True)
    else:
        thumb.save(out, format="JPEG", quality=THUMBNAIL_QUALITY, optimize=True)
    return out.getvalue()


def _frame_thumbnail(video_path: Path, ffmpeg: str, target: Path, format: str = "jpeg") -> bool:
    suffix = ".png" if format == "png" else ".jpg"
    temp = target.with_name(f".{target.stem}.{uuid.uuid4().hex}.tmp{suffix}")
    args = [ffmpeg, "-y", "-v", "error", "-i", str(video_path), "-frames:v", "1"]
    if format != "png":
        args += ["-q:v", "4"]
    args.append(str(temp))
    try:
        proc = subprocess.run(
            args,
            capture_output=True,
            text=True,
            timeout=25,
            check=False,
        )
        if proc.returncode == 0 and temp.is_file() and temp.stat().st_size > 0:
            os.replace(temp, target)
            return True
        return False
    except (OSError, subprocess.SubprocessError):
        return False
    finally:
        temp.unlink(missing_ok=True)


def _embed_png_aigc(settings: Settings, job: RenderJob, target: Path) -> None:
    """Add the GB 45438-2025 Annex E AIGC chunk to a PNG thumbnail (hash in ReservedCode1)."""
    data = target.read_bytes()
    if extract_aigc_from_png(data) is not None:
        return
    base = png_bytes_without_aigc(data)
    metadata = build_aigc_metadata(
        producer=getattr(settings, "aigc_producer", ""),
        produce_id=job.id,
        reserved_code=hashlib.sha256(base).hexdigest(),
    )
    temp = target.with_name(f".{target.stem}.{uuid.uuid4().hex}.tmp.png")
    try:
        temp.write_bytes(embed_aigc_in_png(data, metadata))
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)


def _persona_photo_path(settings: Settings, persona: Persona) -> Path | None:
    if not persona.photo_path:
        return None
    media_root = settings.media_root.resolve()
    candidate = (media_root / persona.photo_path).resolve()
    if not candidate.is_relative_to(media_root) or not candidate.is_file():
        return None
    return candidate


def ensure_thumbnail(
    settings: Settings,
    persona: Persona,
    job: RenderJob,
    *,
    refresh: bool = False,
    format: str = "jpeg",
) -> Path:
    """Return a cached thumbnail (JPEG, or PNG with AIGC metadata) for a ready render."""
    target = thumbnail_path(settings, job.id, format)
    video = render_job_path(settings, job.id)
    if (
        not refresh
        and target.is_file()
        and target.stat().st_size > 0
        and (not video.is_file() or target.stat().st_mtime >= video.stat().st_mtime)
    ):
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg = find_ffmpeg(settings)
    if video.is_file() and ffmpeg is not None and _frame_thumbnail(video, ffmpeg, target, format):
        if format == "png":
            _embed_png_aigc(settings, job, target)
        return target
    photo = _persona_photo_path(settings, persona)
    if photo is None:
        raise PresenterError("Persona photo not found")
    try:
        data = _poster_thumbnail(photo, job.aspect, format, brand=load_brand_kit(settings))
        if format == "png":
            data = embed_aigc_in_png(
                data,
                build_aigc_metadata(
                    producer=getattr(settings, "aigc_producer", ""),
                    produce_id=job.id,
                    reserved_code=hashlib.sha256(data).hexdigest(),
                ),
            )
    except Exception as exc:  # noqa: BLE001 - Pillow/image decode errors
        raise PresenterError("Could not create a thumbnail for this clip") from exc
    suffix = ".png" if format == "png" else ".jpg"
    temp = target.with_name(f".{target.stem}.{uuid.uuid4().hex}.tmp{suffix}")
    try:
        temp.write_bytes(data)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    return target


def _file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_presenter_export(
    session: Session,
    settings: Settings,
    jobs: list[RenderJob],
    *,
    exported_at: str,
    include_video: bool = True,
) -> bytes:
    """Bundle ready renders with thumbnails, SRT/VTT subtitles, provenance and manifest."""
    buffer = io.BytesIO()
    files: list[str] = []
    entries: list[dict[str, Any]] = []
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for index, job in enumerate(jobs, start=1):
            persona = session.get(Persona, job.persona_id)
            slug = safe_export_name(job.title, f"clip-{index}")
            base = f"{index:02d}-{slug}-{job.id[:6]}"
            entry: dict[str, Any] = {
                "id": job.id,
                "title": job.title,
                "persona": (
                    {"id": persona.id, "name": persona.name} if persona is not None else None
                ),
                "status": job.status,
                "aspect": job.aspect,
                "captions": job.captions,
                "language": job.language,
                "style": job.style,
                "created_at": job.created_at.isoformat(),
                "video": None,
                "thumbnail": None,
                "subtitles": {},
                "provenance": None,
            }
            if include_video:
                video = render_job_path(settings, job.id)
                if video.is_file():
                    arcname = f"videos/{base}.mp4"
                    archive.write(video, arcname)
                    files.append(arcname)
                    entry["video"] = {
                        "path": arcname,
                        "bytes": video.stat().st_size,
                        "sha256": _file_sha256(video),
                    }
            for fmt in ("srt", "vtt"):
                arcname = f"subtitles/{base}.{fmt}"
                archive.writestr(arcname, generate_subtitles(job.script, fmt))
                files.append(arcname)
                entry["subtitles"][fmt] = arcname
            if persona is not None:
                try:
                    thumb = ensure_thumbnail(settings, persona, job)
                except (PresenterError, OSError):
                    thumb = None
                if thumb is not None and thumb.is_file():
                    arcname = f"thumbnails/{base}.jpg"
                    archive.write(thumb, arcname)
                    files.append(arcname)
                    entry["thumbnail"] = {
                        "path": arcname,
                        "bytes": thumb.stat().st_size,
                    }
                manifest = build_persona_manifest(session, settings, persona, job)
                arcname = f"provenance/{base}.json"
                archive.writestr(arcname, json.dumps(manifest, ensure_ascii=False, indent=2))
                files.append(arcname)
                entry["provenance"] = arcname
            entries.append(entry)
        manifest_body = {
            "label": THUMBNAIL_LABEL,
            "app": {"name": APP_NAME, "version": __version__},
            "exported_at": exported_at,
            "include_video": include_video,
            "count": len(jobs),
            "files": sorted(files),
            "jobs": entries,
        }
        archive.writestr("manifest.json", json.dumps(manifest_body, ensure_ascii=False, indent=2))
    return buffer.getvalue()
