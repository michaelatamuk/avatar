"""Staff-facilitated reminiscence sessions for care homes (L3).

No camera recording is supported, and transcripts are discarded by default; only
usage counters are kept unless staff explicitly opt in to transcript retention.
"""

from __future__ import annotations

import json
import os
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

THEMES: dict[str, dict[str, Any]] = {
    "childhood": {
        "title": "Childhood",
        "prompts": [
            "What games did you love as a child?",
            "Who lived on your street growing up?",
            "What was your favourite treat when you were young?",
        ],
        "music_hint": "A song from their school years",
    },
    "family": {
        "title": "Family",
        "prompts": [
            "Who made you feel most at home?",
            "What did your family do on special days?",
            "What is a family saying you still remember?",
        ],
        "music_hint": "A song played at family gatherings",
    },
    "career": {
        "title": "Work and career",
        "prompts": [
            "What was your first job, and how did it feel?",
            "Which colleague or mentor do you remember most?",
            "What part of your work made you proud?",
        ],
        "music_hint": "A song from their working years",
    },
    "music": {
        "title": "Music and dance",
        "prompts": [
            "What song always makes you want to move?",
            "Where did you first hear live music?",
            "Who did you dance with, and where?",
        ],
        "music_hint": "A favourite song chosen with the resident",
    },
    "traditions": {
        "title": "Traditions and celebrations",
        "prompts": [
            "Which celebration did you look forward to most?",
            "What food or recipe meant celebration to you?",
            "What tradition would you like to pass on?",
        ],
        "music_hint": "A seasonal or holiday song",
    },
    "hobbies": {
        "title": "Hobbies and days out",
        "prompts": [
            "What hobby made you lose track of time?",
            "Where was your favourite place to visit?",
            "What did you make or build that you enjoyed?",
        ],
        "music_hint": "An upbeat song from a favourite decade",
    },
}

DEFAULT_SETTINGS: dict[str, Any] = {
    "transcript_retention": False,
    "staff_name": "",
}


def _root(settings: Settings) -> Path:
    return settings.home / "reminiscence"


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


def list_themes() -> list[dict[str, Any]]:
    return [
        {
            "id": theme_id,
            "title": data["title"],
            "prompts": data["prompts"],
            "music_hint": data["music_hint"],
        }
        for theme_id, data in THEMES.items()
    ]


def get_settings(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "settings.json", DEFAULT_SETTINGS)
    merged = json.loads(json.dumps(DEFAULT_SETTINGS))
    merged.update({key: value for key, value in stored.items() if key in merged})
    merged["transcript_retention"] = bool(merged.get("transcript_retention"))
    return merged


def update_settings(settings: Settings, changes: dict[str, Any]) -> dict[str, Any]:
    current = get_settings(settings)
    if changes.get("transcript_retention") is not None:
        current["transcript_retention"] = bool(changes["transcript_retention"])
    if changes.get("staff_name") is not None:
        current["staff_name"] = " ".join(str(changes["staff_name"]).split())[:120]
    _write_json(_root(settings) / "settings.json", current)
    return current


def _load_sessions(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_root(settings) / "sessions.json", {"sessions": []})
    items = payload.get("sessions")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save_sessions(settings: Settings, sessions: list[dict[str, Any]]) -> None:
    _write_json(_root(settings) / "sessions.json", {"sessions": sessions[-200:]})


def get_stats(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "stats.json", {})
    themes = stored.get("themes")
    return {
        "sessions_total": int(stored.get("sessions_total", 0)),
        "themes": themes if isinstance(themes, dict) else {},
        "transcripts_retained": int(stored.get("transcripts_retained", 0)),
        "photos_processed": int(stored.get("photos_processed", 0)),
        "music_sessions": int(stored.get("music_sessions", 0)),
        "camera_recordings": 0,
    }


def _bump_stats(
    settings: Settings,
    *,
    theme: str,
    transcript_retained: bool,
    photo_present: bool,
    music_present: bool,
) -> dict[str, Any]:
    stats = get_stats(settings)
    stats["sessions_total"] += 1
    stats["themes"][theme] = int(stats["themes"].get(theme, 0)) + 1
    if transcript_retained:
        stats["transcripts_retained"] += 1
    if photo_present:
        stats["photos_processed"] += 1
    if music_present:
        stats["music_sessions"] += 1
    _write_json(_root(settings) / "stats.json", stats)
    return stats


def run_session(
    settings: Settings,
    *,
    theme: str,
    staff_name: str = "",
    transcript: str = "",
    music_title: str = "",
    handoff_notes: str = "",
    photo: tuple[str, bytes] | None = None,
) -> dict[str, Any]:
    """Run a staff-facilitated session, discarding transcripts/photos unless opted in."""
    key = theme.strip().lower()
    if key not in THEMES:
        raise ValueError(f"theme must be one of {', '.join(sorted(THEMES))}")
    staff = " ".join((staff_name or get_settings(settings).get("staff_name", "")).split())
    if not staff:
        raise ValueError("A staff member name is required to facilitate a reminiscence session")
    if len(staff) > 120:
        raise ValueError("staff_name is too long")
    prefs = get_settings(settings)
    clean_transcript = " ".join(transcript.split())[:4000]
    clean_music = " ".join(music_title.split())[:120]
    clean_notes = " ".join(handoff_notes.split())[:600]
    now = datetime.now(UTC)
    session_id = f"reminiscence-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
    words = len(clean_transcript.split()) if clean_transcript else 0
    retained = bool(clean_transcript and prefs["transcript_retention"])
    if retained:
        directory = _root(settings) / "sessions"
        directory.mkdir(parents=True, exist_ok=True)
        temp = directory / f".{session_id}.tmp"
        temp.write_text(clean_transcript + "\n", encoding="utf-8")
        os.replace(temp, directory / f"{session_id}.txt")
    data = THEMES[key]
    record: dict[str, Any] = {
        "id": session_id,
        "theme": key,
        "theme_title": data["title"],
        "staff_name": staff,
        "created_at": now.isoformat(timespec="seconds"),
        "prompts": list(data["prompts"]),
        "music_title": clean_music or None,
        "photo_present": photo is not None,
        "photo_bytes": len(photo[1]) if photo is not None else 0,
        "transcript_retained": retained,
        "transcript_preview": clean_transcript[:200] if retained else None,
        "usage": {"words": words, "characters": len(clean_transcript)},
        "handoff_notes": clean_notes if retained else None,
    }
    sessions = _load_sessions(settings)
    sessions.append(record)
    _save_sessions(settings, sessions)
    stats = _bump_stats(
        settings,
        theme=key,
        transcript_retained=retained,
        photo_present=photo is not None,
        music_present=bool(clean_music),
    )
    follow_up = (
        "Offer a quiet break and ask what the resident would like to do next."
        if not retained
        else "Review the retained notes with the resident and agree what to keep."
    )
    return {
        **record,
        "stats": stats,
        "handoff": {
            "to": staff,
            "summary": (
                f"Reminiscence session on {data['title']} with {len(data['prompts'])} prompts."
            ),
            "retention": "transcript retained (staff opt-in)"
            if retained
            else "usage stats only; transcript not stored",
            "camera_recording": False,
            "follow_up": follow_up,
            "notes": clean_notes or None,
            "notes_stored": bool(retained and clean_notes),
        },
    }


def list_sessions(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _load_sessions(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )
