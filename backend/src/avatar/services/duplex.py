"""Duplex / Omni: full-duplex speech conversation fallback (turn-based STT + LLM + TTS).

True full-duplex speech-to-speech with interruptions needs a local Omni worker
(Qwen2.5-Omni / Qwen3-Omni / MiniCPM-o / Moshi). Until it is installed, this service stores a
short local session under ~/.avatar/duplex and answers each turn through the existing local
STT (worker) + configured LLM + TTS (worker) pipeline, clearly labelled turn-based with a
latency note. No cloud service is called and no fake full-duplex audio is generated.
"""

from __future__ import annotations

import json
import re
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings
from avatar.services.llm import ChatMessage, LLMError, LLMProvider
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers
from avatar.services.voice import VoiceClient, VoiceUnavailable

LABEL = "Turn-based voice pipeline (duplex fallback)"
NOTE = (
    "Full-duplex speech-to-speech needs a local Omni worker (Qwen2.5-Omni/Qwen3-Omni/MiniCPM-o/Moshi); "
    "using the existing turn-based local STT + LLM + TTS pipeline with a latency note."
)
LATENCY_NOTE = (
    "Turn-based pipeline: it waits for your whole utterance, then runs STT + LLM + TTS one after another; "
    "there is no barge-in or full-duplex overlap, so replies arrive later than with a live Omni model."
)
MAX_TURNS = 12
MAX_TEXT = 4000
MAX_PERSONA = 120
SESSION_ID_RE = re.compile(r"^dx-[a-f0-9]{12}$")
TURN_ID_RE = re.compile(r"^dt-[a-f0-9]{12}$")


class DuplexUnavailable(RuntimeError):
    """Raised when the local turn-based voice pipeline cannot answer a turn."""


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "omni")
    status["worker_omni_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    worker = worker_status(settings)
    omni_available = bool(worker["worker_omni_available"])
    note = (
        "Local Qwen2.5-Omni worker is available for turn-based multimodal replies (audio/text in, text out); "
        "replies are not full-duplex streaming and still use a turn-based latency note."
        if omni_available
        else NOTE
    )
    return {
        "label": LABEL,
        "local_only": True,
        "worker_required": True,
        "available": True,
        "fallback_available": True,
        "full_duplex_available": omni_available,
        "needs_local_omni_worker": not omni_available,
        "mode": "full-duplex" if omni_available else "turn-based",
        "worker": worker,
        "optional_engine": "Qwen2.5-Omni / Qwen3-Omni / MiniCPM-o / Moshi (optional, not enabled)",
        "note": note,
        "latency_note": LATENCY_NOTE,
        "endpoints": [
            "GET /api/duplex/info",
            "POST /api/duplex/sessions",
            "POST /api/duplex/sessions/{id}/turn",
            "GET /api/duplex/sessions/{id}/audio/{turn_id}",
        ],
    }


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _session_path(settings: Settings, session_id: str) -> Path | None:
    if not SESSION_ID_RE.match(str(session_id or "")):
        return None
    return settings.home / "duplex" / f"{session_id}.json"


def _audio_dir(settings: Settings) -> Path:
    return settings.home / "duplex" / "audio"


def _write_session(settings: Settings, session: dict[str, Any]) -> None:
    path = _session_path(settings, str(session.get("id", "")))
    if path is None:
        raise KeyError("Duplex session not found")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(session, ensure_ascii=False, indent=2), encoding="utf-8")


def _read_session(settings: Settings, session_id: str) -> dict[str, Any]:
    path = _session_path(settings, session_id)
    if path is None or not path.is_file():
        raise KeyError("Duplex session not found")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise KeyError("Duplex session not found") from exc
    if not isinstance(data, dict) or not isinstance(data.get("turns"), list):
        raise KeyError("Duplex session not found")
    return data


def _public_session(session: dict[str, Any]) -> dict[str, Any]:
    public = dict(session)
    public["turns"] = list(session.get("turns", []))
    public["turn_count"] = len(public["turns"])
    return public


