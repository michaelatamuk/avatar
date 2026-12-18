"""Safe media storage for persona photos."""

from __future__ import annotations

import shutil
from pathlib import Path

from fastapi import UploadFile

ALLOWED_PHOTO_TYPES: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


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


def remove_persona_media(media_root: Path, persona_id: str) -> None:
    persona_dir = media_root / "personas" / persona_id
    if persona_dir.exists():
        shutil.rmtree(persona_dir, ignore_errors=True)
