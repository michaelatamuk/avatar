"""Safe media storage for persona photos and consented voice samples."""

from __future__ import annotations

import io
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
VOICE_CONSENT_VERSION = "1.0"
VOICE_ATTESTATION_TEXT = (
    "I confirm this is my own voice or I have explicit permission to clone it, and the sample "
    "will not be used to train models. "
    "我确认本人为声音所有者或已获得明确授权，同意将该声音用于克隆与语音合成，且不会用于模型训练。"
)
VOICE_CONSENT_SCOPES = ("tts", "lipsync", "presenter")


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
    *,
    expires_at: datetime | None = None,
) -> str:
    """Store a voice sample and its consent/transcript metadata. Returns the relative path."""

    import hashlib

    persona_dir = media_root / "personas" / persona_id
    persona_dir.mkdir(parents=True, exist_ok=True)
    for old in persona_dir.glob("voice.*"):
        if old.suffix != ".json":
            old.unlink(missing_ok=True)
    target = persona_dir / f"voice{extension}"
    target.write_bytes(data)
    created_at = datetime.now(UTC)
    sample_sha256 = hashlib.sha256(data).hexdigest()
    evidence_hash = hashlib.sha256(
        f"{persona_id}:{sample_sha256}:{VOICE_ATTESTATION_TEXT}:{created_at.isoformat()}".encode()
    ).hexdigest()
    meta = {
        "consent_version": VOICE_CONSENT_VERSION,
        "consent_at": created_at.isoformat(),
        "subject_attestation": VOICE_ATTESTATION_TEXT,
        "scopes": list(VOICE_CONSENT_SCOPES),
        "expires_at": expires_at.isoformat() if expires_at else None,
        "sample_sha256": sample_sha256,
        "evidence_hash": evidence_hash,
        "transcript": transcript.strip(),
        "sample": target.name,
    }
    (persona_dir / VOICE_META_FILENAME).write_text(
        json.dumps(meta, ensure_ascii=False), encoding="utf-8"
    )
    return target.relative_to(media_root).as_posix()


def read_voice_meta(media_root: Path, persona_id: str) -> dict[str, object] | None:
    path = media_root / "personas" / persona_id / VOICE_META_FILENAME
    try:
        meta = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return meta if isinstance(meta, dict) else None


def voice_consent_expired(meta: dict[str, object] | None) -> bool:
    if not meta:
        return False
    raw = meta.get("expires_at")
    if not isinstance(raw, str) or not raw:
        return False
    try:
        expires_at = datetime.fromisoformat(raw)
    except ValueError:
        return True
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    return datetime.now(UTC) > expires_at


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
    if voice_consent_expired(meta if isinstance(meta, dict) else None):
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


def photo_fingerprint(data: bytes) -> str | None:
    """Compute a 64-bit difference hash (dHash) when Pillow is available; None otherwise."""
    try:
        import importlib

        Image = importlib.import_module("PIL.Image")
    except ImportError:  # pragma: no cover - optional dependency
        return None
    try:
        with Image.open(io.BytesIO(data)) as image:
            gray = image.convert("L").resize((9, 8), Image.Resampling.LANCZOS)
            pixels = list(gray.getdata())
    except Exception:
        return None
    if len(pixels) < 72:
        return None
    value = 0
    for row in range(8):
        for column in range(8):
            left = pixels[row * 9 + column]
            right = pixels[row * 9 + column + 1]
            value = (value << 1) | (1 if left > right else 0)
    return f"{value:016x}"


def fingerprint_distance(first: str, second: str) -> int:
    try:
        return bin(int(first, 16) ^ int(second, 16)).count("1")
    except ValueError:
        return 64
