"""Safe media storage for persona photos and consented voice samples."""

from __future__ import annotations

import json
import shutil
from datetime import UTC, datetime
from pathlib import Path

from fastapi import UploadFile

ALLOWED_PHOTO_TYPES: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

ALLOWED_VOICE_TYPES: dict[str, tuple[str, str]] = {
    "audio/wav": (".wav", "audio/wav"),
    "audio/x-wav": (".wav", "audio/wav"),
    "audio/wave": (".wav", "audio/wav"),
    "audio/webm": (".webm", "audio/webm"),
    "audio/mpeg": (".mp3", "audio/mpeg"),
    "audio/mp3": (".mp3", "audio/mpeg"),
    "audio/ogg": (".ogg", "audio/ogg"),
    "audio/mp4": (".m4a", "audio/mp4"),
    "audio/aac": (".aac", "audio/aac"),
    "audio/flac": (".flac", "audio/flac"),
}

PHOTO_CONTENT_TYPES: dict[str, str] = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}

VOICE_CONTENT_TYPES: dict[str, str] = {
    ".wav": "audio/wav",
    ".webm": "audio/webm",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".flac": "audio/flac",
}

VOICE_META_FILENAME = "voice_meta.json"


class MediaError(ValueError):
    """Raised when an uploaded media file is rejected."""


async def save_persona_photo(
    upload: UploadFile,
    media_root: Path,
    persona_id: str,
    max_bytes: int,
) -> str:
    """Validate and store a persona photo; returns the path relative to the media root."""

    content_type = (upload.content_type or "").split(";")[0].strip().lower()
    extension = ALLOWED_PHOTO_TYPES.get(content_type)
    if extension is None:
        raise MediaError("Photo must be a JPEG, PNG or WebP image")

    data = await upload.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise MediaError("Photo is larger than the allowed limit")
    if not data:
        raise MediaError("Photo is empty")

    persona_dir = media_root / "personas" / persona_id
    persona_dir.mkdir(parents=True, exist_ok=True)
    target = persona_dir / f"photo{extension}"
    for old in persona_dir.glob("photo.*"):
        if old != target:
            old.unlink(missing_ok=True)
    target.write_bytes(data)
    return target.relative_to(media_root).as_posix()


async def read_voice_upload(
    upload: UploadFile,
    max_bytes: int,
) -> tuple[bytes, str, str]:
    """Validate a voice sample upload; returns (bytes, extension, content_type)."""

    content_type = (upload.content_type or "").split(";")[0].strip().lower()
    spec = ALLOWED_VOICE_TYPES.get(content_type)
    if spec is None:
        raise MediaError("Voice sample must be WAV, WebM, MP3, OGG, M4A, AAC or FLAC audio")
    extension, clean_type = spec
    data = await upload.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise MediaError("Voice sample is larger than the allowed limit")
    if not data:
        raise MediaError("Voice sample is empty")
    return data, extension, clean_type


def save_persona_voice(
    media_root: Path,
    persona_id: str,
    data: bytes,
    extension: str,
    transcript: str,
) -> str:
    """Store a voice sample and its consent/transcript metadata. Returns the relative path."""

    persona_dir = media_root / "personas" / persona_id
    persona_dir.mkdir(parents=True, exist_ok=True)
    for old in persona_dir.glob("voice.*"):
        if old.suffix != ".json":
            old.unlink(missing_ok=True)
    target = persona_dir / f"voice{extension}"
    target.write_bytes(data)
    meta = {
        "consent_at": datetime.now(UTC).isoformat(),
        "transcript": transcript.strip(),
        "sample": target.name,
    }
    (persona_dir / VOICE_META_FILENAME).write_text(
        json.dumps(meta, ensure_ascii=False), encoding="utf-8"
    )
    return target.relative_to(media_root).as_posix()


def read_persona_voice(
    media_root: Path,
    persona_id: str,
    relative_path: str | None,
) -> tuple[bytes, str, str, str] | None:
    """Return (bytes, filename, content_type, transcript) for a consented custom voice."""

    if not relative_path:
        return None
    root = media_root.resolve()
    candidate = (media_root / relative_path).resolve()
    if not candidate.is_relative_to(root) or not candidate.is_file():
        return None
    meta_path = media_root / "personas" / persona_id / VOICE_META_FILENAME
    transcript = ""
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        if isinstance(meta, dict) and isinstance(meta.get("transcript"), str):
            transcript = meta["transcript"].strip()
        if isinstance(meta, dict) and not meta.get("consent_at"):
            return None
    except (OSError, ValueError):
        return None
    content_type = VOICE_CONTENT_TYPES.get(candidate.suffix.lower(), "application/octet-stream")
    return (
        candidate.read_bytes(),
        f"voice_sample{candidate.suffix.lower()}",
        content_type,
        transcript,
    )


def remove_persona_voice(media_root: Path, persona_id: str) -> None:
    persona_dir = media_root / "personas" / persona_id
    if not persona_dir.exists():
        return
    for old in persona_dir.glob("voice.*"):
        if old.suffix != ".json":
            old.unlink(missing_ok=True)
    (persona_dir / VOICE_META_FILENAME).unlink(missing_ok=True)


def remove_persona_media(media_root: Path, persona_id: str) -> None:
    persona_dir = media_root / "personas" / persona_id
    if persona_dir.exists():
        shutil.rmtree(persona_dir, ignore_errors=True)
