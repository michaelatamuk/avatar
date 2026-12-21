"""Avatar 3D: single-photo static GLB models via the local Sculpt worker and an honest rig gate.

Static 3D head/body GLB export reuses the local Sculpt (TripoSR) worker through
sculpt_service.create_model(mode="model"). Rigged 3D avatars and 3D avatar clips need a local
avatar-3d worker (PIFuHD / ECON / TeCH / SMPL-X); when it is absent this service says so
honestly and never fakes a rig or animation. Records live under ~/.avatar/avatar-3d and
reference the GLB/preview files produced by Sculpt.
"""

from __future__ import annotations

import io
import json
import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image

from avatar.config import Settings
from avatar.services import sculpt as sculpt_service
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

LABEL = "Local avatar 3D (portrait to static GLB)"
NOTE = (
    "Single-photo 3D head/body and rigged animation need a local avatar-3d worker "
    "(PIFuHD/ECON/TeCH/SMPL-X); static GLB models use the local TripoSR sculpt worker when "
    "available, otherwise creation returns an honest 422."
)
CREATE_MESSAGE = "3D avatar model generation needs local TripoSR sculpt worker; no fake 3D model was produced."
RIGGED_NOTE = "Rigged 3D avatar animation needs local avatar-3d worker (PIFuHD/ECON/TeCH/SMPL-X); no fake rig or animated avatar clip is produced."
VIEWER_NOTE = (
    "Viewer/export: static GLB download and source-portrait preview only; a live rigged 3D viewer and animated 3D avatar clips need a local avatar-3d worker."
)
HEURISTIC_LABEL = "Local 2.5D avatar animation (landmark warp heuristic)"
HEURISTIC_NOTE = (
    "Local 2.5D avatar animation heuristic: portrait head sway and periodic blinks using MediaPipe landmarks + OpenCV + ffmpeg; "
    "this is not a rigged 3D mesh animation (PIFuHD/ECON/TeCH/SMPL-X)."
)
HEURISTIC_VIEWER_NOTE = (
    "Viewer/export: static GLB download, source-portrait preview and local 2.5D animated MP4 clips (heuristic); "
    "true rigged 3D mesh viewers need a local rigged-avatar model."
)
CLIP_ID_RE = re.compile(r"^avc-[a-f0-9]{10}$")
MODEL_ID_RE = re.compile(r"^av3d-[a-f0-9]{12}$")


class Avatar3DUnavailable(RuntimeError):
    """Raised when a 3D avatar model cannot be created on this machine."""


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def sculpt_worker_status(settings: Settings) -> dict[str, Any]:
    return sculpt_service.worker_status(settings)


def rigged_worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "avatar3d")
    status["worker_avatar3d_available"] = bool(status.pop("worker_available"))
    return status


def _statuses(settings: Settings) -> tuple[dict[str, Any], dict[str, Any], bool, bool]:
    sculpt_worker = sculpt_worker_status(settings)
    rigged_worker = rigged_worker_status(settings)
    sculpt_available = bool(sculpt_worker.get("worker_sculpt_available"))
    rigged_available = bool(rigged_worker.get("worker_avatar3d_available"))
    return sculpt_worker, rigged_worker, sculpt_available, rigged_available


