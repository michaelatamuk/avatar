"""Parent-voice storybook: consented parent sample, themed stories, highlighting, exports (L2)."""

from __future__ import annotations

import base64
import hashlib
import html
import importlib
import io
import json
import os
import re
import uuid
import wave
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings
from avatar.services.voice import VoiceClient, VoiceUnavailable

PARENT_CONSENT_PROMPT = (
    "I consent to using my recorded voice locally to narrate stories for my own family."
)
AUDIO_EXTENSIONS = {
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/wave": ".wav",
    "audio/webm": ".webm",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/ogg": ".ogg",
}
MAX_BANNED = 40

THEMES: dict[str, dict[str, Any]] = {
    "bedtime": {
        "title": "Bedtime",
        "lines": [
            "Once upon a time, {child} watched the moon climb over the quiet hills.",
            "A little star whispered, 'Even the smallest light helps the night.'",
            "{child} took a slow breath and felt sleepy, safe and warm.",
            "Goodnight, {child}. Tomorrow is waiting with new wonders.",
        ],
    },
    "courage": {
        "title": "Courage",
        "lines": [
            "{child} stood at the edge of the garden and felt a tiny flutter.",
            "'I can try one small step,' said {child}, and took it.",
            "The path was wobbly, but every brave step made it easier.",
            "That evening {child} smiled: courage had been there all along.",
        ],
    },
    "sharing": {
        "title": "Sharing",
        "lines": [
            "{child} brought a basket of warm bread to the park.",
            "A new friend sat alone on the bench, watching the birds.",
            "{child} shared half the bread, and the afternoon grew brighter.",
            "They laughed together, and {child} learned that sharing makes room for more.",
        ],
    },
    "curiosity": {
        "title": "Curiosity",
        "lines": [
            "{child} found a curious blue pebble by the stream.",
            "Instead of rushing on, {child} looked closely and asked questions.",
            "Every answer opened a new path through the moss and stones.",
            "Being curious turned an ordinary walk into an adventure.",
        ],
    },
    "nature": {
        "title": "Nature",
        "lines": [
            "Early in the morning, {child} followed the sound of rustling leaves.",
            "The trees were waking up, and a bird sang a bright hello.",
            "{child} planted a seed in the soft earth and gave it water.",
            "'Grow well, little seed,' said {child}. 'I will visit you soon.'",
        ],
    },
}

DEFAULT_SETTINGS: dict[str, Any] = {"banned_words": [], "banned_values": []}


def _root(settings: Settings) -> Path:
    return settings.home / "storybook"


def _read_json(path: Path, default: dict[str, Any]) -> dict[str, Any]:
    if not path.is_file():
        return json.loads(json.dumps(default))
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return json.loads(json.dumps(default))
    return loaded if isinstance(loaded, dict) else json.loads(json.dumps(default))


def _write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _clean_list(values: list[str]) -> list[str]:
    cleaned: list[str] = []
    for value in values:
        normalized = " ".join(str(value).split()).lower()[:40]
        if normalized and normalized not in cleaned:
            cleaned.append(normalized)
        if len(cleaned) >= MAX_BANNED:
            break
    return cleaned


def get_settings(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "settings.json", DEFAULT_SETTINGS)
    merged = json.loads(json.dumps(DEFAULT_SETTINGS))
    merged["banned_words"] = _clean_list(
        stored.get("banned_words", []) if isinstance(stored.get("banned_words"), list) else []
    )
    merged["banned_values"] = _clean_list(
        stored.get("banned_values", []) if isinstance(stored.get("banned_values"), list) else []
    )
    return merged


def update_settings(settings: Settings, changes: dict[str, Any]) -> dict[str, Any]:
    current = get_settings(settings)
    if isinstance(changes.get("banned_words"), list):
        current["banned_words"] = _clean_list(changes["banned_words"])
    if isinstance(changes.get("banned_values"), list):
        current["banned_values"] = _clean_list(changes["banned_values"])
    _write_json(_root(settings) / "settings.json", current)
    return current


def _contains_banned(text_value: str, banned: list[str]) -> str | None:
    lower = text_value.lower()
    for word in banned:
        if word and word in lower:
            return word
    return None


def _clean_child_name(value: str) -> str:
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValueError("child_name cannot be empty")
    if len(cleaned) > 30:
        raise ValueError("child_name cannot exceed 30 characters")
    if not re.fullmatch(r"[^\W\d_]+(?:[ '-][^\W\d_]+)*", cleaned, flags=re.UNICODE):
        raise ValueError("child_name must use letters, spaces, hyphens or apostrophes")
    return cleaned


def _clean_theme(theme: str) -> str:
    key = theme.strip().lower()
    if key not in THEMES:
        raise ValueError(f"theme must be one of {', '.join(sorted(THEMES))}")
    return key


def _validate_story_inputs(
    settings: Settings, theme: str, child_name: str, lesson: str
) -> tuple[str, str, str]:
    key = _clean_theme(theme)
    name = _clean_child_name(child_name)
    clean_lesson = " ".join(lesson.split())
    if len(clean_lesson) > 120:
        raise ValueError("lesson cannot exceed 120 characters")
    prefs = get_settings(settings)
    blocked = prefs["banned_words"] + prefs["banned_values"]
    for candidate in (name, clean_lesson, THEMES[key]["title"]):
        hit = _contains_banned(candidate, blocked)
        if hit is not None:
            raise ValueError(f"Blocked word or value: {hit}")
    return key, name, clean_lesson


def _build_lines(key: str, child: str, lesson: str) -> list[str]:
    lines = [line.format(child=child) for line in THEMES[key]["lines"]]
    if lesson:
        lines.append(f"And {child} remembered: {lesson}.")
    return lines


def _voice_dir(settings: Settings) -> Path:
    return _root(settings) / "voice"


def voice_status(settings: Settings) -> dict[str, Any]:
    meta_path = _voice_dir(settings) / "voice.json"
    if not meta_path.is_file():
        return {"available": False, "consent": False, "voice_id": None}
    meta = _read_json(meta_path, {})
    sample = _voice_dir(settings) / str(meta.get("filename", ""))
    if not sample.is_file():
        return {"available": False, "consent": False, "voice_id": None}
    return {
        "available": True,
        "voice_id": meta.get("voice_id", "parent-1"),
        "consent": bool(meta.get("consent", False)),
        "bytes": int(meta.get("bytes", 0)),
        "content_type": meta.get("content_type", ""),
        "created_at": meta.get("created_at"),
        "attested": bool(meta.get("attestation")),
        "sample_hint": "about one minute of clear speech works best",
    }


def store_parent_voice(
    settings: Settings,
    *,
    filename: str,
    content_type: str,
    data: bytes,
    consent: bool,
    attestation: str,
) -> dict[str, Any]:
    """Store a parent's ~1 minute sample locally after explicit consent."""
    if not consent or attestation.strip() != PARENT_CONSENT_PROMPT:
        raise PermissionError(
            "Explicit parent consent is required with the exact consent statement "
            "before storing a voice sample"
        )
    extension = AUDIO_EXTENSIONS.get(content_type)
    if extension is None:
        extension = Path(filename).suffix.lower()[:6] or ".bin"
    if len(data) < 512:
        raise ValueError("Voice sample is too short; record about one minute of speech")
    directory = _voice_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    for old in directory.glob("parent-voice.*"):
        old.unlink(missing_ok=True)
    target = directory / f"parent-voice{extension}"
    target.write_bytes(data)
    meta = {
        "voice_id": "parent-1",
        "filename": target.name,
        "content_type": content_type,
        "bytes": len(data),
        "consent": True,
        "attestation": attestation.strip(),
        "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "scope": "local narration of stories for this family only",
    }
    _write_json(directory / "voice.json", meta)
    return voice_status(settings)


