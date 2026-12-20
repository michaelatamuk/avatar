"""Creator studios: Dub Studio, Lesson Studio and Podcast / Interview Studio.

All three persist JSON under <AVATAR_HOME>/<studio>/ and work offline with a deterministic
demo fallback. When a real LLM provider is configured, richer translations, lessons and
follow-up questions are generated; every failure falls back to the deterministic path.
"""

from __future__ import annotations

import io
import json
import os
import re
import textwrap
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from avatar.config import Settings
from avatar.services.llm import ChatMessage, LLMProvider

LANGUAGES: list[tuple[str, str]] = [
    ("en", "English"),
    ("es", "Spanish"),
    ("fr", "French"),
    ("de", "German"),
    ("it", "Italian"),
    ("pt", "Portuguese"),
    ("ru", "Russian"),
    ("ja", "Japanese"),
    ("ko", "Korean"),
    ("zh", "Chinese"),
]
LANGUAGE_TITLES = dict(LANGUAGES)

LESSON_LEVELS = ["beginner", "intermediate", "advanced"]

PODCAST_FOLLOW_UPS = [
    "That's interesting — can you give a concrete example?",
    "What surprised you most about that?",
    "What would you tell someone who is just starting out?",
    "How do you see this changing in the next few years?",
    "Is there one takeaway you want listeners to remember?",
]


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    text_value = str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    text_value = re.sub(r"\n{3,}", "\n\n", text_value)
    return text_value[:limit]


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


def _collection(settings: Settings, studio: str, key: str) -> tuple[Path, list[dict[str, Any]]]:
    path = settings.home / studio / f"{key}.json"
    loaded = _read_json(path, {key: []}).get(key)
    items = [item for item in loaded if isinstance(item, dict)] if isinstance(loaded, list) else []
    return path, items


def _save_collection(path: Path, key: str, items: list[dict[str, Any]]) -> None:
    _write_json(path, {key: items[:200]})


def _llm_real(llm: LLMProvider | None) -> bool:
    return llm is not None and not getattr(llm, "is_mock", True)


# --------------------------------------------------------------------------- Dub Studio


def dub_languages() -> list[dict[str, str]]:
    return [{"id": code, "title": title} for code, title in LANGUAGES]


def _dub_demo_translation(script: str, target_title: str) -> str:
    return (
        f"[Demo translation to {target_title} — connect a language model for a real "
        f"translation, or edit this dub script below]\n{script}"
    )


def _translate_dub(
    llm: LLMProvider | None,
    script: str,
    source_title: str,
    target_title: str,
) -> tuple[str, str, str]:
    if _llm_real(llm):
        try:
            assert llm is not None
            translated = llm.complete(
                [
                    ChatMessage(
                        role="system",
                        content=(
                            "You are a dubbing translator. Translate the user's spoken script from "
                            f"{source_title} into {target_title}. Keep the meaning, tone and line "
                            "breaks, make it natural to speak aloud, and output only the translated "
                            "script with no notes or markdown."
                        ),
                    ),
                    ChatMessage(role="user", content=script),
                ]
            )
            cleaned = _clean_multiline(translated, 4000)
            if cleaned:
                return cleaned, "llm", "Translated by the configured language model."
        except Exception:  # noqa: BLE001 - any provider failure falls back to the demo draft
            pass
    return (
        _dub_demo_translation(script, target_title),
        "demo",
        "Demo translation: connect a language model for real translation, or edit the dub script below.",
    )


def list_dub_jobs(settings: Settings) -> list[dict[str, Any]]:
    _, jobs = _collection(settings, "dub", "jobs")
    return sorted(jobs, key=lambda item: str(item.get("updated_at", "")), reverse=True)


