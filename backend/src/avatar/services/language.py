"""Language Studio: local-only phrasebook decks and flashcard study pages.

Decks keep phrases written by you under <AVATAR_HOME>/language/. No automatic translation or
cloud service is called. Export is a self-contained HTML phrasebook / flashcard page.
"""

from __future__ import annotations

import base64
import csv
import difflib
import html
import io
import json
import os
import re
import textwrap
import unicodedata
import uuid
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from avatar.config import Settings

LANGUAGES = [
    {"id": "en", "title": "English"},
    {"id": "es", "title": "Spanish"},
    {"id": "fr", "title": "French"},
    {"id": "de", "title": "German"},
    {"id": "it", "title": "Italian"},
    {"id": "pt", "title": "Portuguese"},
    {"id": "ru", "title": "Russian"},
    {"id": "ja", "title": "Japanese"},
    {"id": "ko", "title": "Korean"},
    {"id": "zh", "title": "Chinese"},
]
LANGUAGE_TITLES = {item["id"]: item["title"] for item in LANGUAGES}
LEVELS = ["beginner", "intermediate", "advanced"]


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "language"


def _decks_path(settings: Settings) -> Path:
    return _root(settings) / "decks.json"


def _audio_dir(settings: Settings) -> Path:
    return _root(settings) / "audio"


