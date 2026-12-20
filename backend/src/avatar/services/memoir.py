"""Legacy / Memoir Studio: weekly prompts, local sessions and family exports (L1)."""

from __future__ import annotations

import html
import importlib
import io
import json
import os
import re
import shutil
import uuid
import wave
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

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
IMAGE_EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
MAX_PHOTOS = 6
MAX_PROMPT_CHARS = 300
MAX_TRANSCRIPT_CHARS = 4000

WEEKLY_PROMPTS: tuple[str, ...] = (
    "What is your earliest memory of home?",
    "Who taught you something you still use every day?",
    "What did you want to be when you were a child?",
    "Describe a meal that always felt like family.",
    "What was the first song you remember loving?",
    "Tell me about a teacher who changed how you saw the world.",
    "What did a typical Saturday look like when you were young?",
    "Who was your first best friend, and what did you do together?",
    "What is a family tradition you hope continues?",
    "Tell me about the first place you lived away from home.",
    "What was a job you were proud of, even if it was hard?",
    "Describe a time you laughed until you could not stop.",
    "What object from your past do you wish you still had?",
    "Who did you look up to growing up, and why?",
    "What was the most important lesson your parents taught you?",
    "Tell me about a trip that stayed with you.",
    "What did you learn to cook or make with your own hands?",
    "Describe the street or neighbourhood where you grew up.",
    "What is a book or film that shaped you?",
    "Tell me about a time you were brave when you did not feel brave.",
    "What did you and your siblings or cousins argue about?",
    "What was your favourite holiday, and how did you celebrate it?",
    "Who was the first person you fell in love with?",
    "Tell me about a mistake that taught you something important.",
    "What new skill surprised you by being enjoyable?",
    "Describe a sound or smell that instantly takes you back.",
    "What did you think your life would be like at this age?",
    "Tell me about someone who helped your family through a hard time.",
    "What is something you changed your mind about?",
    "What was a small kindness someone showed you that you never forgot?",
    "Tell me about a day that started badly and ended well.",
    "What tradition did you invent for your own family or friends?",
    "Which possession meant the most to you as a teenager?",
    "Describe a piece of music that always lifts your mood.",
    "What advice would you give your younger self?",
    "Tell me about a community or club that felt like a second home.",
    "What is a place where you feel most like yourself?",
    "Who did you share your secrets with growing up?",
    "Describe a meal you will never forget, and who was at the table.",
    "What did you love about the work you did?",
    "Tell me about a time a stranger became a friend.",
    "What is a skill you would still like to learn?",
    "How did your family mark birthdays or anniversaries?",
    "Tell me about a photograph you wish you could step into.",
    "What is something you are proud of that nobody knows about?",
    "Describe a season of change in your life.",
    "Who is someone you would like to thank, and what would you say?",
    "What did you learn about love from the people around you?",
    "Tell me about a promise you kept.",
    "What is a story your family tells about you?",
    "Describe something you built, fixed or made with pride.",
    "What do you hope people remember about you?",
)

DEFAULT_SETTINGS: dict[str, Any] = {
    "synthetic_answers_consent": False,
    "executor": {"name": "", "relationship": "", "contact": "", "authority_confirmed": False},
    "next_of_kin": {"name": "", "relationship": "", "contact": ""},
    "retention_years": 10,
    "family_default": "real_recording",
}


def _root(settings: Settings) -> Path:
    return settings.home / "memoir"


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


def get_settings(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "settings.json", DEFAULT_SETTINGS)
    merged = json.loads(json.dumps(DEFAULT_SETTINGS))
    merged.update({key: value for key, value in stored.items() if key in merged})
    for section in ("executor", "next_of_kin"):
        stored_section = stored.get(section)
        if isinstance(stored_section, dict):
            merged[section].update(
                {key: value for key, value in stored_section.items() if key in merged[section]}
            )
    merged["synthetic_answers_consent"] = bool(merged.get("synthetic_answers_consent"))
    merged["family_default"] = "real_recording"
    return merged