def create_dub_job(
    settings: Settings,
    *,
    title: str,
    source_language: str,
    target_language: str,
    script: str,
    voice_id: str = "default",
    llm: LLMProvider | None = None,
) -> dict[str, Any]:
    source = source_language.strip().lower()
    target = target_language.strip().lower()
    if source not in LANGUAGE_TITLES:
        raise ValueError(f"source_language must be one of {', '.join(LANGUAGE_TITLES)}")
    if target not in LANGUAGE_TITLES:
        raise ValueError(f"target_language must be one of {', '.join(LANGUAGE_TITLES)}")
    if source == target:
        raise ValueError("Choose a different target language")
    original = _clean_multiline(script, 3000)
    if not original:
        raise ValueError("Script cannot be empty")
    dub_script, mode, note = _translate_dub(
        llm, original, LANGUAGE_TITLES[source], LANGUAGE_TITLES[target]
    )
    now = _now_iso()
    job: dict[str, Any] = {
        "id": _new_id("dub"),
        "title": _clean(title, 120) or f"Dub · {LANGUAGE_TITLES[target]}",
        "source_language": source,
        "source_language_title": LANGUAGE_TITLES[source],
        "target_language": target,
        "target_language_title": LANGUAGE_TITLES[target],
        "original_script": original,
        "dub_script": dub_script,
        "translation_mode": mode,
        "note": note,
        "voice_id": _clean(voice_id, 80) or "default",
        "status": "ready",
        "created_at": now,
        "updated_at": now,
    }
    path, jobs = _collection(settings, "dub", "jobs")
    jobs.insert(0, job)
    _save_collection(path, "jobs", jobs)
    return job


def update_dub_job(
    settings: Settings,
    job_id: str,
    *,
    title: str | None = None,
    dub_script: str | None = None,
    voice_id: str | None = None,
) -> dict[str, Any]:
    path, jobs = _collection(settings, "dub", "jobs")
    current = next((item for item in jobs if item.get("id") == job_id), None)
    if current is None:
        raise KeyError("Dub job not found")
    if title is not None:
        cleaned_title = _clean(title, 120)
        if cleaned_title:
            current["title"] = cleaned_title
    if dub_script is not None:
        cleaned_script = _clean_multiline(dub_script, 4000)
        if not cleaned_script:
            raise ValueError("Dub script cannot be empty")
        current["dub_script"] = cleaned_script
    if voice_id is not None:
        current["voice_id"] = _clean(voice_id, 80) or "default"
    current["updated_at"] = _now_iso()
    _save_collection(path, "jobs", jobs)
    return current


def delete_dub_job(settings: Settings, job_id: str) -> bool:
    path, jobs = _collection(settings, "dub", "jobs")
    remaining = [item for item in jobs if item.get("id") != job_id]
    if len(remaining) == len(jobs):
        return False
    _save_collection(path, "jobs", remaining)
    return True


# ------------------------------------------------------------------------ Lesson Studio


def _split_sentences(text_value: str) -> list[str]:
    chunks = re.split(r"(?<=[.!?])\s+|\n+", text_value)
    return [" ".join(chunk.split()) for chunk in chunks if chunk.strip()]


def _demo_lesson(topic: str, level: str, notes: str) -> dict[str, Any]:
    points = _split_sentences(notes)
    key_points = [point[:220] for point in points[:3]]
    if len(key_points) < 3:
        key_points += [
            f"Define {topic} in one sentence.",
            f"Find one real example of {topic}.",
            f"Explain {topic} to someone else in your own words.",
        ]
        key_points = key_points[:3]
    practice_task = f"Explain {topic} in three sentences, then compare with the key points above."
    if notes:
        summary = (
            f"A short {level} lesson on {topic} built from your notes. "
            "Connect a language model for fuller explanations."
        )
        sections = [
            {"heading": "Overview", "body": f"This {level} lesson introduces {topic}."},
            {"heading": "From your notes", "body": notes[:1200]},
            {"heading": "Key points", "body": " · ".join(key_points)},
        ]
    else:
        summary = (
            f"A starter {level} lesson on {topic}. "
            "Connect a language model for a richer, tailored explanation."
        )
        sections = [
            {"heading": "What it is", "body": f"{topic} is the subject of this short lesson."},
            {
                "heading": "Why it matters",
                "body": f"Understanding {topic} helps you talk about it clearly and use it with confidence.",
            },
            {
                "heading": "How to try it",
                "body": f"Pick one small real example of {topic} and explain it in your own words.",
            },
        ]
    quiz = [
        {
            "question": "What is this lesson about?",
            "options": [topic, "A different subject from your notes", "A shopping list", "A calendar invite"],
            "answer_index": 0,
            "explanation": f"This lesson introduces {topic}.",
        },
        {
            "question": "Which point comes from the lesson?",
            "options": [key_points[0], "Ignore the examples", "Memorise without understanding", "Never ask questions"],
            "answer_index": 0,
            "explanation": "That point is one of the key takeaways from the lesson.",
        },
        {
            "question": "What is the suggested next step?",
            "options": ["Try a short practice task", "Delete the lesson", "Skip the summary", "Turn off feedback"],
            "answer_index": 0,
            "explanation": practice_task,
        },
    ]
    return {
        "title": f"{topic}: a quick lesson",
        "summary": summary,
        "sections": sections,
        "key_points": key_points,
        "quiz": quiz,
        "practice_task": practice_task,
    }