def create_session(
    settings: Settings,
    *,
    persona_name: str = "",
    language: str = "en",
    voice_id: str = "",
) -> dict[str, Any]:
    cleaned_persona = " ".join(str(persona_name or "").split())[:MAX_PERSONA]
    cleaned_language = " ".join(str(language or "en").split())[:16].lower() or "en"
    cleaned_voice = " ".join(str(voice_id or "").split())[:80] or "default"
    session_id = f"dx-{uuid.uuid4().hex[:12]}"
    now = _now_iso()
    omni_available = bool(worker_status(settings)["worker_omni_available"])
    session: dict[str, Any] = {
        "id": session_id,
        "created_at": now,
        "updated_at": now,
        "persona_name": cleaned_persona,
        "language": cleaned_language,
        "voice_id": cleaned_voice,
        "mode": "turn-based",
        "full_duplex_available": omni_available,
        "turns": [],
    }
    _write_session(settings, session)
    public = _public_session(session)
    public["label"] = LABEL
    public["local_only"] = True
    public["note"] = info(settings)["note"]
    public["latency_note"] = LATENCY_NOTE
    return public


def get_session(settings: Settings, session_id: str) -> dict[str, Any]:
    session = _read_session(settings, session_id)
    public = _public_session(session)
    public["label"] = LABEL
    public["local_only"] = True
    return public


def audio_path(settings: Settings, session_id: str, turn_id: str) -> Path:
    if not TURN_ID_RE.match(str(turn_id or "")):
        raise KeyError("Duplex turn audio not found")
    session = _read_session(settings, session_id)
    matched = next((turn for turn in session.get("turns", []) if isinstance(turn, dict) and turn.get("id") == turn_id), None)
    if matched is None or not matched.get("audio_filename"):
        raise KeyError("Duplex turn audio not found")
    path = _audio_dir(settings) / str(matched["audio_filename"])
    if not path.is_file():
        raise KeyError("Duplex turn audio not found")
    return path