def info(settings: Settings) -> dict[str, Any]:
    sculpt_worker, rigged_worker, sculpt_available, rigged_available = _statuses(settings)
    note = (
        "Local avatar-3d worker advertises the 2.5D avatar animation heuristic (MediaPipe landmark warp + ffmpeg); "
        "static GLB models come from the TripoSR sculpt worker. True rigged 3D mesh animation needs PIFuHD/ECON/TeCH/SMPL-X."
        if rigged_available
        else NOTE
    )
    viewer_note = HEURISTIC_VIEWER_NOTE if rigged_available else VIEWER_NOTE
    rigged_note = HEURISTIC_NOTE if rigged_available else RIGGED_NOTE
    return {
        "label": LABEL,
        "local_only": True,
        "worker_required": True,
        "available": rigged_available,
        "fallback_available": sculpt_available,
        "sculpt_available": sculpt_available,
        "rigged_avatar_available": rigged_available,
        "static_glb_available": sculpt_available,
        "needs_local_sculpt_worker": not sculpt_available,
        "needs_local_avatar3d_worker": not rigged_available,
        "worker": {
            "sculpt": sculpt_worker,
            "avatar3d": rigged_worker,
        },
        "worker_sculpt_available": sculpt_available,
        "worker_avatar3d_available": rigged_available,
        "optional_engine": (
            "Local 2.5D avatar animation heuristic (MediaPipe + OpenCV + ffmpeg) on the loopback worker"
            if rigged_available
            else "PIFuHD / ECON / TeCH / SMPL-X fitting on the local avatar-3d worker (optional, not enabled)"
        ),
        "viewer": {
            "available": True,
            "kind": "static-glb-download+portrait-preview" if not rigged_available else "static-glb-download+portrait-preview+2.5d-animated-mp4",
            "rigged_animation": rigged_available,
            "rigged_animation_kind": "2.5d-heuristic" if rigged_available else "none",
            "rigged_worker_available": rigged_available,
            "note": viewer_note,
        },
        "viewer_note": viewer_note,
        "rigged_note": rigged_note,
        "create_message": CREATE_MESSAGE,
        "note": note,
        "endpoints": [
            "GET /api/avatar-3d/info",
            "GET /api/avatar-3d/models",
            "POST /api/avatar-3d/models",
            "GET /api/avatar-3d/clips",
            "POST /api/avatar-3d/clips",
            "GET /api/avatar-3d/clips/{clip_id}",
        ],
    }


def _root(settings: Settings) -> Path:
    return settings.home / "avatar-3d"


def _gallery_path(settings: Settings) -> Path:
    return _root(settings) / "models.json"