def _extract_json_object(raw: str) -> dict[str, Any] | None:
    text_value = raw.strip()
    if text_value.startswith("```"):
        text_value = re.sub(r"^```(?:json)?\s*|\s*```$", "", text_value, flags=re.S)
    start = text_value.find("{")
    end = text_value.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    try:
        parsed = json.loads(text_value[start : end + 1])
    except ValueError:
        return None
    return parsed if isinstance(parsed, dict) else None


def _llm_lesson(
    llm: LLMProvider | None,
    topic: str,
    level: str,
    notes: str,
) -> dict[str, Any] | None:
    if not _llm_real(llm):
        return None
    try:
        assert llm is not None
        source_text = notes.strip()[:3500] if notes.strip() else "(no notes supplied)"
        reply = llm.complete(
            [
                ChatMessage(
                    role="system",
                    content=(
                        "You create short practical mini-lessons as strict JSON with no markdown. "
                        "Return an object with keys: title (string), summary (string), "
                        "sections (array of 2-4 objects with heading and body strings), "
                        "key_points (array of 3 strings), quiz (array of 3 objects with question, "
                        "options (array of 4 strings), answer_index (0-3) and explanation), "
                        "practice_task (string). Keep language plain and concise."
                    ),
                ),
                ChatMessage(
                    role="user",
                    content=f"Topic: {topic}\nLevel: {level}\nNotes:\n{source_text}",
                ),
            ]
        )
        parsed = _extract_json_object(reply)
        if not parsed:
            return None
        summary = _clean(str(parsed.get("summary", "")), 600)
        sections_in = parsed.get("sections")
        sections: list[dict[str, str]] = []
        if isinstance(sections_in, list):
            for item in sections_in[:4]:
                if isinstance(item, dict):
                    heading = _clean(str(item.get("heading", "")), 80)
                    body = _clean(str(item.get("body", "")), 1200)
                    if heading and body:
                        sections.append({"heading": heading, "body": body})
        key_points_in = parsed.get("key_points")
        key_points = (
            [_clean(str(point), 220) for point in key_points_in if str(point).strip()][:3]
            if isinstance(key_points_in, list)
            else []
        )
        quiz: list[dict[str, Any]] = []
        quiz_in = parsed.get("quiz")
        if isinstance(quiz_in, list):
            for item in quiz_in[:4]:
                if not isinstance(item, dict):
                    continue
                options_in = item.get("options")
                if not isinstance(options_in, list):
                    continue
                options = [_clean(str(option), 160) for option in options_in if str(option).strip()][:4]
                question = _clean(str(item.get("question", "")), 220)
                if not question or len(options) < 2:
                    continue
                answer_index = item.get("answer_index", 0)
                try:
                    answer_index = int(answer_index)
                except (TypeError, ValueError):
                    answer_index = 0
                if answer_index < 0 or answer_index >= len(options):
                    answer_index = 0
                quiz.append(
                    {
                        "question": question,
                        "options": options,
                        "answer_index": answer_index,
                        "explanation": _clean(str(item.get("explanation", "")), 300),
                    }
                )
        if not summary or len(sections) < 2 or not key_points or len(quiz) < 2:
            return None
        practice_task = _clean(str(parsed.get("practice_task", "")), 300) or (
            f"Explain {topic} in three sentences in your own words."
        )
        return {
            "title": _clean(str(parsed.get("title", "")), 120) or f"{topic}: a quick lesson",
            "summary": summary,
            "sections": sections,
            "key_points": key_points,
            "quiz": quiz,
            "practice_task": practice_task,
        }
    except Exception:  # noqa: BLE001 - fall back to the deterministic lesson
        return None


def _narration_script(title: str, lesson: dict[str, Any]) -> str:
    parts = [title, lesson["summary"]]
    for section in lesson["sections"]:
        parts.append(f"{section['heading']}. {section['body']}")
    parts.append(f"Practice: {lesson['practice_task']}")
    return _clean(" ".join(parts), 2000)


