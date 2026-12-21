"""Interpreter: local text translation sessions with an honest streaming gate.

Streaming speech-to-speech translation needs a local streaming translation worker
(SeamlessStreaming / quantized Omni). Until it is installed, this service stores short
sessions under ~/.avatar/interpreter and translates text through the configured non-mock LLM
when available, or a deterministic, clearly labelled local phrase/echo fallback. No cloud
service is called and no fake streaming audio is generated.
"""

from __future__ import annotations

import json
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings
from avatar.services.llm import ChatMessage, LLMError, LLMProvider
from avatar.services.local_worker import worker_capability

LABEL = "Local text interpreter (streaming fallback)"
NOTE = (
    "Streaming speech-to-speech translation needs a local streaming translation worker "
    "(SeamlessStreaming / quantized Omni); using text translation through the configured "
    "non-mock LLM or a deterministic labelled local phrase/echo fallback."
)
STREAMING_NOTE = (
    "Streaming speech-to-speech translation needs a local streaming translation worker "
    "(SeamlessStreaming / quantized Omni); no fake streaming audio is produced."
)
FALLBACK_NOTE = (
    "Fallback uses the existing local Dub pipeline (STT + LLM + TTS) with a latency note; "
    "text translation uses the configured non-mock LLM, or a deterministic labelled local "
    "phrase/echo fallback when no non-mock LLM is available."
)
MAX_TURNS = 20
MAX_TEXT = 4000
MAX_TITLE = 120
SESSION_ID_RE = re.compile(r"^it-[a-f0-9]{12}$")

LANGUAGES: list[dict[str, str]] = [
    {"code": "en", "title": "English"},
    {"code": "es", "title": "Spanish"},
    {"code": "fr", "title": "French"},
    {"code": "de", "title": "German"},
    {"code": "it", "title": "Italian"},
    {"code": "pt", "title": "Portuguese"},
    {"code": "ru", "title": "Russian"},
    {"code": "zh", "title": "Chinese"},
    {"code": "ja", "title": "Japanese"},
    {"code": "ko", "title": "Korean"},
    {"code": "ar", "title": "Arabic"},
    {"code": "hi", "title": "Hindi"},
    {"code": "nl", "title": "Dutch"},
    {"code": "pl", "title": "Polish"},
    {"code": "tr", "title": "Turkish"},
    {"code": "uk", "title": "Ukrainian"},
    {"code": "sv", "title": "Swedish"},
]
LANGUAGE_CODES = {item["code"] for item in LANGUAGES}
LANGUAGE_ALIASES = {item["title"].lower(): item["code"] for item in LANGUAGES}
LANGUAGE_ALIASES.update({"mandarin": "zh", "castilian": "es", "farsi": "fa"})

