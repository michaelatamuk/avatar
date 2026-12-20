"""Music Video Studio: local-only scene boards for a Sing song.

Projects persist JSON under <AVATAR_HOME>/music-video/projects.json. Scene images reuse the
Imagine service (local worker model or deterministic Pillow fallback), so the studio works
offline and never calls a cloud service.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import uuid
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont, ImageOps

from avatar.config import Settings
from avatar.services import imagine as imagine_service
from avatar.services import sing as sing_service
from avatar.services import sound as sound_service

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
        "sound_ids": [],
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
    sound_ids: list[str] | None = None,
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
    if sound_ids is not None:
        cleaned_ids = [str(item).strip() for item in sound_ids if str(item).strip()][:3]
        project["sound_ids"] = cleaned_ids
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    renders = _read_renders(settings)
    for record in [item for item in renders if item.get("project_id") == project_id]:
        (_renders_dir(settings) / str(record.get("filename") or "")).unlink(missing_ok=True)
    if len(renders) != len([item for item in renders if item.get("project_id") != project_id]):
        _write_renders(
            settings, [item for item in renders if item.get("project_id") != project_id]
        )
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


RENDER_SIZE = (480, 270)
RENDER_FPS = 4


def _renders_dir(settings: Settings) -> Path:
    return settings.home / "music-video" / "renders"


def _renders_path(settings: Settings) -> Path:
    return settings.home / "music-video" / "renders.json"


def _read_renders(settings: Settings) -> list[dict[str, Any]]:
    path = _renders_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("renders") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_renders(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _renders_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"renders": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _ffmpeg_binary(settings: Settings) -> str:
    configured = settings.ffmpeg_path.strip()
    if configured and Path(configured).is_file():
        return configured
    if configured:
        found = shutil.which(configured)
        if found:
            return found
    return shutil.which("ffmpeg") or ""


def _font(size: int) -> Any:
    for candidate in ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"):
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def _placeholder_frame(title: str, scene: dict[str, Any]) -> Image.Image:
    width, height = RENDER_SIZE
    image = Image.new("RGB", (width, height), (24, 18, 46))
    draw = ImageDraw.Draw(image)
    for y in range(height):
        ratio = y / max(1, height - 1)
        color = (
            int(34 * (1 - ratio) + 76 * ratio),
            int(22 * (1 - ratio) + 32 * ratio),
            int(66 * (1 - ratio) + 120 * ratio),
        )
        draw.line([(0, y), (width, y)], fill=color)
    draw.rectangle([16, 16, width - 16, height - 16], outline=(190, 175, 255), width=1)
    draw.text((28, 30), title[:42], font=_font(20), fill=(255, 255, 255))
    section = str(scene.get("section") or "Scene")[:40]
    draw.text((28, 62), section, font=_font(15), fill=(224, 216, 255))
    excerpt = str(scene.get("lyrics_excerpt") or "")[:80]
    if excerpt:
        draw.text((28, 92), excerpt, font=_font(12), fill=(206, 198, 236))
    draw.text(
        (28, height - 40),
        "Placeholder - no scene image yet",
        font=_font(11),
        fill=(255, 214, 140),
    )
    return image


def _scene_frame(settings: Settings, project: dict[str, Any], scene: dict[str, Any]) -> Image.Image:
    image_id = str(scene.get("image_id") or "")
    if image_id:
        try:
            path = imagine_service.image_path(settings, image_id)
            with Image.open(path) as source:
                return ImageOps.fit(
                    source.convert("RGB"),
                    RENDER_SIZE,
                    method=Image.Resampling.LANCZOS,
                )
        except Exception:
            pass
    return _placeholder_frame(str(project.get("title") or "Music video"), scene)


def _motion_frames(
    base: Image.Image, motion: str, duration: int, fps: int = RENDER_FPS
) -> list[Image.Image]:
    width, height = RENDER_SIZE
    count = max(1, int(round(duration * fps)))
    if motion not in {"pan", "zoom"} or count == 1:
        return [base.copy() for _ in range(count)]
    frames: list[Image.Image] = []
    for index in range(count):
        ratio = index / max(1, count - 1)
        if motion == "zoom":
            scale = 1.0 + 0.14 * ratio
            big_w, big_h = int(width * scale), int(height * scale)
            enlarged = base.resize((big_w, big_h), Image.Resampling.LANCZOS)
            left = (big_w - width) // 2
            top = (big_h - height) // 2
            frames.append(enlarged.crop((left, top, left + width, top + height)))
        else:
            scale = 1.12
            big_w, big_h = int(width * scale), int(height * scale)
            enlarged = ImageOps.fit(base, (big_w, big_h), method=Image.Resampling.LANCZOS)
            left = int((big_w - width) * ratio)
            top = (big_h - height) // 2
            frames.append(enlarged.crop((left, top, left + width, top + height)))
    return frames


def _burn_label(frame: Image.Image, section: str, order: int, total: int) -> Image.Image:
    image = frame.copy()
    draw = ImageDraw.Draw(image)
    width, height = image.size
    label = f"{AI_LABEL} - Music Video Studio"
    draw.rectangle([0, height - 20, width, height], fill=(10, 8, 20))
    draw.text((8, height - 17), label, font=_font(10), fill=(255, 255, 255))
    tag = f"Scene {order}/{total} - {section[:28]}"
    box = draw.textbbox((0, 0), tag, font=_font(10))
    tag_x = width - (box[2] - box[0]) - 8
    draw.text((tag_x, height - 17), tag, font=_font(10), fill=(224, 216, 255))
    return image


def _render_frames(
    settings: Settings, project: dict[str, Any]
) -> tuple[list[Image.Image], list[int], bool]:
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    frames: list[Image.Image] = []
    durations_ms: list[int] = []
    used_placeholder = False
    total = len(scenes)
    for index, scene in enumerate(scenes):
        image_id = str(scene.get("image_id") or "")
        has_image = bool(image_id)
        if has_image:
            try:
                imagine_service.image_path(settings, image_id)
            except KeyError:
                has_image = False
        if not has_image:
            used_placeholder = True
        base = _scene_frame(settings, project, scene)
        duration = int(scene.get("duration") or 4)
        duration = max(2, min(12, duration))
        motion = str(scene.get("motion") or "still")
        section = str(scene.get("section") or f"Scene {index + 1}")
        per_frame_ms = int(round(1000 / RENDER_FPS))
        for frame in _motion_frames(base, motion, duration):
            frames.append(_burn_label(frame, section, index + 1, total))
            durations_ms.append(per_frame_ms)
    return frames, durations_ms, used_placeholder


def _encode_gif(frames: list[Image.Image], durations_ms: list[int], target: Path) -> bool:
    if not frames:
        return False
    try:
        frames[0].save(
            target,
            format="GIF",
            save_all=True,
            append_images=frames[1:],
            duration=durations_ms,
            loop=0,
            optimize=False,
        )
    except Exception:
        return False
    return target.is_file() and target.stat().st_size > 0


def _encode_mp4(
    settings: Settings,
    frames: list[Image.Image],
    audio_path: Path | None,
    target: Path,
    backing_path: Path | None = None,
) -> bool:
    ffmpeg = _ffmpeg_binary(settings)
    if not ffmpeg or not frames:
        return False
    with tempfile.TemporaryDirectory(prefix="avatar-music-video-") as temp_dir:
        folder = Path(temp_dir)
        for index, frame in enumerate(frames):
            frame.save(folder / f"frame_{index:04d}.jpg", format="JPEG", quality=86)
        command = [
            ffmpeg,
            "-y",
            "-loglevel",
            "error",
            "-framerate",
            str(RENDER_FPS),
            "-i",
            str(folder / "frame_%04d.jpg"),
        ]
        has_song = audio_path is not None and audio_path.is_file()
        has_backing = backing_path is not None and backing_path.is_file()
        if has_song:
            command += ["-i", str(audio_path)]
        if has_backing:
            command += ["-i", str(backing_path)]
        command += [
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
        ]
        if has_song and has_backing:
            command += ["-filter_complex", "[1:a][2:a]amix=inputs=2:duration=first:dropout_transition=0", "-c:a", "aac", "-shortest"]
        elif has_song:
            command += ["-c:a", "aac", "-shortest"]
        elif has_backing:
            command += ["-c:a", "aac", "-shortest"]
        command.append(str(target))
        try:
            result = subprocess.run(command, capture_output=True, timeout=240, check=False)
        except (OSError, subprocess.SubprocessError):
            return False
    return result.returncode == 0 and target.is_file() and target.stat().st_size > 0


def _wav_seconds(path: Path) -> float:
    try:
        with wave.open(str(path), "rb") as reader:
            rate = reader.getframerate()
            return round(reader.getnframes() / float(rate), 2) if rate else 0.0
    except Exception:
        return 0.0


def render_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    if not scenes:
        raise ValueError("Add at least one scene before rendering")
    total_seconds = sum(max(2, min(12, int(scene.get("duration") or 4))) for scene in scenes)
    if total_seconds > 90:
        raise ValueError("Rendered music video is limited to 90 seconds; shorten scene durations")
    frames, durations_ms, used_placeholder = _render_frames(settings, project)
    audio_path: Path | None = None
    song_id = str(project.get("song_id") or "")
    if song_id:
        try:
            audio_path = sing_service.audio_path(settings, song_id)
        except KeyError:
            audio_path = None
    backing_paths: list[Path] = []
    for sound_id in (project.get("sound_ids") or [])[:3]:
        try:
            backing_paths.append(sound_service.audio_path(settings, str(sound_id)))
        except KeyError:
            continue
    backing_path: Path | None = backing_paths[0] if backing_paths else None
    directory = _renders_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    render_id = _new_id("mvr")
    media_type = "image/gif"
    format_name = "gif"
    generator = "local-demo"
    audio_included = False
    note = (
        "Local demo render: scene images animated with your motion hints into an animated GIF. "
        "ffmpeg is not available, so the song audio is not muxed; play it alongside the GIF."
    )
    ffmpeg = _ffmpeg_binary(settings)
    if ffmpeg:
        temp_mp4 = directory / f".{render_id}.mp4.tmp"
        try:
            encoded = (
                _encode_mp4(settings, frames, audio_path, temp_mp4, backing_path)
                if backing_path is not None
                else _encode_mp4(settings, frames, audio_path, temp_mp4)
            )
            if encoded:
                final_mp4 = directory / f"{render_id}.mp4"
                os.replace(temp_mp4, final_mp4)
                media_type = "video/mp4"
                format_name = "mp4"
                audio_included = audio_path is not None or backing_path is not None
                note = (
                    "Local demo render: scene images animated with your motion hints into an MP4"
                    + (" with the Sing song audio" if audio_path is not None else "")
                    + (" plus Sound backing." if backing_path is not None else ("." if audio_path is None else "."))
                    + " Lip-sync of a talking persona is a separate clip unless exported with Render scenes + lip-sync."
                )
        finally:
            temp_mp4.unlink(missing_ok=True)
    if format_name == "gif":
        gif_path = directory / f"{render_id}.gif"
        if not _encode_gif(frames, durations_ms, gif_path):
            raise ValueError("Could not encode the music video preview")
    if used_placeholder:
        note += " Scenes without artwork used labelled placeholder cards."
    path = directory / f"{render_id}.{format_name}"
    record: dict[str, Any] = {
        "id": render_id,
        "project_id": project_id,
        "project_title": str(project.get("title") or ""),
        "format": format_name,
        "media_type": media_type,
        "filename": path.name,
        "bytes": path.stat().st_size,
        "width": RENDER_SIZE[0],
        "height": RENDER_SIZE[1],
        "fps": RENDER_FPS,
        "duration_seconds": total_seconds,
        "audio_included": audio_included,
        "song_audio_url": str(project.get("song_audio_url") or "") if audio_included else "",
        "used_placeholder": used_placeholder,
        "generator": generator,
        "label": AI_LABEL,
        "note": note,
        "created_at": _now_iso(),
        "download_url": f"/api/music-video/renders/{render_id}/download",
    }
    items = _read_renders(settings)
    items.insert(0, record)
    _write_renders(settings, items)
    return record


def list_renders(settings: Settings, project_id: str) -> list[dict[str, Any]]:
    return [item for item in _read_renders(settings) if item.get("project_id") == project_id]


def render_path(settings: Settings, render_id: str) -> tuple[Path, str, str]:
    if not re.fullmatch(r"mvr-[a-z0-9-]+", render_id):
        raise KeyError("Render not found")
    record = next((item for item in _read_renders(settings) if item.get("id") == render_id), None)
    if record is None:
        raise KeyError("Render not found")
    path = _renders_dir(settings) / str(record.get("filename") or "")
    if not path.is_file():
        raise KeyError("Render not found")
    media_type = str(record.get("media_type") or "application/octet-stream")
    filename = str(record.get("filename") or path.name)
    return path, media_type, filename


def delete_render(settings: Settings, render_id: str) -> bool:
    items = _read_renders(settings)
    record = next((item for item in items if item.get("id") == render_id), None)
    remaining = [item for item in items if item.get("id") != render_id]
    if len(remaining) == len(items):
        return False
    _write_renders(settings, remaining)
    if record is not None:
        (_renders_dir(settings) / str(record.get("filename") or "")).unlink(missing_ok=True)
    return True


def render_unified_project(
    settings: Settings,
    project_id: str,
    *,
    voice: Any,
    photo_bytes: bytes,
    photo_filename: str,
    photo_content_type: str,
) -> dict[str, Any] | None:
    """Render a single MP4: lip-sync singing clip followed by animated scenes (needs ffmpeg + worker)."""
    project = get_project(settings, project_id)
    if project is None:
        return None
    song_id = str(project.get("song_id") or "")
    if not song_id:
        raise ValueError("Choose a Sing song before unified export")
    try:
        song_path = sing_service.audio_path(settings, song_id)
    except KeyError as exc:
        raise ValueError("Song audio file is missing") from exc
    ffmpeg = _ffmpeg_binary(settings)
    if not ffmpeg:
        raise ValueError(
            "Unified scene + lip-sync export needs local ffmpeg and the local lip-sync worker. "
            "Scene renders and the separate lip-sync clip still work offline."
        )
    video = voice.lipsync(
        photo_bytes,
        photo_filename or "avatar.png",
        photo_content_type or "image/png",
        song_path.read_bytes(),
        "song.wav",
        "audio/wav",
    )
    if not video:
        raise ValueError("The lip-sync worker returned an empty video")
    scene_render = render_project(settings, project_id)
    if scene_render is None or scene_render.get("format") != "mp4":
        raise ValueError("Unified export needs a local MP4 scene render; enable local ffmpeg")
    directory = _renders_dir(settings)
    render_id = _new_id("mvu")
    lip_path = directory / f".{render_id}-lipsync.mp4"
    scenes_path = directory / f".{render_id}-scenes.mp4"
    target = directory / f"{render_id}.mp4"
    concat_file = directory / f".{render_id}-concat.txt"
    try:
        lip_path.write_bytes(video)
        scenes_source = render_path(settings, str(scene_render.get("id")))[0]
        scenes_path.write_bytes(scenes_source.read_bytes())
        concat_file.write_text(
            f"file '{lip_path.as_posix()}'\nfile '{scenes_path.as_posix()}'\n", encoding="utf-8"
        )
        command = [
            ffmpeg, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0",
            "-i", str(concat_file), "-c:v", "libx264", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-movflags", "+faststart", str(target),
        ]
        result = subprocess.run(command, capture_output=True, timeout=300, check=False)
        if result.returncode != 0 or not target.is_file() or target.stat().st_size == 0:
            raise ValueError("Local ffmpeg could not combine the lip-sync clip and scenes")
    finally:
        for temp in (lip_path, scenes_path, concat_file):
            temp.unlink(missing_ok=True)
    record = {
        "id": render_id,
        "project_id": project_id,
        "filename": target.name,
        "format": "mp4",
        "media_type": "video/mp4",
        "bytes": target.stat().st_size,
        "seconds": 0.0,
        "audio_included": True,
        "lip_sync_included": True,
        "generator": "worker-model",
        "label": AI_LABEL,
        "note": "Unified local export: lip-sync singing clip followed by animated scenes with song audio and any Sound backing.",
        "created_at": _now_iso(),
    }
    renders = _read_renders(settings)
    renders.insert(0, record)
    _write_renders(settings, renders[:100])
    return record
