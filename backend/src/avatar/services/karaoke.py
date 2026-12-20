"""Karaoke / Cover Studio: local-only synced lyrics, backing track and consent scaffold.

Projects keep an original audio copy, optional basic instrumental (via Clean center-channel
cancellation when the source is suitable), timed lyric lines parsed from LRC or plain text, and
LRC/SRT exports. Voice conversion to a persona voice is NOT applied yet and requires a local
voice-conversion worker plus explicit consent; that boundary is labelled honestly.
"""

from __future__ import annotations

import io
import json
import os
import re
import textwrap
import uuid
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
from PIL import Image, ImageDraw, ImageFont

from avatar.config import Settings
from avatar.services import clean as clean_service
from avatar.services import sing as sing_service
from avatar.services.local_worker import (
    worker_base_url,
    worker_capability,
    worker_headers,
)

AUDIO_TYPES = {
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/mp4": "m4a",
    "audio/ogg": "ogg",
    "audio/flac": "flac",
    "audio/webm": "webm",
}
MEDIA_BY_SUFFIX = {
    "wav": "audio/wav",
    "mp3": "audio/mpeg",
    "m4a": "audio/mp4",
    "ogg": "audio/ogg",
    "flac": "audio/flac",
    "webm": "audio/webm",
}
LRC_RE = re.compile(r"\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]")


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    text_value = str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    return text_value[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "karaoke"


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


def list_projects(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_projects(settings), key=lambda item: str(item.get("updated_at", "")), reverse=True
    )


def get_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_projects(settings) if item.get("id") == project_id), None)


def _replace(settings: Settings, updated: dict[str, Any]) -> dict[str, Any]:
    items = _read_projects(settings)
    for index, item in enumerate(items):
        if item.get("id") == updated.get("id"):
            items[index] = updated
            break
    _write_projects(settings, items)
    return updated


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "voice_convert")
    status["worker_voice_convert_available"] = bool(status.pop("worker_available"))
    return status


