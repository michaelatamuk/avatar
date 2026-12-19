"""Music Video Studio: local-only scene boards for a Sing song.

Projects persist JSON under <AVATAR_HOME>/music-video/projects.json. Scene images reuse the
Imagine service (local worker model or deterministic Pillow fallback), so the studio works
offline and never calls a cloud service.
"""

from __future__ import annotations

import json
import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings
from avatar.services import imagine as imagine_service
from avatar.services import sing as sing_service

STYLES: list[dict[str, str]] = [
    {"id": "cinematic", "title": "Cinematic"},
    {"id": "neon", "title": "Neon"},
    {"id": "poster", "title": "Poster"},
    {"id": "portrait", "title": "Portrait"},
    {"id": "watercolor", "title": "Watercolor"},
]
STYLE_IDS = {item["id"] for item in STYLES}
MOTIONS: list[dict[str, str]] = [
    {"id": "still", "title": "Still frame"},
    {"id": "pan", "title": "Slow pan"},
    {"id": "zoom", "title": "Slow zoom"},
]
MOTION_IDS = {item["id"] for item in MOTIONS}
DEFAULT_SECTIONS = ["Verse 1", "Chorus", "Verse 2", "Finale"]
MAX_SCENES = 8
AI_LABEL = "AI-generated"


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    text_value = str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    return text_value[:limit]


def _project_path(settings: Settings) -> Path:
    return settings.home / "music-video" / "projects.json"


def _read_projects(settings: Settings) -> list[dict[str, Any]]:
    path = _project_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("projects") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_projects(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _project_path(settings)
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


def styles() -> list[dict[str, str]]:
    return [dict(item) for item in STYLES]


def motions() -> list[dict[str, str]]:
    return [dict(item) for item in MOTIONS]


def _validate_style(style: str) -> str:
    cleaned = str(style or "cinematic").strip().lower()
    if cleaned not in STYLE_IDS:
        raise ValueError(f"style must be one of {', '.join(sorted(STYLE_IDS))}")
    return cleaned


def _validate_motion(motion: str) -> str:
    cleaned = str(motion or "still").strip().lower()
    if cleaned not in MOTION_IDS:
        raise ValueError(f"motion must be one of {', '.join(sorted(MOTION_IDS))}")
    return cleaned


def _section_from_line(line: str, index: int) -> tuple[str, str]:
    stripped = line.strip()
    match = re.match(r"^\[([^\]]{1,40})\]\s*(.*)$", stripped)
    if match:
        fallback = DEFAULT_SECTIONS[index % len(DEFAULT_SECTIONS)]
        return match.group(1).strip() or fallback, match.group(2).strip()
    lowered = stripped.lower()
    for name in ("verse", "chorus", "bridge", "outro", "intro", "finale"):
        if lowered.startswith(name):
            return name.title(), stripped
    return DEFAULT_SECTIONS[index % len(DEFAULT_SECTIONS)], stripped


def _scene_beats(lyrics: str, title: str) -> list[tuple[str, str]]:
    raw_lines = [line.strip() for line in _clean_multiline(lyrics, 4000).split("\n")]
    beats: list[tuple[str, str]] = []
    pending_section = ""
    for index, line in enumerate(raw_lines):
        if not line:
            continue
        header_only = re.match(r"^\[([^\]]{1,40})\]$", line)
        if header_only:
            pending_section = header_only.group(1).strip()
            continue
        default_section, excerpt = _section_from_line(line, len(beats))
        section = pending_section or default_section
        pending_section = ""
        beats.append((section, excerpt or section))
        if index == 0:
            continue
    if not beats:
        beats = [
            (section, f"{title} — {section.lower()} scene")
            for section in DEFAULT_SECTIONS
        ]
    if len(beats) > MAX_SCENES:
        head = beats[: MAX_SCENES - 1]
        tail_section = beats[MAX_SCENES - 1][0]
        tail_excerpt = " / ".join(item[1] for item in beats[MAX_SCENES - 1 :])
        beats = [*head, (tail_section, tail_excerpt)]
    return beats


def _split_lyrics(lyrics: str, title: str) -> list[dict[str, str]]:
    scenes: list[dict[str, str]] = []
    for section, excerpt in _scene_beats(lyrics, title):
        scenes.append(
            {
                "section": section[:40],
                "lyrics_excerpt": excerpt[:200],
                "prompt": f"{title}, {section.lower()} scene, {excerpt}"[:400],
            }
        )
    return scenes


def _make_scene(raw: dict[str, Any], order: int, style: str) -> dict[str, Any]:
    chosen_style = str(raw.get("style") or style).strip().lower()
    if chosen_style not in STYLE_IDS:
        chosen_style = style
    return {
        "id": _new_id("mvs"),
        "order": order,
        "section": _clean(str(raw.get("section") or ""), 40) or f"Scene {order}",
        "lyrics_excerpt": _clean(str(raw.get("lyrics_excerpt") or ""), 200),
        "prompt": _clean(str(raw.get("prompt") or ""), 400),
        "style": chosen_style,
        "image_id": "",
        "image_url": "",
        "image_generator": "",
        "motion": "still",
        "duration": 4,
        "sound_ids": [],
    }


def _reorder(scenes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    for index, scene in enumerate(scenes):
        scene["order"] = index + 1
    return scenes


def list_projects(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_projects(settings), key=lambda item: str(item.get("updated_at", "")), reverse=True
    )


def get_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_projects(settings) if item.get("id") == project_id), None)


