"""Mirror: local motion check for uploaded images/videos.

This is a simple, honest frame-difference pass using local ffmpeg frame sampling (shared with
Look) and Pillow. It reports motion scores and changed-pixel regions between sampled frames.
Real-time face/hand tracking needs a local MediaPipe/worker and is not performed here.
"""

from __future__ import annotations

import io
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image

from avatar.config import Settings
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

VIDEO_SUFFIXES = {".mp4": "mp4", ".webm": "webm", ".mov": "mov"}
IMAGE_SUFFIXES = {".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".webp": "webp"}
GRID_W, GRID_H = 64, 48
PIXEL_THRESHOLD = 18


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "mirror")
    status["worker_tracking_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = _worker_status(settings)
    tracking_available = bool(worker["worker_tracking_available"])
    return {
        "label": "Local frame-difference motion check",
        "local_only": True,
        "upload_images": True,
        "upload_videos": True,
        "worker": worker,
        "tracking_available": tracking_available,
        "note": (
            "Mirror samples frames locally and compares simple frame differences to estimate motion and changed regions. "
            "A local MediaPipe FaceLandmarker/HandLandmarker/PoseLandmarker worker adds face presence, eye-contact proxy, "
            "head-pose heuristics, hand presence and pose body keypoints; body transfer and real-time tracking are not performed here."
            if tracking_available
            else "Mirror samples frames locally and compares simple frame differences to estimate motion and changed regions. "
            "It does not perform face/hand tracking or body transfer; real-time face/hand tracking needs a local MediaPipe/worker."
        ),
    }


def _worker_tracking(
    settings: Settings,
    file_bytes: bytes,
    filename: str,
    media_type: str,
    is_video: bool,
) -> dict[str, Any] | None:
    worker = _worker_status(settings)
    if not worker["worker_tracking_available"]:
        return None
    base_url = worker_base_url(settings)
    if not base_url:
        return None
    import httpx

    try:
        with httpx.Client(timeout=max(60.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/sense/face",
                files={"media": (filename or "media.png", file_bytes, media_type or "application/octet-stream")},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        return {"available": False, "error": f"Local face-tracking worker is unreachable ({exc.__class__.__name__})"}
    if response.status_code != 200:
        return {"available": False, "error": f"Local face-tracking worker returned HTTP {response.status_code}"}
    try:
        payload = response.json()
    except ValueError:
        return {"available": False, "error": "Local face-tracking worker returned an invalid response"}
    if not isinstance(payload, dict):
        return {"available": False, "error": "Local face-tracking worker returned an invalid response"}
    payload["available"] = True
    return payload


def _motion_level(score: int) -> str:
    if score < 2:
        return "still"
    if score < 10:
        return "gentle"
    if score < 25:
        return "noticeable"
    return "strong"


def _frame_pair_metrics(first: Image.Image, second: Image.Image) -> dict[str, Any]:
    width, height = first.size
    if second.size != first.size:
        second = second.resize(first.size)
    a = first.convert("L").resize((GRID_W, GRID_H))
    b = second.convert("L").resize((GRID_W, GRID_H))
    pa = a.tobytes()
    pb = b.tobytes()
    diffs = [abs(x - y) for x, y in zip(pa, pb, strict=False)]
    mean_diff = sum(diffs) / max(1, len(diffs))
    changed = [(index % GRID_W, index // GRID_W) for index, value in enumerate(diffs) if value > PIXEL_THRESHOLD]
    ratio = len(changed) / float(GRID_W * GRID_H)
    bbox: list[int] | None = None
    if changed:
        xs = [cell[0] for cell in changed]
        ys = [cell[1] for cell in changed]
        sx = width / float(GRID_W)
        sy = height / float(GRID_H)
        bbox = [
            int(min(xs) * sx),
            int(min(ys) * sy),
            int((max(xs) + 1) * sx),
            int((max(ys) + 1) * sy),
        ]
    return {
        "motion_score": max(0, min(100, int(round(mean_diff * 3.5)))),
        "mean_diff": round(mean_diff, 2),
        "changed_ratio": round(ratio, 3),
        "changed_bbox": bbox,
    }


def _analyze_image(data: bytes, filename: str) -> dict[str, Any]:
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.load()
            width, height = image.size
            mode = image.mode
    except Exception as exc:
        raise ValueError("File is not a readable image") from exc
    return {
        "id": f"mir-{uuid.uuid4().hex[:10]}",
        "kind": "image",
        "filename": filename,
        "size_bytes": len(data),
        "width": width,
        "height": height,
        "mode": mode,
        "frames_sampled": 1,
        "motion_score": 0,
        "motion_level": "not_applicable",
        "motion_regions": [],
        "label": "Local frame-difference motion check",
        "note": (
            "Single image: dimensions read locally with Pillow, no motion to measure. "
            "Upload a video to sample frames and estimate motion with frame differences. "
            "Real-time face/hand tracking needs a local MediaPipe/worker."
        ),
        "created_at": _now_iso(),
    }


def _analyze_video(settings: Settings, data: bytes, filename: str, suffix: str) -> dict[str, Any]:
    from avatar.services import look as look_service

    ffmpeg = look_service._ffmpeg(settings)
    if not ffmpeg:
        raise ValueError(
            "Mirror video motion check needs local ffmpeg to sample frames; ffmpeg was not "
            "found on this machine. Upload an image instead or configure AVATAR_FFMPEG_PATH."
        )
    frames = look_service._extract_video_frames(settings, data, suffix)
    if not frames:
        raise ValueError("Could not sample frames from this video with local ffmpeg")
    width, height = frames[0].size
    pairs: list[dict[str, Any]] = []
    for index in range(len(frames) - 1):
        metrics = _frame_pair_metrics(frames[index], frames[index + 1])
        pairs.append({"pair": [index + 1, index + 2], **metrics})
    if pairs:
        overall = int(round(sum(item["motion_score"] for item in pairs) / len(pairs)))
        level = _motion_level(overall)
    else:
        overall = 0
        level = "unmeasured"
    regions = [item["changed_bbox"] for item in pairs if item["changed_bbox"]]
    return {
        "id": f"mir-{uuid.uuid4().hex[:10]}",
        "kind": "video",
        "filename": filename,
        "size_bytes": len(data),
        "width": width,
        "height": height,
        "frames_sampled": len(frames),
        "motion_score": overall,
        "motion_level": level,
        "motion_regions": regions,
        "pairs": pairs,
        "label": "Local frame-difference motion check",
        "note": (
            "Simple frame-difference motion score and changed-pixel bounding boxes between "
            "sampled frames. Real-time face/hand tracking needs a local MediaPipe/worker and "
            "is not performed here."
        ),
        "created_at": _now_iso(),
    }


def analyze(
    settings: Settings,
    *,
    file_bytes: bytes,
    filename: str,
    media_type: str = "",
) -> dict[str, Any]:
    if not file_bytes:
        raise ValueError("Upload a video or image to analyze")
    if len(file_bytes) > settings.max_audio_upload_bytes:
        raise ValueError("Upload is too large")
    clean_name = Path(filename or "upload").name[:200] or "upload"
    suffix = Path(clean_name).suffix.lower()
    ctype = (media_type or "").split(";")[0].strip().lower()
    if suffix in VIDEO_SUFFIXES or ctype in {"video/mp4", "video/webm", "video/quicktime"}:
        video_suffix = VIDEO_SUFFIXES.get(suffix)
        if not video_suffix:
            video_suffix = {
                "video/mp4": "mp4",
                "video/webm": "webm",
                "video/quicktime": "mov",
            }.get(ctype, "")
        if not video_suffix:
            raise ValueError("Video must be MP4, WebM or MOV")
        result = _analyze_video(settings, file_bytes, clean_name, video_suffix)
        is_video = True
    elif suffix in IMAGE_SUFFIXES or ctype.startswith("image/"):
        result = _analyze_image(file_bytes, clean_name)
        is_video = False
    else:
        raise ValueError("Upload an image (PNG, JPEG, WebP) or a video (MP4, WebM, MOV)")
    tracking = _worker_tracking(settings, file_bytes, clean_name, media_type, is_video)
    if tracking is not None:
        result["tracking"] = tracking
    return result