# Small deterministic phrasebook for the honest offline fallback (English -> other languages).
PHRASES: dict[str, dict[str, str]] = {
    "es": {
        "hello": "Hola",
        "good morning": "Buenos días",
        "thank you": "Gracias",
        "please": "Por favor",
        "goodbye": "Adiós",
        "yes": "Sí",
        "no": "No",
        "how are you": "¿Cómo estás?",
        "welcome": "Bienvenido",
        "sorry": "Lo siento",
    },
    "fr": {
        "hello": "Bonjour",
        "good morning": "Bonjour",
        "thank you": "Merci",
        "please": "S'il vous plaît",
        "goodbye": "Au revoir",
        "yes": "Oui",
        "no": "Non",
        "how are you": "Comment allez-vous ?",
        "welcome": "Bienvenue",
        "sorry": "Désolé",
    },
    "de": {
        "hello": "Hallo",
        "good morning": "Guten Morgen",
        "thank you": "Danke",
        "please": "Bitte",
        "goodbye": "Auf Wiedersehen",
        "yes": "Ja",
        "no": "Nein",
        "how are you": "Wie geht es dir?",
        "welcome": "Willkommen",
        "sorry": "Entschuldigung",
    },
    "it": {
        "hello": "Ciao",
        "good morning": "Buongiorno",
        "thank you": "Grazie",
        "please": "Per favore",
        "goodbye": "Arrivederci",
        "yes": "Sì",
        "no": "No",
        "how are you": "Come stai?",
        "welcome": "Benvenuto",
        "sorry": "Scusa",
    },
    "pt": {
        "hello": "Olá",
        "good morning": "Bom dia",
        "thank you": "Obrigado",
        "please": "Por favor",
        "goodbye": "Adeus",
        "yes": "Sim",
        "no": "Não",
        "how are you": "Como vai?",
        "welcome": "Bem-vindo",
        "sorry": "Desculpe",
    },
    "ru": {
        "hello": "Привет",
        "good morning": "Доброе утро",
        "thank you": "Спасибо",
        "please": "Пожалуйста",
        "goodbye": "До свидания",
        "yes": "Да",
        "no": "Нет",
        "how are you": "Как дела?",
        "welcome": "Добро пожаловать",
        "sorry": "Извините",
    },
    "zh": {
        "hello": "你好",
        "good morning": "早上好",
        "thank you": "谢谢",
        "please": "请",
        "goodbye": "再见",
        "yes": "是",
        "no": "不",
        "how are you": "你好吗？",
        "welcome": "欢迎",
        "sorry": "对不起",
    },
    "ja": {
        "hello": "こんにちは",
        "good morning": "おはようございます",
        "thank you": "ありがとう",
        "please": "お願いします",
        "goodbye": "さようなら",
        "yes": "はい",
        "no": "いいえ",
        "how are you": "お元気ですか？",
        "welcome": "ようこそ",
        "sorry": "すみません",
    },
    "ko": {
        "hello": "안녕하세요",
        "good morning": "좋은 아침입니다",
        "thank you": "감사합니다",
        "please": "부탁합니다",
        "goodbye": "안녕히 가세요",
        "yes": "네",
        "no": "아니요",
        "how are you": "어떻게 지내세요?",
        "welcome": "환영합니다",
        "sorry": "죄송합니다",
    },
}


class InterpreterUnavailable(RuntimeError):
    """Raised when the interpreter cannot answer a translation request."""


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "interpreter")
    status["worker_interpreter_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    streaming_available = bool(worker["worker_interpreter_available"])
    note = (
        "Local streaming translation worker advertises the interpreter capability, but streaming inference "
        "is not configured in this worker; text translation still uses the configured LLM or local fallback."
        if streaming_available
        else NOTE
    )
    return {
        "label": LABEL,
        "local_only": True,
        "worker_required": True,
        "available": True,
        "fallback_available": True,
        "streaming_worker_available": streaming_available,
        "streaming_available": streaming_available,
        "needs_local_streaming_worker": not streaming_available,
        "mode": "streaming" if streaming_available else "text-fallback",
        "worker": worker,
        "optional_engine": "SeamlessStreaming / quantized Omni on the local worker (optional, not enabled)",
        "languages": [dict(item) for item in LANGUAGES],
        "note": note,
        "streaming_note": STREAMING_NOTE,
        "fallback_note": FALLBACK_NOTE,
        "endpoints": [
            "GET /api/interpreter/info",
            "POST /api/interpreter/sessions",
            "GET /api/interpreter/sessions",
            "GET /api/interpreter/sessions/{id}",
            "POST /api/interpreter/sessions/{id}/translate",
        ],
    }


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def normalize_language(raw: str) -> str:
    value = " ".join(str(raw or "").strip().lower().replace("_", "-").split())
    if value in LANGUAGE_ALIASES:
        value = LANGUAGE_ALIASES[value]
    if not value or value not in LANGUAGE_CODES:
        raise ValueError(f"Unsupported language {raw!r}; use one of {', '.join(sorted(LANGUAGE_CODES))}")
    return value


def _language_title(code: str) -> str:
    return next((str(item["title"]) for item in LANGUAGES if item["code"] == code), code)


def _session_path(settings: Settings, session_id: str) -> Path | None:
    if not SESSION_ID_RE.match(str(session_id or "")):
        return None
    return settings.home / "interpreter" / f"{session_id}.json"


def _write_session(settings: Settings, session: dict[str, Any]) -> None:
    path = _session_path(settings, str(session.get("id", "")))
    if path is None:
        raise KeyError("Interpreter session not found")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(session, ensure_ascii=False, indent=2), encoding="utf-8")


def _read_session(settings: Settings, session_id: str) -> dict[str, Any]:
    path = _session_path(settings, session_id)
    if path is None or not path.is_file():
        raise KeyError("Interpreter session not found")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise KeyError("Interpreter session not found") from exc
    if not isinstance(data, dict) or not isinstance(data.get("turns"), list):
        raise KeyError("Interpreter session not found")
    return data


