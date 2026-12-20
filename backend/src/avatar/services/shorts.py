"""Shorts / Clip Studio: local-only vertical clip planning and ffmpeg rendering.

Projects keep an uploaded media copy and clip markers under <AVATAR_HOME>/shorts/. Clip plans
(JSON) and caption SRT export work offline; rendering a 9:16 MP4 uses a local ffmpeg binary and
is refused honestly when ffmpeg is unavailable. No cloud service is called.
"""

from __future__ import annotations

import csv
import io
import json
import os
import re
import shutil
import subprocess
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

MEDIA_TYPES = {
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/mp4": "m4a",
    "audio/ogg": "ogg",
}
TYPE_BY_SUFFIX = {
    "mp4": "video/mp4",
    "webm": "video/webm",
    "mov": "video/quicktime",
    "wav": "audio/wav",
    "mp3": "audio/mpeg",
    "m4a": "audio/mp4",
    "ogg": "audio/ogg",
}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "shorts"


def _files_dir(settings: Settings) -> Path:
    return _root(settings) / "files"


def _gallery_path(settings: Settings) -> Path:
    return _root(settings) / "projects.json"


def _read_projects(settings: Settings) -> list[dict[str, Any]]:
    path = _gallery_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("projects") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_projects(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _gallery_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"projects": items[:100]}, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _replace(settings: Settings, updated: dict[str, Any]) -> dict[str, Any]:
    items = _read_projects(settings)
    for index, item in enumerate(items):
        if item.get("id") == updated.get("id"):
            items[index] = updated
            break
    _write_projects(settings, items)
    return updated


def list_projects(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_projects(settings), key=lambda item: str(item.get("updated_at", "")), reverse=True
    )


def get_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_projects(settings) if item.get("id") == project_id), None)


def media_path(settings: Settings, project_id: str) -> tuple[Path, str]:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    path = _files_dir(settings) / str(project.get("media_filename") or "")
    if not path.is_file():
        raise KeyError("Project not found")
    return path, str(project.get("media_media_type") or "video/mp4")


def render_path(settings: Settings, project_id: str, clip_id: str) -> Path:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    clip = next((item for item in project.get("clips", []) if item.get("id") == clip_id), None)
    if clip is None or not clip.get("rendered"):
        raise KeyError("Rendered clip not found")
    path = _files_dir(settings) / str(clip.get("render_filename") or "")
    if not path.is_file():
        raise KeyError("Rendered clip not found")
    return path


def _ffmpeg_binary(settings: Settings) -> str:
    configured = settings.ffmpeg_path.strip()
    if configured and Path(configured).is_file():
        return configured
    if configured:
        found = shutil.which(configured)
        if found:
            return found
    return shutil.which("ffmpeg") or ""


def ffmpeg_available(settings: Settings) -> bool:
    return bool(_ffmpeg_binary(settings))


def create_project(
    settings: Settings,
    *,
    media_bytes: bytes,
    filename: str,
    media_type: str,
    title: str = "",
    duration_seconds: float = 0.0,
) -> dict[str, Any]:
    if not media_bytes:
        raise ValueError("Media is empty")
    cleaned_type = (media_type or "").split(";")[0].strip().lower()
    suffix = MEDIA_TYPES.get(cleaned_type, "")
    if not suffix:
        suffix = Path(filename or "video.mp4").suffix.lower().lstrip(".")[:6] or "mp4"
        cleaned_type = TYPE_BY_SUFFIX.get(suffix, "video/mp4")
    project_id = _new_id("sh")
    directory = _files_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    media_name = f"{project_id}-source.{suffix}"
    target = directory / media_name
    temp = directory / f".{media_name}.tmp"
    try:
        temp.write_bytes(media_bytes)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    now = _now_iso()
    project: dict[str, Any] = {
        "id": project_id,
        "title": _clean(title, 120) or Path(filename or "Media").stem[:120] or "Clip source",
        "source_filename": filename[:200],
        "media_filename": media_name,
        "media_media_type": cleaned_type,
        "media_bytes": len(media_bytes),
        "duration_seconds": max(0.0, float(duration_seconds or 0.0)),
        "clips": [],
        "transcript": "",
        "transcript_language": "",
        "suggestions": [],
        "chapters": [],
        "speakers": [],
        "scribe": None,
        "ffmpeg_available": ffmpeg_available(settings),
        "label": "Shorts - local",
        "note": (
            "Local-only clip planning: markers, JSON plan and caption SRT export work offline. "
            "Rendering a 9:16 MP4 needs local ffmpeg; without it the render is refused honestly "
            "and the plan still exports. No cloud service is called."
        ),
        "created_at": now,
        "updated_at": now,
        "media_url": f"/api/shorts/projects/{project_id}/media",
        "plan_url": f"/api/shorts/projects/{project_id}/export?format=json",
        "srt_url": f"/api/shorts/projects/{project_id}/export?format=srt",
    }
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    record = next((item for item in items if item.get("id") == project_id), None)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    if record is not None:
        names = [str(record.get("media_filename") or "")]
        names += [str(clip.get("render_filename") or "") for clip in record.get("clips", [])]
        for name in names:
            if name:
                (_files_dir(settings) / name).unlink(missing_ok=True)
    return True