def store_persona_voice_sample(
    settings: Settings,
    *,
    filename: str,
    content_type: str,
    data: bytes,
    persona_id: str,
) -> dict[str, Any]:
    """Reuse a persona's already-consented voice sample for family story narration."""
    clean_persona = persona_id.strip()
    if not clean_persona:
        raise ValueError("persona_id cannot be empty")
    extension = AUDIO_EXTENSIONS.get(content_type)
    if extension is None:
        extension = Path(filename).suffix.lower()[:6] or ".bin"
    if len(data) < 512:
        raise ValueError("Voice sample is too short; record about one minute of speech")
    directory = _voice_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    for old in directory.glob("parent-voice.*"):
        old.unlink(missing_ok=True)
    target = directory / f"parent-voice{extension}"
    target.write_bytes(data)
    meta = {
        "voice_id": "parent-1",
        "filename": target.name,
        "content_type": content_type,
        "bytes": len(data),
        "consent": True,
        "attestation": "Reused the consented voice sample saved on the persona",
        "source": "persona",
        "persona_id": clean_persona,
        "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "scope": "local narration of stories for this family only",
    }
    _write_json(directory / "voice.json", meta)
    return voice_status(settings)


def delete_parent_voice(settings: Settings, voice_id: str = "parent-1") -> bool:
    if voice_id != "parent-1":
        return False
    directory = _voice_dir(settings)
    meta_path = directory / "voice.json"
    if not meta_path.is_file():
        return False
    for path in directory.glob("parent-voice.*"):
        path.unlink(missing_ok=True)
    meta_path.unlink(missing_ok=True)
    return True


def _load_stories(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_root(settings) / "stories.json", {"stories": []})
    items = payload.get("stories")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save_stories(settings: Settings, stories: list[dict[str, Any]]) -> None:
    _write_json(_root(settings) / "stories.json", {"stories": stories[-100:]})


def create_story(
    settings: Settings, *, theme: str, child_name: str, lesson: str = ""
) -> dict[str, Any]:
    key, name, clean_lesson = _validate_story_inputs(settings, theme, child_name, lesson)
    lines = _build_lines(key, name, clean_lesson)
    prefs = get_settings(settings)
    hit = _contains_banned(" ".join(lines), prefs["banned_words"] + prefs["banned_values"])
    if hit is not None:
        raise ValueError(f"Blocked word or value: {hit}")
    now = datetime.now(UTC)
    story: dict[str, Any] = {
        "id": f"story-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}",
        "title": f"{name} and the {THEMES[key]['title']} Story",
        "theme": key,
        "theme_title": THEMES[key]["title"],
        "child_name": name,
        "lesson": clean_lesson,
        "lines": lines,
        "created_at": now.isoformat(timespec="seconds"),
        "illustration": {
            "kind": "illustrated_child_avatar",
            "cloned_child_face": False,
            "note": "Abstract illustration generated locally; child photos are never accepted.",
        },
        "narration": None,
    }
    stories = _load_stories(settings)
    stories.append(story)
    _save_stories(settings, stories)
    return story


