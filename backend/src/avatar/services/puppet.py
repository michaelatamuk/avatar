"""Puppet Theater / Kids Play Studio: local-only play scripts with a built-in puppet cast.

Projects keep ordered scenes under <AVATAR_HOME>/puppet/. Cast members are built-in animal/star
puppet presets only (no child voice or face cloning). Export is a self-contained HTML play reader
with Previous/Next navigation, cast cards and a guardian note. Audio/video render is not applied
yet and is labelled honestly. No cloud service is called.
"""

from __future__ import annotations

import base64
import contextlib
import html
import io
import json
import math
import os
import textwrap
import uuid
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from avatar.config import Settings

PUPPETS = [
    {"id": "fox", "name": "Rusty the Fox", "color": "#d97706", "trait": "curious and quick"},
    {"id": "owl", "name": "Olive the Owl", "color": "#6d28d9", "trait": "calm and wise"},
    {"id": "turtle", "name": "Toby the Turtle", "color": "#15803d", "trait": "patient and kind"},
    {"id": "rabbit", "name": "Pip the Rabbit", "color": "#db2777", "trait": "eager and friendly"},
    {"id": "star", "name": "Little Star", "color": "#0369a1", "trait": "bright and helpful"},
]
PUPPET_MAP = {item["id"]: item for item in PUPPETS}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "puppet"


def _projects_path(settings: Settings) -> Path:
    return _root(settings) / "projects.json"


def _narration_dir(settings: Settings) -> Path:
    return _root(settings) / "narration"


def _read_projects(settings: Settings) -> list[dict[str, Any]]:
    path = _projects_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("projects") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_projects(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _projects_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps({"projects": items[:100]}, ensure_ascii=False, indent=2), encoding="utf-8")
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
    return sorted(_read_projects(settings), key=lambda item: str(item.get("updated_at", "")), reverse=True)


def get_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_projects(settings) if item.get("id") == project_id), None)