def _sort_clips(clips: list[dict[str, Any]]) -> list[dict[str, Any]]:
    ordered = sorted(clips, key=lambda item: float(item.get("start_seconds") or 0.0))
    for index, clip in enumerate(ordered):
        clip["order"] = index + 1
    return ordered


def add_clip(
    settings: Settings,
    project_id: str,
    *,
    title: str,
    start_seconds: float,
    end_seconds: float,
    caption: str = "",
    suggestion_id: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned_title = _clean(title, 120)
    if not cleaned_title:
        raise ValueError("Clip title cannot be empty")
    start = float(start_seconds)
    end = float(end_seconds)
    if start < 0 or end <= start or end > 86400:
        raise ValueError("Clip times must satisfy 0 <= start < end <= 86400 seconds")
    clips = project.get("clips") if isinstance(project.get("clips"), list) else []
    if len(clips) >= 100:
        raise ValueError("A project can have at most 100 clips")
    clip = {
        "id": _new_id("shc"),
        "order": len(clips) + 1,
        "title": cleaned_title,
        "start_seconds": round(start, 2),
        "end_seconds": round(end, 2),
        "caption": _clean_multiline(caption, 500),
        "rendered": False,
        "render_filename": "",
        "render_url": "",
        "render_bytes": 0,
        "rendered_at": "",
    }
    clips.append(clip)
    project["clips"] = _sort_clips(clips)
    if suggestion_id:
        suggestions = project.get("suggestions")
        if isinstance(suggestions, list):
            project["suggestions"] = [
                item for item in suggestions if str(item.get("id") or "") != suggestion_id
            ]
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return clip


def update_clip(
    settings: Settings,
    project_id: str,
    clip_id: str,
    *,
    title: str | None = None,
    start_seconds: float | None = None,
    end_seconds: float | None = None,
    caption: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    clips = project.get("clips") if isinstance(project.get("clips"), list) else []
    clip = next((item for item in clips if item.get("id") == clip_id), None)
    if clip is None:
        return None
    start = float(clip.get("start_seconds") or 0) if start_seconds is None else float(start_seconds)
    end = float(clip.get("end_seconds") or 0) if end_seconds is None else float(end_seconds)
    if start < 0 or end <= start or end > 86400:
        raise ValueError("Clip times must satisfy 0 <= start < end <= 86400 seconds")
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Clip title cannot be empty")
        clip["title"] = cleaned
    if caption is not None:
        clip["caption"] = _clean_multiline(caption, 500)
    clip["start_seconds"] = round(start, 2)
    clip["end_seconds"] = round(end, 2)
    project["clips"] = _sort_clips(clips)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return clip


def delete_clip(settings: Settings, project_id: str, clip_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    clips = project.get("clips") if isinstance(project.get("clips"), list) else []
    target = next((item for item in clips if item.get("id") == clip_id), None)
    remaining = [item for item in clips if item.get("id") != clip_id]
    if len(remaining) == len(clips):
        return False
    project["clips"] = _sort_clips(remaining)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    if target is not None and target.get("render_filename"):
        (_files_dir(settings) / str(target["render_filename"])).unlink(missing_ok=True)
    return True


def _srt_time(value: float) -> str:
    millis = int(round(max(0.0, value) * 1000))
    hours, rem = divmod(millis, 3600000)
    minutes, rem = divmod(rem, 60000)
    seconds, ms = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{ms:03d}"


def export_plan(settings: Settings, project_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    return {
        "format": "avatar-shorts-plan-v1",
        "exported_at": _now_iso(),
        "note": project.get("note"),
        "project": project,
    }


def export_srt(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    blocks: list[str] = []
    for clip in project.get("clips", []):
        caption = str(clip.get("caption") or "").strip()
        if not caption:
            continue
        blocks.append(
            f"{len(blocks) + 1}\n"
            f"{_srt_time(float(clip.get('start_seconds') or 0))} --> "
            f"{_srt_time(float(clip.get('end_seconds') or 0))}\n{caption}\n"
        )
    return "\n".join(blocks)


def render_clip(settings: Settings, project_id: str, clip_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    clips = project.get("clips") if isinstance(project.get("clips"), list) else []
    clip = next((item for item in clips if item.get("id") == clip_id), None)
    if clip is None:
        return None
    ffmpeg = _ffmpeg_binary(settings)
    if not ffmpeg:
        raise ValueError(
            "Local ffmpeg is needed to render a 9:16 clip. Clip plans and caption SRT export "
            "still work offline."
        )
    source, _media_type = media_path(settings, project_id)
    directory = _files_dir(settings)
    filename = f"{project_id}-{clip_id}-shorts.mp4"
    target = directory / filename
    temp = directory / f".{filename}.tmp.mp4"
    start = float(clip.get("start_seconds") or 0)
    end = float(clip.get("end_seconds") or 0)
    command = [
        ffmpeg,
        "-y",
        "-loglevel",
        "error",
        "-ss",
        str(start),
        "-to",
        str(end),
        "-i",
        str(source),
        "-vf",
        "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-movflags",
        "+faststart",
        str(temp),
    ]
    try:
        result = subprocess.run(command, capture_output=True, timeout=240, check=False)
    except (OSError, subprocess.SubprocessError) as exc:
        temp.unlink(missing_ok=True)
        raise ValueError("Could not run local ffmpeg for this clip") from exc
    if result.returncode != 0 or not temp.is_file() or temp.stat().st_size == 0:
        temp.unlink(missing_ok=True)
        raise ValueError("Local ffmpeg could not render this clip")
    os.replace(temp, target)
    clip.update(
        {
            "rendered": True,
            "render_filename": filename,
            "render_url": f"/api/shorts/projects/{project_id}/clips/{clip_id}/render",
            "render_bytes": target.stat().st_size,
            "rendered_at": _now_iso(),
        }
    )
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return clip


def _split_sentences(text: str) -> list[str]:
    cleaned = " ".join(str(text or "").split())
    if not cleaned:
        return []
    parts = [part.strip() for part in re.split(r"(?<=[.!?])\s+", cleaned) if part.strip()]
    merged: list[str] = []
    for part in parts:
        if merged and len(part) < 30:
            merged[-1] = f"{merged[-1]} {part}"[:500]
        else:
            merged.append(part[:500])
    return merged[:20]


def transcribe_project(settings: Settings, project_id: str, *, voice: Any) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    source, media_type = media_path(settings, project_id)
    filename = str(project.get("source_filename") or source.name)
    result = voice.transcribe(source.read_bytes(), filename=filename, content_type=media_type)
    text = " ".join(str(result.get("text") or "").split())
    if not text:
        raise ValueError("No speech was recognized in this media")
    sentences = _split_sentences(text)
    if not sentences:
        raise ValueError("No speech was recognized in this media")
    duration = float(project.get("duration_seconds") or 0)
    if duration <= 0:
        result_duration = result.get("duration_seconds")
        try:
            duration = float(result_duration or 0)
        except (TypeError, ValueError):
            duration = 0.0
    if duration <= 0:
        duration = float(max(len(sentences) * 4, 8))
    total_chars = sum(len(sentence) + 1 for sentence in sentences)
    suggestions: list[dict[str, Any]] = []
    cursor = 0.0
    for index, sentence in enumerate(sentences):
        share = (len(sentence) + 1) / max(1, total_chars)
        start = round(duration * cursor, 2)
        cursor += share
        end = round(duration * min(1.0, cursor), 2)
        if end <= start:
            end = round(min(duration, start + 1.0), 2)
            start = max(0.0, round(end - 1.0, 2))
        words = sentence.split()
        title = " ".join(words[:6])[:120] or f"Clip {index + 1}"
        suggestions.append(
            {
                "id": _new_id("shs"),
                "order": index + 1,
                "title": title,
                "start_seconds": start,
                "end_seconds": end,
                "caption": sentence[:500],
            }
        )
    project["transcript"] = text[:20000]
    project["transcript_language"] = str(result.get("language") or "")
    project["suggestions"] = suggestions
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def scribe_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scribe_analyze

    project = get_project(settings, project_id)
    if project is None:
        return None
    text = str(project.get("transcript") or "").strip()
    if not text:
        clips = project.get("clips") if isinstance(project.get("clips"), list) else []
        captions = [
            str(clip.get("caption") or "").strip()
            for clip in clips
            if isinstance(clip, dict) and str(clip.get("caption") or "").strip()
        ]
        if not captions:
            suggestions = project.get("suggestions") if isinstance(project.get("suggestions"), list) else []
            captions = [
                str(item.get("caption") or "").strip()
                for item in suggestions
                if isinstance(item, dict) and str(item.get("caption") or "").strip()
            ]
        text = "\n".join(captions)
    if not text.strip():
        raise ValueError("Transcribe the media or add clips with captions before scribing")
    result = scribe_analyze(text)
    project["scribe"] = result
    project["chapters"] = result.get("chapters", [])
    project["speakers"] = result.get("speakers", [])
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def create_dub_from_project(
    settings: Settings,
    project_id: str,
    *,
    target_language: str,
    llm: Any = None,
) -> dict[str, Any] | None:
    """Create a Dub Studio job from the project transcript or clip captions (English source)."""
    from avatar.services.creator_studios import create_dub_job

    project = get_project(settings, project_id)
    if project is None:
        return None
    script = str(project.get("transcript") or "").strip()
    if not script:
        clips = project.get("clips") if isinstance(project.get("clips"), list) else []
        ordered_clips = sorted(
            [item for item in clips if isinstance(item, dict)],
            key=lambda item: (
                float(item.get("start_seconds") or 0),
                int(item.get("order") or 0),
            ),
        )
        captions = [
            str(clip.get("caption") or "").strip()
            for clip in ordered_clips
            if str(clip.get("caption") or "").strip()
        ]
        if not captions:
            suggestions = (
                project.get("suggestions") if isinstance(project.get("suggestions"), list) else []
            )
            ordered_suggestions = sorted(
                [item for item in suggestions if isinstance(item, dict)],
                key=lambda item: float(item.get("start_seconds") or 0),
            )
            captions = [
                str(item.get("caption") or "").strip()
                for item in ordered_suggestions
                if str(item.get("caption") or "").strip()
            ]
        script = "\n".join(captions)
    if not script.strip():
        raise ValueError(
            "Transcribe this clip or add clip captions before creating a dub job"
        )
    return create_dub_job(
        settings,
        title=f"{project.get('title') or 'Shorts'} dub",
        source_language="en",
        target_language=target_language,
        script=script,
        voice_id="default",
        llm=llm,
    )


def clear_suggestions(settings: Settings, project_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if project.get("suggestions"):
        project["suggestions"] = []
        project["updated_at"] = _now_iso()
        return _replace(settings, project)
    return project


def import_srt_suggestions(
    settings: Settings, project_id: str, srt_text: str
) -> dict[str, Any] | None:
    from avatar.services.audio_description import parse_srt

    project = get_project(settings, project_id)
    if project is None:
        return None
    parsed = parse_srt(srt_text)
    if len(parsed) > 100:
        raise ValueError("SRT has too many cues for clip suggestions (maximum 100)")
    suggestions: list[dict[str, Any]] = []
    for index, cue in enumerate(parsed):
        text = str(cue.get("text") or "").strip()
        words = text.split()
        title = " ".join(words[:6])[:120] or f"Clip {index + 1}"
        suggestions.append(
            {
                "id": _new_id("shs"),
                "order": index + 1,
                "title": title,
                "start_seconds": cue["start_seconds"],
                "end_seconds": cue["end_seconds"],
                "caption": text[:500],
            }
        )
    project["suggestions"] = suggestions
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def export_csv(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    clips = project.get("clips") if isinstance(project.get("clips"), list) else []
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["order", "start_seconds", "end_seconds", "title", "caption", "rendered"])
    for index, clip in enumerate(clips):
        writer.writerow(
            [
                clip.get("order", index + 1),
                clip.get("start_seconds", 0),
                clip.get("end_seconds", 0),
                clip.get("title", ""),
                clip.get("caption", ""),
                "yes" if clip.get("rendered") else "no",
            ]
        )
    return buffer.getvalue()


def _demo_visual_caption(index: int, frame: Any) -> str:
    try:
        small = frame.resize((1, 1))
        r, g, b = small.getpixel((0, 0))[:3]
        if max(r, g, b) - min(r, g, b) < 22:
            tone = "neutral tones"
        elif r >= g and r >= b:
            tone = "warm tones"
        elif b >= r and b >= g:
            tone = "cool blue tones"
        else:
            tone = "green tones"
        brightness = (r + g + b) / 3
        light = "bright" if brightness > 165 else ("dark" if brightness < 75 else "mid-lit")
        return f"Scene {index}: {light} frame with {tone}."
    except Exception:
        return f"Scene {index}."


def analyze_visual_suggestions(settings: Settings, project_id: str) -> dict[str, Any] | None:
    from avatar.services import look as look_service

    project = get_project(settings, project_id)
    if project is None:
        return None
    source, _media_type = media_path(settings, project_id)
    suffix = source.suffix.lower().lstrip(".")[:6] or "mp4"
    frames = look_service._extract_video_frames(settings, source.read_bytes(), suffix)
    if not frames:
        raise ValueError(
            "Visual analysis needs local ffmpeg to sample frames from this video; "
            "the transcript-based suggestions still work offline with local STT."
        )
    duration = float(project.get("duration_seconds") or 0)
    if duration <= 0:
        duration = float(len(frames) * 4)
    count = len(frames)
    span = duration / max(1, count)
    suggestions: list[dict[str, Any]] = []
    for index, frame in enumerate(frames):
        start = round(index * span, 2)
        end = round(min(duration, (index + 1) * span), 2)
        if end <= start:
            end = round(start + 1.0, 2)
        caption = _demo_visual_caption(index + 1, frame)
        suggestions.append({
            "id": _new_id("shs"),
            "order": index + 1,
            "title": f"Scene {index + 1}",
            "start_seconds": start,
            "end_seconds": end,
            "caption": caption[:500],
        })
    project["suggestions"] = suggestions
    project["visual_analysis_note"] = (
        "Local demo visual analysis from sampled frames (brightness and palette); "
        "connect a local vision model for richer descriptions."
    )
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def export_pack(settings: Settings, project_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    clips = project.get("clips") if isinstance(project.get("clips"), list) else []
    srt = export_srt(settings, project_id) or ""
    transcript = str(project.get("transcript") or "")
    if not transcript:
        transcript = "\n".join(str(clip.get("caption") or "") for clip in clips if clip.get("caption"))
    return {
        "format": "avatar-shorts-share-pack-v1",
        "project_id": project_id,
        "title": project.get("title", "Shorts"),
        "exported_at": _now_iso(),
        "label": "Local share pack",
        "note": "Share pack assembled locally; generated clips and captions remain labelled where media allows.",
        "clips": clips,
        "srt": srt,
        "transcript": transcript,
        "dub_script": transcript,
        "dub_note": "Paste this script into Dub Studio to translate and voice it in another language.",
        "dub_url": "/studios/dub",
    }