def _read_gallery(settings: Settings) -> list[dict[str, Any]]:
    path = _gallery_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("models") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_gallery(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _gallery_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"models": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_models(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_read_gallery(settings), key=lambda item: str(item.get("created_at", "")), reverse=True)


def get_model(settings: Settings, model_id: str) -> dict[str, Any] | None:
    if not MODEL_ID_RE.match(str(model_id or "")):
        return None
    return next((item for item in _read_gallery(settings) if item.get("id") == model_id), None)


def _validate_portrait(image_bytes: bytes) -> tuple[int, int, bytes]:
    if not image_bytes:
        raise ValueError("Upload a portrait photo to create a 3D avatar")
    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            source.load()
            original = source.convert("RGB")
    except Exception as exc:
        raise ValueError("Upload is not a valid image") from exc
    if max(original.size) > 6000:
        raise ValueError("Photo is larger than 6000 px")
    buffer = io.BytesIO()
    original.save(buffer, format="PNG")
    return original.size[0], original.size[1], buffer.getvalue()


def create_model(settings: Settings, *, image_bytes: bytes) -> dict[str, Any]:
    width, height, portrait_png = _validate_portrait(image_bytes)
    sculpt_worker, rigged_worker, sculpt_available, rigged_available = _statuses(settings)
    if not sculpt_available:
        raise Avatar3DUnavailable(CREATE_MESSAGE)
    try:
        sculpt_record = sculpt_service.create_model(settings, image_bytes=portrait_png, mode="model")
    except ValueError as exc:
        raise Avatar3DUnavailable(str(exc)) from exc
    if not isinstance(sculpt_record, dict) or str(sculpt_record.get("format") or "").lower() != "glb":
        raise Avatar3DUnavailable("Local TripoSR sculpt worker did not return a valid GLB model; no fake 3D avatar was stored.")
    model_id = f"av3d-{uuid.uuid4().hex[:12]}"
    download_url = str(sculpt_record.get("download_url") or "")
    original_url = str(sculpt_record.get("original_url") or "")
    record: dict[str, Any] = {
        "id": model_id,
        "created_at": _now_iso(),
        "label": "AI-generated 3D",
        "local_only": True,
        "format": "glb",
        "media_type": str(sculpt_record.get("media_type") or "model/gltf-binary"),
        "filename": str(sculpt_record.get("filename") or f"{sculpt_record.get('id', model_id)}.glb"),
        "bytes": int(sculpt_record.get("bytes") or 0),
        "width": int(sculpt_record.get("width") or width),
        "height": int(sculpt_record.get("height") or height),
        "sculpt_model_id": str(sculpt_record.get("id") or ""),
        "sculpt_generator": str(sculpt_record.get("generator") or "worker-model"),
        "sculpt_model": str(sculpt_record.get("model") or (sculpt_worker.get("worker_model") or "triposr")),
        "glb_url": download_url,
        "download_url": download_url,
        "preview_url": original_url,
        "original_url": original_url,
        "rigged": False,
        "rigged_available": rigged_available,
        "rigged_note": HEURISTIC_NOTE if rigged_available else RIGGED_NOTE,
        "note": (
            "Static 3D avatar GLB generated locally by the TripoSR sculpt worker; local 2.5D animated MP4 clips are available via the heuristic worker."
            if rigged_available
            else "Static 3D avatar GLB generated locally by the TripoSR sculpt worker; rigged animation needs local avatar-3d worker."
        ),
    }
    items = _read_gallery(settings)
    items.insert(0, record)
    _write_gallery(settings, items)
    return {**record, "worker_rigged_available": rigged_available, "worker_model": str(rigged_worker.get("worker_model") or "")}


def _clips_dir(settings: Settings) -> Path:
    return _root(settings) / "clips"


def _clips_records_path(settings: Settings) -> Path:
    return _root(settings) / "clips.json"


def _read_clips(settings: Settings) -> list[dict[str, Any]]:
    path = _clips_records_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("clips") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_clips(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _clips_records_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps({"clips": items[:100]}, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_clips(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_read_clips(settings), key=lambda item: str(item.get("created_at", "")), reverse=True)


def clip_path(settings: Settings, clip_id: str) -> Path:
    if not CLIP_ID_RE.match(str(clip_id or "")):
        raise KeyError("Avatar 3D clip not found")
    path = _clips_dir(settings) / f"{clip_id}.mp4"
    if not path.is_file():
        raise KeyError("Avatar 3D clip not found")
    return path


def create_clip(settings: Settings, *, image_bytes: bytes, prompt: str = "") -> dict[str, Any]:
    width, height, portrait_png = _validate_portrait(image_bytes)
    rigged_worker = rigged_worker_status(settings)
    if not bool(rigged_worker.get("worker_avatar3d_available")):
        raise Avatar3DUnavailable(RIGGED_NOTE)
    base_url = worker_base_url(settings)
    if not base_url:
        raise Avatar3DUnavailable(RIGGED_NOTE)
    import httpx

    cleaned_prompt = " ".join(str(prompt or "").split())[:300]
    try:
        with httpx.Client(timeout=max(120.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/avatar3d",
                files={"image": ("portrait.png", portrait_png, "image/png")},
                data={"prompt": cleaned_prompt},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        raise Avatar3DUnavailable(f"Local avatar-3d worker is unreachable ({exc.__class__.__name__}); no fake animated avatar clip was produced.") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise Avatar3DUnavailable(detail or f"Local avatar-3d worker returned HTTP {response.status_code}; no fake animated avatar clip was produced.")
    output = response.content
    if len(output) < 100:
        raise Avatar3DUnavailable("Local avatar-3d worker returned no animation; no fake animated avatar clip was produced.")
    clip_id = f"avc-{uuid.uuid4().hex[:10]}"
    directory = _clips_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{clip_id}.mp4"
    temp = directory / f".{clip_id}.tmp"
    try:
        temp.write_bytes(output)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    record: dict[str, Any] = {
        "id": clip_id,
        "filename": f"{clip_id}.mp4",
        "prompt": cleaned_prompt,
        "width": width,
        "height": height,
        "bytes": len(output),
        "format": "mp4",
        "video_url": f"/api/avatar-3d/clips/{clip_id}",
        "download_url": f"/api/avatar-3d/clips/{clip_id}?download=1",
        "label": HEURISTIC_LABEL,
        "note": HEURISTIC_NOTE,
        "local_only": True,
        "created_at": _now_iso(),
    }
    _write_clips(settings, [record, *_read_clips(settings)])
    return record