def _worker_omni_turn(
    settings: Settings,
    transcript: str,
    system_prompt: str,
    audio_bytes: bytes,
    audio_filename: str,
    audio_content_type: str,
) -> dict[str, Any] | None:
    base_url = worker_base_url(settings)
    if not base_url:
        return None
    import httpx

    files = None
    if audio_bytes:
        files = {"audio": (audio_filename or "turn.webm", audio_bytes, audio_content_type or "audio/webm")}
    try:
        with httpx.Client(timeout=max(180.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/omni",
                data={"text": transcript, "system_prompt": system_prompt},
                files=files,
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


def run_turn(
    settings: Settings,
    *,
    session_id: str,
    text: str = "",
    audio_bytes: bytes = b"",
    audio_filename: str = "turn.webm",
    audio_content_type: str = "audio/webm",
    voice: VoiceClient,
    llm: LLMProvider,
) -> dict[str, Any]:
    session = _read_session(settings, session_id)
    started = time.monotonic()
    input_source = "text"
    transcript = str(text or "").strip()
    if audio_bytes:
        if len(audio_bytes) > settings.max_audio_upload_bytes:
            raise ValueError("Audio is too large")
        try:
            result = voice.transcribe(audio_bytes, audio_filename or "turn.webm", audio_content_type or "audio/webm")
        except VoiceUnavailable as exc:
            raise DuplexUnavailable(f"Audio transcription needs the local voice worker ({exc}); send text instead or configure the worker.") from exc
        transcript = str(result.get("text") or "").strip()
        if not transcript:
            raise ValueError("Audio transcription returned no text")
        input_source = "audio"
    if not transcript:
        raise ValueError("Send text or upload audio to take a turn")
    if len(transcript) > MAX_TEXT:
        raise ValueError(f"Text is too long (max {MAX_TEXT} characters)")

    persona_name = str(session.get("persona_name") or "").strip()
    system_prompt = (
        f"You are {persona_name}. Keep replies concise and natural for spoken conversation."
        if persona_name
        else "You are a helpful voice avatar. Keep replies concise and natural for spoken conversation."
    )
    omni_available = bool(worker_status(settings)["worker_omni_available"])
    provider = "llm"
    reply = ""
    omni_failed = False
    if omni_available:
        omni_result = _worker_omni_turn(settings, transcript, system_prompt, audio_bytes, audio_filename, audio_content_type)
        if omni_result is not None:
            reply = str(omni_result.get("reply") or omni_result.get("text") or "").strip()
            if reply:
                provider = "worker-omni"
            else:
                omni_failed = True
        else:
            omni_failed = True
    if not reply:
        messages: list[ChatMessage] = [ChatMessage(role="system", content=system_prompt)]
        for previous in session.get("turns", [])[-4:]:
            if not isinstance(previous, dict):
                continue
            if previous.get("transcript"):
                messages.append(ChatMessage(role="user", content=str(previous["transcript"])))
            if previous.get("reply"):
                messages.append(ChatMessage(role="assistant", content=str(previous["reply"])))
        messages.append(ChatMessage(role="user", content=transcript))
        try:
            reply = llm.complete(messages).strip()
        except LLMError as exc:
            raise DuplexUnavailable(f"LLM reply unavailable: {exc}") from exc
        if not reply:
            raise DuplexUnavailable("LLM provider returned an empty reply")

    turn_id = f"dt-{uuid.uuid4().hex[:12]}"
    language = str(session.get("language") or "en")
    voice_id = str(session.get("voice_id") or "default")
    audio_url: str | None = None
    audio_filename_stored = ""
    tts_note = ""
    if not getattr(voice, "configured", False):
        tts_note = " Voice worker is not configured; text reply only (no audio synthesized)."
    else:
        try:
            wav = voice.synthesize(reply, language=language, voice_id=voice_id)
        except VoiceUnavailable as exc:
            tts_note = f" Audio reply unavailable ({exc}); text reply only."
        except Exception as exc:  # pragma: no cover - defensive against custom voice clients
            tts_note = f" Audio reply unavailable ({exc.__class__.__name__}); text reply only."
        else:
            if wav:
                audio_filename_stored = f"{turn_id}.wav"
                audio_dir = _audio_dir(settings)
                audio_dir.mkdir(parents=True, exist_ok=True)
                (audio_dir / audio_filename_stored).write_bytes(wav)
                audio_url = f"/api/duplex/sessions/{session_id}/audio/{turn_id}"
            else:
                tts_note = " Voice worker returned empty audio; text reply only."

    if omni_available and provider == "worker-omni":
        note = "Local Qwen2.5-Omni worker answered in turn-based mode (audio/text understanding; not full-duplex streaming)."
    elif omni_available and omni_failed:
        note = "Local Qwen2.5-Omni worker call failed; used the turn-based STT + LLM + TTS pipeline. " + NOTE
    else:
        note = NOTE
    note = f"{note}{tts_note}"

    created_at = _now_iso()
    turn = {
        "id": turn_id,
        "created_at": created_at,
        "input_source": input_source,
        "provider": provider,
        "transcript": transcript,
        "reply": reply,
        "audio_filename": audio_filename_stored,
        "audio_url": audio_url,
        "tts_available": bool(audio_url),
        "note": note,
    }
    turns = [item for item in session.get("turns", []) if isinstance(item, dict)]
    turns.append(turn)
    dropped = turns[:-MAX_TURNS] if len(turns) > MAX_TURNS else []
    kept = turns[-MAX_TURNS:]
    for old in dropped:
        old_file = str(old.get("audio_filename") or "")
        if old_file:
            (_audio_dir(settings) / old_file).unlink(missing_ok=True)
    session["turns"] = kept
    session["updated_at"] = created_at
    session["mode"] = "turn-based"
    session["full_duplex_available"] = omni_available
    _write_session(settings, session)

    elapsed_ms = int(round((time.monotonic() - started) * 1000))
    return {
        "session_id": session_id,
        "turn_id": turn_id,
        "mode": "turn-based",
        "full_duplex_available": omni_available,
        "local_only": True,
        "label": LABEL,
        "input_source": input_source,
        "provider": provider,
        "text": transcript,
        "transcript": transcript,
        "reply": reply,
        "audio_url": audio_url,
        "audio_available": bool(audio_url),
        "latency_note": LATENCY_NOTE,
        "latency_ms": elapsed_ms,
        "note": note,
        "turn_count": len(kept),
        "created_at": created_at,
    }