def list_lessons(settings: Settings) -> list[dict[str, Any]]:
    _, lessons = _collection(settings, "lessons", "lessons")
    return sorted(lessons, key=lambda item: str(item.get("created_at", "")), reverse=True)


def get_lesson(settings: Settings, lesson_id: str) -> dict[str, Any]:
    _, lessons = _collection(settings, "lessons", "lessons")
    found = next((item for item in lessons if item.get("id") == lesson_id), None)
    if found is None:
        raise KeyError("Lesson not found")
    return found


def create_lesson(
    settings: Settings,
    *,
    topic: str,
    level: str = "beginner",
    notes: str = "",
    llm: LLMProvider | None = None,
) -> dict[str, Any]:
    cleaned_topic = _clean(topic, 120)
    if not cleaned_topic:
        raise ValueError("Topic cannot be empty")
    cleaned_level = level.strip().lower()
    if cleaned_level not in LESSON_LEVELS:
        raise ValueError(f"level must be one of {', '.join(LESSON_LEVELS)}")
    cleaned_notes = _clean_multiline(notes, 4000)
    generated = _llm_lesson(llm, cleaned_topic, cleaned_level, cleaned_notes)
    source = "llm"
    if generated is None:
        generated = _demo_lesson(cleaned_topic, cleaned_level, cleaned_notes)
        source = "demo"
    title = _clean(str(generated.get("title", "")), 120) or f"{cleaned_topic}: a quick lesson"
    now = _now_iso()
    lesson: dict[str, Any] = {
        "id": _new_id("lesson"),
        "topic": cleaned_topic,
        "title": title,
        "level": cleaned_level,
        "notes": cleaned_notes,
        "source": source,
        "summary": generated["summary"],
        "sections": generated["sections"],
        "key_points": generated["key_points"],
        "quiz": generated["quiz"],
        "practice_task": generated["practice_task"],
        "narration_script": _narration_script(title, generated),
        "created_at": now,
        "updated_at": now,
    }
    path, lessons = _collection(settings, "lessons", "lessons")
    lessons.insert(0, lesson)
    _save_collection(path, "lessons", lessons)
    return lesson


def delete_lesson(settings: Settings, lesson_id: str) -> bool:
    path, lessons = _collection(settings, "lessons", "lessons")
    remaining = [item for item in lessons if item.get("id") != lesson_id]
    if len(remaining) == len(lessons):
        return False
    _save_collection(path, "lessons", remaining)
    return True


# ---------------------------------------------------------------- Podcast / Interview Studio


def _podcast_opening(
    llm: LLMProvider | None,
    topic: str,
    host_name: str,
    guest_name: str,
) -> str:
    if _llm_real(llm):
        try:
            assert llm is not None
            reply = llm.complete(
                [
                    ChatMessage(
                        role="system",
                        content=(
                            f"You are {host_name}, the host of a friendly interview podcast. "
                            f"Open the episode about {topic} with one short, warm question for "
                            f"the guest {guest_name}. Output only the question or greeting, at most "
                            "220 characters."
                        ),
                    ),
                    ChatMessage(role="user", content=f"Episode topic: {topic}"),
                ]
            )
            cleaned = _clean(reply, 300)
            if cleaned:
                return cleaned
        except Exception:  # noqa: BLE001
            pass
    return f"Welcome! Today we're talking about {topic}. What got you interested in it?"


def _podcast_next_question(
    llm: LLMProvider | None,
    topic: str,
    host_name: str,
    guest_name: str,
    turns: list[dict[str, Any]],
) -> str:
    host_turns = sum(1 for turn in turns if turn.get("role") == "host")
    if _llm_real(llm):
        try:
            assert llm is not None
            transcript = "\n".join(
                f"{host_name if turn.get('role') == 'host' else guest_name}: {turn.get('text', '')}"
                for turn in turns[-8:]
            )
            reply = llm.complete(
                [
                    ChatMessage(
                        role="system",
                        content=(
                            f"You are {host_name}, interviewing {guest_name} about {topic}. "
                            "Ask one short, specific follow-up question based on the last answer. "
                            "Output only the question, at most 220 characters."
                        ),
                    ),
                    ChatMessage(role="user", content=transcript),
                ]
            )
            cleaned = _clean(reply, 300)
            if cleaned:
                return cleaned
        except Exception:  # noqa: BLE001
            pass
    template = PODCAST_FOLLOW_UPS[(host_turns - 1) % len(PODCAST_FOLLOW_UPS)]
    return template


