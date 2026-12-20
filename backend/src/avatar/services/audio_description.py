"""Audio Description Studio: local-only timed descriptions, SRT and TTS narration track.

Projects store an uploaded video copy and timed description cues under
<AVATAR_HOME>/audio-description/. SRT export is plain text. Narration uses the local VoiceClient
(local worker or built-in demo TTS) and places each cue's audio at its start time in a WAV
description track. No cloud service is called.
"""

from __future__ import annotations

import array
import csv
import io
import json
import os
import re
import shutil
import subprocess
import textwrap
import uuid
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from avatar.config import Settings

VIDEO_TYPES = {
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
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
    return settings.home / "audio-description"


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
            json.dumps({"projects": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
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


def video_path(settings: Settings, project_id: str) -> tuple[Path, str]:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    path = _files_dir(settings) / str(project.get("video_filename") or "")
    if not path.is_file():
        raise KeyError("Project not found")
    return path, str(project.get("video_media_type") or "video/mp4")


def narration_path(settings: Settings, project_id: str) -> Path:
    project = get_project(settings, project_id)
    if project is None or not project.get("narration_ready"):
        raise KeyError("Narration not found")
    path = _files_dir(settings) / f"{project_id}-narration.wav"
    if not path.is_file():
        raise KeyError("Narration not found")
    return path


def create_project(
    settings: Settings,
    *,
    video_bytes: bytes,
    filename: str,
    media_type: str,
    title: str = "",
    duration_seconds: float = 0.0,
) -> dict[str, Any]:
    if not video_bytes:
        raise ValueError("Video is empty")
    suffix = VIDEO_TYPES.get(media_type.lower(), "")
    if not suffix:
        suffix = Path(filename or "video.mp4").suffix.lower().lstrip(".")[:6] or "mp4"
        media_type = {
            "mp4": "video/mp4",
            "webm": "video/webm",
            "mov": "video/quicktime",
        }.get(suffix, "video/mp4")
    project_id = _new_id("ad")
    directory = _files_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    video_name = f"{project_id}-video.{suffix}"
    target = directory / video_name
    temp = directory / f".{video_name}.tmp"
    try:
        temp.write_bytes(video_bytes)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    cleaned_title = _clean(title, 120) or Path(filename or "Video").stem[:120] or "Video"
    now = _now_iso()
    project: dict[str, Any] = {
        "id": project_id,
        "title": cleaned_title,
        "video_filename": video_name,
        "video_media_type": media_type,
        "video_bytes": len(video_bytes),
        "duration_seconds": max(0.0, float(duration_seconds or 0.0)),
        "cues": [],
        "notes": "",
        "scan": None,
        "label": "Synthetic narration",
        "note": (
            "Local-only audio description: cues are written or edited by you, SRT is exported "
            "locally, and narration is synthesized with the local TTS voice. The narration track "
            "is not muxed into the video yet - play both together or combine them in an editor."
        ),
        "narration_ready": False,
        "narration_url": "",
        "narration_bytes": 0,
        "narration_duration_seconds": 0.0,
        "narration_rendered_at": "",
        "narration_language": "en",
        "narration_voice_id": "default",
        "narration_note": "",
        "muxed_ready": False,
        "muxed_filename": "",
        "muxed_url": "",
        "muxed_bytes": 0,
        "muxed_rendered_at": "",
        "muxed_note": "",
        "created_at": now,
        "updated_at": now,
        "video_url": f"/api/audio-description/projects/{project_id}/video",
        "srt_url": f"/api/audio-description/projects/{project_id}/srt",
    }
    items = _read_projects(settings)
    items.insert(0, project)
    _write_projects(settings, items)
    return project


def update_project(
    settings: Settings, project_id: str, *, title: str | None = None
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Title cannot be empty")
        project["title"] = cleaned
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def scan_into_project(
    settings: Settings,
    project_id: str,
    *,
    file_bytes: bytes,
    filename: str,
    media_type: str,
    replace: bool = False,
) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scan_document

    project = get_project(settings, project_id)
    if project is None:
        return None
    result = scan_document(file_bytes, filename, media_type)
    text = _clean_multiline(str(result.get("text") or ""), 6000)
    if not text:
        raise ValueError("No readable text found in this document")
    updated_notes = False
    if replace or not str(project.get("notes") or "").strip():
        project["notes"] = text
        updated_notes = True
    updated_title = False
    title = str(project.get("title") or "").strip()
    if not title or title.lower() in {"video", "untitled video"}:
        stem = Path(filename or "Scanned document").stem[:120]
        if stem:
            project["title"] = stem
            updated_title = True
    project["scan"] = {
        "filename": result.get("filename", ""),
        "source": result.get("source", ""),
        "text": str(result.get("text") or "")[:20000],
        "chars": result.get("chars", 0),
        "words": result.get("words", 0),
        "tables": result.get("tables", []),
        "label": result.get("label", "Local document scan"),
        "note": result.get("note", ""),
        "created_at": result.get("created_at", ""),
        "updated_notes": updated_notes,
        "updated_title": updated_title,
    }
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    record = next((item for item in items if item.get("id") == project_id), None)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    if record is not None and re.fullmatch(r"ad-[a-z0-9-]+", project_id):
        (_files_dir(settings) / str(record.get("video_filename") or "")).unlink(missing_ok=True)
        (_files_dir(settings) / f"{project_id}-narration.wav").unlink(missing_ok=True)
        muxed_name = str(record.get("muxed_filename") or "")
        if muxed_name:
            (_files_dir(settings) / muxed_name).unlink(missing_ok=True)
        muxed_name = str(record.get("muxed_filename") or "")
        if muxed_name:
            (_files_dir(settings) / muxed_name).unlink(missing_ok=True)
    return True


def _sort_cues(cues: list[dict[str, Any]]) -> list[dict[str, Any]]:
    ordered = sorted(cues, key=lambda item: float(item.get("start_seconds") or 0.0))
    for index, cue in enumerate(ordered):
        cue["order"] = index + 1
    return ordered


def _invalidate_renders(
    settings: Settings, project: dict[str, Any], *, narration: bool = True
) -> None:
    if narration:
        if project.get("narration_ready"):
            (_files_dir(settings) / f"{project.get('id')}-narration.wav").unlink(missing_ok=True)
        project.update(
            {
                "narration_ready": False,
                "narration_url": "",
                "narration_bytes": 0,
                "narration_duration_seconds": 0.0,
                "narration_rendered_at": "",
                "narration_note": "",
            }
        )
    muxed_name = str(project.get("muxed_filename") or "")
    if muxed_name:
        (_files_dir(settings) / muxed_name).unlink(missing_ok=True)
    project.update(
        {
            "muxed_ready": False,
            "muxed_filename": "",
            "muxed_url": "",
            "muxed_bytes": 0,
            "muxed_rendered_at": "",
            "muxed_note": "",
        }
    )


def add_cue(
    settings: Settings,
    project_id: str,
    *,
    start_seconds: float,
    end_seconds: float,
    text: str,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned = _clean(text, 1000)
    if not cleaned:
        raise ValueError("Description text cannot be empty")
    start = float(start_seconds)
    end = float(end_seconds)
    if start < 0 or end <= start or end > 86400:
        raise ValueError("Cue times must satisfy 0 <= start < end <= 86400 seconds")
    cues = project.get("cues") if isinstance(project.get("cues"), list) else []
    if len(cues) >= 100:
        raise ValueError("A project can have at most 100 description cues")
    cue = {
        "id": _new_id("adc"),
        "order": len(cues) + 1,
        "start_seconds": round(start, 2),
        "end_seconds": round(end, 2),
        "text": cleaned,
    }
    cues.append(cue)
    project["cues"] = _sort_cues(cues)
    _invalidate_renders(settings, project)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return cue


def update_cue(
    settings: Settings,
    project_id: str,
    cue_id: str,
    *,
    start_seconds: float | None = None,
    end_seconds: float | None = None,
    text: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cues = project.get("cues") if isinstance(project.get("cues"), list) else []
    cue = next((item for item in cues if item.get("id") == cue_id), None)
    if cue is None:
        return None
    start = (
        float(cue.get("start_seconds") or 0.0)
        if start_seconds is None
        else float(start_seconds)
    )
    end = float(cue.get("end_seconds") or 0.0) if end_seconds is None else float(end_seconds)
    if start < 0 or end <= start or end > 86400:
        raise ValueError("Cue times must satisfy 0 <= start < end <= 86400 seconds")
    if text is not None:
        cleaned = _clean(text, 1000)
        if not cleaned:
            raise ValueError("Description text cannot be empty")
        cue["text"] = cleaned
    cue["start_seconds"] = round(start, 2)
    cue["end_seconds"] = round(end, 2)
    project["cues"] = _sort_cues(cues)
    _invalidate_renders(settings, project)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return cue


def delete_cue(settings: Settings, project_id: str, cue_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    cues = project.get("cues") if isinstance(project.get("cues"), list) else []
    remaining = [item for item in cues if item.get("id") != cue_id]
    if len(remaining) == len(cues):
        return False
    project["cues"] = _sort_cues(remaining)
    _invalidate_renders(settings, project)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return True


def _srt_time(value: float) -> str:
    millis = int(round(max(0.0, value) * 1000))
    hours, rem = divmod(millis, 3600000)
    minutes, rem = divmod(rem, 60000)
    seconds, ms = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{ms:03d}"


def export_srt(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cues = project.get("cues") if isinstance(project.get("cues"), list) else []
    blocks: list[str] = []
    for index, cue in enumerate(cues):
        blocks.append(
            f"{index + 1}\n"
            f"{_srt_time(float(cue.get('start_seconds') or 0))} --> "
            f"{_srt_time(float(cue.get('end_seconds') or 0))}\n"
            f"{cue.get('text', '')}\n"
        )
    return "\n".join(blocks)


def _decode_wav(data: bytes) -> tuple[int, int, int, array.array]:
    try:
        with wave.open(io.BytesIO(data), "rb") as reader:
            channels = reader.getnchannels()
            rate = reader.getframerate()
            width = reader.getsampwidth()
            frames = reader.getnframes()
            raw = reader.readframes(frames)
    except Exception as exc:
        raise ValueError("Narration TTS did not return a readable WAV file") from exc
    if width != 2:
        raise ValueError("Narration TTS WAV must be 16-bit PCM")
    samples = array.array("h")
    samples.frombytes(raw)
    return channels, rate, 2, samples


def _convert_channels(samples: array.array, source: int, target: int) -> array.array:
    if source == target:
        return samples
    values = list(samples)
    out = array.array("h")
    if source == 1 and target == 2:
        for value in values:
            out.extend((value, value))
    elif source == 2 and target == 1:
        for index in range(0, len(values) - 1, 2):
            out.append(int((values[index] + values[index + 1]) * 0.5))
    else:
        out = samples
    return out


def _resample(
    samples: array.array, channels: int, source_rate: int, target_rate: int
) -> array.array:
    if source_rate == target_rate or source_rate <= 0:
        return samples
    frame_count = len(samples) // channels
    target_frames = max(1, int(round(frame_count * target_rate / source_rate)))
    out = array.array("h")
    for index in range(target_frames):
        source_frame = min(frame_count - 1, int(index * source_rate / target_rate))
        base = source_frame * channels
        for channel in range(channels):
            out.append(samples[base + channel])
    return out


def render_narration(
    settings: Settings,
    project_id: str,
    *,
    voice: Any,
    language: str = "en",
    voice_id: str = "default",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cues = project.get("cues") if isinstance(project.get("cues"), list) else []
    if not cues:
        raise ValueError("Add at least one description cue before generating narration")
    prepared: list[tuple[float, float, int, int, array.array]] = []
    for cue in cues:
        wav = voice.synthesize(
            str(cue.get("text") or ""),
            language=language or "en",
            voice_id=voice_id or "default",
        )
        if not wav:
            raise ValueError("Local TTS returned no audio for a description cue")
        channels, rate, _width, samples = _decode_wav(wav)
        prepared.append(
            (
                float(cue.get("start_seconds") or 0.0),
                float(cue.get("end_seconds") or 0.0),
                channels,
                rate,
                samples,
            )
        )
    out_channels = 2 if any(item[2] == 2 for item in prepared) else 1
    out_rate = max(item[3] for item in prepared)
    output = array.array("h")
    cursor_frames = 0
    last_end_seconds = 0.0
    overlap_shifted = False
    for start, end, channels, rate, samples in prepared:
        converted = _convert_channels(samples, channels, out_channels)
        resampled = _resample(converted, out_channels, rate, out_rate)
        start_frame = int(round(start * out_rate))
        if cursor_frames > start_frame:
            overlap_shifted = True
        else:
            output.extend([0] * ((start_frame - cursor_frames) * out_channels))
            cursor_frames = start_frame
        output.extend(resampled)
        cursor_frames += len(resampled) // out_channels
        last_end_seconds = max(last_end_seconds, end)
    end_frame = int(round(last_end_seconds * out_rate))
    if end_frame > cursor_frames:
        output.extend([0] * ((end_frame - cursor_frames) * out_channels))
        cursor_frames = end_frame
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(out_channels)
        writer.setsampwidth(2)
        writer.setframerate(out_rate)
        writer.writeframes(output.tobytes())
    wav_bytes = buffer.getvalue()
    directory = _files_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    name = f"{project_id}-narration.wav"
    target = directory / name
    temp = directory / f".{name}.tmp"
    try:
        temp.write_bytes(wav_bytes)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    note = (
        "Narration track synthesized locally with TTS and timed to cue start times. "
        "It is not muxed into the video yet."
    )
    if overlap_shifted:
        note += " Some cues overlapped; later cues shifted after the previous narration."
    _invalidate_renders(settings, project, narration=False)
    project.update(
        {
            "narration_ready": True,
            "narration_url": f"/api/audio-description/projects/{project_id}/narration",
            "narration_bytes": len(wav_bytes),
            "narration_duration_seconds": (
                round(cursor_frames / float(out_rate), 2) if out_rate else 0.0
            ),
            "narration_rendered_at": _now_iso(),
            "narration_language": language or "en",
            "narration_voice_id": voice_id or "default",
            "narration_note": note,
            "updated_at": _now_iso(),
        }
    )
    _replace(settings, project)
    return project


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


def muxed_path(settings: Settings, project_id: str) -> Path:
    project = get_project(settings, project_id)
    if project is None or not project.get("muxed_ready"):
        raise KeyError("Muxed video not found")
    path = _files_dir(settings) / str(project.get("muxed_filename") or "")
    if not path.is_file():
        raise KeyError("Muxed video not found")
    return path


def mux_narration(settings: Settings, project_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if not project.get("narration_ready"):
        raise ValueError("Generate narration before muxing it into the video")
    ffmpeg = _ffmpeg_binary(settings)
    if not ffmpeg:
        raise ValueError(
            "Local ffmpeg is needed to mux narration into an MP4. The narration WAV and SRT "
            "still work offline."
        )
    try:
        video_file, _media_type = video_path(settings, project_id)
    except KeyError as exc:
        raise ValueError("Stored video file is missing") from exc
    narration_file = narration_path(settings, project_id)
    filename = f"{project_id}-described.mp4"
    directory = _files_dir(settings)
    target = directory / filename
    temp = directory / f".{project_id}-described.tmp.mp4"

    def attempt(command: list[str]) -> bool:
        try:
            result = subprocess.run(command, capture_output=True, timeout=300, check=False)
        except (OSError, subprocess.SubprocessError):
            return False
        return result.returncode == 0 and temp.is_file() and temp.stat().st_size > 0

    base = [ffmpeg, "-y", "-loglevel", "error", "-i", str(video_file), "-i", str(narration_file)]
    mixed = base + [
        "-filter_complex",
        "[0:a][1:a]amix=inputs=2:duration=first:dropout_transition=0[a]",
        "-map",
        "0:v:0",
        "-map",
        "[a]",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-shortest",
        str(temp),
    ]
    muxed = False
    if attempt(mixed):
        muxed = True
    else:
        temp.unlink(missing_ok=True)
        replace_audio = base + [
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-shortest",
            str(temp),
        ]
        if attempt(replace_audio):
            muxed = True
    if not muxed:
        temp.unlink(missing_ok=True)
        raise ValueError("Local ffmpeg could not mux narration into this video")
    os.replace(temp, target)
    project.update(
        {
            "muxed_ready": True,
            "muxed_filename": filename,
            "muxed_url": f"/api/audio-description/projects/{project_id}/muxed",
            "muxed_bytes": target.stat().st_size,
            "muxed_rendered_at": _now_iso(),
            "muxed_note": (
                "Narration muxed into MP4 locally with ffmpeg (original audio mixed with the "
                "synthetic narration when present, otherwise narration replaces audio)."
            ),
            "updated_at": _now_iso(),
        }
    )
    _replace(settings, project)
    return project


def _pdf_font(size: int) -> Any:
    for candidate in ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"):
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def _pdf_clock(seconds: float) -> str:
    whole = max(0, int(round(seconds)))
    return f"{whole // 60:02d}:{whole % 60:02d}"


def export_pdf(settings: Settings, project_id: str) -> bytes | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    width, height = 900, 1200
    pages: list[Image.Image] = []
    page = Image.new("RGB", (width, height), (255, 255, 255))
    draw = ImageDraw.Draw(page)
    margin = 60
    y = 60

    def finish() -> None:
        draw.text(
            (margin, height - 44),
            "Local cue sheet - cue text is written or edited by you - narration is synthetic local TTS and labelled.",
            font=_pdf_font(9),
            fill=(95, 100, 115),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (255, 255, 255))
        draw = ImageDraw.Draw(page)
        y = 60

    def lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int = 76, step: int = 22) -> None:
        nonlocal y
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y + step > height - 70:
                    new_page()
                draw.text((margin, y), line, font=font, fill=fill)
                y += step

    draw.text((margin, y), "AUDIO DESCRIPTION CUE SHEET", font=_pdf_font(12), fill=(37, 99, 235))
    y += 24
    lines(str(project.get("title") or "Audio description"), _pdf_font(28), (17, 24, 39), wrap=38, step=34)
    y += 4
    cues = project.get("cues") or []
    total = max((float(cue.get("end_seconds") or 0) for cue in cues), default=0.0)
    lines(
        f"{len(cues)} cue(s) - runtime {_pdf_clock(total)}"
        + (f" - source: {project.get('source_filename')}" if project.get("source_filename") else ""),
        _pdf_font(12),
        (95, 100, 115),
    )
    y += 16
    if not cues:
        lines("No description cues yet. Add cues in Audio Description Studio.", _pdf_font(14), (95, 100, 115))
    for cue in cues:
        start = float(cue.get("start_seconds") or 0)
        end = float(cue.get("end_seconds") or 0)
        clock = f"{_pdf_clock(start)} - {_pdf_clock(end)} ({end - start:.1f}s)"
        if y + 80 > height - 75:
            new_page()
        draw.text((margin, y), clock, font=_pdf_font(12), fill=(37, 99, 235))
        y += 22
        lines(str(cue.get("text") or ""), _pdf_font(15), (17, 24, 39), wrap=72, step=24)
        y += 16
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


_SRT_TIME_RE = re.compile(r"(\d{1,2}):(\d{1,2}):(\d{1,2})[,.](\d{1,3})")


def _srt_time_seconds(value: str) -> float:
    match = _SRT_TIME_RE.search(value)
    if match is None:
        raise ValueError(f"Invalid SRT timestamp: {value.strip()[:40]}")
    hours, minutes, seconds, millis = match.groups()
    return (
        int(hours) * 3600
        + int(minutes) * 60
        + int(seconds)
        + int(millis.ljust(3, "0")) / 1000.0
    )


def parse_srt(text: str) -> list[dict[str, Any]]:
    normalized = str(text or "").replace("\r\n", "\n").replace("\r", "\n").lstrip("\ufeff").strip()
    if not normalized:
        raise ValueError("SRT text is empty")
    parsed: list[dict[str, Any]] = []
    for block in re.split(r"\n\s*\n", normalized):
        lines = [line.strip() for line in block.split("\n") if line.strip()]
        timing_index = next((index for index, line in enumerate(lines) if "-->" in line), -1)
        if timing_index < 0:
            continue
        start_raw, _, end_raw = lines[timing_index].partition("-->")
        start = _srt_time_seconds(start_raw)
        end = _srt_time_seconds(end_raw)
        if start < 0 or end <= start or end > 86400:
            raise ValueError("SRT cue times must satisfy 0 <= start < end <= 86400 seconds")
        cue_text = " ".join(lines[timing_index + 1 :]).strip()
        if not cue_text:
            continue
        parsed.append(
            {
                "start_seconds": round(start, 2),
                "end_seconds": round(end, 2),
                "text": cue_text[:1000],
            }
        )
    if not parsed:
        raise ValueError("No valid SRT cues were found")
    return parsed


def import_srt(
    settings: Settings, project_id: str, srt_text: str, *, append: bool = True
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    imported = parse_srt(srt_text)
    existing = project.get("cues") if isinstance(project.get("cues"), list) else []
    base = list(existing) if append else []
    if len(base) + len(imported) > 100:
        raise ValueError("A project can have at most 100 description cues")
    combined = base + [
        {"id": _new_id("adc"), "order": 0, **cue}
        for cue in imported
    ]
    project["cues"] = _sort_cues(combined)
    _invalidate_renders(settings, project)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def scribe_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scribe_analyze

    project = get_project(settings, project_id)
    if project is None:
        return None
    cues = project.get("cues") if isinstance(project.get("cues"), list) else []
    ordered = sorted(
        [item for item in cues if isinstance(item, dict)],
        key=lambda item: (float(item.get("start_seconds") or 0), int(item.get("order") or 0)),
    )
    lines = [
        str(cue.get("text") or "").strip()
        for cue in ordered
        if str(cue.get("text") or "").strip()
    ]
    if not lines:
        notes = str(project.get("notes") or "").strip()
        if notes:
            lines = [line.strip() for line in notes.splitlines() if line.strip()]
    if not lines:
        raise ValueError("Add description cues or notes before labeling speakers")
    project["scribe"] = scribe_analyze("\n".join(lines[:200]))
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def export_json(settings: Settings, item_id: str) -> str | None:
    project = get_project(settings, item_id) if 'get_project' in globals() else get_campaign(settings, item_id)
    if project is None:
        return None
    return json.dumps(project, ensure_ascii=False, indent=2)


def export_csv(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cues = project.get("cues") if isinstance(project.get("cues"), list) else []
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["order", "start_seconds", "end_seconds", "text"])
    for index, cue in enumerate(cues):
        writer.writerow(
            [
                index + 1,
                f"{float(cue.get('start_seconds') or 0.0):.2f}",
                f"{float(cue.get('end_seconds') or 0.0):.2f}",
                cue.get("text", ""),
            ]
        )
    return buffer.getvalue()


def draft_cues_from_look(settings: Settings, project_id: str) -> dict[str, Any] | None:
    from avatar.services import look as look_service
    from avatar.services.shorts import _demo_visual_caption

    project = get_project(settings, project_id)
    if project is None:
        return None
    try:
        source, _media_type = video_path(settings, project_id)
    except KeyError as exc:
        raise ValueError("Upload a video before drafting cues") from exc
    suffix = source.suffix.lower().lstrip(".")[:6] or "mp4"
    frames = look_service._extract_video_frames(settings, source.read_bytes(), suffix)
    if not frames:
        raise ValueError(
            "Automatic cue drafts need local ffmpeg to sample frames from this video; "
            "you can still add cues manually and import SRT."
        )
    duration = float(project.get("duration_seconds") or 0)
    if duration <= 0:
        duration = float(len(frames) * 5)
    span = duration / max(1, len(frames))
    existing = project.get("cues") if isinstance(project.get("cues"), list) else []
    created: list[dict[str, Any]] = []
    for index, frame in enumerate(frames):
        start = round(index * span, 2)
        end = round(min(duration, start + min(4.0, max(1.0, span * 0.6))), 2)
        if end <= start:
            end = round(start + 0.8, 2)
        text = _demo_visual_caption(index + 1, frame) + " Add the key visual details for listeners."
        cue = {
            "id": _new_id("adc"),
            "order": len(existing) + len(created) + 1,
            "start_seconds": start,
            "end_seconds": end,
            "text": text[:1000],
        }
        created.append(cue)
    project["cues"] = _sort_cues([*existing, *created])
    project["draft_note"] = (
        "Demo cues drafted locally from sampled frames (brightness and palette); review and edit "
        "before publishing. Connect a local vision model for richer descriptions."
    )
    _invalidate_renders(settings, project)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)