def _public_session(session: dict[str, Any], *, streaming_available: bool | None = None) -> dict[str, Any]:
    public = dict(session)
    turns = [dict(item) for item in session.get("turns", []) if isinstance(item, dict)]
    public["turns"] = turns
    public["turn_count"] = len(turns)
    public["label"] = LABEL
    public["local_only"] = True
    if streaming_available is not None:
        public["streaming_worker_available"] = streaming_available
        public["mode"] = "streaming" if streaming_available else "text-fallback"
    public["streaming_note"] = STREAMING_NOTE
    public["fallback_note"] = FALLBACK_NOTE
    return public


def create_session(
    settings: Settings,
    *,
    source_language: str = "en",
    target_language: str = "es",
    title: str = "",
) -> dict[str, Any]:
    source = normalize_language(source_language)
    target = normalize_language(target_language)
    cleaned_title = " ".join(str(title or "").split())[:MAX_TITLE]
    if not cleaned_title:
        cleaned_title = f"{_language_title(source)} to {_language_title(target)}"
    streaming_available = bool(worker_status(settings)["worker_interpreter_available"])
    session_id = f"it-{uuid.uuid4().hex[:12]}"
    now = _now_iso()
    session: dict[str, Any] = {
        "id": session_id,
        "created_at": now,
        "updated_at": now,
        "title": cleaned_title,
        "source_language": source,
        "source_language_title": _language_title(source),
        "target_language": target,
        "target_language_title": _language_title(target),
        "mode": "streaming" if streaming_available else "text-fallback",
        "streaming_worker_available": streaming_available,
        "turns": [],
    }
    _write_session(settings, session)
    public = _public_session(session, streaming_available=streaming_available)
    public["note"] = info(settings)["note"]
    return public


def get_session(settings: Settings, session_id: str) -> dict[str, Any]:
    session = _read_session(settings, session_id)
    streaming_available = bool(worker_status(settings)["worker_interpreter_available"])
    public = _public_session(session, streaming_available=streaming_available)
    public["note"] = info(settings)["note"]
    return public


def list_sessions(settings: Settings) -> list[dict[str, Any]]:
    directory = settings.home / "interpreter"
    if not directory.is_dir():
        return []
    streaming_available = bool(worker_status(settings)["worker_interpreter_available"])
    sessions: list[dict[str, Any]] = []
    for path in directory.glob("it-*.json"):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(data, dict) or not SESSION_ID_RE.match(str(data.get("id", ""))) or not isinstance(data.get("turns"), list):
            continue
        sessions.append(data)
    sessions.sort(key=lambda item: str(item.get("updated_at", "")), reverse=True)
    return [_public_session(item, streaming_available=streaming_available) for item in sessions[:50]]


def _phrase_lookup(source: str, target: str, text: str) -> str | None:
    key = " ".join(text.strip().lower().strip(".!?¡¿").split())
    if not key:
        return None
    if source == "en":
        table = PHRASES.get(target, {})
        return table.get(key)
    if target == "en":
        table = PHRASES.get(source, {})
        for en_phrase, translated in table.items():
            if " ".join(translated.strip().lower().strip(".!?¡¿").split()) == key:
                return en_phrase.capitalize()
    table = PHRASES.get(target, {})
    if target == source:
        return text.strip()
    return table.get(key)


def _fallback_translation(source: str, target: str, text: str) -> tuple[str, str, str, str]:
    phrase = _phrase_lookup(source, target, text)
    if phrase:
        return (
            phrase,
            "local-phrase",
            "Local phrasebook fallback",
            "Deterministic local phrasebook fallback (limited phrases), not a full translator; streaming translation needs a local streaming worker.",
        )
    return (
        f"[{target}] {text}",
        "local-echo",
        "Local echo fallback",
        "Deterministic local echo fallback (clearly not a real translation): no non-mock LLM is configured and "
        "no phrase matched; streaming translation needs a local streaming worker.",
    )