def list_stories(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _load_stories(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )


def get_story(settings: Settings, story_id: str) -> dict[str, Any] | None:
    return next((item for item in _load_stories(settings) if item.get("id") == story_id), None)


def list_themes() -> list[dict[str, str]]:
    return [{"id": key, "title": str(value["title"])} for key, value in THEMES.items()]


def update_story(
    settings: Settings,
    story_id: str,
    *,
    title: str | None = None,
    lines: list[str] | None = None,
) -> dict[str, Any] | None:
    """Edit a story draft (title and/or lines) with the same safety checks as creation."""
    stories = _load_stories(settings)
    story = next((item for item in stories if item.get("id") == story_id), None)
    if story is None:
        return None
    prefs = get_settings(settings)
    blocked = prefs["banned_words"] + prefs["banned_values"]
    if title is not None:
        clean_title = " ".join(title.split())[:120]
        if not clean_title:
            raise ValueError("title cannot be empty")
        hit = _contains_banned(clean_title, blocked)
        if hit is not None:
            raise ValueError(f"Blocked word or value: {hit}")
        story["title"] = clean_title
    if lines is not None:
        cleaned: list[str] = []
        for raw in lines:
            line = " ".join(str(raw).split())
            if not line:
                raise ValueError("story lines cannot be empty")
            if len(line) > 300:
                raise ValueError("story lines cannot exceed 300 characters")
            hit = _contains_banned(line, blocked)
            if hit is not None:
                raise ValueError(f"Blocked word or value: {hit}")
            cleaned.append(line)
        if not cleaned or len(cleaned) > 12:
            raise ValueError("a story needs between 1 and 12 lines")
        story["lines"] = cleaned
        story["edited_at"] = datetime.now(UTC).isoformat(timespec="seconds")
        if story.get("narration"):
            # Word timings no longer match edited text; require a fresh narration.
            story["narration"] = None
    _save_stories(settings, stories)
    return story


def _wav_duration_ms(data: bytes) -> tuple[float, tuple[int, int, int], bytes] | None:
    try:
        with wave.open(io.BytesIO(data), "rb") as handle:
            params = (handle.getnchannels(), handle.getsampwidth(), handle.getframerate())
            frames = handle.readframes(handle.getnframes())
            duration_ms = 1000.0 * handle.getnframes() / max(1, handle.getframerate())
            return duration_ms, params, frames
    except (wave.Error, EOFError):
        return None


def _word_timings(line: str, start_ms: int, end_ms: int) -> list[dict[str, Any]]:
    words = line.split()
    if not words:
        return []
    total_chars = sum(max(1, len(word)) for word in words)
    cursor = start_ms
    timings = []
    remaining = max(1, end_ms - start_ms)
    accumulated = 0
    for word in words:
        accumulated += max(1, len(word))
        word_end = start_ms + int(round(remaining * accumulated / total_chars))
        timings.append({"word": word, "start_ms": cursor, "end_ms": max(cursor + 1, word_end)})
        cursor = word_end
    if timings:
        timings[-1]["end_ms"] = end_ms
    return timings


def narrate_story(
    settings: Settings,
    story_id: str,
    voice: VoiceClient,
    *,
    language: str = "en",
) -> dict[str, Any]:
    """Narrate a story with the consented local parent voice and word-highlight timings."""
    stories = _load_stories(settings)
    story = next((item for item in stories if item.get("id") == story_id), None)
    if story is None:
        return {}
    status = voice_status(settings)
    if not status.get("available") or not status.get("consent"):
        raise PermissionError(
            "A consented parent voice sample is required before narrating stories"
        )
    directory = _voice_dir(settings)
    meta = _read_json(directory / "voice.json", {})
    sample_path = directory / str(meta.get("filename", ""))
    if not sample_path.is_file():
        raise PermissionError("The consented parent voice sample is missing; record it again")
    reference_audio = (
        sample_path.name,
        sample_path.read_bytes(),
        str(meta.get("content_type") or "audio/wav"),
    )
    lines: list[str] = [str(line) for line in story["lines"]]
    if not lines:
        raise VoiceUnavailable("Nothing was narrated")
    # One synthesis call for the whole story: voice cloning per line took over a minute for four
    # short lines, which made the Listen button feel broken. Timings are distributed across lines
    # by character share of the spoken text so highlighting still follows the audio.
    spoken_text = " ".join(lines)
    try:
        audio = voice.synthesize(
            spoken_text,
            language=language.strip()[:16] or "en",
            voice_id="default",
            reference_audio=reference_audio,
        )
    except VoiceUnavailable:
        raise
    parsed = _wav_duration_ms(audio)
    if parsed is None:
        raise VoiceUnavailable("Narration engine returned a non-WAV clip")
    duration_ms, (channels, sampwidth, framerate), frames = parsed
    total_ms = max(len(lines), int(round(duration_ms)))
    line_meta: list[dict[str, Any]] = []
    weights = [max(1, len(line)) for line in lines]
    total_weight = sum(weights)
    cursor_ms = 0
    allocated = 0
    for index, line in enumerate(lines):
        share = max(1, int(round(total_ms * weights[index] / total_weight)))
        if index == len(lines) - 1:
            share = max(1, total_ms - allocated)
        start_ms = cursor_ms
        end_ms = start_ms + share
        line_meta.append(
            {
                "text": line,
                "start_ms": start_ms,
                "end_ms": end_ms,
                "words": _word_timings(line, start_ms, end_ms),
            }
        )
        cursor_ms = end_ms
        allocated += share
    cursor_ms = total_ms
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(channels)
        handle.setsampwidth(sampwidth)
        handle.setframerate(framerate)
        handle.writeframes(frames)
    narration_id = f"narration-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
    narration_dir = _root(settings) / "narrations"
    narration_dir.mkdir(parents=True, exist_ok=True)
    (narration_dir / f"{narration_id}.wav").write_bytes(buffer.getvalue())
    narration: dict[str, Any] = {
        "id": narration_id,
        "story_id": story_id,
        "language": language.strip()[:16] or "en",
        "duration_ms": cursor_ms,
        "lines": line_meta,
        "audio_bytes": buffer.tell(),
        "audio_url": f"/api/storybook/narrations/{narration_id}/audio",
        "voice_consent": True,
        "label": "AI-generated narration in a parent-consented voice",
        "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
    }
    (narration_dir / f"{narration_id}.json").write_text(
        json.dumps(narration, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    story["narration"] = narration
    _save_stories(settings, stories)
    return narration


def narration_audio_path(settings: Settings, narration_id: str) -> Path | None:
    if not re.fullmatch(r"narration-[A-Za-z0-9-]+", narration_id):
        return None
    target = _root(settings) / "narrations" / f"{narration_id}.wav"
    return target if target.is_file() else None


def illustration_png(child_name: str) -> bytes:
    """Deterministic abstract child avatar illustration (never a cloned child face)."""
    pil_image = importlib.import_module("PIL.Image")
    pil_draw = importlib.import_module("PIL.ImageDraw")
    digest = hashlib.sha256(child_name.encode("utf-8")).digest()
    backgrounds = [(255, 236, 210), (222, 241, 255), (232, 244, 224), (243, 228, 250)]
    shirts = [(255, 93, 143), (117, 184, 255), (143, 227, 200), (255, 183, 94)]
    background = backgrounds[digest[0] % len(backgrounds)]
    shirt = shirts[digest[1] % len(shirts)]
    hair = [(92, 64, 51), (44, 44, 52), (156, 102, 52), (120, 72, 90)][digest[2] % 4]
    image = pil_image.new("RGB", (512, 512), background)
    draw = pil_draw.Draw(image)
    draw.ellipse((70, 330, 442, 620), fill=shirt)
    draw.ellipse((170, 140, 342, 342), fill=(255, 224, 196))
    draw.pieslice((160, 118, 352, 280), 180, 360, fill=hair)
    draw.ellipse((160, 210, 190, 250), fill=hair)
    draw.ellipse((322, 210, 352, 250), fill=hair)
    draw.ellipse((212, 236, 232, 260), fill=(44, 44, 52))
    draw.ellipse((280, 236, 300, 260), fill=(44, 44, 52))
    draw.ellipse((206, 258, 215, 266), fill=(255, 255, 255))
    draw.ellipse((274, 258, 283, 266), fill=(255, 255, 255))
    draw.arc((226, 270, 286, 316), start=15, end=165, fill=(160, 74, 74), width=6)
    for x, y, r in ((96, 100, 8), (420, 86, 6), (388, 150, 5), (80, 190, 5)):
        draw.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def _font(size: int) -> Any:
    image_font = importlib.import_module("PIL.ImageFont")
    candidates = [
        os.environ.get("AVATAR_BRAND_FONT_PATH", ""),
        os.environ.get("AVATAR_BRAND_FONT", ""),
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "C:/Windows/Fonts/arial.ttf",
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            try:
                return image_font.truetype(candidate, size=size)
            except OSError:
                continue
    return image_font.load_default()


def _story_pdf(story: dict[str, Any], illustration: bytes | None) -> bytes:
    pil_image = importlib.import_module("PIL.Image")
    pil_draw = importlib.import_module("PIL.ImageDraw")
    width, height, margin = 1240, 1754, 90
    title_font = _font(42)
    body_font = _font(30)
    meta_font = _font(20)
    pages: list[Any] = []
    page = pil_image.new("RGB", (width, height), "white")
    draw = pil_draw.Draw(page)
    y = margin

    def new_page() -> None:
        nonlocal page, draw, y
        pages.append(page)
        page = pil_image.new("RGB", (width, height), "white")
        draw = pil_draw.Draw(page)
        y = margin

    def write_block(text_value: str, font: Any, line_height: int, gap: int = 14) -> None:
        nonlocal y
        for paragraph in str(text_value).splitlines() or [""]:
            words = paragraph.split()
            lines: list[str] = []
            current = ""
            for word in words:
                probe = f"{current} {word}".strip()
                if draw.textlength(probe, font=font) <= width - 2 * margin:
                    current = probe
                else:
                    if current:
                        lines.append(current)
                    current = word
            if current:
                lines.append(current)
            for line in lines or [""]:
                if y + line_height > height - margin:
                    new_page()
                draw.text((margin, y), line, fill="black", font=font)
                y += line_height
            y += gap

    write_block(story["title"], title_font, 54, 18)
    write_block("Illustrated avatar - never a cloned child face.", meta_font, 28, 18)
    if illustration is not None:
        try:
            art = pil_image.open(io.BytesIO(illustration)).convert("RGB").resize((320, 320))
            page.paste(art, (width - margin - 320, margin))
        except Exception:
            pass
    write_block(f"Theme: {story['theme_title']}", meta_font, 28, 18)
    for line in story["lines"]:
        write_block(line, body_font, 42, 18)
    write_block("AI-generated narration in a parent-consented voice.", meta_font, 28, 18)
    pages.append(page)
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:], resolution=150.0)
    return buffer.getvalue()


def _story_html(story: dict[str, Any], illustration: bytes, audio: bytes | None) -> str:
    narration = story.get("narration") or {}
    lines_meta = narration.get("lines") if isinstance(narration, dict) else None
    art_b64 = base64.b64encode(illustration).decode("ascii")
    audio_b64 = base64.b64encode(audio).decode("ascii") if audio else ""
    parts: list[str] = [
        "<!doctype html><html lang='en'><head><meta charset='utf-8'>",
        f"<title>{html.escape(story['title'])}</title>",
        "<style>body{font-family:Georgia,serif;max-width:760px;margin:32px auto;padding:0 20px;"
        "line-height:1.8;color:#1c1b22}h1{line-height:1.2}.art{width:220px;border-radius:24px}"
        ".meta{color:#666;font-size:14px}.w{border-radius:4px;padding:1px 2px}"
        ".w.active{background:#ffd6e2;color:#1a0910}</style></head><body>",
        f"<img class='art' src='data:image/png;base64,{art_b64}' alt='Illustrated child avatar'>",
        f"<h1>{html.escape(story['title'])}</h1>",
        "<p class='meta'>Illustrated avatar - never a cloned child face. "
        "AI-generated narration in a parent-consented voice.</p>",
    ]
    if audio_b64:
        parts.append(
            f"<audio id='story-audio' controls src='data:audio/wav;base64,{audio_b64}'></audio>"
        )
    parts.append("<div id='story-text'>")
    if isinstance(lines_meta, list) and lines_meta:
        word_index = 0
        for line in lines_meta:
            parts.append("<p class='line'>")
            for entry in line.get("words", []):
                parts.append(
                    f"<span class='w' id='w{word_index}' data-start='{entry['start_ms']}' "
                    f"data-end='{entry['end_ms']}'>{html.escape(entry['word'])}</span> "
                )
                word_index += 1
            parts.append("</p>")
    else:
        for line in story["lines"]:
            parts.append(f"<p class='line'>{html.escape(line)}</p>")
    parts.append("</div>")
    parts.append(
        "<script>(function(){var a=document.getElementById('story-audio');if(!a)return;"
        "var ws=[].slice.call(document.querySelectorAll('.w'));"
        "a.addEventListener('timeupdate',function(){var t=a.currentTime*1000;"
        "ws.forEach(function(w){var s=+w.dataset.start,e=+w.dataset.end;"
        "w.classList.toggle('active',t>=s&&t<e);});});})();</script>"
    )
    parts.append("</body></html>")
    return "\n".join(parts)


def set_story_ambience(
    settings: Settings, story_id: str, *, sound_id: str = ""
) -> dict[str, Any] | None:
    """Attach a local Sound clip as story ambience; empty sound_id clears it."""
    from avatar.services import sound as sound_service

    stories = _load_stories(settings)
    story = next((item for item in stories if item.get("id") == story_id), None)
    if story is None:
        return None
    cleaned = str(sound_id or "").strip()
    snapshot: dict[str, Any] | None = None
    if cleaned:
        try:
            snapshot = sound_service.clip_snapshot(settings, cleaned)
        except KeyError as exc:
            raise ValueError("Sound clip not found") from exc
    story["ambience"] = snapshot
    story["ambience_sound_id"] = snapshot["id"] if snapshot else ""
    story["ambience_title"] = snapshot["title"] if snapshot else ""
    story["ambience_audio_url"] = snapshot["audio_url"] if snapshot else ""
    story["ambience_updated_at"] = datetime.now(UTC).isoformat(timespec="seconds")
    _save_stories(settings, stories)
    return story


def export_story(settings: Settings, story_id: str, fmt: str = "html") -> tuple[bytes, str, str]:
    story = get_story(settings, story_id)
    if story is None:
        raise KeyError(story_id)
    illustration = illustration_png(story["child_name"])
    narration = story.get("narration") or {}
    audio_path = None
    if isinstance(narration, dict) and narration.get("id"):
        audio_path = narration_audio_path(settings, str(narration["id"]))
    audio = audio_path.read_bytes() if audio_path is not None else None
    normalized = fmt.strip().lower()
    if normalized == "html":
        return (
            _story_html(story, illustration, audio).encode("utf-8"),
            "text/html; charset=utf-8",
            f"{story_id}.html",
        )
    if normalized == "pdf":
        return _story_pdf(story, illustration), "application/pdf", f"{story_id}.pdf"
    if normalized == "json":
        payload = {
            "version": "avatar-storybook-v1",
            "story": story,
            "illustration_mime": "image/png",
        }
        return (
            json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8"),
            "application/json",
            f"{story_id}.json",
        )
    if normalized == "zip":
        buffer = io.BytesIO()
        manifest = {
            "version": "avatar-storybook-pack-v1",
            "story_id": story_id,
            "title": story["title"],
            "theme": story["theme"],
            "parent_voice_consent": True,
            "cloned_child_face": False,
            "illustration": "illustration.png",
            "audio": "audio.wav" if audio is not None else None,
            "label": "AI-generated narration in a parent-consented voice",
            "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
        }
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
            archive.writestr("story.html", _story_html(story, illustration, audio))
            archive.writestr("story.pdf", _story_pdf(story, illustration))
            archive.writestr("story.json", json.dumps(story, ensure_ascii=False, indent=2))
            archive.writestr("illustration.png", illustration)
            if audio is not None:
                archive.writestr("audio.wav", audio)
        return buffer.getvalue(), "application/zip", f"{story_id}-pack.zip"
    raise ValueError("format must be one of html, pdf, json, zip")