def _podcast_summary(
    llm: LLMProvider | None,
    topic: str,
    host_name: str,
    guest_name: str,
    turns: list[dict[str, Any]],
) -> tuple[str, list[str], list[dict[str, str]]]:
    guest_answers = [
        str(turn.get("text", "")).strip()
        for turn in turns
        if turn.get("role") == "guest" and str(turn.get("text", "")).strip()
    ]
    if _llm_real(llm):
        try:
            assert llm is not None
            transcript = "\n".join(
                f"{host_name if turn.get('role') == 'host' else guest_name}: {turn.get('text', '')}"
                for turn in turns
            )
            reply = llm.complete(
                [
                    ChatMessage(
                        role="system",
                        content=(
                            "You write concise podcast summaries as strict JSON with no markdown. "
                            "Return an object with keys: summary (2 sentences), show_notes "
                            "(array of 3-5 short strings) and clips (array of 2-3 objects with "
                            "quote and why strings)."
                        ),
                    ),
                    ChatMessage(role="user", content=transcript),
                ]
            )
            parsed = _extract_json_object(reply)
            if parsed:
                summary = _clean(str(parsed.get("summary", "")), 600)
                notes_in = parsed.get("show_notes")
                notes = (
                    [_clean(str(note), 200) for note in notes_in if str(note).strip()][:5]
                    if isinstance(notes_in, list)
                    else []
                )
                clips: list[dict[str, str]] = []
                clips_in = parsed.get("clips")
                if isinstance(clips_in, list):
                    for item in clips_in[:3]:
                        if isinstance(item, dict):
                            quote = _clean(str(item.get("quote", "")), 300)
                            why = _clean(str(item.get("why", "")), 160)
                            if quote:
                                clips.append({"quote": quote, "why": why})
                if summary and notes and clips:
                    return summary, notes, clips
        except Exception:  # noqa: BLE001
            pass
    summary = f"{host_name} and {guest_name} talk about {topic} in {max(0, len(guest_answers))} answers."
    notes = [answer[:180] for answer in guest_answers[:4]] or [f"Topic: {topic}"]
    clips = [
        {"quote": answer[:220], "why": "Strong answer from the episode"}
        for answer in guest_answers[:2]
    ] or [{"quote": topic, "why": "Opening topic of the episode"}]
    return summary, notes, clips


def list_podcast_episodes(settings: Settings) -> list[dict[str, Any]]:
    _, episodes = _collection(settings, "podcast", "episodes")
    return sorted(episodes, key=lambda item: str(item.get("updated_at", "")), reverse=True)


def get_podcast_episode(settings: Settings, episode_id: str) -> dict[str, Any]:
    _, episodes = _collection(settings, "podcast", "episodes")
    found = next((item for item in episodes if item.get("id") == episode_id), None)
    if found is None:
        raise KeyError("Episode not found")
    return found


def create_podcast_episode(
    settings: Settings,
    *,
    topic: str,
    host_name: str = "Nova",
    guest_name: str = "Guest",
    persona_id: str = "",
    llm: LLMProvider | None = None,
) -> dict[str, Any]:
    cleaned_topic = _clean(topic, 160)
    if not cleaned_topic:
        raise ValueError("Topic cannot be empty")
    host = _clean(host_name, 80) or "Nova"
    guest = _clean(guest_name, 80) or "Guest"
    opening = _podcast_opening(llm, cleaned_topic, host, guest)
    now = _now_iso()
    episode: dict[str, Any] = {
        "id": _new_id("episode"),
        "title": cleaned_topic,
        "topic": cleaned_topic,
        "host_name": host,
        "guest_name": guest,
        "persona_id": _clean(persona_id, 80),
        "status": "in_progress",
        "turns": [
            {
                "id": _new_id("turn"),
                "role": "host",
                "text": opening,
                "created_at": now,
            }
        ],
        "summary": "",
        "show_notes": [],
        "clips": [],
        "created_at": now,
        "updated_at": now,
    }
    path, episodes = _collection(settings, "podcast", "episodes")
    episodes.insert(0, episode)
    _save_collection(path, "episodes", episodes)
    return episode