def _call_worker_cover(
    settings: Settings,
    audio_bytes: bytes,
    filename: str,
    media_type: str,
    voice_id: str,
) -> bytes | None:
    base_url = worker_base_url(settings)
    if not base_url:
        return None
    try:
        with httpx.Client(timeout=float(settings.worker_timeout_seconds)) as client:
            response = client.post(
                f"{base_url}/v1/voice/convert",
                data={"voice_id": voice_id},
                files={"audio": (filename or "source.wav", audio_bytes, media_type or "audio/wav")},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError:
        return None
    if response.status_code != 200 or not response.content:
        return None
    if response.content[:4] != b"RIFF":
        return None
    try:
        with wave.open(io.BytesIO(response.content), "rb") as reader:
            if reader.getnframes() <= 0:
                return None
    except Exception:
        return None
    return response.content


def _cover_defaults() -> dict[str, Any]:
    return {
        "cover_ready": False,
        "cover_filename": "",
        "cover_url": "",
        "cover_bytes": 0,
        "cover_rendered_at": "",
        "cover_generator": "",
        "cover_model": "",
        "cover_label": "AI cover",
        "cover_note": "",
        "cover_voice_id": "default",
    }


def _clear_cover(settings: Settings, project: dict[str, Any]) -> None:
    name = str(project.get("cover_filename") or "")
    if name and re.fullmatch(r"kar-[a-z0-9-]+-cover\.wav", name):
        (_files_dir(settings) / name).unlink(missing_ok=True)
    project.update(_cover_defaults())


def generate_cover(
    settings: Settings, project_id: str, *, voice_id: str = "default"
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if not project.get("consent_confirmed"):
        raise ValueError("Record consent before generating an AI cover vocal")
    cleaned_voice = _clean(voice_id, 80) or "default"
    status = worker_status(settings)
    if not status["worker_voice_convert_available"]:
        raise ValueError(
            "AI cover voice conversion needs the local voice-conversion worker (RVC / Seed-VC). "
            "Enable it to generate a synthetic cover vocal; no fake cover is created."
        )
    audio_name = str(project.get("audio_filename") or "")
    source_path = _files_dir(settings) / audio_name
    if not audio_name or not source_path.is_file():
        raise ValueError("Source audio file is missing")
    source_bytes = source_path.read_bytes()
    cover_bytes = _call_worker_cover(
        settings,
        source_bytes,
        source_path.name,
        str(project.get("audio_media_type") or "audio/wav"),
        cleaned_voice,
    )
    if not cover_bytes:
        raise ValueError("The local voice-conversion worker could not generate an AI cover")
    cover_name = f"{project_id}-cover.wav"
    directory = _files_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / cover_name
    temp = directory / f".{cover_name}.tmp"
    try:
        temp.write_bytes(cover_bytes)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    project.update(
        {
            "cover_ready": True,
            "cover_filename": cover_name,
            "cover_url": f"/api/karaoke/projects/{project_id}/cover",
            "cover_bytes": len(cover_bytes),
            "cover_rendered_at": _now_iso(),
            "cover_generator": "worker-model",
            "cover_model": status["worker_model"] or "seed_vc",
            "cover_label": "AI cover",
            "cover_note": (
                "AI cover vocal generated locally with the worker voice-conversion model. "
                "Synthetic voice - not the original singer."
            ),
            "cover_voice_id": cleaned_voice,
        }
    )
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def cover_audio_path(settings: Settings, project_id: str) -> tuple[Path, str]:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    if not project.get("cover_ready"):
        raise KeyError("Cover not found")
    name = str(project.get("cover_filename") or "")
    path = _files_dir(settings) / name
    if not name or not path.is_file():
        raise KeyError("Cover not found")
    return path, "audio/wav"


def parse_lyrics(text: str) -> tuple[list[dict[str, Any]], bool]:
    raw = _clean_multiline(text, 8000)
    if "-->" in raw:
        from avatar.services.audio_description import parse_srt

        try:
            cues = parse_srt(raw)
        except ValueError:
            cues = []
        if cues:
            srt_lines = [
                {
                    "start_seconds": round(float(cue["start_seconds"]), 2),
                    "text": str(cue.get("text") or "")[:300],
                }
                for cue in cues[:200]
            ]
            srt_lines.sort(key=lambda item: float(item["start_seconds"]))
            for index, line in enumerate(srt_lines):
                line["id"] = f"kln-{index + 1:03d}"
            return srt_lines, True
    lines: list[dict[str, Any]] = []
    synced_any = False
    for raw_line in raw.split("\n"):
        stripped = raw_line.strip()
        if not stripped:
            continue
        matches = LRC_RE.findall(stripped)
        content = LRC_RE.sub("", stripped).strip()
        if not content:
            continue
        if matches:
            synced_any = True
            for minutes, seconds, fraction in matches:
                frac = float("0." + fraction) if fraction else 0.0
                start = int(minutes) * 60 + int(seconds) + frac
                lines.append({"start_seconds": round(start, 2), "text": content[:300]})
        else:
            lines.append({"start_seconds": -1.0, "text": content[:300]})
    if not synced_any:
        for index, line in enumerate(lines):
            line["start_seconds"] = round(index * 4.0, 2)
    else:
        unsynced = [line for line in lines if line["start_seconds"] < 0]
        if unsynced:
            last = max((line["start_seconds"] for line in lines if line["start_seconds"] >= 0), default=0.0)
            for offset, line in enumerate(unsynced, start=1):
                line["start_seconds"] = round(last + offset * 4.0, 2)
    lines.sort(key=lambda item: float(item["start_seconds"]))
    for index, line in enumerate(lines[:200]):
        line["id"] = f"kln-{index + 1:03d}"
    return lines[:200], synced_any


def _format_lrc_time(seconds: float) -> str:
    total = max(0.0, seconds)
    minutes = int(total // 60)
    rest = total - minutes * 60
    return f"[{minutes:02d}:{rest:05.2f}]"


def _srt_time(value: float) -> str:
    millis = int(round(max(0.0, value) * 1000))
    hours, rem = divmod(millis, 3600000)
    minutes, rem = divmod(rem, 60000)
    seconds, ms = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{ms:03d}"


def export_lrc(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    lines = project.get("lines") or []
    parts = [f"[ti:{project.get('title', 'Karaoke')}]"]
    for line in lines:
        parts.append(f"{_format_lrc_time(float(line.get('start_seconds') or 0))}{line.get('text', '')}")
    return "\n".join(parts) + "\n"


def export_srt(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    lines = project.get("lines") or []
    blocks: list[str] = []
    for index, line in enumerate(lines):
        start = float(line.get("start_seconds") or 0)
        end = (
            float(lines[index + 1].get("start_seconds") or start + 4)
            if index + 1 < len(lines)
            else start + 4
        )
        if end <= start:
            end = start + 4
        blocks.append(
            f"{index + 1}\n{_srt_time(start)} --> {_srt_time(end)}\n{line.get('text', '')}\n"
        )
    return "\n".join(blocks)


def audio_path(settings: Settings, project_id: str, instrumental: bool = False) -> tuple[Path, str]:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    key = "instrumental_filename" if instrumental else "audio_filename"
    if instrumental and not project.get("instrumental_ready"):
        raise KeyError("Instrumental not found")
    path = _files_dir(settings) / str(project.get(key) or "")
    if not path.is_file():
        raise KeyError("Project not found")
    media_type = "audio/wav" if instrumental else str(project.get("audio_media_type") or "audio/wav")
    return path, media_type


def _wav_stereo_ok(data: bytes) -> bool:
    try:
        with wave.open(io.BytesIO(data), "rb") as reader:
            return reader.getnchannels() == 2 and reader.getsampwidth() == 2 and reader.getnframes() > 0
    except Exception:
        return False


def _build_instrumental(settings: Settings, wav_bytes: bytes) -> tuple[bytes | None, str]:
    if not _wav_stereo_ok(wav_bytes):
        return None, (
            "Basic instrumental separation needs a stereo 16-bit WAV source; the original "
            "audio plays as-is."
        )
    try:
        clip = clean_service.create_clip(
            settings,
            audio_bytes=wav_bytes,
            filename="karaoke-source.wav",
            mode="instrumental",
        )
        try:
            result = clean_service.audio_path(settings, clip["id"]).read_bytes()
        finally:
            clean_service.delete_clip(settings, clip["id"])
        return result, "Basic center-channel instrumental made locally with Clean (not neural stems)."
    except ValueError as exc:
        return None, f"Basic instrumental separation unavailable: {exc}"


def create_project(
    settings: Settings,
    *,
    title: str,
    lyrics: str = "",
    consent_confirmed: bool = False,
    song_id: str = "",
    audio_bytes: bytes | None = None,
    audio_filename: str = "",
    audio_media_type: str = "",
) -> dict[str, Any]:
    cleaned_title = _clean(title, 120)
    if not cleaned_title:
        raise ValueError("Title cannot be empty")
    cleaned_song = _clean(song_id, 80)
    source_type = ""
    if cleaned_song:
        song = next(
            (item for item in sing_service.list_songs(settings) if item.get("id") == cleaned_song),
            None,
        )
        if song is None:
            raise ValueError("Song not found in Sing songs")
        try:
            song_path = sing_service.audio_path(settings, cleaned_song)
        except KeyError as exc:
            raise ValueError("Sing song audio file is missing") from exc
        original_bytes = song_path.read_bytes()
        suffix = "wav"
        media_type = "audio/wav"
        source_type = "sing"
        if not cleaned_title:
            cleaned_title = _clean(str(song.get("title") or ""), 120)
    elif audio_bytes:
        suffix = AUDIO_TYPES.get(audio_media_type.lower(), "")
        if not suffix:
            suffix = Path(audio_filename or "song.wav").suffix.lower().lstrip(".")[:6] or "wav"
        media_type = MEDIA_BY_SUFFIX.get(suffix, "audio/wav")
        original_bytes = audio_bytes
        source_type = "upload"
    else:
        raise ValueError("Choose a Sing song or upload an audio file")
    project_id = _new_id("kar")
    directory = _files_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    audio_name = f"{project_id}-original.{suffix}"
    target = directory / audio_name
    temp = directory / f".{audio_name}.tmp"
    try:
        temp.write_bytes(original_bytes)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    instrumental_name = ""
    instrumental_ready = False
    instrumental_note = (
        "Basic instrumental separation needs a stereo 16-bit WAV source; the original audio "
        "plays as-is."
    )
    if suffix == "wav":
        instrumental_bytes, instrumental_note = _build_instrumental(settings, original_bytes)
        if instrumental_bytes:
            instrumental_name = f"{project_id}-instrumental.wav"
            inst_target = directory / instrumental_name
            inst_temp = directory / f".{instrumental_name}.tmp"
            try:
                inst_temp.write_bytes(instrumental_bytes)
                os.replace(inst_temp, inst_target)
            finally:
                inst_temp.unlink(missing_ok=True)
            instrumental_ready = True
    lines, synced = parse_lyrics(lyrics)
    now = _now_iso()
    project: dict[str, Any] = {
        "id": project_id,
        "title": cleaned_title,
        "source_type": source_type,
        "song_id": cleaned_song,
        "audio_filename": audio_name,
        "audio_media_type": media_type,
        "audio_url": f"/api/karaoke/projects/{project_id}/audio",
        "instrumental_filename": instrumental_name,
        "instrumental_ready": instrumental_ready,
        "instrumental_note": instrumental_note,
        "instrumental_url": (
            f"/api/karaoke/projects/{project_id}/instrumental" if instrumental_ready else ""
        ),
        "lyrics_raw": _clean_multiline(lyrics, 8000),
        "synced": synced,
        "lines": lines,
        "consent_confirmed": bool(consent_confirmed),
        "label": "Karaoke - local",
        "note": (
            "Karaoke playback and synced lyrics are local. AI cover voice conversion runs only on "
            "explicit request with recorded consent and a local voice-conversion worker "
            "(RVC / Seed-VC); without the worker no synthetic cover is created."
        ),
        "conversion_note": (
            "AI cover conversion requires the local voice-conversion worker, explicit consent "
            "and a visible AI cover label. No synthetic cover is created until you press "
            "Generate AI cover vocal."
        ),
        **_cover_defaults(),
        "created_at": now,
        "updated_at": now,
        "lrc_url": f"/api/karaoke/projects/{project_id}/export?format=lrc",
        "srt_url": f"/api/karaoke/projects/{project_id}/export?format=srt",
        **_clip_defaults(),
    }
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    lyrics: str | None = None,
    consent_confirmed: bool | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Title cannot be empty")
        project["title"] = cleaned
    if lyrics is not None:
        project["lyrics_raw"] = _clean_multiline(lyrics, 8000)
        project["lines"], project["synced"] = parse_lyrics(lyrics)
    if consent_confirmed is not None:
        was_confirmed = bool(project.get("consent_confirmed"))
        project["consent_confirmed"] = bool(consent_confirmed)
        if was_confirmed and not consent_confirmed:
            _clear_cover(settings, project)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    record = next((item for item in items if item.get("id") == project_id), None)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    if record is not None and re.fullmatch(r"kar-[a-z0-9-]+", project_id):
        for key in ("audio_filename", "instrumental_filename", "cover_filename", "clip_filename"):
            name = str(record.get(key) or "")
            if name:
                (_files_dir(settings) / name).unlink(missing_ok=True)
    return True


def _pdf_font(size: int) -> Any:
    for candidate in ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"):
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def _pdf_clock(seconds: float) -> str:
    whole = max(0, int(seconds))
    return f"{whole // 60}:{whole % 60:02d}"


def export_pdf(settings: Settings, project_id: str) -> bytes | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    width, height = 900, 1200
    pages: list[Image.Image] = []
    page = Image.new("RGB", (width, height), (252, 248, 255))
    draw = ImageDraw.Draw(page)
    margin = 60
    column = margin + 100
    y = 60

    def finish() -> None:
        draw.text(
            (margin, height - 42),
            "Local lyric sheet - AI cover conversion is not applied yet - consent is required before any voice conversion.",
            font=_pdf_font(9),
            fill=(105, 92, 124),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (252, 248, 255))
        draw = ImageDraw.Draw(page)
        y = 60

    def lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int = 54, step: int = 30) -> None:
        nonlocal y
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y + step > height - 75:
                    new_page()
                draw.text((column, y), line, font=font, fill=fill)
                y += step

    draw.text((margin, y), "LYRIC SHEET", font=_pdf_font(12), fill=(147, 51, 234))
    y += 24
    lines(str(project.get("title") or "Karaoke"), _pdf_font(30), (35, 20, 48), wrap=26, step=36)
    y += 2
    lyrics = project.get("lines") or []
    lines(f"{len(lyrics)} lyric line(s)", _pdf_font(11), (105, 92, 124), wrap=80, step=20)
    y += 22
    if not lyrics:
        lines("No lyric lines yet. Paste lyrics in Karaoke Studio.", _pdf_font(14), (105, 92, 124))
    for line in lyrics:
        start = float(line.get("start_seconds") or 0)
        if y + 34 > height - 75:
            new_page()
        draw.text((margin, y + 4), _pdf_clock(start), font=_pdf_font(12), fill=(147, 51, 234))
        lines(str(line.get("text") or ""), _pdf_font(18), (35, 20, 48), wrap=50, step=28)
        y += 6
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def export_json(settings: Settings, item_id: str) -> str | None:
    project = get_project(settings, item_id) if 'get_project' in globals() else get_campaign(settings, item_id)
    if project is None:
        return None
    return json.dumps(project, ensure_ascii=False, indent=2)


def _clip_defaults() -> dict[str, Any]:
    return {
        "clip_ready": False,
        "clip_filename": "",
        "clip_url": "",
        "clip_bytes": 0,
        "clip_label": "AI-generated lip-sync",
        "clip_persona_id": "",
        "clip_persona_name": "",
        "clip_note": "",
        "clip_rendered_at": "",
    }


def clip_video_path(settings: Settings, project_id: str) -> tuple[Path, str]:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError(project_id)
    name = str(project.get("clip_filename") or "")
    path = _files_dir(settings) / name if name else Path("")
    if not name or not path.is_file():
        raise KeyError(project_id)
    return path, "video/mp4"


def render_lipsync_clip(
    settings: Settings,
    project_id: str,
    *,
    voice: Any,
    persona_id: str,
    photo_bytes: bytes,
    photo_filename: str,
    photo_content_type: str,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    try:
        source, _media_type = audio_path(settings, project_id, instrumental=bool(project.get("instrumental_ready")))
    except KeyError as exc:
        raise ValueError("Karaoke audio file is missing") from exc
    suffix = source.suffix.lower()
    audio_type = "audio/wav" if suffix == ".wav" else "audio/mpeg"
    video = voice.lipsync(
        photo_bytes,
        photo_filename or "avatar.png",
        photo_content_type or "image/png",
        source.read_bytes(),
        f"karaoke{suffix or '.wav'}",
        audio_type,
    )
    if not video:
        raise ValueError("The lip-sync worker returned an empty video")
    filename = f"{project_id}-clip.mp4"
    target = _files_dir(settings) / filename
    temp = _files_dir(settings) / f".{filename}.tmp"
    try:
        temp.write_bytes(video)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    project.update({
        "clip_ready": True,
        "clip_filename": filename,
        "clip_url": f"/api/karaoke/projects/{project_id}/clip",
        "clip_bytes": len(video),
        "clip_label": "AI-generated lip-sync",
        "clip_persona_id": _clean(persona_id, 80),
        "clip_persona_name": "",
        "clip_note": "AI-generated lip-sync clip rendered locally with the MuseTalk worker from the selected persona photo and this karaoke audio.",
        "clip_rendered_at": _now_iso(),
    })
    return _replace(settings, project)