def _song_snapshot(settings: Settings, song_id: str) -> dict[str, str]:
    cleaned = _clean(song_id, 80)
    if not cleaned:
        return {"song_id": "", "song_title": "", "song_style_title": "", "song_audio_url": ""}
    songs = sing_service.list_songs(settings)
    song = next((item for item in songs if item.get("id") == cleaned), None)
    if song is None:
        raise ValueError("Song not found in Sing songs")
    return {
        "song_id": cleaned,
        "song_title": _clean(str(song.get("title") or "Untitled song"), 120),
        "song_style_title": _clean(str(song.get("style_title") or ""), 40),
        "song_audio_url": str(song.get("audio_url") or ""),
    }


def create_project(
    settings: Settings,
    *,
    title: str,
    song_id: str = "",
    persona_id: str = "",
    lyrics: str = "",
    style: str = "cinematic",
) -> dict[str, Any]:
    cleaned_title = _clean(title, 120)
    if not cleaned_title:
        raise ValueError("Title cannot be empty")
    style_id = _validate_style(style)
    snapshot = _song_snapshot(settings, song_id)
    scenes = _reorder(
        [
            _make_scene(item, index + 1, style_id)
            for index, item in enumerate(_split_lyrics(lyrics, cleaned_title))
        ]
    )
    now = _now_iso()
    project: dict[str, Any] = {
        "id": _new_id("mv"),
        "title": cleaned_title,
        "song_id": snapshot["song_id"],
        "song_title": snapshot["song_title"],
        "song_style_title": snapshot["song_style_title"],
        "song_audio_url": snapshot["song_audio_url"],
        "persona_id": _clean(persona_id, 80),
        "style": style_id,
        "status": "draft",
        "label": AI_LABEL,
        "note": (
            "Local-only music video plan: scene images use the local image worker or the "
            "built-in Pillow demo renderer. Video render is not applied yet."
        ),
        "scenes": scenes,
        "created_at": now,
        "updated_at": now,
    }
    items = _read_projects(settings)
    items.insert(0, project)
    _write_projects(settings, items)
    return project


def _replace(settings: Settings, updated: dict[str, Any]) -> dict[str, Any]:
    items = _read_projects(settings)
    for index, item in enumerate(items):
        if item.get("id") == updated.get("id"):
            items[index] = updated
            break
    _write_projects(settings, items)
    return updated


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    song_id: str | None = None,
    persona_id: str | None = None,
    style: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Title cannot be empty")
        project["title"] = cleaned
    if song_id is not None:
        project.update(_song_snapshot(settings, song_id))
    if persona_id is not None:
        project["persona_id"] = _clean(persona_id, 80)
    if style is not None:
        project["style"] = _validate_style(style)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    return True


def add_scene(
    settings: Settings,
    project_id: str,
    *,
    section: str = "",
    lyrics_excerpt: str = "",
    prompt: str = "",
    style: str = "",
    duration: int = 4,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    if len(scenes) >= MAX_SCENES:
        raise ValueError(f"A project can have at most {MAX_SCENES} scenes")
    order = len(scenes) + 1
    scene = _make_scene(
        {
            "section": section or f"Scene {order}",
            "lyrics_excerpt": lyrics_excerpt,
            "prompt": prompt or f"{project['title']}, scene {order}",
            "style": style or project.get("style") or "cinematic",
        },
        order,
        str(project.get("style") or "cinematic"),
    )
    if 2 <= duration <= 12:
        scene["duration"] = int(duration)
    scenes.append(scene)
    project["scenes"] = _reorder(scenes)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return scene


def update_scene(
    settings: Settings,
    project_id: str,
    scene_id: str,
    *,
    section: str | None = None,
    lyrics_excerpt: str | None = None,
    prompt: str | None = None,
    style: str | None = None,
    motion: str | None = None,
    duration: int | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    scene = next((item for item in scenes if item.get("id") == scene_id), None)
    if scene is None:
        return None
    if section is not None:
        scene["section"] = _clean(section, 40) or scene.get("section", "Scene")
    if lyrics_excerpt is not None:
        scene["lyrics_excerpt"] = _clean(lyrics_excerpt, 200)
    if prompt is not None:
        cleaned = _clean(prompt, 400)
        if not cleaned:
            raise ValueError("Scene prompt cannot be empty")
        scene["prompt"] = cleaned
    if style is not None:
        scene["style"] = _validate_style(style)
    if motion is not None:
        scene["motion"] = _validate_motion(motion)
    if duration is not None:
        if duration < 2 or duration > 12:
            raise ValueError("Scene duration must be between 2 and 12 seconds")
        scene["duration"] = int(duration)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return scene


def delete_scene(settings: Settings, project_id: str, scene_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    remaining = [item for item in scenes if item.get("id") != scene_id]
    if len(remaining) == len(scenes):
        return False
    project["scenes"] = _reorder(remaining)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return True


def generate_scene_image(
    settings: Settings, project_id: str, scene_id: str
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    scene = next((item for item in scenes if item.get("id") == scene_id), None)
    if scene is None:
        return None
    style = str(scene.get("style") or project.get("style") or "cinematic")
    if style not in STYLE_IDS:
        style = "cinematic"
    prompt = _clean(str(scene.get("prompt") or ""), 400)
    if not prompt:
        prompt = f"{project.get('title', 'Music video')}, {scene.get('section', 'scene')} scene"
    image = imagine_service.generate_image(
        settings,
        prompt=prompt,
        style=style,
        aspect="16:9",
        persona_id=str(project.get("persona_id") or ""),
    )
    scene["image_id"] = image["id"]
    scene["image_url"] = image["image_url"]
    scene["image_generator"] = image["generator"]
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return scene


def export_bundle(settings: Settings, project_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    return {
        "format": "avatar-music-video-bundle-v1",
        "exported_at": _now_iso(),
        "note": (
            "Scene board bundle only. Images are stored locally; render/mux of an MP4 is not "
            "applied yet."
        ),
        "project": project,
    }