def add_podcast_turn(
    settings: Settings,
    episode_id: str,
    text: str,
    *,
    llm: LLMProvider | None = None,
) -> dict[str, Any]:
    cleaned = _clean_multiline(text, 2000)
    if not cleaned:
        raise ValueError("Answer cannot be empty")
    path, episodes = _collection(settings, "podcast", "episodes")
    episode = next((item for item in episodes if item.get("id") == episode_id), None)
    if episode is None:
        raise KeyError("Episode not found")
    if episode.get("status") == "ready":
        raise ValueError("This episode is already finished")
    turns = [turn for turn in episode.get("turns", []) if isinstance(turn, dict)]
    now = _now_iso()
    turns.append({"id": _new_id("turn"), "role": "guest", "text": cleaned, "created_at": now})
    question = _podcast_next_question(
        llm,
        str(episode.get("topic", "")),
        str(episode.get("host_name", "Host")),
        str(episode.get("guest_name", "Guest")),
        turns,
    )
    turns.append({"id": _new_id("turn"), "role": "host", "text": question, "created_at": now})
    episode["turns"] = turns
    episode["updated_at"] = now
    _save_collection(path, "episodes", episodes)
    return episode


def finish_podcast_episode(
    settings: Settings,
    episode_id: str,
    *,
    llm: LLMProvider | None = None,
) -> dict[str, Any]:
    path, episodes = _collection(settings, "podcast", "episodes")
    episode = next((item for item in episodes if item.get("id") == episode_id), None)
    if episode is None:
        raise KeyError("Episode not found")
    turns = [turn for turn in episode.get("turns", []) if isinstance(turn, dict)]
    summary, notes, clips = _podcast_summary(
        llm,
        str(episode.get("topic", "")),
        str(episode.get("host_name", "Host")),
        str(episode.get("guest_name", "Guest")),
        turns,
    )
    episode["summary"] = summary
    episode["show_notes"] = notes
    episode["clips"] = clips
    episode["status"] = "ready"
    episode["updated_at"] = _now_iso()
    _save_collection(path, "episodes", episodes)
    return episode


def delete_podcast_episode(settings: Settings, episode_id: str) -> bool:
    path, episodes = _collection(settings, "podcast", "episodes")
    remaining = [item for item in episodes if item.get("id") != episode_id]
    if len(remaining) == len(episodes):
        return False
    _save_collection(path, "episodes", remaining)
    return True


def _pdf_font(size: int) -> Any:
    for candidate in ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"):
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def _pdf_lines(
    pages: list[Image.Image],
    state: dict[str, Any],
    margin: int,
    width: int,
    height: int,
    footer_text: str,
    background: tuple[int, int, int],
) -> Any:
    """Return a paginating text writer that finishes pages with a footer."""
    page = Image.new("RGB", (width, height), background)
    draw = ImageDraw.Draw(page)
    state.update(page=page, draw=draw, y=60, margin=margin, width=width, height=height)
    state["finish"] = None

    def finish() -> None:
        draw = state["draw"]
        draw.text(
            (margin, height - 36),
            footer_text,
            font=_pdf_font(9),
            fill=(105, 100, 125),
        )
        pages.append(state["page"])

    def new_page() -> None:
        finish()
        state["page"] = Image.new("RGB", (width, height), background)
        state["draw"] = ImageDraw.Draw(state["page"])
        state["y"] = 60

    def write(
        text: str,
        size: int = 13,
        color: tuple[int, int, int] = (30, 27, 46),
        wrap: int = 78,
        step: int | None = None,
        gap: int = 0,
        x: int | None = None,
    ) -> None:
        nonlocal draw
        step = step or max(18, int(size * 1.45))
        draw = state["draw"]
        y = state["y"]
        margin_x = margin if x is None else x
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y + step > height - 70:
                    new_page()
                    draw = state["draw"]
                    y = state["y"]
                draw.text((margin_x, y), line, font=_pdf_font(size), fill=color)
                y += step
        state["y"] = y + gap

    def heading(text: str, color: tuple[int, int, int], size: int = 11) -> None:
        if state["y"] + 28 > height - 70:
            new_page()
        state["draw"].text((margin, state["y"]), text, font=_pdf_font(size), fill=color)
        state["y"] += 22

    state["write"] = write
    state["heading"] = heading
    state["finish"] = finish
    return write