def _worker_interpreter_translate(settings: Settings, text: str, source: str, target: str) -> dict[str, Any] | None:
    from avatar.services.local_worker import worker_base_url, worker_headers

    base_url = worker_base_url(settings)
    if not base_url:
        return None
    import httpx

    try:
        with httpx.Client(timeout=max(60.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/interpreter",
                data={"text": text, "source_language": source, "target_language": target},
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


def translate(
    settings: Settings,
    *,
    session_id: str,
    text: str,
    llm: LLMProvider,
) -> dict[str, Any]:
    session = _read_session(settings, session_id)
    cleaned = str(text or "").strip()
    if not cleaned:
        raise ValueError("Enter text to translate")
    if len(cleaned) > MAX_TEXT:
        raise ValueError(f"Text is too long (max {MAX_TEXT} characters)")
    source = str(session.get("source_language") or "en")
    target = str(session.get("target_language") or "es")
    streaming_available = bool(worker_status(settings)["worker_interpreter_available"])
    provider = "llm"
    provider_label = "Configured LLM translation"
    translation = ""
    note_tail = ""
    failure_reason = ""
    if streaming_available:
        local_result = _worker_interpreter_translate(settings, cleaned, source, target)
        if local_result is not None:
            local_text = str(local_result.get("text") or "").strip()
            if local_text:
                translation = local_text
                provider = "worker-model"
                provider_label = "Local SeamlessM4T translation (utterance-level)"
                note_tail = "Translated locally by the worker SeamlessM4T model; utterance-level translation, not live streaming."
            else:
                failure_reason = "the local interpreter worker returned an empty reply"
        else:
            failure_reason = "the local interpreter worker failed"
    if translation:
        pass
    elif getattr(llm, "is_mock", True):
        failure_reason = failure_reason or "the configured LLM is the offline mock"
    else:
        messages = [
            ChatMessage(
                role="system",
                content=(
                    f"You are a precise translator. Translate the user's text from {_language_title(source)} "
                    f"({source}) to {_language_title(target)} ({target}). Return only the translation, no quotes or notes."
                ),
            ),
            ChatMessage(role="user", content=cleaned),
        ]
        try:
            reply = llm.complete(messages).strip()
        except LLMError as exc:
            failure_reason = f"the configured LLM failed ({exc})"
        except Exception as exc:  # pragma: no cover - defensive against custom LLM clients
            failure_reason = f"the configured LLM failed ({exc.__class__.__name__})"
        else:
            if reply:
                translation = reply
                note_tail = "Translated through the configured non-mock LLM provider; check important phrases before relying on them."
            else:
                failure_reason = "the configured LLM returned an empty reply"
    if not translation:
        translation, provider, provider_label, note_tail = _fallback_translation(source, target, cleaned)
        if failure_reason:
            note_tail = f"Fallback used because {failure_reason}. {note_tail}"

    if streaming_available:
        streaming_note = (
            "Local interpreter worker is available (SeamlessM4T utterance-level translation); this is per-utterance translation, not live streaming audio."
        )
    else:
        streaming_note = STREAMING_NOTE
    note = f"{streaming_note} {note_tail}".strip()

    now = _now_iso()
    turn_id = f"tr-{uuid.uuid4().hex[:12]}"
    turn = {
        "id": turn_id,
        "created_at": now,
        "text": cleaned,
        "translation": translation,
        "provider": provider,
        "provider_label": provider_label,
        "fallback": provider not in {"llm", "worker-model"},
        "fallback_kind": "" if provider in {"llm", "worker-model"} else ("phrase" if provider == "local-phrase" else "echo"),
        "label": provider_label,
        "note": note,
    }
    turns = [dict(item) for item in session.get("turns", []) if isinstance(item, dict)]
    turns.append(turn)
    kept = turns[-MAX_TURNS:]
    session["turns"] = kept
    session["updated_at"] = now
    session["mode"] = "text-fallback"
    session["streaming_worker_available"] = streaming_available
    _write_session(settings, session)

    return {
        "session_id": session_id,
        "turn_id": turn_id,
        "mode": "streaming-advertised" if streaming_available else "text-fallback",
        "streaming_worker_available": streaming_available,
        "local_only": True,
        "label": LABEL,
        "source_language": source,
        "target_language": target,
        "text": cleaned,
        "translation": translation,
        "translated_text": translation,
        "provider": provider,
        "provider_label": provider_label,
        "fallback": provider not in {"llm", "worker-model"},
        "fallback_kind": turn["fallback_kind"],
        "streaming_note": streaming_note,
        "note": note,
        "turn_count": len(kept),
        "created_at": now,
    }