def _read_decks(settings: Settings) -> list[dict[str, Any]]:
    path = _decks_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("decks") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_decks(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _decks_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps({"decks": items[:100]}, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _replace(settings: Settings, updated: dict[str, Any]) -> dict[str, Any]:
    items = _read_decks(settings)
    for index, item in enumerate(items):
        if item.get("id") == updated.get("id"):
            items[index] = updated
            break
    _write_decks(settings, items)
    return updated


def list_decks(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_read_decks(settings), key=lambda item: str(item.get("updated_at", "")), reverse=True)


def get_deck(settings: Settings, deck_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_decks(settings) if item.get("id") == deck_id), None)


def _validate_language(language: str) -> str:
    cleaned = str(language or "en").strip().lower()[:8]
    if cleaned not in LANGUAGE_TITLES:
        raise ValueError(f"language must be one of {', '.join(LANGUAGE_TITLES)}")
    return cleaned


def create_deck(
    settings: Settings,
    *,
    title: str,
    language: str = "es",
    level: str = "beginner",
) -> dict[str, Any]:
    cleaned = _clean(title, 120)
    if not cleaned:
        raise ValueError("Deck title cannot be empty")
    language_id = _validate_language(language)
    cleaned_level = str(level or "beginner").strip().lower()
    if cleaned_level not in LEVELS:
        raise ValueError(f"level must be one of {', '.join(LEVELS)}")
    now = _now_iso()
    deck_id = _new_id("lng")
    deck: dict[str, Any] = {
        "id": deck_id,
        "title": cleaned,
        "language": language_id,
        "language_title": LANGUAGE_TITLES[language_id],
        "level": cleaned_level,
        "phrases": [],
        "label": "Local phrasebook",
        "note": (
            "Local-only phrasebook: phrases are written by you (no automatic translation or "
            "cloud calls). Export is a self-contained HTML phrasebook and flashcard page."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": f"/api/language/decks/{deck_id}/page",
        "export_url": f"/api/language/decks/{deck_id}/export?format=html",
    }
    _write_decks(settings, [deck, *_read_decks(settings)])
    return deck


def update_deck(
    settings: Settings,
    deck_id: str,
    *,
    title: str | None = None,
    language: str | None = None,
    level: str | None = None,
) -> dict[str, Any] | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Deck title cannot be empty")
        deck["title"] = cleaned
    if language is not None:
        language_id = _validate_language(language)
        if language_id != str(deck.get("language") or ""):
            for phrase in deck.get("phrases") or []:
                old_name = str(phrase.get("narration_filename") or "")
                if old_name:
                    (_audio_dir(settings) / old_name).unlink(missing_ok=True)
                phrase.update(
                    {
                        "narration_ready": False,
                        "narration_filename": "",
                        "narration_url": "",
                        "narration_bytes": 0,
                        "narration_duration_seconds": 0.0,
                        "narration_rendered_at": "",
                        "narration_note": "",
                        "narration_label": "Synthetic speech",
                    }
                )
        deck["language"] = language_id
        deck["language_title"] = LANGUAGE_TITLES[language_id]
    if level is not None:
        cleaned_level = str(level).strip().lower()
        if cleaned_level not in LEVELS:
            raise ValueError(f"level must be one of {', '.join(LEVELS)}")
        deck["level"] = cleaned_level
    deck["updated_at"] = _now_iso()
    return _replace(settings, deck)


def delete_deck(settings: Settings, deck_id: str) -> bool:
    items = _read_decks(settings)
    target = next((item for item in items if item.get("id") == deck_id), None)
    remaining = [item for item in items if item.get("id") != deck_id]
    if len(remaining) == len(items):
        return False
    _write_decks(settings, remaining)
    if target is not None:
        for phrase in target.get("phrases", []):
            name = str(phrase.get("narration_filename") or "")
            if name:
                (_audio_dir(settings) / name).unlink(missing_ok=True)
    return True


def add_phrase(
    settings: Settings,
    deck_id: str,
    *,
    source: str,
    target: str,
    note: str = "",
) -> dict[str, Any] | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    cleaned_source = _clean(source, 300)
    cleaned_target = _clean(target, 300)
    if not cleaned_source or not cleaned_target:
        raise ValueError("Both source and target phrases are required")
    phrases = deck.get("phrases") if isinstance(deck.get("phrases"), list) else []
    if len(phrases) >= 500:
        raise ValueError("A deck can have at most 500 phrases")
    phrase = {
        "id": _new_id("lnp"),
        "order": len(phrases) + 1,
        "source": cleaned_source,
        "target": cleaned_target,
        "note": _clean(note, 300),
        "narration_ready": False,
        "narration_filename": "",
        "narration_url": "",
        "narration_bytes": 0,
        "narration_duration_seconds": 0.0,
        "narration_rendered_at": "",
        "narration_note": "",
        "narration_label": "Synthetic speech",
    }
    phrases.append(phrase)
    deck["phrases"] = phrases
    deck["updated_at"] = _now_iso()
    _replace(settings, deck)
    return phrase


def update_phrase(
    settings: Settings,
    deck_id: str,
    phrase_id: str,
    *,
    source: str | None = None,
    target: str | None = None,
    note: str | None = None,
) -> dict[str, Any] | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    phrases = deck.get("phrases") if isinstance(deck.get("phrases"), list) else []
    phrase = next((item for item in phrases if item.get("id") == phrase_id), None)
    if phrase is None:
        return None
    new_source = phrase.get("source", "") if source is None else _clean(source, 300)
    new_target = phrase.get("target", "") if target is None else _clean(target, 300)
    if not new_source or not new_target:
        raise ValueError("Both source and target phrases are required")
    if target is not None and new_target != str(phrase.get("target") or ""):
        old_name = str(phrase.get("narration_filename") or "")
        if old_name:
            (_audio_dir(settings) / old_name).unlink(missing_ok=True)
        phrase.update(
            {
                "narration_ready": False,
                "narration_filename": "",
                "narration_url": "",
                "narration_bytes": 0,
                "narration_duration_seconds": 0.0,
                "narration_rendered_at": "",
                "narration_note": "",
                "narration_label": "Synthetic speech",
            }
        )
    phrase["source"] = new_source
    phrase["target"] = new_target
    if note is not None:
        phrase["note"] = _clean(note, 300)
    deck["updated_at"] = _now_iso()
    _replace(settings, deck)
    return phrase


def delete_phrase(settings: Settings, deck_id: str, phrase_id: str) -> bool:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return False
    phrases = deck.get("phrases") if isinstance(deck.get("phrases"), list) else []
    target = next((item for item in phrases if item.get("id") == phrase_id), None)
    remaining = [item for item in phrases if item.get("id") != phrase_id]
    if len(remaining) == len(phrases):
        return False
    for index, item in enumerate(remaining):
        item["order"] = index + 1
    deck["phrases"] = remaining
    deck["updated_at"] = _now_iso()
    _replace(settings, deck)
    if target is not None:
        name = str(target.get("narration_filename") or "")
        if name:
            (_audio_dir(settings) / name).unlink(missing_ok=True)
    return True


def _normalize_speech_text(value: str) -> str:
    text = unicodedata.normalize("NFKD", str(value or "")).casefold()
    text = "".join(char for char in text if not unicodedata.combining(char))
    text = re.sub(r"[^\w]+", " ", text, flags=re.UNICODE)
    return " ".join(text.split())


def check_pronunciation(settings: Settings, deck_id: str, phrase_id: str, *, spoken_text: str) -> dict[str, Any] | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    phrases = deck.get("phrases") if isinstance(deck.get("phrases"), list) else []
    phrase = next((item for item in phrases if item.get("id") == phrase_id), None)
    if phrase is None:
        return None
    spoken = _clean_multiline(spoken_text, 500)
    if not spoken:
        raise ValueError("Enter the text you would say before checking pronunciation")
    target = str(phrase.get("target") or "")
    normalized_target = _normalize_speech_text(target)
    normalized_spoken = _normalize_speech_text(spoken)
    if normalized_target and normalized_spoken:
        score = int(round(100 * difflib.SequenceMatcher(None, normalized_target, normalized_spoken, autojunk=False).ratio()))
    else:
        score = 0
    score = max(0, min(100, score))
    if score >= 95:
        feedback = "Excellent match - the typed text matches the phrase closely."
    elif score >= 80:
        feedback = "Close match - check spelling and any missing words."
    elif score >= 50:
        feedback = "Partial match - some words are missing or different."
    else:
        feedback = "Not matched yet - compare with the target phrase and try again."
    result = {
        "deck_id": deck_id,
        "phrase_id": phrase_id,
        "target": target,
        "spoken_text": spoken,
        "score": score,
        "matched": score >= 80,
        "feedback": feedback,
        "method": "normalized-text-similarity",
        "label": "Local text comparison",
        "note": (
            "Deterministic text similarity on typed words only - no audio is recorded or "
            "analysed. Real pronunciation scoring needs a local speech/phoneme model."
        ),
        "created_at": _now_iso(),
    }
    phrase["pronunciation"] = result
    deck["updated_at"] = _now_iso()
    _replace(settings, deck)
    return result


def _worker_pronounce(
    settings: Settings,
    audio_bytes: bytes,
    expected_text: str,
    filename: str,
    content_type: str,
) -> dict[str, Any] | None:
    from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

    status = worker_capability(settings, "pronounce")
    base_url = worker_base_url(settings)
    if not status.get("worker_available") or not base_url:
        return None
    import httpx

    try:
        with httpx.Client(timeout=max(60.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/pronounce",
                data={"expected_text": expected_text},
                files={"audio": (filename or "speech.webm", audio_bytes, content_type or "audio/webm")},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError:
        return None
    if response.status_code != 200:
        return None
    try:
        payload = response.json()
    except ValueError:
        return None
    return payload if isinstance(payload, dict) else None


def check_pronunciation_audio(
    settings: Settings,
    deck_id: str,
    phrase_id: str,
    *,
    audio_bytes: bytes,
    filename: str = "speech.webm",
    content_type: str = "audio/webm",
    voice: Any,
) -> dict[str, Any] | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    phrases = deck.get("phrases") if isinstance(deck.get("phrases"), list) else []
    phrase = next((item for item in phrases if item.get("id") == phrase_id), None)
    if phrase is None:
        return None
    if not audio_bytes:
        raise ValueError("Audio is empty")
    result = voice.transcribe(
        audio_bytes,
        filename or "speech.webm",
        content_type or "audio/webm",
    )
    if not isinstance(result, dict):
        result = {}
    transcript = _clean_multiline(str(result.get("text") or ""), 1000)
    target = str(phrase.get("target") or "")
    normalized_target = _normalize_speech_text(target)
    normalized_transcript = _normalize_speech_text(transcript)
    if normalized_target and normalized_transcript:
        score = int(round(100 * difflib.SequenceMatcher(None, normalized_target, normalized_transcript, autojunk=False).ratio()))
    else:
        score = 0
    score = max(0, min(100, score))
    if not transcript:
        feedback = "No speech was transcribed - check the recording and try again."
    elif score >= 95:
        feedback = "Excellent match - the transcript matches the phrase closely."
    elif score >= 80:
        feedback = "Close match - check the transcript for missing or different words."
    elif score >= 50:
        feedback = "Partial match - some words are missing or different."
    else:
        feedback = "Not matched yet - listen to the reference audio and try again."
    entry: dict[str, Any] = {
        "deck_id": deck_id,
        "phrase_id": phrase_id,
        "target": target,
        "transcript": transcript,
        "spoken_text": transcript,
        "score": score,
        "matched": score >= 80,
        "feedback": feedback,
        "method": "local-stt-text-similarity",
        "label": "Local speech transcription comparison",
        "language": result.get("language"),
        "duration_seconds": result.get("duration_seconds"),
        "note": (
            "Transcribed locally by the worker speech recognition model, then compared with "
            "the phrase using normalized text similarity. This is not phoneme-level "
            "pronunciation scoring; real phoneme scoring needs a local acoustic model."
        ),
        "created_at": _now_iso(),
    }
    phoneme = _worker_pronounce(settings, audio_bytes, target, filename, content_type)
    if phoneme is not None:
        phoneme_score = max(0, min(100, int(phoneme.get("score") or 0)))
        entry["score"] = phoneme_score
        entry["matched"] = phoneme_score >= 80
        if phoneme_score >= 90:
            entry["feedback"] = "Strong phoneme match - the recognized sounds align closely with the phrase."
        elif phoneme_score >= 70:
            entry["feedback"] = "Good phoneme match - a few sounds differ; listen and try again."
        elif phoneme_score >= 40:
            entry["feedback"] = "Partial phoneme match - several sounds differ from the phrase."
        else:
            entry["feedback"] = "Low phoneme match - listen to the reference audio and try again."
        entry["method"] = "local-phoneme-acoustic-scoring"
        entry["label"] = str(phoneme.get("label") or "Local phoneme pronunciation score")
        entry["note"] = str(phoneme.get("note") or entry["note"])
        entry["expected_phonemes"] = str(phoneme.get("expected_phonemes") or "")
        entry["recognized_phonemes"] = str(phoneme.get("recognized_phonemes") or "")
        entry["phoneme_distance"] = phoneme.get("phoneme_distance")
        entry["phoneme_accuracy"] = phoneme.get("phoneme_accuracy")
    phrase["pronunciation_audio"] = entry
    deck["updated_at"] = _now_iso()
    _replace(settings, deck)
    return entry


def _fallback_roleplay_reply(deck: dict[str, Any], *, user_text: str = "", opening: bool = False) -> str:
    language_title = str(deck.get("language_title") or deck.get("language") or "the language")
    level = str(deck.get("level") or "beginner")
    phrases = deck.get("phrases") if isinstance(deck.get("phrases"), list) else []
    targets = [str(item.get("target") or "").strip() for item in phrases if isinstance(item, dict)]
    targets = [item for item in targets if item]
    sample = targets[min(1, len(targets) - 1)] if len(targets) > 1 else (targets[0] if targets else "")
    if opening:
        if targets:
            return f'Scripted roleplay practice ({language_title}, {level}): imagine a friendly everyday conversation. Start by trying to say: "{targets[0]}"'
        return f"Scripted roleplay practice ({language_title}, {level}): imagine meeting someone new. Say hello in {language_title} and introduce yourself."
    cleaned = " ".join(str(user_text or "").split())[:160]
    if sample:
        return f'Scripted practice reply: you wrote "{cleaned}". Keep going by trying another phrase from this deck: "{sample}"'
    return f'Scripted practice reply: you wrote "{cleaned}". Add a couple of phrases to this deck to get phrase-based practice prompts.'


def _llm_roleplay(deck: dict[str, Any], *, llm: Any, user_text: str = "", opening: bool = False) -> str | None:
    if llm is None or getattr(llm, "is_mock", True):
        return None
    from avatar.services.llm import ChatMessage

    language_title = str(deck.get("language_title") or deck.get("language") or "the language")
    level = str(deck.get("level") or "beginner")
    phrases = deck.get("phrases") if isinstance(deck.get("phrases"), list) else []
    phrase_lines = [f"- {item.get('source', '')} / {item.get('target', '')}" for item in phrases[:8] if isinstance(item, dict)]
    system = (
        f"You are a friendly language roleplay partner for a learner of {language_title} "
        f"at {level} level. Keep every reply short (1-2 sentences), use {language_title} "
        "when practical, and end with a simple question or prompt. No markdown."
    )
    if opening:
        user = "Start a short everyday roleplay scenario for this learner." + (
            " Useful phrases from the deck:\n" + "\n".join(phrase_lines) if phrase_lines else ""
        )
    else:
        user = f"Learner said: {user_text}\nReply in character and keep the roleplay going." + (
            " Deck phrases:\n" + "\n".join(phrase_lines) if phrase_lines else ""
        )
    try:
        reply = llm.complete([ChatMessage(role="system", content=system), ChatMessage(role="user", content=user)])
    except Exception:
        return None
    cleaned = " ".join(str(reply or "").split())[:800]
    return cleaned or None


def roleplay_start(settings: Settings, deck_id: str, *, llm: Any = None) -> dict[str, Any] | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    reply = _llm_roleplay(deck, llm=llm, opening=True)
    source = "llm"
    label = "Configured LLM roleplay"
    note = "Opening line generated by the configured LLM provider for language practice; check important phrases with a teacher or fluent speaker."
    if reply is None:
        reply = _fallback_roleplay_reply(deck, opening=True)
        source = "fallback"
        label = "Scripted local fallback (no LLM)"
        note = "No real LLM is configured (mock provider), so this is a deterministic scripted practice prompt, not AI-generated output."
    return {
        "deck_id": deck_id,
        "title": str(deck.get("title") or ""),
        "language": str(deck.get("language") or ""),
        "language_title": str(deck.get("language_title") or ""),
        "level": str(deck.get("level") or ""),
        "reply": reply,
        "source": source,
        "label": label,
        "note": note,
        "created_at": _now_iso(),
    }


def roleplay_turn(settings: Settings, deck_id: str, *, user_text: str, llm: Any = None) -> dict[str, Any] | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    cleaned = _clean_multiline(user_text, 1000)
    if not cleaned:
        raise ValueError("Enter what you would say in the roleplay")
    reply = _llm_roleplay(deck, llm=llm, user_text=cleaned, opening=False)
    source = "llm"
    label = "Configured LLM roleplay"
    note = "Reply generated by the configured LLM provider for language practice; check important phrases with a teacher or fluent speaker."
    if reply is None:
        reply = _fallback_roleplay_reply(deck, user_text=cleaned, opening=False)
        source = "fallback"
        label = "Scripted local fallback (no LLM)"
        note = "No real LLM is configured (mock provider), so this is a deterministic scripted practice reply, not AI-generated output."
    return {
        "deck_id": deck_id,
        "user_text": cleaned,
        "reply": reply,
        "source": source,
        "label": label,
        "note": note,
        "created_at": _now_iso(),
    }


def _wav_duration(data: bytes) -> float:
    try:
        with wave.open(io.BytesIO(data), "rb") as reader:
            rate = reader.getframerate()
            return round(reader.getnframes() / float(rate), 2) if rate else 0.0
    except Exception:
        return 0.0


def render_phrase_audio(
    settings: Settings,
    deck_id: str,
    phrase_id: str,
    *,
    voice: Any,
    voice_id: str = "default",
) -> dict[str, Any] | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    phrases = deck.get("phrases") if isinstance(deck.get("phrases"), list) else []
    phrase = next((item for item in phrases if item.get("id") == phrase_id), None)
    if phrase is None:
        return None
    text = _clean(str(phrase.get("target") or ""), 300)
    if not text:
        raise ValueError("Phrase text is empty")
    wav = voice.synthesize(text, language=str(deck.get("language") or "en"), voice_id=voice_id or "default")
    if not wav:
        raise ValueError("Local TTS returned no audio")
    directory = _audio_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    filename = f"{deck_id}-{phrase_id}.wav"
    target = directory / filename
    temp = directory / f".{filename}.tmp"
    try:
        temp.write_bytes(wav)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    old_name = str(phrase.get("narration_filename") or "")
    phrase.update(
        {
            "narration_ready": True,
            "narration_filename": filename,
            "narration_url": (f"/api/language/decks/{deck_id}/phrases/{phrase_id}/narration"),
            "narration_bytes": len(wav),
            "narration_duration_seconds": _wav_duration(wav),
            "narration_rendered_at": _now_iso(),
            "narration_note": (
                "Synthetic speech generated locally with TTS for this translation. Check pronunciation with a fluent speaker before relying on it."
            ),
            "narration_label": "Synthetic speech",
        }
    )
    if old_name and old_name != filename:
        (directory / old_name).unlink(missing_ok=True)
    deck["updated_at"] = _now_iso()
    _replace(settings, deck)
    return phrase


def phrase_audio_path(settings: Settings, deck_id: str, phrase_id: str) -> Path:
    deck = get_deck(settings, deck_id)
    if deck is None:
        raise KeyError("Deck not found")
    phrase = next((item for item in deck.get("phrases", []) if item.get("id") == phrase_id), None)
    if phrase is None or not phrase.get("narration_ready"):
        raise KeyError("Audio not found")
    path = _audio_dir(settings) / str(phrase.get("narration_filename") or "")
    if not path.is_file():
        raise KeyError("Audio not found")
    return path


def _audio_b64(settings: Settings, phrase: dict[str, Any]) -> str | None:
    name = str(phrase.get("narration_filename") or "")
    if not name or not phrase.get("narration_ready"):
        return None
    try:
        return base64.b64encode((_audio_dir(settings) / name).read_bytes()).decode("ascii")
    except Exception:
        return None


def export_html(settings: Settings, deck_id: str) -> str | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    cards: list[str] = []
    for phrase in deck.get("phrases") or []:
        note = html.escape(str(phrase.get("note") or ""))
        audio_b64 = _audio_b64(settings, phrase)
        audio_html = (
            '<div class="audio"><span class="audio-label">Synthetic speech (local TTS)</span>'
            f'<audio controls src="data:audio/wav;base64,{audio_b64}"></audio></div>'
            if audio_b64
            else ""
        )
        cards.append(
            '<article class="card" tabindex="0">'
            f'<p class="source">{html.escape(str(phrase.get("source") or ""))}</p>'
            f'<p class="target">{html.escape(str(phrase.get("target") or ""))}</p>'
            + (f'<p class="note">{note}</p>' if note else "")
            + audio_html
            + "</article>"
        )
    body = "".join(cards) if cards else '<p class="hint">No phrases yet. Add phrases in Language Studio.</p>'
    title = html.escape(str(deck.get("title") or "Phrasebook"))
    language = html.escape(str(deck.get("language_title") or ""))
    level = html.escape(str(deck.get("level") or "beginner"))
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} - Phrasebook</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 24px; background: #f5f7fb; color: #1b2233; }}
h1 {{ margin: 0 0 4px; font-size: 26px; }}
.meta {{ color: #5b6577; font-size: 13px; margin: 0 0 16px; }}
.grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }}
.card {{ background: #fff; border: 1px solid #dde3ee; border-radius: 14px; padding: 12px 14px; cursor: pointer; }}
.card .target {{ font-weight: 700; font-size: 17px; margin: 6px 0 0; color: #2447b8; }}
.card .target.hidden {{ color: transparent; background: #e7ecf8; border-radius: 6px; user-select: none; }}
.card.revealed .target {{ color: #2447b8; background: transparent; }}
.card .source {{ margin: 0; font-size: 14px; }}
.card .note {{ margin: 8px 0 0; font-size: 12px; color: #5b6577; }}
.hint {{ color: #5b6577; font-size: 13px; }}
.audio {{ margin-top: 8px; display: grid; gap: 4px; }}
.audio-label {{ font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #23603f; }}
.audio audio {{ width: 100%; }}
.tools {{ display: flex; gap: 8px; flex-wrap: wrap; margin: 0 0 14px; }}
.tools button {{ background: #2447b8; color: #fff; border: 0; border-radius: 999px; padding: 7px 14px; font: inherit; font-weight: 600; cursor: pointer; }}
</style>
</head>
<body>
<p class="meta">Local phrasebook - no cloud calls - click a card to reveal the translation</p>
<h1>{title}</h1>
<p class="meta">{language} · {level}</p>
<div class="tools" role="group" aria-label="Flashcard controls">
<button type="button" id="reveal-all">Reveal all</button>
<button type="button" id="hide-all">Hide all</button>
<button type="button" id="shuffle">Shuffle</button>
</div>
<section class="grid">{body}</section>
<script>
document.querySelectorAll('.card').forEach((card) => {{
  const target = card.querySelector('.target');
  if (!target) return;
  target.classList.add('hidden');
  card.querySelectorAll('audio').forEach((audio) => {{
    audio.addEventListener('click', (event) => event.stopPropagation());
  }});
  card.addEventListener('click', () => {{
    target.classList.toggle('hidden');
    card.classList.toggle('revealed', !target.classList.contains('hidden'));
  }});
}});
const grid = document.querySelector('.grid');
function setAll(reveal) {{
  document.querySelectorAll('.card').forEach((card) => {{
    const target = card.querySelector('.target');
    if (!target) return;
    target.classList.toggle('hidden', !reveal);
    card.classList.toggle('revealed', reveal);
  }});
}}
const revealAll = document.getElementById('reveal-all');
const hideAll = document.getElementById('hide-all');
const shuffle = document.getElementById('shuffle');
if (revealAll) revealAll.addEventListener('click', () => setAll(true));
if (hideAll) hideAll.addEventListener('click', () => setAll(false));
if (shuffle && grid) {{
  shuffle.addEventListener('click', () => {{
    const items = Array.from(grid.children);
    for (let i = items.length - 1; i > 0; i -= 1) {{
      const j = Math.floor(Math.random() * (i + 1));
      const swap = items[i];
      items[i] = items[j];
      items[j] = swap;
    }}
    items.forEach((item) => grid.appendChild(item));
  }});
}}
</script>
</body>
</html>
"""


def info() -> dict[str, Any]:
    return {
        "languages": [dict(item) for item in LANGUAGES],
        "levels": list(LEVELS),
        "label": "Local phrasebook",
        "local_only": True,
        "auto_translate_available": False,
        "note": (
            "Language Studio runs on this machine: phrases are written by you, no automatic "
            "translation or cloud calls. Export is a self-contained HTML phrasebook/flashcard."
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


def export_pdf(settings: Settings, deck_id: str) -> bytes | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    width, height = 900, 1200
    pages: list[Image.Image] = []
    page = Image.new("RGB", (width, height), (250, 249, 255))
    draw = ImageDraw.Draw(page)
    margin = 60
    y = 60

    def finish() -> None:
        draw.text(
            (margin, height - 36),
            "Local phrasebook - phrases are written by you - no automatic translation or cloud service.",
            font=_pdf_font(10),
            fill=(100, 94, 130),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (250, 249, 255))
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

    draw.text((margin, y), "PHRASEBOOK", font=_pdf_font(12), fill=(79, 59, 184))
    y += 24
    lines(str(deck.get("title") or "Phrasebook"), _pdf_font(30), (30, 27, 46), wrap=36, step=36)
    y += 2
    meta = f"{deck.get('language_title') or deck.get('language') or ''} - {deck.get('level') or ''} - {len(deck.get('phrases') or [])} phrase(s)"
    lines(meta, _pdf_font(12), (100, 94, 130))
    y += 16
    phrases = deck.get("phrases") or []
    if not phrases:
        lines("No phrases yet. Add phrases in Language Studio.", _pdf_font(14), (100, 94, 130))
    for index, phrase in enumerate(phrases):
        if y + 110 > height - 75:
            new_page()
        draw.rounded_rectangle(
            (margin, y, width - margin, y + 1),
            radius=1,
            fill=(222, 216, 244),
        )
        y += 12
        draw.text(
            (margin, y),
            f"{index + 1}. {str(phrase.get('source') or '')[:70]}",
            font=_pdf_font(18),
            fill=(30, 27, 46),
        )
        y += 28
        lines(str(phrase.get("target") or ""), _pdf_font(22), (79, 59, 184), wrap=50, step=30)
        if phrase.get("note"):
            lines(str(phrase.get("note") or ""), _pdf_font(12), (100, 94, 130))
        y += 14
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def export_csv(settings: Settings, deck_id: str) -> str | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["source", "target", "note"])
    for phrase in deck.get("phrases") or []:
        writer.writerow(
            [
                phrase.get("source") or "",
                phrase.get("target") or "",
                phrase.get("note") or "",
            ]
        )
    return buffer.getvalue()


def import_phrases_csv(settings: Settings, deck_id: str, csv_text: str) -> dict[str, Any] | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    raw = str(csv_text or "").replace("\r\n", "\n").replace("\r", "\n").lstrip("\ufeff").strip()
    if not raw:
        raise ValueError("CSV text is empty")
    rows = [row for row in csv.reader(io.StringIO(raw)) if row and any(str(cell).strip() for cell in row)]
    if not rows:
        raise ValueError("CSV has no rows")
    if len(rows[0]) >= 2 and rows[0][0].strip().lower() == "source" and rows[0][1].strip().lower() in {"target", "translation"}:
        rows = rows[1:]
    if not rows:
        raise ValueError("CSV has no phrases")
    phrases = deck.get("phrases") if isinstance(deck.get("phrases"), list) else []
    if len(phrases) + len(rows) > 500:
        raise ValueError("A deck can have at most 500 phrases")
    for index, row in enumerate(rows):
        cleaned_source = _clean(row[0] if len(row) > 0 else "", 300)
        cleaned_target = _clean(row[1] if len(row) > 1 else "", 300)
        cleaned_note = _clean(row[2] if len(row) > 2 else "", 300)
        if not cleaned_source or not cleaned_target:
            raise ValueError(f"Row {index + 1} needs both source and target phrases")
        phrases.append(
            {
                "id": _new_id("lnp"),
                "order": len(phrases) + 1,
                "source": cleaned_source,
                "target": cleaned_target,
                "note": cleaned_note,
                "narration_ready": False,
                "narration_filename": "",
                "narration_url": "",
                "narration_bytes": 0,
                "narration_duration_seconds": 0.0,
                "narration_rendered_at": "",
                "narration_note": "",
                "narration_label": "Synthetic speech",
            }
        )
    deck["phrases"] = phrases
    deck["updated_at"] = _now_iso()
    return _replace(settings, deck)


def export_json(settings: Settings, deck_id: str) -> str | None:
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    return json.dumps(deck, ensure_ascii=False, indent=2)


def _lesson_quiz_options(phrases: list[dict[str, Any]], index: int) -> tuple[list[str], int]:
    target = str(phrases[index].get("target") or "").strip()
    options = [target]
    for offset in range(1, len(phrases)):
        candidate = str(phrases[(index + offset) % len(phrases)].get("target") or "").strip()
        if candidate and candidate not in options:
            options.append(candidate)
        if len(options) >= 4:
            break
    for filler in ("Not in this deck", "A different phrase from the deck"):
        if len(options) >= 4:
            break
        if filler not in options:
            options.append(filler)
    options = options[:4]
    answer_index = index % len(options)
    correct = options.pop(0)
    options.insert(answer_index, correct)
    return options, answer_index


def build_song(
    settings: Settings,
    deck_id: str,
    *,
    style: str = "pop",
    voice: str = "any",
) -> dict[str, Any] | None:
    """Create a local practice song from a deck's phrase targets and store it on the deck."""
    from avatar.services import sing as sing_service

    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    phrases = [
        item
        for item in (deck.get("phrases") if isinstance(deck.get("phrases"), list) else [])
        if isinstance(item, dict) and str(item.get("target") or "").strip()
    ]
    if not phrases:
        raise ValueError("Add phrases before making a practice song")
    lines = [str(item.get("target") or "").strip() for item in phrases[:8]]
    lyrics = "\n".join(lines)
    song = sing_service.create_song(
        settings,
        title=f"{deck.get('title', 'Deck')}: practice song",
        style=style,
        voice=voice,
        lyrics=lyrics,
    )
    record = {
        "id": song.get("id", ""),
        "title": song.get("title", ""),
        "style": song.get("style", ""),
        "style_title": song.get("style_title", ""),
        "voice": song.get("voice", ""),
        "lyrics": song.get("lyrics", ""),
        "audio_url": song.get("audio_url", ""),
        "generator": song.get("generator", ""),
        "label": song.get("label", "AI-generated"),
        "note": song.get("note", ""),
        "created_at": _now_iso(),
    }
    songs = [item for item in (deck.get("songs") if isinstance(deck.get("songs"), list) else []) if isinstance(item, dict)]
    deck["songs"] = [record, *songs][:20]
    deck["updated_at"] = _now_iso()
    _write_decks(settings, [deck if item.get("id") == deck_id else item for item in _read_decks(settings)])
    return record


def build_lesson(
    settings: Settings,
    deck_id: str,
    *,
    voice: Any = None,
    voice_id: str = "default",
) -> dict[str, Any] | None:
    """Build a deterministic mini-lesson from a deck's phrases and quiz questions."""
    deck = get_deck(settings, deck_id)
    if deck is None:
        return None
    phrases = [
        item
        for item in (deck.get("phrases") if isinstance(deck.get("phrases"), list) else [])
        if isinstance(item, dict) and str(item.get("source") or "").strip() and str(item.get("target") or "").strip()
    ]
    if not phrases:
        raise ValueError("Add at least one phrase to this deck before building a mini-lesson")
    language_title = str(deck.get("language_title") or deck.get("language") or "the language")
    steps: list[dict[str, Any]] = []
    phrase_picks = phrases[:2]
    for index, phrase in enumerate(phrase_picks):
        source = str(phrase.get("source") or "").strip()
        target = str(phrase.get("target") or "").strip()
        steps.append(
            {
                "kind": "phrase",
                "title": f"Practice phrase {index + 1}",
                "phrase_id": str(phrase.get("id") or ""),
                "source": source,
                "target": target,
                "prompt": f"{source} -> {target}",
                "note": str(phrase.get("note") or ""),
            }
        )
    quiz_picks = phrases[: min(2, len(phrases))]
    for index, phrase in enumerate(quiz_picks):
        source = str(phrase.get("source") or "").strip()
        target = str(phrase.get("target") or "").strip()
        options, answer_index = _lesson_quiz_options(phrases, index)
        steps.append(
            {
                "kind": "quiz",
                "title": f"Quick check {index + 1}",
                "phrase_id": str(phrase.get("id") or ""),
                "question": f'What is the {language_title} for "{source}"?',
                "options": options,
                "answer_index": answer_index,
                "answer": target,
                "explanation": f'"{source}" is "{target}".',
            }
        )
    first_target = str(phrases[0].get("target") or "").strip()
    steps.append(
        {
            "kind": "practice",
            "title": "Say it aloud",
            "prompt": f'Say "{first_target}" aloud, then write one new sentence using it.',
        }
    )
    steps = steps[:5]
    for order, step in enumerate(steps, start=1):
        step["order"] = order
    now = _now_iso()
    lesson_id = _new_id("lnl")
    lesson: dict[str, Any] = {
        "id": lesson_id,
        "deck_id": deck_id,
        "title": f"{deck.get('title', 'Deck')}: mini-lesson",
        "language": str(deck.get("language") or ""),
        "language_title": language_title,
        "level": str(deck.get("level") or "beginner"),
        "steps": steps,
        "step_count": len(steps),
        "source": "local-deterministic",
        "label": "Local mini-lesson (rule-based)",
        "note": ("Built deterministically from this deck's phrases and quiz questions; no LLM or cloud service was used."),
        "audio_ready": False,
        "audio_url": "",
        "audio_filename": "",
        "audio_label": "Synthetic speech",
        "audio_note": "Text-only lesson; local TTS is not configured.",
        "created_at": now,
    }
    voice_configured = voice is not None and bool(getattr(voice, "configured", True))
    if voice_configured:
        script_parts = [lesson["title"]]
        for step in steps:
            if step["kind"] == "phrase":
                script_parts.append(f"{step['source']}. {step['target']}.")
            elif step["kind"] == "quiz":
                script_parts.append(str(step.get("question") or ""))
            else:
                script_parts.append(str(step.get("prompt") or ""))
        script_text = " ".join(script_parts)[:1500]
        try:
            wav = voice.synthesize(
                script_text,
                language=str(deck.get("language") or "en"),
                voice_id=voice_id or "default",
            )
        except Exception:  # noqa: BLE001 - optional local TTS falls back to text
            wav = None
        if wav:
            directory = _audio_dir(settings)
            directory.mkdir(parents=True, exist_ok=True)
            filename = f"{deck_id}-{lesson_id}.wav"
            target_path = directory / filename
            temp_path = directory / f".{filename}.tmp"
            try:
                temp_path.write_bytes(wav)
                os.replace(temp_path, target_path)
            finally:
                temp_path.unlink(missing_ok=True)
            lesson.update(
                {
                    "audio_ready": True,
                    "audio_filename": filename,
                    "audio_url": f"/api/language/decks/{deck_id}/lessons/{lesson_id}/audio",
                    "audio_note": "Synthetic speech generated locally with TTS for this lesson.",
                }
            )
    lessons = deck.get("lessons") if isinstance(deck.get("lessons"), list) else []
    lessons.insert(0, lesson)
    deck["lessons"] = lessons[:20]
    deck["updated_at"] = now
    _replace(settings, deck)
    return lesson


def lesson_audio_path(settings: Settings, deck_id: str, lesson_id: str) -> Path:
    deck = get_deck(settings, deck_id)
    if deck is None:
        raise KeyError("Deck not found")
    lessons = deck.get("lessons") if isinstance(deck.get("lessons"), list) else []
    lesson = next(
        (item for item in lessons if isinstance(item, dict) and item.get("id") == lesson_id),
        None,
    )
    if lesson is None or not lesson.get("audio_ready"):
        raise KeyError("Lesson audio not found")
    path = _audio_dir(settings) / str(lesson.get("audio_filename") or "")
    if not path.is_file():
        raise KeyError("Lesson audio not found")
    return path