def export_lesson_pdf(settings: Settings, lesson_id: str) -> bytes | None:
    try:
        lesson = get_lesson(settings, lesson_id)
    except KeyError:
        return None
    pages: list[Image.Image] = []
    state: dict[str, Any] = {}
    width, height, margin = 900, 1200, 60
    source = str(lesson.get("source") or "demo")
    footer = (
        "Demo template lesson - connect a local LLM for a richer explanation - review before teaching."
        if source == "demo"
        else "Generated with the configured LLM - check facts before teaching."
    )
    write = _pdf_lines(pages, state, margin, width, height, footer, (250, 249, 255))
    finish = state["finish"]
    heading = state["heading"]
    write("LESSON HANDOUT", 12, (79, 59, 184), wrap=60, gap=4)
    write(str(lesson.get("title") or "Lesson"), 28, (30, 27, 46), wrap=38, step=36, gap=2)
    write(
        f"{lesson.get('level') or ''} - source: {source} - {lesson.get('created_at') or ''}",
        11,
        (105, 100, 130),
        wrap=84,
        gap=14,
    )
    write(str(lesson.get("summary") or ""), 13, (61, 55, 84), wrap=82, gap=16)
    for section in lesson.get("sections") or []:
        if not isinstance(section, dict):
            continue
        heading(str(section.get("heading") or ""), (79, 59, 184), size=16)
        write(str(section.get("body") or ""), 13, (30, 27, 46), wrap=82, gap=14)
    heading("KEY POINTS", (79, 59, 184))
    for point in lesson.get("key_points") or []:
        write(f"- {point}", 13, (30, 27, 46), wrap=80, gap=4)
    state["y"] += 10
    heading("QUICK QUIZ", (79, 59, 184))
    for index, quiz in enumerate(lesson.get("quiz") or []):
        if not isinstance(quiz, dict):
            continue
        write(f"{index + 1}. {quiz.get('question') or ''}", 14, (30, 27, 46), wrap=78, gap=2)
        options = quiz.get("options") or []
        for opt_index, option in enumerate(options):
            write(f"   {'ABCD'[opt_index] if opt_index < 4 else opt_index + 1}. {option}", 12, (61, 55, 84), wrap=78)
        try:
            answer_index = int(quiz.get("answer_index") or 0)
            answer_letter = "ABCD"[answer_index] if 0 <= answer_index < 4 else str(answer_index + 1)
        except (TypeError, ValueError):
            answer_letter = "?"
        write(f"Answer: {answer_letter} - {quiz.get('explanation') or ''}", 11, (105, 100, 130), wrap=82, gap=10)
    state["y"] += 6
    heading("PRACTICE TASK", (79, 59, 184))
    write(str(lesson.get("practice_task") or ""), 14, (30, 27, 46), wrap=78, gap=10)
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def export_podcast_pdf(settings: Settings, episode_id: str) -> bytes | None:
    try:
        episode = get_podcast_episode(settings, episode_id)
    except KeyError:
        return None
    pages: list[Image.Image] = []
    state: dict[str, Any] = {}
    width, height, margin = 900, 1200, 60
    footer = (
        "Local podcast notebook - follow-up questions and summary are generated; review before publishing."
    )
    write = _pdf_lines(pages, state, margin, width, height, footer, (250, 249, 246))
    finish = state["finish"]
    heading = state["heading"]
    write("PODCAST NOTEBOOK", 12, (180, 83, 9), wrap=60, gap=4)
    write(str(episode.get("title") or "Episode"), 28, (43, 33, 24), wrap=38, step=36, gap=2)
    write(
        f"Host: {episode.get('host_name') or 'Host'}  |  Guest: {episode.get('guest_name') or 'Guest'}  |  "
        f"Status: {episode.get('status') or ''}  |  {len(episode.get('turns') or [])} turn(s)",
        11,
        (118, 105, 86),
        wrap=84,
        gap=14,
    )
    if episode.get("summary"):
        heading("SUMMARY", (180, 83, 9))
        write(str(episode.get("summary") or ""), 13, (43, 33, 24), wrap=82, gap=14)
    notes = episode.get("show_notes") or []
    if notes:
        heading("SHOW NOTES", (180, 83, 9))
        for note in notes:
            write(f"- {note}", 12, (61, 52, 42), wrap=82, gap=4)
        state["y"] += 10
    clips = episode.get("clips") or []
    if clips:
        heading("CLIP IDEAS", (180, 83, 9))
        for clip in clips:
            if not isinstance(clip, dict):
                continue
            write(f"\"{clip.get('quote') or ''}\"", 13, (43, 33, 24), wrap=78, gap=2)
            write(f"Why: {clip.get('why') or ''}", 11, (118, 105, 86), wrap=82, gap=8)
        state["y"] += 6
    heading("TRANSCRIPT", (180, 83, 9))
    turns = episode.get("turns") or []
    if not turns:
        write("No turns yet.", 13, (118, 105, 86))
    host = str(episode.get("host_name") or "Host")
    guest = str(episode.get("guest_name") or "Guest")
    for turn in turns:
        if not isinstance(turn, dict):
            continue
        speaker = host if turn.get("role") == "host" else guest
        write(f"{speaker}:", 12, (180, 83, 9), wrap=60, gap=0)
        write(str(turn.get("text") or ""), 13, (43, 33, 24), wrap=82, gap=10)
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def export_dub_pdf(settings: Settings, job_id: str) -> bytes | None:
    job = next((item for item in list_dub_jobs(settings) if item.get("id") == job_id), None)
    if job is None:
        return None
    pages: list[Image.Image] = []
    state: dict[str, Any] = {}
    width, height, margin = 900, 1200, 60
    footer = (
        "Local dub script - translation mode is labelled - review the translation and test the audio before publishing."
    )
    write = _pdf_lines(pages, state, margin, width, height, footer, (246, 250, 255))
    finish = state["finish"]
    heading = state["heading"]
    write("DUB SCRIPT", 12, (37, 99, 235), wrap=60, gap=4)
    write(str(job.get("title") or "Dub"), 28, (17, 24, 39), wrap=38, step=36, gap=2)
    write(
        f"{job.get('source_language_title') or job.get('source_language')} -> "
        f"{job.get('target_language_title') or job.get('target_language')}  |  "
        f"translation: {job.get('translation_mode') or 'demo'}  |  voice: {job.get('voice_id') or 'default'}",
        11,
        (90, 100, 124),
        wrap=84,
        gap=14,
    )
    if job.get("note"):
        write(str(job.get("note") or ""), 11, (90, 100, 124), wrap=84, gap=12)
    heading(
        f"ORIGINAL ({str(job.get('source_language_title') or job.get('source_language') or '').upper()})",
        (37, 99, 235),
    )
    write(str(job.get("original_script") or ""), 13, (30, 41, 59), wrap=82, gap=16)
    heading(
        f"DUB ({str(job.get('target_language_title') or job.get('target_language') or '').upper()})",
        (37, 99, 235),
    )
    write(str(job.get("dub_script") or ""), 14, (17, 24, 39), wrap=80, gap=16)
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def export_lesson_json(settings: Settings, lesson_id: str) -> str | None:
    try:
        lesson = get_lesson(settings, lesson_id)
    except KeyError:
        return None
    return json.dumps(lesson, ensure_ascii=False, indent=2)


