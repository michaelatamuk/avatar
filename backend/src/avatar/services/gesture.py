"""Gesture: worker-gated gesture clips (no fake body motion).

Gesture clip generation needs a local gesture worker with an installed gesture model. When the
local worker does not advertise the "gesture" capability this service refuses honestly instead
of fabricating body motion.
"""

from __future__ import annotations

import io
import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
from PIL import Image

from avatar.config import Settings
from avatar.services.local_worker import (
    worker_base_url,
    worker_capability,
    worker_headers,
)


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "gesture")
    status["worker_gesture_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    note = (
        "Gesture clip generation needs local gesture worker with an installed gesture model "
        "(e.g. EMAGE/TalkSHOW). No fake body motion is produced when it is unavailable."
        if not worker["worker_gesture_available"]
        else (
            "Local heuristic gesture animation: MediaPipe Pose landmarks drive an OpenCV arm/body warp "
            "and audio-envelope motion; clips are generated locally. This is not a neural EMAGE/TalkSHOW model."
        )
    )
    return {
        "label": "Local heuristic gesture clips" if worker["worker_gesture_available"] else "Worker-gated gesture clips",
        "local_only": True,
        "available": bool(worker["worker_gesture_available"]),
        "heuristic_available": bool(worker["worker_gesture_available"]),
        "neural_model_available": False,
        "needs_local_gesture_worker": not bool(worker["worker_gesture_available"]),
        "worker": worker,
        "note": note,
    }


def _clips_dir(settings: Settings) -> Path:
    return settings.home / "gesture" / "clips"


def _validate_photo(photo_bytes: bytes) -> None:
    if not photo_bytes:
        raise ValueError("Photo is empty")
    try:
        with Image.open(io.BytesIO(photo_bytes)) as image:
            image.verify()
    except Exception as exc:
        raise ValueError("Photo is not a readable image") from exc


def _call_worker_gesture(
    settings: Settings,
    *,
    photo_bytes: bytes,
    filename: str,
    media_type: str,
    audio_bytes: bytes,
    audio_filename: str,
    audio_type: str,
) -> bytes:
    base_url = worker_base_url(settings)
    if not base_url:
        raise RuntimeError("Gesture clip generation needs local gesture worker on this machine; no fake body motion was produced")
    files: dict[str, tuple[str, bytes, str]] = {
        "photo": (filename or "photo.png", photo_bytes, media_type or "image/png"),
    }
    if audio_bytes:
        files["audio"] = (
            audio_filename or "audio.wav",
            audio_bytes,
            audio_type or "audio/wav",
        )
    try:
        with httpx.Client(timeout=settings.worker_timeout_seconds) as client:
            response = client.post(f"{base_url}/v1/gesture", files=files, headers=worker_headers(settings))
    except httpx.HTTPError as exc:
        raise RuntimeError(f"Local gesture worker is unreachable ({exc.__class__.__name__}); no fake body motion was produced") from exc
    if response.status_code != 200:
        detail = ""
        try:
            body = response.json()
            if isinstance(body, dict) and isinstance(body.get("detail"), str):
                detail = body["detail"]
        except ValueError:
            detail = ""
        if not detail:
            detail = f"Local gesture worker returned HTTP {response.status_code}"
        if "needs local gesture worker" not in detail.lower():
            detail = f"{detail} - gesture clip generation needs local gesture worker"
        raise RuntimeError(detail[:400])
    video = response.content
    if not video:
        raise RuntimeError("Local gesture worker returned empty video; no fake body motion was produced")
    return video


def create_clip(
    settings: Settings,
    *,
    photo_bytes: bytes,
    filename: str = "photo.png",
    media_type: str = "image/png",
    audio_bytes: bytes = b"",
    audio_filename: str = "",
    audio_type: str = "",
) -> dict[str, Any]:
    _validate_photo(photo_bytes)
    if len(photo_bytes) > settings.max_upload_bytes:
        raise ValueError("Photo is too large")
    if audio_bytes and len(audio_bytes) > settings.max_audio_upload_bytes:
        raise ValueError("Audio is too large")
    worker = worker_status(settings)
    if not worker["worker_gesture_available"]:
        raise RuntimeError("Gesture clip generation needs local gesture worker; no fake body motion was produced")
    video = _call_worker_gesture(
        settings,
        photo_bytes=photo_bytes,
        filename=filename,
        media_type=media_type,
        audio_bytes=audio_bytes,
        audio_filename=audio_filename,
        audio_type=audio_type,
    )
    directory = _clips_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    clip_id = f"gst-{uuid.uuid4().hex[:10]}"
    target = directory / f"{clip_id}.mp4"
    temp = directory / f".{clip_id}.tmp"
    try:
        temp.write_bytes(video)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    return {
        "id": clip_id,
        "filename": (filename or "photo.png")[:200],
        "audio_provided": bool(audio_bytes),
        "video_url": f"/api/gesture/clips/{clip_id}",
        "bytes": len(video),
        "label": "Local heuristic gesture clip (landmark arm/body warp)",
        "note": (
            "Generated locally from a single photo with MediaPipe Pose landmarks, an OpenCV arm/body warp and "
            "audio-envelope motion; this is a 2D heuristic, not a rigged neural body/gesture model (EMAGE/TalkSHOW); no cloud call."
        ),
        "created_at": _now_iso(),
    }


def clip_path(settings: Settings, clip_id: str) -> Path:
    if not re.fullmatch(r"gst-[a-z0-9]+", clip_id):
        raise KeyError(clip_id)
    path = _clips_dir(settings) / f"{clip_id}.mp4"
    if not path.is_file():
        raise KeyError(clip_id)
    return path