def create_project(
    settings: Settings,
    *,
    title: str,
    moral: str = "",
    cast: list[str] | None = None,
) -> dict[str, Any]:
    cleaned = _clean(title, 120)
    if not cleaned:
        raise ValueError("Title cannot be empty")
    cast_ids = cast or ["fox", "owl"]
    cleaned_cast: list[str] = []
    for item in cast_ids:
        puppet_id = str(item).strip().lower()
        if puppet_id not in PUPPET_MAP:
            raise ValueError(f"Unknown puppet preset: {puppet_id}")
        if puppet_id not in cleaned_cast:
            cleaned_cast.append(puppet_id)
    if not cleaned_cast:
        raise ValueError("Pick at least one puppet from the built-in cast")
    now = _now_iso()
    project_id = _new_id("ppt")
    project: dict[str, Any] = {
        "id": project_id,
        "title": cleaned,
        "moral": _clean_multiline(moral, 600),
        "cast": [
            {
                "id": puppet_id,
                "name": PUPPET_MAP[puppet_id]["name"],
                "color": PUPPET_MAP[puppet_id]["color"],
                "trait": PUPPET_MAP[puppet_id]["trait"],
            }
            for puppet_id in cleaned_cast
        ],
        "scenes": [],
        "notes": "",
        "scribe": None,
        "scan": None,
        "label": "Illustrated puppet play",
        "note": (
            "Local-only kids puppet play: cast members are built-in puppet presets only, with no "
            "child voice or face cloning. Export is a self-contained HTML play reader with a "
            "guardian note. Audio/video render and voice acting are not applied yet. No cloud "
            "service is called."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": f"/api/puppet/projects/{project_id}/page",
        "export_url": f"/api/puppet/projects/{project_id}/export?format=html",
    }
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    moral: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned_title = _clean(title, 120)
        if not cleaned_title:
            raise ValueError("Play title cannot be empty")
        project["title"] = cleaned_title
    if moral is not None:
        project["moral"] = _clean(moral, 600)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    target = next((item for item in items if item.get("id") == project_id), None)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    if target is not None:
        for scene in target.get("scenes", []):
            name = str(scene.get("narration_filename") or "")
            if name:
                (_narration_dir(settings) / name).unlink(missing_ok=True)
    return True


def add_scene(
    settings: Settings,
    project_id: str,
    *,
    title: str,
    speaker_id: str = "",
    text: str = "",
    sound_effect: str = "",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned_title = _clean(title, 120)
    if not cleaned_title:
        raise ValueError("Scene title cannot be empty")
    cleaned_text = _clean_multiline(text, 2000)
    if not cleaned_text:
        raise ValueError("Scene text cannot be empty")
    speaker = str(speaker_id or "").strip().lower()
    if speaker and speaker not in {item["id"] for item in project.get("cast", [])}:
        raise ValueError("Speaker must be one of this play's puppets")
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    if len(scenes) >= 60:
        raise ValueError("A play can have at most 60 scenes")
    order = len(scenes) + 1
    scene = {
        "id": _new_id("pps"),
        "order": order,
        "title": cleaned_title,
        "speaker_id": speaker,
        "text": cleaned_text,
        "sound_effect": _clean(sound_effect, 120),
        "narration_ready": False,
        "narration_filename": "",
        "narration_url": "",
        "narration_bytes": 0,
        "narration_duration_seconds": 0.0,
        "narration_rendered_at": "",
        "narration_note": "",
        "narration_label": "Synthetic narration",
    }
    scenes.append(scene)
    project["scenes"] = scenes
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return scene


def update_scene(
    settings: Settings,
    project_id: str,
    scene_id: str,
    *,
    title: str | None = None,
    speaker_id: str | None = None,
    text: str | None = None,
    sound_effect: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    scene = next((item for item in scenes if item.get("id") == scene_id), None)
    if scene is None:
        return None
    audio_changed = False
    if title is not None:
        cleaned_title = _clean(title, 120)
        if not cleaned_title:
            raise ValueError("Scene title cannot be empty")
        scene["title"] = cleaned_title
    if speaker_id is not None:
        speaker = str(speaker_id or "").strip().lower()
        if speaker and speaker not in {item["id"] for item in project.get("cast", [])}:
            raise ValueError("Speaker must be one of this play's puppets")
        if speaker != str(scene.get("speaker_id") or ""):
            audio_changed = True
        scene["speaker_id"] = speaker
    if text is not None:
        cleaned_text = _clean_multiline(text, 2000)
        if not cleaned_text:
            raise ValueError("Scene text cannot be empty")
        if cleaned_text != str(scene.get("text") or ""):
            audio_changed = True
        scene["text"] = cleaned_text
    if sound_effect is not None:
        scene["sound_effect"] = _clean(sound_effect, 120)
    if audio_changed and scene.get("narration_ready"):
        old_name = str(scene.get("narration_filename") or "")
        if old_name:
            (_narration_dir(settings) / old_name).unlink(missing_ok=True)
        scene.update(
            {
                "narration_ready": False,
                "narration_filename": "",
                "narration_url": "",
                "narration_bytes": 0,
                "narration_duration_seconds": 0.0,
                "narration_rendered_at": "",
                "narration_note": "",
                "narration_label": "Synthetic narration",
            }
        )
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return scene


def delete_scene(settings: Settings, project_id: str, scene_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    target = next((item for item in scenes if item.get("id") == scene_id), None)
    remaining = [item for item in scenes if item.get("id") != scene_id]
    if len(remaining) == len(scenes):
        return False
    for index, item in enumerate(remaining):
        item["order"] = index + 1
    project["scenes"] = remaining
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    if target is not None:
        name = str(target.get("narration_filename") or "")
        if name:
            (_narration_dir(settings) / name).unlink(missing_ok=True)
    return True


def animate_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    """Render a local storyboard/slideshow MP4 of the play's scenes (not puppet character animation)."""
    from avatar.services import studio_video

    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = sorted(
        [item for item in project.get("scenes", []) if isinstance(item, dict)],
        key=lambda item: int(item.get("order") or 0),
    )
    if not scenes:
        raise ValueError("Add scenes before rendering a puppet performance video")
    cast = {str(item.get("id") or ""): str(item.get("name") or "") for item in project.get("cast") or [] if isinstance(item, dict)}
    from avatar.services.animate import _encode_mp4

    cast_colors = {str(item.get("id") or ""): str(item.get("color") or "#7c5cff") for item in project.get("cast") or [] if isinstance(item, dict)}
    width, height, fps = 960, 540, 8
    frames: list[Image.Image] = []
    font_title = ImageFont.load_default()
    with contextlib.suppress(OSError):
        font_title = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 28)
    try:
        font_body = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 24)
    except OSError:
        font_body = font_title
    for scene_index, scene in enumerate(scenes):
        speaker = cast.get(str(scene.get("speaker_id") or ""), "") or "Narrator"
        cast_colors.get(str(scene.get("speaker_id") or ""), "#7c5cff")
        text = str(scene.get("text") or "").strip()
        for frame_index in range(fps * 2):
            image = Image.new("RGB", (width, height), (245, 240, 255))
            draw = ImageDraw.Draw(image)
            draw.rectangle((0, height - 110, width, height), fill=(220, 208, 248))
            draw.text((32, 24), f"{project.get('title', 'Puppet play')} - {scene.get('title', 'Scene')}", font=font_title, fill=(45, 32, 80))
            phase = frame_index / max(1, fps)
            for cast_index, member in enumerate(project.get("cast") or []):
                cx = 140 + cast_index * 150
                cy = 320 + int(16 * abs((phase + cast_index * 0.35) % 2 - 1))
                body_color = str(member.get("color") or "#7c5cff")
                # articulated paper-puppet: body, dangling arms/legs and bobbing head
                arm_swing = int(18 * math.sin(phase * 3 + cast_index))
                draw.rounded_rectangle((cx - 34, cy + 28, cx + 34, cy + 100), radius=18, fill=body_color, outline=(35, 25, 60), width=3)
                draw.line((cx - 30, cy + 48, cx - 56, cy + 74 + arm_swing), fill=body_color, width=8)
                draw.line((cx + 30, cy + 48, cx + 56, cy + 74 - arm_swing), fill=body_color, width=8)
                draw.line((cx - 18, cy + 98, cx - 22, cy + 132), fill=(35, 25, 60), width=7)
                draw.line((cx + 18, cy + 98, cx + 22, cy + 132), fill=(35, 25, 60), width=7)
                draw.ellipse((cx - 46, cy - 46, cx + 46, cy + 46), fill=body_color, outline=(35, 25, 60), width=3)
                draw.ellipse((cx - 18, cy - 12, cx - 8, cy - 2), fill=(255, 255, 255))
                draw.ellipse((cx + 8, cy - 12, cx + 18, cy - 2), fill=(255, 255, 255))
                mouth = 6 + int(4 * abs((phase * 2 + cast_index) % 2 - 1))
                draw.arc((cx - 16, cy + 4, cx + 16, cy + 4 + mouth * 2), 0, 180, fill=(35, 25, 60), width=3)
                if cast_index == ((scene_index + frame_index // fps) % max(1, len(project.get("cast") or []))):
                    draw.rectangle((cx - 50, cy - 52, cx + 50, cy - 44), fill=(255, 217, 138))
                draw.text((cx - 48, cy + 138), str(member.get("name") or "")[:18], font=font_body, fill=(45, 32, 80))
            draw.text((32, 86), f"Scene {scene_index + 1}/{len(scenes)} - {speaker}", font=font_body, fill=(95, 75, 150))
            for line_index, line in enumerate(textwrap.wrap(text, width=42)[:5]):
                draw.text((32, 124 + line_index * 34), line, font=font_body, fill=(30, 24, 55))
            if scene.get("sound_effect"):
                draw.text((width - 260, 24), f"Sound: {scene.get('sound_effect')}"[:34], font=font_body, fill=(120, 80, 20))
            draw.text((width - 250, height - 34), "Local 2D paper-puppet animation", font=font_body, fill=(80, 65, 120))
            frames.append(image)
    video_id = f"vid-{uuid.uuid4().hex[:10]}"
    directory = studio_video._root(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{video_id}.mp4"
    temp = directory / f".{video_id}.mp4.tmp"
    try:
        if not _encode_mp4(settings, frames, fps, temp):
            raise ValueError("Local ffmpeg is needed to render a puppet animation video")
        temp.replace(target)
    finally:
        temp.unlink(missing_ok=True)
    video = {
        "id": video_id,
        "filename": f"{video_id}.mp4",
        "bytes": target.stat().st_size,
        "seconds": round(len(scenes) * 2.0, 1),
        "video_url": f"/api/studio-videos/{video_id}.mp4",
        "label": "Local 2D articulated paper-puppet animation",
        "generator": "local-paper-puppet",
        "note": "Local 2D articulated paper-puppet animation drawn with Pillow (bobbing heads, swinging arms, legs, active-speaker marker, scene text) and encoded with ffmpeg; no neural puppet rig or child voice cloning, no cloud call.",
    }
    project["performance"] = video
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def scribe_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scribe_analyze

    project = get_project(settings, project_id)
    if project is None:
        return None
    cast_names = {str(item.get("id") or ""): str(item.get("name") or "") for item in project.get("cast") or [] if isinstance(item, dict)}
    lines: list[str] = []
    for scene in project.get("scenes") or []:
        if not isinstance(scene, dict):
            continue
        text = str(scene.get("text") or "").strip()
        if not text:
            continue
        speaker = cast_names.get(str(scene.get("speaker_id") or ""), "") or "Narrator"
        lines.append(f"{speaker}: {text}")
    if not lines:
        raise ValueError("Add scenes before labeling speakers")
    project["scribe"] = scribe_analyze("\n".join(lines))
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
    result = scan_document(file_bytes, filename, media_type, settings=settings)
    text = _clean_multiline(str(result.get("text") or ""), 12000)
    if not text:
        raise ValueError("No readable text found in this document")
    updated_notes = False
    if replace or not str(project.get("notes") or "").strip():
        project["notes"] = text
        updated_notes = True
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
    }
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def _wav_duration(data: bytes) -> float:
    try:
        with wave.open(io.BytesIO(data), "rb") as reader:
            rate = reader.getframerate()
            return round(reader.getnframes() / float(rate), 2) if rate else 0.0
    except Exception:
        return 0.0


def render_scene_narration(
    settings: Settings,
    project_id: str,
    scene_id: str,
    *,
    voice: Any,
    language: str = "en",
    voice_id: str = "default",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    scene = next((item for item in scenes if item.get("id") == scene_id), None)
    if scene is None:
        return None
    cast_by_id = {item["id"]: item for item in project.get("cast", [])}
    speaker = cast_by_id.get(str(scene.get("speaker_id") or ""))
    text = str(scene.get("text") or "").strip()
    if speaker:
        text = f"{speaker.get('name')}: {text}"
    if not text:
        raise ValueError("Scene text is empty")
    wav = voice.synthesize(text, language=language or "en", voice_id=voice_id or "default")
    if not wav:
        raise ValueError("Local TTS returned no audio")
    directory = _narration_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    filename = f"{project_id}-{scene_id}-narration.wav"
    target = directory / filename
    temp = directory / f".{filename}.tmp"
    try:
        temp.write_bytes(wav)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    old_name = str(scene.get("narration_filename") or "")
    scene.update(
        {
            "narration_ready": True,
            "narration_filename": filename,
            "narration_url": f"/api/puppet/projects/{project_id}/scenes/{scene_id}/narration",
            "narration_bytes": len(wav),
            "narration_duration_seconds": _wav_duration(wav),
            "narration_rendered_at": _now_iso(),
            "narration_note": ("Synthetic narration generated locally with TTS from this scene's text. Labelled synthetic; no child voice cloning."),
            "narration_label": "Synthetic narration",
        }
    )
    if old_name and old_name != filename:
        (directory / old_name).unlink(missing_ok=True)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return scene


def narration_path(settings: Settings, project_id: str, scene_id: str) -> Path:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    scene = next((item for item in project.get("scenes", []) if item.get("id") == scene_id), None)
    if scene is None or not scene.get("narration_ready"):
        raise KeyError("Narration not found")
    path = _narration_dir(settings) / str(scene.get("narration_filename") or "")
    if not path.is_file():
        raise KeyError("Narration not found")
    return path


def render_full_voice(
    settings: Settings,
    project_id: str,
    *,
    voice: Any,
    language: str = "en",
    voice_id: str = "default",
) -> dict[str, Any] | None:
    """Generate local TTS narration for every scene and stitch one full-play WAV."""
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = sorted(
        [item for item in project.get("scenes", []) if isinstance(item, dict)],
        key=lambda item: int(item.get("order") or 0),
    )
    if not scenes:
        raise ValueError("Add scenes before generating voice acting")
    for scene in scenes:
        if not scene.get("narration_ready") or not scene.get("narration_filename"):
            render_scene_narration(
                settings,
                project_id,
                str(scene.get("id") or ""),
                voice=voice,
                language=language or "en",
                voice_id=voice_id or "default",
            )
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = sorted(
        [item for item in project.get("scenes", []) if isinstance(item, dict)],
        key=lambda item: int(item.get("order") or 0),
    )
    directory = _narration_dir(settings)
    files: list[tuple[dict[str, Any], Path]] = []
    for scene in scenes:
        name = str(scene.get("narration_filename") or "")
        path = directory / name
        if not name or not path.is_file():
            raise ValueError("A scene narration is missing; regenerate voice acting")
        files.append((scene, path))
    buffer = io.BytesIO()
    params: tuple[int, int, int, int, str, str] | None = None
    total_seconds = 0.0
    with wave.open(buffer, "wb") as writer:
        for _scene, path in files:
            with wave.open(str(path), "rb") as reader:
                current = (reader.getnchannels(), reader.getsampwidth(), reader.getframerate(), reader.getnframes(), reader.getcomptype(), reader.getcompname())
                if params is None:
                    params = current
                    writer.setnchannels(current[0])
                    writer.setsampwidth(current[1])
                    writer.setframerate(current[2])
                    writer.setcomptype(current[4], current[5])
                elif (current[0], current[1], current[2]) != (params[0], params[1], params[2]):
                    raise ValueError("Scene narration clips use different audio formats")
                writer.writeframes(reader.readframes(reader.getnframes()))
                total_seconds += reader.getnframes() / float(reader.getframerate() or 1)
    wav = buffer.getvalue()
    if not wav:
        raise ValueError("Local TTS returned no audio")
    directory.mkdir(parents=True, exist_ok=True)
    filename = f"{project_id}-full-voice.wav"
    target = directory / filename
    temp = directory / f".{filename}.tmp"
    try:
        temp.write_bytes(wav)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    old_name = str(project.get("full_voice_filename") or "")
    if old_name and old_name != filename:
        (directory / old_name).unlink(missing_ok=True)
    project.update(
        {
            "full_voice_ready": True,
            "full_voice_filename": filename,
            "full_voice_url": f"/api/puppet/projects/{project_id}/voice",
            "full_voice_bytes": len(wav),
            "full_voice_duration_seconds": round(total_seconds, 2),
            "full_voice_rendered_at": _now_iso(),
            "full_voice_label": "Synthetic play narration",
            "full_voice_note": (
                "All scenes narrated locally with TTS and stitched into one WAV; labelled synthetic. "
                "Built-in puppet cast only, no child voice cloning; no cloud call."
            ),
            "updated_at": _now_iso(),
        }
    )
    _replace(settings, project)
    return project


def full_voice_path(settings: Settings, project_id: str) -> Path:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    if not project.get("full_voice_ready"):
        raise KeyError("Voice acting not rendered")
    path = _narration_dir(settings) / str(project.get("full_voice_filename") or "")
    if not path.is_file():
        raise KeyError("Voice acting not rendered")
    return path


def _audio_b64(settings: Settings, scene: dict[str, Any]) -> str | None:
    name = str(scene.get("narration_filename") or "")
    if not name or not scene.get("narration_ready"):
        return None
    try:
        return base64.b64encode((_narration_dir(settings) / name).read_bytes()).decode("ascii")
    except Exception:
        return None


def export_html(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cast = project.get("cast") or []
    cast_by_id = {item["id"]: item for item in cast}
    cast_cards = "".join(
        '<div class="puppet">'
        f'<span class="dot" style="background:{html.escape(str(item.get("color") or "#444"))}">'
        f"{html.escape(str(item.get('name') or 'P')[:1])}</span>"
        f"<div><strong>{html.escape(str(item.get('name') or ''))}</strong>"
        f"<small>{html.escape(str(item.get('trait') or ''))}</small></div></div>"
        for item in cast
    )
    story: list[dict[str, Any]] = []
    for scene in project.get("scenes") or []:
        speaker = cast_by_id.get(str(scene.get("speaker_id") or ""))
        story.append(
            {
                "title": scene.get("title") or "",
                "speaker": speaker.get("name") if speaker else "",
                "color": speaker.get("color") if speaker else "#475569",
                "text": scene.get("text") or "",
                "sfx": scene.get("sound_effect") or "",
                "audio": _audio_b64(settings, scene),
                "hasAudio": bool(scene.get("narration_ready")),
            }
        )
    if not story:
        story = [
            {
                "title": "Scene 1",
                "speaker": "",
                "color": "#475569",
                "text": "No scenes written yet.",
                "sfx": "",
                "audio": None,
                "hasAudio": False,
            }
        ]
    payload = json.dumps(story, ensure_ascii=False).replace("</", "<\\/")
    esc = html.escape
    title = esc(str(project.get("title") or "Puppet Play"))
    moral = esc(str(project.get("moral") or ""))
    return f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} - Puppet Play</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 0; background: #fff8ef; color: #2b2118; }}
main {{ max-width: 820px; margin: 0 auto; padding: 26px 18px 44px; }}
.eyebrow {{ text-transform: uppercase; letter-spacing: .08em; font-size: 10px; font-weight: 700; color: #b45309; margin: 0 0 4px; }}
h1 {{ margin: 0 0 6px; font-size: 30px; }}
.moral {{ font-size: 15px; color: #6b4e2e; margin: 0 0 14px; }}
.cast {{ display: flex; gap: 10px; flex-wrap: wrap; margin: 0 0 18px; }}
.puppet {{ display: flex; gap: 8px; align-items: center; background: #fff; border: 1px solid #f0dfc8; border-radius: 12px; padding: 8px 10px; }}
.dot {{ width: 34px; height: 34px; border-radius: 50%; color: #fff; display: grid; place-items: center; font-weight: 800; }}
.puppet small {{ display: block; color: #7a6247; font-size: 11px; }}
.stage {{ background: #fff; border: 2px solid #f0dfc8; border-radius: 18px; padding: 18px; }}
.speaker {{ display: inline-flex; align-items: center; gap: 8px; font-weight: 800; font-size: 15px; margin-bottom: 8px; }}
.speaker .dot {{ width: 28px; height: 28px; font-size: 13px; }}
.text {{ font-size: 20px; line-height: 1.55; white-space: pre-wrap; margin: 0 0 10px; }}
.sfx {{ display: inline-block; background: #fef3c7; color: #92400e; border-radius: 999px; padding: 3px 10px; font-size: 12px; font-weight: 700; }}
.narration {{ margin-top: 10px; }}
.narration audio {{ width: 100%; }}
.narration .badge {{ display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; background: #e7f4eb; color: #23603f; padding: 2px 8px; border-radius: 999px; margin-bottom: 6px; }}
.bar {{ display: flex; justify-content: space-between; align-items: center; margin-top: 16px; gap: 10px; }}
button {{ background: #d97706; color: #fff; border: 0; border-radius: 12px; padding: 10px 18px; font: inherit; font-weight: 800; cursor: pointer; }}
button:disabled {{ opacity: .4; cursor: default; }}
.count {{ color: #7a6247; font-size: 12px; }}
footer {{ margin-top: 18px; color: #7a6247; font-size: 12px; line-height: 1.5; }}
</style></head>
<body><main>
<p class="eyebrow">Puppet play - local export</p>
<h1>{title}</h1>
{f'<p class="moral">What we practice: {moral}</p>' if moral else ""}
<div class="cast">{cast_cards}</div>
<section class="stage">
<div class="speaker" id="speaker"></div>
<p class="text" id="text"></p>
<div id="sfx"></div>
<div class="narration" id="narration"></div>
<div class="bar">
<button id="prev" type="button">Back</button>
<span class="count" id="count"></span>
<button id="next" type="button">Next</button>
</div>
</section>
<footer>Built-in puppet cast only - no child voice or face cloning. Audio/video render and voice acting are not applied yet. Grown-ups can read along. Exported on {esc(_now_iso())}.</footer>
</main>
<script>
const story = {payload};
let index = 0;
const speaker = document.getElementById('speaker');
const text = document.getElementById('text');
const sfx = document.getElementById('sfx');
const narration = document.getElementById('narration');
const count = document.getElementById('count');
const prev = document.getElementById('prev');
const next = document.getElementById('next');
function render() {{
  const scene = story[index];
  speaker.innerHTML = '';
  if (scene.speaker) {{
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = scene.color || '#475569';
    dot.textContent = scene.speaker.slice(0, 1);
    speaker.appendChild(dot);
    const name = document.createElement('span');
    name.textContent = scene.speaker;
    speaker.appendChild(name);
  }} else {{
    speaker.textContent = scene.title || '';
  }}
  text.textContent = scene.text || '';
  narration.innerHTML = '';
  if (scene.audio) {{
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = 'Synthetic narration (local TTS)';
    narration.appendChild(badge);
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.src = 'data:audio/wav;base64,' + scene.audio;
    narration.appendChild(audio);
  }}
  sfx.innerHTML = '';
  if (scene.sfx) {{
    const span = document.createElement('span');
    span.className = 'sfx';
    span.textContent = 'Sound: ' + scene.sfx;
    sfx.appendChild(span);
  }}
  count.textContent = 'Scene ' + (index + 1) + ' of ' + story.length;
  prev.disabled = index === 0;
  next.disabled = index === story.length - 1;
}}
prev.addEventListener('click', () => {{ if (index > 0) {{ index -= 1; render(); }} }});
next.addEventListener('click', () => {{ if (index < story.length - 1) {{ index += 1; render(); }} }});
render();
</script>
</body></html>
"""


def info() -> dict[str, Any]:
    return {
        "puppets": [dict(item) for item in PUPPETS],
        "label": "Illustrated puppet play",
        "local_only": True,
        "voice_acting_available": True,
        "full_voice_available": True,
        "note": (
            "Puppet Theater runs on this machine with a built-in puppet cast only; no child "
            "voice or face cloning. Export is a self-contained HTML play reader with a guardian "
            "note. Per-scene and full-play voice acting are generated locally with TTS (labelled synthetic, no child voice cloning); animated performance video is not applied yet. No cloud service is "
            "called."
        ),
    }


def _pdf_font(size: int) -> Any:
    for candidate in ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"):
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def export_pdf(settings: Settings, project_id: str) -> bytes | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    width, height = 900, 1200
    pages: list[Image.Image] = []
    page = Image.new("RGB", (width, height), (255, 248, 239))
    draw = ImageDraw.Draw(page)
    margin = 60
    y = 60

    def finish() -> None:
        draw.text(
            (margin, height - 44),
            "Built-in puppet cast only - no child voice or face cloning - audio/video render and voice acting are not applied yet.",
            font=_pdf_font(9),
            fill=(122, 98, 71),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (255, 248, 239))
        draw = ImageDraw.Draw(page)
        y = 60

    def lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int = 78, step: int = 21) -> None:
        nonlocal y
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y + step > height - 75:
                    new_page()
                draw.text((margin, y), line, font=font, fill=fill)
                y += step

    draw.text((margin, y), "PUPPET PLAY - LOCAL SCRIPT", font=_pdf_font(12), fill=(180, 83, 9))
    y += 24
    lines(str(project.get("title") or "Puppet Play"), _pdf_font(30), (43, 33, 24), wrap=38, step=36)
    y += 4
    if project.get("moral"):
        lines(f"What we practice: {project.get('moral')}", _pdf_font(13), (107, 78, 46))
    y += 6
    cast = project.get("cast") or []
    cast_line = "Cast: " + ", ".join(f"{item.get('name') or ''} ({item.get('trait') or ''})" for item in cast)
    if cast:
        lines(cast_line, _pdf_font(11), (122, 98, 71))
    y += 16
    cast_by_id = {item["id"]: item for item in cast if isinstance(item, dict) and item.get("id")}
    scenes = project.get("scenes") or []
    if not scenes:
        lines("No scenes written yet.", _pdf_font(14), (122, 98, 71))
    for index, scene in enumerate(scenes):
        speaker = cast_by_id.get(str(scene.get("speaker_id") or ""))
        if y + 110 > height - 75:
            new_page()
        draw.text((margin, y), f"Scene {index + 1}", font=_pdf_font(11), fill=(180, 83, 9))
        y += 20
        lines(str(scene.get("title") or ""), _pdf_font(19), (43, 33, 24), wrap=60, step=25)
        if speaker:
            draw.text(
                (margin, y),
                f"{speaker.get('name') or ''}:",
                font=_pdf_font(13),
                fill=(107, 78, 46),
            )
            y += 22
        y += 2
        lines(str(scene.get("text") or ""), _pdf_font(15), (43, 33, 24), wrap=72, step=25)
        if scene.get("sound_effect"):
            lines(f"Sound cue: {scene.get('sound_effect')}", _pdf_font(11), (146, 64, 14))
        y += 18
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def export_json(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    return json.dumps(project, ensure_ascii=False, indent=2)