def export_podcast_json(settings: Settings, episode_id: str) -> str | None:
    try:
        episode = get_podcast_episode(settings, episode_id)
    except KeyError:
        return None
    return json.dumps(episode, ensure_ascii=False, indent=2)


def export_dub_json(settings: Settings, job_id: str) -> str | None:
    job = next((item for item in list_dub_jobs(settings) if item.get("id") == job_id), None)
    if job is None:
        return None
    return json.dumps(job, ensure_ascii=False, indent=2)

def scribe_podcast_episode(settings: Settings, episode_id: str) -> dict[str, Any]:
    from avatar.services.wave2_light import scribe_analyze

    path, episodes = _collection(settings, "podcast", "episodes")
    episode = next((item for item in episodes if item.get("id") == episode_id), None)
    if episode is None:
        raise KeyError("Episode not found")
    lines: list[str] = []
    host = str(episode.get("host_name") or "Host")
    guest = str(episode.get("guest_name") or "Guest")
    for turn in episode.get("turns", []):
        if not isinstance(turn, dict):
            continue
        speaker = host if turn.get("role") == "host" else guest
        lines.append(f"{speaker}: {turn.get('text', '')}")
    result = scribe_analyze("\n".join(lines))
    episode["scribe"] = result
    episode["updated_at"] = _now_iso()
    _save_collection(path, "episodes", episodes)
    return episode