def update_settings(settings: Settings, changes: dict[str, Any]) -> dict[str, Any]:
    current = get_settings(settings)
    if changes.get("synthetic_answers_consent") is not None:
        current["synthetic_answers_consent"] = bool(changes["synthetic_answers_consent"])
    if changes.get("retention_years") is not None:
        years = int(changes["retention_years"])
        if years < 1 or years > 100:
            raise ValueError("retention_years must be between 1 and 100")
        current["retention_years"] = years
    executor_keys = ("name", "relationship", "contact", "authority_confirmed")
    if any(changes.get(f"executor_{key}") is not None for key in executor_keys):
        executor = dict(current["executor"])
        for key in executor_keys:
            value = changes.get(f"executor_{key}")
            if value is not None:
                executor[key] = (
                    bool(value)
                    if key == "authority_confirmed"
                    else " ".join(str(value).split())[:160]
                )
        if executor["name"] or executor["contact"] or executor["authority_confirmed"]:
            if not executor["authority_confirmed"]:
                raise ValueError(
                    "Executor access requires confirmed executor / next-of-kin authority"
                )
            if not executor["name"] or not executor["contact"]:
                raise ValueError("Executor access requires a name and contact details")
        current["executor"] = executor
    kin_keys = ("name", "relationship", "contact")
    if any(changes.get(f"next_of_kin_{key}") is not None for key in kin_keys):
        kin = dict(current["next_of_kin"])
        for key in kin_keys:
            value = changes.get(f"next_of_kin_{key}")
            if value is not None:
                kin[key] = " ".join(str(value).split())[:160]
        if (kin["name"] or kin["contact"]) and (not kin["name"] or not kin["contact"]):
            raise ValueError("Next-of-kin contact requires both a name and contact details")
        current["next_of_kin"] = kin
    _write_json(_root(settings) / "settings.json", current)
    return current


def weekly_prompts(week: str | None = None) -> dict[str, Any]:
    total = len(WEEKLY_PROMPTS)
    if week:
        match = re.fullmatch(r"(\d{4})-?W(\d{1,2})", week.strip())
        if not match:
            raise ValueError("week must use YYYY-Www")
        year = int(match.group(1))
        number = int(match.group(2))
        if number < 1 or number > 53:
            raise ValueError("week number must be between 1 and 53")
        index = (number - 1) % total
        label = f"{year}-W{number:02d}"
    else:
        today = datetime.now(UTC).isocalendar()
        index = (today.week - 1) % total
        label = f"{today.year}-W{today.week:02d}"
    return {
        "week": label,
        "index": index + 1,
        "total": total,
        "prompt": WEEKLY_PROMPTS[index],
        "next_prompts": [WEEKLY_PROMPTS[(index + offset) % total] for offset in range(1, 4)],
        "all_prompts": list(WEEKLY_PROMPTS),
    }


def _wav_duration_seconds(data: bytes) -> float:
    try:
        with wave.open(io.BytesIO(data), "rb") as handle:
            rate = max(1, handle.getframerate())
            return round(handle.getnframes() / rate, 2)
    except (wave.Error, EOFError, OSError):
        return 0.0


def _normalize_session(item: dict[str, Any], position: int | None = None) -> dict[str, Any]:
    """Backfill v2 fields for sessions written before ordering/photo metadata existed."""
    prompt = str(item.get("prompt", ""))
    transcript = str(item.get("transcript", ""))
    normalized = dict(item)
    normalized["title"] = str(item.get("title") or prompt)[:160]
    if position is not None and not isinstance(item.get("order"), int):
        normalized["order"] = position
    source = str(item.get("transcript_source") or "")
    if source not in {"typed", "transcribed"}:
        source = "transcribed" if item.get("transcript_status") == "transcribed" else "typed"
    if "transcript_status" not in normalized:
        normalized["transcript_status"] = "typed" if transcript.strip() else "none"
    normalized["transcript_source"] = source if transcript.strip() else ""
    photos: list[dict[str, Any]] = []
    for index, photo in enumerate(item.get("photos") or []):
        if not isinstance(photo, dict):
            continue
        entry = dict(photo)
        entry.setdefault("caption", "")
        entry.setdefault("added_at", item.get("created_at"))
        entry.setdefault("index", index)
        photos.append(entry)
    normalized["photos"] = photos
    normalized.setdefault("duration_seconds", float(item.get("audio_seconds") or 0.0))
    normalized.setdefault("kind", "real_recording")
    normalized.setdefault("synthetic_answers", False)
    normalized.setdefault("has_audio", False)
    normalized.setdefault("story", "")
    return normalized


def _load_sessions(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_root(settings) / "sessions.json", {"sessions": []})
    items = payload.get("sessions")
    raw = [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []
    ordered_by_creation = sorted(raw, key=lambda item: str(item.get("created_at", "")))
    positions = {id(item): index for index, item in enumerate(ordered_by_creation)}
    sessions = [_normalize_session(item, positions[id(item)]) for item in raw]
    for index, session in enumerate(sorted(sessions, key=lambda entry: (entry["order"], str(entry.get("created_at", ""))))):
        session["order"] = index
    return sessions


def _save_sessions(settings: Settings, sessions: list[dict[str, Any]]) -> None:
    _write_json(_root(settings) / "sessions.json", {"sessions": sessions})


def ordered_sessions(settings: Settings) -> list[dict[str, Any]]:
    """Chapters in explicit book order (oldest first when order is tied)."""
    return sorted(
        _load_sessions(settings),
        key=lambda item: (int(item.get("order", 0)), str(item.get("created_at", ""))),
    )


def list_sessions(settings: Settings) -> list[dict[str, Any]]:
    """Newest chapter first for the book shelf while keeping the order field for export."""
    return sorted(
        _load_sessions(settings),
        key=lambda item: (int(item.get("order", 0)), str(item.get("created_at", ""))),
        reverse=True,
    )


def reorder_sessions(settings: Settings, session_ids: list[str]) -> list[dict[str, Any]]:
    sessions = _load_sessions(settings)
    known = {str(item["id"]) for item in sessions}
    requested = [str(session_id) for session_id in session_ids]
    if len(requested) != len(set(requested)) or set(requested) != known:
        raise ValueError("order must list every memoir chapter id exactly once")
    positions = {session_id: index for index, session_id in enumerate(requested)}
    for item in sessions:
        item["order"] = positions[str(item["id"])]
    _save_sessions(settings, sessions)
    return ordered_sessions(settings)


def get_session(settings: Settings, session_id: str) -> dict[str, Any] | None:
    for item in _load_sessions(settings):
        if item.get("id") == session_id:
            return item
    return None


def create_session(
    settings: Settings,
    *,
    prompt: str,
    transcript: str = "",
    story: str = "",
    audio: tuple[str, str, bytes] | None = None,
    photos: list[tuple[str, str, bytes]] | None = None,
    title: str = "",
    transcript_source: str = "",
    photo_captions: list[str] | None = None,
) -> dict[str, Any]:
    """Store a memoir session with the real recording and photos by default."""
    clean_prompt = " ".join(prompt.split())
    if not clean_prompt:
        raise ValueError("Prompt cannot be empty")
    if len(clean_prompt) > MAX_PROMPT_CHARS:
        raise ValueError(f"Prompt cannot exceed {MAX_PROMPT_CHARS} characters")
    clean_title = " ".join(title.split())[:160] or clean_prompt[:160]
    clean_transcript = transcript.strip()[:MAX_TRANSCRIPT_CHARS]
    clean_story = story.strip()[:MAX_TRANSCRIPT_CHARS]
    if audio is None and not clean_transcript and not clean_story:
        raise ValueError("A real recording, transcript or story is required")
    photo_items = photos or []
    if len(photo_items) > MAX_PHOTOS:
        raise ValueError(f"At most {MAX_PHOTOS} photos are allowed per session")
    captions = [str(item).strip()[:120] for item in (photo_captions or [])]
    now = datetime.now(UTC)
    session_id = f"memoir-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
    directory = _root(settings) / "sessions" / session_id
    directory.mkdir(parents=True, exist_ok=True)
    source = transcript_source.strip().lower()
    if source not in {"typed", "transcribed"}:
        source = "typed" if clean_transcript else ""
    record: dict[str, Any] = {
        "id": session_id,
        "prompt": clean_prompt,
        "title": clean_title,
        "transcript": clean_transcript,
        "story": clean_story,
        "created_at": now.isoformat(timespec="seconds"),
        "kind": "real_recording",
        "synthetic_answers": False,
        "has_audio": False,
        "audio_filename": None,
        "audio_content_type": None,
        "audio_bytes": 0,
        "audio_seconds": 0.0,
        "duration_seconds": 0.0,
        "transcript_status": "typed" if clean_transcript else "none",
        "transcript_source": source if clean_transcript else "",
        "order": len(_load_sessions(settings)),
        "photos": [],
    }
    try:
        if audio is not None:
            filename, content_type, data = audio
            extension = AUDIO_EXTENSIONS.get(content_type)
            if extension is None:
                extension = Path(filename).suffix.lower()[:6] or ".bin"
            target = directory / f"recording{extension}"
            target.write_bytes(data)
            seconds = _wav_duration_seconds(data)
            record.update(
                {
                    "has_audio": True,
                    "audio_filename": target.name,
                    "audio_content_type": content_type,
                    "audio_bytes": len(data),
                    "audio_seconds": seconds,
                    "duration_seconds": seconds,
                }
            )
        for index, (filename, content_type, data) in enumerate(photo_items, start=1):
            extension = IMAGE_EXTENSIONS.get(
                content_type, Path(filename).suffix.lower()[:6] or ".img"
            )
            name = f"photo-{index}{extension}"
            (directory / name).write_bytes(data)
            record["photos"].append(
                {
                    "filename": name,
                    "content_type": content_type,
                    "bytes": len(data),
                    "caption": captions[index - 1] if index - 1 < len(captions) else "",
                    "added_at": now.isoformat(timespec="seconds"),
                    "index": index - 1,
                }
            )
    except Exception:
        shutil.rmtree(directory, ignore_errors=True)
        raise
    sessions = _load_sessions(settings)
    record["order"] = len(sessions)
    sessions.append(record)
    _save_sessions(settings, sessions)
    return record


def delete_session(settings: Settings, session_id: str) -> bool:
    sessions = ordered_sessions(settings)
    remaining = [item for item in sessions if item.get("id") != session_id]
    if len(remaining) == len(sessions):
        return False
    for index, item in enumerate(remaining):
        item["order"] = index
    _save_sessions(settings, remaining)
    shutil.rmtree(_root(settings) / "sessions" / session_id, ignore_errors=True)
    return True


def audio_path(settings: Settings, session: dict[str, Any]) -> Path | None:
    name = session.get("audio_filename")
    if not isinstance(name, str) or not name:
        return None
    target = _root(settings) / "sessions" / str(session.get("id")) / name
    return target if target.is_file() else None


def _book_markdown(
    settings: Settings, sessions: list[dict[str, Any]], profile: dict[str, Any]
) -> str:
    lines = ["# Memoir book", "", "Recorded in the person's own voice by default.", ""]
    if profile["executor"]["name"]:
        executor_name = profile["executor"]["name"]
        executor_relationship = profile["executor"]["relationship"]
        lines += [
            f"Executor / next-of-kin: {executor_name} ({executor_relationship})",
            "",
        ]
    for index, item in enumerate(sessions, start=1):
        lines += [f"## {index}. {item['prompt']}", "", f"Recorded: {item['created_at']}", ""]
        if item.get("transcript"):
            lines += [item["transcript"], ""]
        if item.get("story"):
            lines += [item["story"], ""]
        if item.get("has_audio"):
            lines += [f"Audio: audio/{item['id']}{Path(str(item['audio_filename'])).suffix}", ""]
        if item.get("photos"):
            lines += [f"Photos: {len(item['photos'])}", ""]
    return "\n".join(lines).strip() + "\n"


def _book_html(settings: Settings, sessions: list[dict[str, Any]], profile: dict[str, Any]) -> str:
    parts = [
        "<!doctype html><html lang='en'><head><meta charset='utf-8'>",
        "<title>Memoir book</title><style>body{font-family:Georgia,serif;max-width:760px;"
        "margin:40px auto;line-height:1.6;padding:0 20px}h2{margin-top:2em}.meta{color:#666}"
        "</style></head><body>",
        "<h1>Memoir book</h1><p class='meta'>Recorded in the person's own voice by default.</p>",
    ]
    if profile["executor"]["name"]:
        parts.append(
            f"<p class='meta'>Executor / next-of-kin: {html.escape(profile['executor']['name'])} "
            f"({html.escape(profile['executor']['relationship'])})</p>"
        )
    for index, item in enumerate(sessions, start=1):
        parts.append(f"<h2>{index}. {html.escape(item['prompt'])}</h2>")
        parts.append(f"<p class='meta'>Recorded: {html.escape(str(item['created_at']))}</p>")
        if item.get("transcript"):
            parts.append(f"<p>{html.escape(item['transcript'])}</p>")
        if item.get("story"):
            parts.append(f"<p>{html.escape(item['story'])}</p>")
        if item.get("has_audio"):
            src = f"audio/{html.escape(item['id'])}{Path(str(item['audio_filename'])).suffix}"
            parts.append(f"<audio controls src='{src}'></audio>")
        if item.get("photos"):
            for photo in item["photos"]:
                parts.append(
                    f"<img src='photos/{html.escape(item['id'])}/{html.escape(photo['filename'])}' "
                    "style='max-width:100%'>"
                )
    parts.append("</body></html>")
    return "\n".join(parts)


def _font(size: int) -> Any:
    image_font = importlib.import_module("PIL.ImageFont")

    candidates: list[str] = []
    for env_name in ("AVATAR_BRAND_FONT_PATH", "AVATAR_BRAND_FONT"):
        value = os.environ.get(env_name)
        if value:
            candidates.append(value)
    candidates += [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
        "C:/Windows/Fonts/arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]
    for candidate in candidates:
        if Path(candidate).is_file():
            try:
                return image_font.truetype(candidate, size=size)
            except OSError:
                continue
    return image_font.load_default()


def _book_pdf(settings: Settings, sessions: list[dict[str, Any]], profile: dict[str, Any]) -> bytes:
    pil_image = importlib.import_module("PIL.Image")
    pil_draw = importlib.import_module("PIL.ImageDraw")

    width, height, margin = 1240, 1754, 90
    title_font = _font(40)
    body_font = _font(26)
    meta_font = _font(20)
    pages: list[Any] = []
    page = pil_image.new("RGB", (width, height), "white")
    draw = pil_draw.Draw(page)
    y = margin
    max_y = height - margin

    def new_page() -> None:
        nonlocal page, draw, y
        pages.append(page)
        page = pil_image.new("RGB", (width, height), "white")
        draw = pil_draw.Draw(page)
        y = margin

    def wrap(text_value: str, font: Any, limit: int) -> list[str]:
        words = text_value.split()
        lines: list[str] = []
        current = ""
        for word in words:
            probe = f"{current} {word}".strip()
            if draw.textlength(probe, font=font) <= limit:
                current = probe
            else:
                if current:
                    lines.append(current)
                current = word
        if current:
            lines.append(current)
        return lines or [""]

    def write_block(text_value: str, font: Any, line_height: int, gap: int = 10) -> None:
        nonlocal y
        for paragraph in str(text_value).splitlines() or [""]:
            for line in wrap(paragraph, font, width - 2 * margin):
                if y + line_height > max_y:
                    new_page()
                draw.text((margin, y), line, fill="black", font=font)
                y += line_height
            y += gap

    write_block("Memoir book", title_font, 52, 20)
    write_block("Recorded in the person's own voice by default.", meta_font, 28, 30)
    if profile["executor"]["name"]:
        executor_name = profile["executor"]["name"]
        executor_relationship = profile["executor"]["relationship"]
        write_block(
            f"Executor / next-of-kin: {executor_name} ({executor_relationship})",
            meta_font,
            28,
            24,
        )
    for index, item in enumerate(sessions, start=1):
        write_block(f"{index}. {item['prompt']}", title_font, 50, 12)
        write_block(f"Recorded: {item['created_at']}", meta_font, 26, 18)
        if item.get("transcript"):
            write_block(item["transcript"], body_font, 38, 20)
        if item.get("story"):
            write_block(item["story"], body_font, 38, 20)
    pages.append(page)
    buffer = io.BytesIO()
    pages[0].save(
        buffer,
        format="PDF",
        save_all=True,
        append_images=pages[1:],
        resolution=150.0,
    )
    return buffer.getvalue()


def export_book(settings: Settings, fmt: str = "zip") -> tuple[bytes, str, str]:
    """Export the memoir as md/html/json/pdf/zip and return bytes, media type and filename."""
    sessions = ordered_sessions(settings)
    if not sessions:
        raise ValueError("No memoir sessions to export")
    profile = get_settings(settings)
    normalized = fmt.strip().lower()
    if normalized == "md":
        return (
            _book_markdown(settings, sessions, profile).encode("utf-8"),
            "text/markdown; charset=utf-8",
            "memoir-book.md",
        )
    if normalized == "html":
        return (
            _book_html(settings, sessions, profile).encode("utf-8"),
            "text/html; charset=utf-8",
            "memoir-book.html",
        )
    if normalized == "json":
        payload = {
            "version": "avatar-memoir-v1",
            "family_default": "real_recording",
            "synthetic_answers_consent": profile["synthetic_answers_consent"],
            "executor": profile["executor"],
            "next_of_kin": profile["next_of_kin"],
            "retention_years": profile["retention_years"],
            "sessions": sessions,
        }
        return (
            json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8"),
            "application/json",
            "memoir-book.json",
        )
    if normalized in {"pdf", "ebook"}:
        return _book_pdf(settings, sessions, profile), "application/pdf", "memoir-book.pdf"
    if normalized == "zip":
        buffer = io.BytesIO()
        manifest = {
            "version": "avatar-memoir-pack-v1",
            "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
            "family_default": "real_recording",
            "synthetic_answers_consent": profile["synthetic_answers_consent"],
            "sessions": len(sessions),
            "contains_real_recordings": any(item.get("has_audio") for item in sessions),
            "contents": ["book.md", "book.html", "book.pdf", "playlist.m3u", "manifest.json"],
        }
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
            archive.writestr("book.md", _book_markdown(settings, sessions, profile))
            archive.writestr("book.html", _book_html(settings, sessions, profile))
            archive.writestr("book.pdf", _book_pdf(settings, sessions, profile))
            playlist: list[str] = ["# Memoir audiobook playlist", ""]
            root = _root(settings) / "sessions"
            for item in sessions:
                directory = root / str(item["id"])
                audio_file = audio_path(settings, item)
                if audio_file is not None:
                    member = f"audio/{item['id']}{audio_file.suffix}"
                    archive.write(audio_file, member)
                    playlist += [f"# {item['prompt']}", member, ""]
                for photo in item.get("photos", []):
                    photo_file = directory / str(photo["filename"])
                    if photo_file.is_file():
                        archive.write(photo_file, f"photos/{item['id']}/{photo['filename']}")
            archive.writestr("playlist.m3u", "\n".join(playlist))
        return buffer.getvalue(), "application/zip", "memoir-pack.zip"
    raise ValueError("format must be one of md, html, json, pdf, zip")


EXPORT_FORMATS = {"md", "html", "json", "pdf", "ebook", "zip"}


def _jobs_path(settings: Settings) -> Path:
    return _root(settings) / "export_jobs.json"


def _load_jobs(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_jobs_path(settings), {"jobs": []})
    jobs = payload.get("jobs")
    return [job for job in jobs if isinstance(job, dict)] if isinstance(jobs, list) else []


def _save_jobs(settings: Settings, jobs: list[dict[str, Any]]) -> None:
    _write_json(_jobs_path(settings), {"jobs": jobs[-50:]})


def create_export_job(settings: Settings, fmt: str = "zip") -> dict[str, Any]:
    """Queue an export so the book shelf can show progress and retry failures."""
    normalized = fmt.strip().lower()
    if normalized not in EXPORT_FORMATS:
        raise ValueError("format must be one of md, html, json, pdf, ebook, zip")
    now = datetime.now(UTC).isoformat(timespec="seconds")
    job: dict[str, Any] = {
        "id": f"memoir-export-{uuid.uuid4().hex[:12]}",
        "format": normalized,
        "status": "queued",
        "error": None,
        "bytes": 0,
        "filename": None,
        "media_type": None,
        "created_at": now,
        "updated_at": now,
    }
    jobs = _load_jobs(settings)
    jobs.append(job)
    _save_jobs(settings, jobs)
    return job


def get_export_job(settings: Settings, job_id: str) -> dict[str, Any] | None:
    return next((job for job in _load_jobs(settings) if job.get("id") == job_id), None)


def list_export_jobs(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_load_jobs(settings), key=lambda job: str(job.get("created_at", "")), reverse=True)


def export_job_path(settings: Settings, job: dict[str, Any]) -> Path | None:
    if job.get("status") != "ready":
        return None
    target = _root(settings) / "exports" / f"{job['id']}.bin"
    return target if target.is_file() else None


def run_export_job(settings: Settings, job_id: str) -> dict[str, Any] | None:
    """Process a queued export job and record ready or failed status."""
    jobs = _load_jobs(settings)
    job = next((item for item in jobs if item.get("id") == job_id), None)
    if job is None:
        return None
    now = datetime.now(UTC).isoformat(timespec="seconds")
    try:
        content, media_type, filename = export_book(settings, str(job.get("format", "zip")))
        directory = _root(settings) / "exports"
        directory.mkdir(parents=True, exist_ok=True)
        (directory / f"{job_id}.bin").write_bytes(content)
        job.update(
            {
                "status": "ready",
                "error": None,
                "bytes": len(content),
                "filename": filename,
                "media_type": media_type,
                "updated_at": now,
            }
        )
    except Exception as exc:  # noqa: BLE001 - failed exports surface their reason
        job.update({"status": "failed", "error": str(exc), "updated_at": now})
    _save_jobs(settings, jobs)
    return job


def _session_dir(settings: Settings, session_id: str) -> Path:
    return _root(settings) / "sessions" / session_id


def enhance_session_photo(
    settings: Settings, session_id: str, index: int, *, mode: str = "restore"
) -> dict[str, Any] | None:
    from avatar.services import enhance as enhance_service

    session = get_session(settings, session_id)
    if session is None:
        return None
    photos = session.get("photos") if isinstance(session.get("photos"), list) else []
    if index < 0 or index >= len(photos):
        raise ValueError("Photo not found")
    photo = photos[index]
    source = _session_dir(settings, session_id) / str(photo.get("filename") or "")
    if not source.is_file():
        raise ValueError("Photo file is missing")
    result = enhance_service.generate_image(settings, image_bytes=source.read_bytes(), mode=mode)
    try:
        enhanced = enhance_service.image_path(settings, result["id"]).read_bytes()
    finally:
        enhance_service.delete_image(settings, result["id"])
    filename = f"photo-{index + 1}-enhanced.png"
    target = _session_dir(settings, session_id) / filename
    target.write_bytes(enhanced)
    photo.update({
        "enhanced_filename": filename,
        "enhanced_url": f"/api/memoir/sessions/{session_id}/photos/{index}/enhanced",
        "enhanced_label": "AI-assisted restore" if result.get("generator") == "worker-model" else "Local enhance",
        "enhanced_note": result.get("note", ""),
    })
    sessions = _load_sessions(settings)
    sessions = [session if item.get("id") == session_id else item for item in sessions]
    _save_sessions(settings, sessions)
    return session


def enhanced_photo_path(settings: Settings, session_id: str, index: int) -> Path:
    session = get_session(settings, session_id)
    if session is None:
        raise KeyError(session_id)
    photos = session.get("photos") if isinstance(session.get("photos"), list) else []
    if index < 0 or index >= len(photos):
        raise KeyError(index)
    name = str(photos[index].get("enhanced_filename") or "")
    path = _session_dir(settings, session_id) / name if name else Path("")
    if not name or not path.is_file():
        raise KeyError(index)
    return path


def clean_session_recording(settings: Settings, session_id: str) -> dict[str, Any] | None:
    from avatar.services import clean as clean_service

    session = get_session(settings, session_id)
    if session is None:
        return None
    source = audio_path(settings, session)
    if source is None:
        raise ValueError("This session has no real recording to clean")
    clip = clean_service.create_clip(
        settings, audio_bytes=source.read_bytes(), filename=source.name, mode="denoise"
    )
    try:
        cleaned = clean_service.audio_path(settings, clip["id"]).read_bytes()
    finally:
        clean_service.delete_clip(settings, clip["id"])
    target = _session_dir(settings, session_id) / "recording-cleaned.wav"
    target.write_bytes(cleaned)
    session.update({
        "cleaned_audio_ready": True,
        "cleaned_audio_url": f"/api/memoir/sessions/{session_id}/audio/cleaned",
        "cleaned_audio_note": clip.get("note", "Basic local denoise filter; labelled basic local filter."),
        "cleaned_audio_label": "Basic local filter",
    })
    sessions = _load_sessions(settings)
    sessions = [session if item.get("id") == session_id else item for item in sessions]
    _save_sessions(settings, sessions)
    return session


def cleaned_audio_path(settings: Settings, session_id: str) -> Path:
    path = _session_dir(settings, session_id) / "recording-cleaned.wav"
    if not path.is_file():
        raise KeyError(session_id)
    return path
