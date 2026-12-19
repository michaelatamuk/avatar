"""Presenter studio helpers: script styles, subtitle export and the render queue."""

from __future__ import annotations

import hashlib
import os
import re
import threading
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from avatar.config import Settings
from avatar.models import Persona, RenderJob
from avatar.services.brand_kit import apply_brand_overlay
from avatar.services.compliance import (
    apply_opening_banner,
    concat_wav,
    load_compliance,
    spoken_notice_text,
)
from avatar.services.media import PHOTO_CONTENT_TYPES, read_persona_voice
from avatar.services.moderation import moderate_text, record_moderation_blocked
from avatar.services.provenance import build_persona_manifest, embed_manifest_in_mp4
from avatar.services.watermark import (
    embed_wav_watermark,
    record_watermark,
    unique_token,
)
from avatar.services.webhooks import enqueue_event as enqueue_webhook_event

PRESENTER_STYLES: list[dict[str, str]] = [
    {
        "id": "neutral",
        "name": "Clear & natural",
        "description": "Balanced everyday spoken copy.",
        "instructions": "Use a clear, natural, conversational tone.",
    },
    {
        "id": "warm",
        "name": "Warm & friendly",
        "description": "Welcoming, personal and upbeat.",
        "instructions": "Use a warm, friendly and personal tone as if greeting a guest.",
    },
    {
        "id": "professional",
        "name": "Professional briefing",
        "description": "Calm, precise executive update.",
        "instructions": "Use a calm, precise and professional briefing tone. Lead with the point.",
    },
    {
        "id": "energetic",
        "name": "Energetic promo",
        "description": "Punchy, high-energy announcement.",
        "instructions": "Use short punchy sentences and an energetic, enthusiastic promo tone.",
    },
    {
        "id": "storytelling",
        "name": "Storytelling hook",
        "description": "Open with a small story or image.",
        "instructions": "Open with a vivid short story or image, then land the key message.",
    },
    {
        "id": "explainer",
        "name": "Simple explainer",
        "description": "Step-by-step, jargon-free teaching.",
        "instructions": "Explain simply, in short logical steps, with no jargon.",
    },
    {
        "id": "concise",
        "name": "Short & crisp",
        "description": "Two or three sentences only.",
        "instructions": (
            "Be extremely concise: two or three short sentences that get straight to the point."
        ),
    },
]

STYLE_BY_ID = {item["id"]: item for item in PRESENTER_STYLES}

# Languages Qwen3-TTS can speak (and common targets for dubbing scripts).
DUB_LANGUAGES: dict[str, str] = {
    "en": "English",
    "zh": "Chinese (Mandarin)",
    "ru": "Russian",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "it": "Italian",
    "pt": "Portuguese",
    "ja": "Japanese",
    "ko": "Korean",
    "ar": "Arabic",
    "hi": "Hindi",
    "tr": "Turkish",
    "uk": "Ukrainian",
    "pl": "Polish",
    "nl": "Dutch",
    "vi": "Vietnamese",
    "th": "Thai",
    "id": "Indonesian",
}
LANGUAGE_CODE_PATTERN = re.compile(r"^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$")


def language_name(code: str) -> str:
    base = code.strip().lower().split("-")[0]
    return DUB_LANGUAGES.get(base, code.strip())


def translate_instruction(target_language: str, glossary: str = "") -> tuple[str, str]:
    """Build (system, user prefix) prompts for a speakable dubbing translation."""
    language = language_name(target_language)
    system = (
        "You are a dubbing translator preparing a spoken script for a talking avatar. "
        f"Translate the user's script into {language}. Keep the meaning, tone, names and numbers; "
        "preserve paragraph breaks and punctuation where natural; write short, speakable "
        "sentences for the ear. Apply the glossary when terms appear. Output only the translated "
        "spoken words — no markdown, no notes, no quotes around the text, at most 2000 characters."
    )
    glossary_text = ""
    if glossary.strip():
        lines = [line.strip() for line in re.split(r"[\n;]+", glossary) if line.strip()]
        if lines:
            glossary_text = (
                "Glossary (use these exact translations):\n" + "\n".join(lines[:40]) + "\n\n"
            )
    return system, glossary_text


class PresenterError(RuntimeError):
    """User-safe Presenter studio error."""


def style_instructions(style_id: str) -> str:
    style = STYLE_BY_ID.get(style_id.strip().lower())
    return style["instructions"] if style else PRESENTER_STYLES[0]["instructions"]


def resolve_speech_language(text: str, language: str) -> str:
    requested = language.strip().lower().replace("_", "-")
    if requested and requested != "auto":
        return requested.split("-")[0] or "en"
    if any("\u4e00" <= char <= "\u9fff" for char in text):
        return "zh"
    if any("\u0400" <= char <= "\u04ff" for char in text):
        return "ru"
    return "en"


PREVIEW_MAX_WORDS = 8
PREVIEW_MAX_CHARS = 72
PREVIEW_MIN_WORDS = 4
_SENTENCE_END = (".", "!", "?", "。", "！", "？", "…")


def preview_excerpt(
    script: str,
    max_words: int = PREVIEW_MAX_WORDS,
    max_chars: int = PREVIEW_MAX_CHARS,
    min_words: int = PREVIEW_MIN_WORDS,
) -> str:
    """First few words of a script (~3 seconds of speech) for a quick Presenter preview."""
    cleaned = re.sub(r"https?://\S+", " ", script)
    cleaned = re.sub(r"[#*_`>~|]+", " ", cleaned)
    cleaned = " ".join(cleaned.split())
    if any("\u4e00" <= char <= "\u9fff" for char in cleaned):
        limit = min(max_chars, 16)
        match = re.match(r"^(.{2,16}?[。！？…!?])", cleaned)
        if match and len(match.group(1)) <= limit:
            return match.group(1)
        return cleaned[: min(limit, 14)].rstrip(" ，,、；;：:")
    words = [word for word in cleaned.split(" ") if word and re.search(r"\w", word)]
    if not words:
        return ""
    excerpt = ""
    for index, word in enumerate(words[:max_words]):
        candidate = f"{excerpt} {word}".strip()
        if len(candidate) > max_chars:
            if not excerpt:
                excerpt = word[:max_chars]
            break
        excerpt = candidate
        if index + 1 >= min_words and word.endswith(_SENTENCE_END):
            break
    return excerpt.rstrip(' ,;:–—-/&"')


def render_persona_video(
    settings: Settings,
    voice: Any,
    persona: Persona,
    text: str,
    language: str,
    voice_id: str = "default",
    instruct: str = "",
    watermark_token: str = "",
    aspect: str = "original",
    captions: str = "none",
    spoken_notice: str = "",
    spoken_notice_language: str = "zh",
) -> bytes:
    """Synthesize speech and lip-synced video for a persona (shared by replies and Presenter)."""
    from avatar.services.voice import VoiceUnavailable

    if not persona.photo_path:
        raise PresenterError("Add a photo to this persona to enable lip-synced video replies")
    media_root = settings.media_root.resolve()
    photo_path = (settings.media_root / persona.photo_path).resolve()
    if not photo_path.is_relative_to(media_root) or not photo_path.is_file():
        raise PresenterError("Persona photo not found")
    cleaned = text.strip()
    if not cleaned:
        raise PresenterError("Text cannot be empty")
    moderation = moderate_text(cleaned, settings)
    if not moderation.allowed:
        record_moderation_blocked(
            settings,
            moderation,
            source="video_render",
            text=cleaned,
            persona_id=persona.id,
        )
        raise PresenterError(moderation.detail)
    speech_language = resolve_speech_language(cleaned, language)
    photo_bytes = photo_path.read_bytes()
    photo_type = PHOTO_CONTENT_TYPES.get(photo_path.suffix.lower(), "image/png")
    reference_audio: tuple[str, bytes, str] | None = None
    reference_text = ""
    effective_voice = voice_id
    if persona.voice_sample_path:
        try:
            custom = read_persona_voice(settings.media_root, persona.id, persona.voice_sample_path)
        except OSError:
            custom = None
        if custom is not None:
            sample_bytes, filename, content_type, reference_text = custom
            reference_audio = (filename, sample_bytes, content_type)
    if reference_audio is None:
        if effective_voice == "custom":
            effective_voice = "default"
        if effective_voice in {"", "default"} and persona.voice_id.strip() not in {"", "custom"}:
            effective_voice = persona.voice_id.strip()
    try:
        audio = voice.synthesize(
            cleaned,
            language=speech_language,
            voice_id=effective_voice or "default",
            reference_audio=reference_audio,
            reference_text=reference_text,
            instruct=instruct,
        )
        notice_clean = " ".join(spoken_notice.split())
        if notice_clean:
            notice_audio = voice.synthesize(
                notice_clean,
                language=spoken_notice_language,
                voice_id=effective_voice or "default",
                reference_audio=reference_audio,
                reference_text=reference_text,
                instruct="",
            )
            merged = concat_wav(notice_audio, audio)
            if merged is not None:
                audio = merged
        if watermark_token:
            stamped = embed_wav_watermark(audio, watermark_token)
            if stamped is not None:
                audio = stamped
        lipsync_kwargs: dict[str, Any] = {}
        if aspect != "original":
            lipsync_kwargs["aspect"] = aspect
        if captions == "burned":
            caption_chunks = _caption_chunks(cleaned, max_chars=44)[:80]
            if caption_chunks:
                lipsync_kwargs["captions"] = caption_chunks
        return bytes(
            voice.lipsync(
                photo_bytes,
                f"avatar{photo_path.suffix.lower()}",
                photo_type,
                audio,
                "speech.wav",
                "audio/wav",
                **lipsync_kwargs,
            )
        )
    except VoiceUnavailable as exc:
        raise PresenterError(str(exc)) from exc


# --- Subtitles ----------------------------------------------------------------


def _srt_ts(seconds: float) -> str:
    millis = max(0, int(round(seconds * 1000)))
    hours, millis = divmod(millis, 3_600_000)
    minutes, millis = divmod(millis, 60_000)
    secs, millis = divmod(millis, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def _vtt_ts(seconds: float) -> str:
    return _srt_ts(seconds).replace(",", ".")


def _caption_chunks(script: str, max_chars: int = 84) -> list[str]:
    text = " ".join(script.split())
    if not text:
        return []
    sentences = [
        part.strip() for part in re.split(r"(?<=[.!?。！？…;；:])\s+", text) if part.strip()
    ]
    chunks: list[str] = []
    for sentence in sentences:
        if len(sentence) <= max_chars:
            chunks.append(sentence)
            continue
        words = sentence.split()
        current = ""
        for word in words:
            candidate = f"{current} {word}".strip()
            if current and len(candidate) > max_chars:
                chunks.append(current)
                current = word
            else:
                current = candidate
        if current:
            chunks.append(current)
    return chunks


def split_segments(script: str, limit: int = 12) -> list[dict[str, Any]]:
    """Split a script into proofreading/dubbing segments with rough speaking-time estimates."""
    text = " ".join(script.split())
    if not text:
        return []
    max_chars = 160
    chunks = _caption_chunks(text, max_chars=max_chars)
    while len(chunks) > limit and max_chars < 1200:
        max_chars = min(1200, max_chars * 2)
        chunks = _caption_chunks(text, max_chars=max_chars)
    if len(chunks) > limit:
        chunks = [*chunks[: limit - 1], " ".join(chunks[limit - 1 :])]
    segments: list[dict[str, Any]] = []
    for index, chunk in enumerate(chunks, start=1):
        words = max(1, len(chunk.split()))
        seconds = max(1.0, round(words / 150 * 60 + 0.35, 2))
        segments.append(
            {
                "index": index,
                "text": chunk,
                "characters": len(chunk),
                "est_seconds": seconds,
            }
        )
    return segments


def generate_subtitles(
    script: str,
    fmt: str = "srt",
    words_per_minute: int = 150,
) -> str:
    """Create SRT or WebVTT cues timed by estimated speaking pace (review before publishing)."""
    chunks = _caption_chunks(script)
    if fmt not in {"srt", "vtt"}:
        raise PresenterError("Unsupported subtitle format")
    lines: list[str] = []
    if fmt == "vtt":
        lines.append("WEBVTT")
        lines.append("")
    cursor = 0.0
    stamp: Callable[[float], str] = _srt_ts if fmt == "srt" else _vtt_ts
    for index, chunk in enumerate(chunks, start=1):
        words = max(1, len(chunk.split()))
        duration = max(1.4, round(words / max(60, words_per_minute) * 60 + 0.35, 2))
        start, end = cursor, cursor + duration
        cursor = end + 0.12
        if fmt == "srt":
            lines.append(str(index))
        lines.append(f"{stamp(start)} --> {stamp(end)}")
        lines.append(chunk)
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


# --- Render queue -------------------------------------------------------------


class RenderQueue:
    """Sequential background renderer for Presenter batch jobs.

    A single daemon thread drains queued jobs one at a time so the GPU worker is never
    oversubscribed; job status lives in SQLite and survives an API restart (queued jobs are
    picked up again when the queue starts).
    """

    def __init__(
        self,
        session_factory: sessionmaker[Session],
        settings: Settings,
        voice: Any,
    ) -> None:
        self._session_factory = session_factory
        self._settings = settings
        self._voice = voice
        self._wake = threading.Event()
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._stop = False
        self.webhook_transport: Any = None

    def start(self) -> None:
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                return
            self._stop = False
            self._thread = threading.Thread(
                target=self._run, name="avatar-presenter-queue", daemon=True
            )
            self._thread.start()

    def notify(self) -> None:
        self.start()
        self._wake.set()

    def stop(self) -> None:
        self._stop = True
        self._wake.set()

    def _next_job_id(self) -> str | None:
        session = self._session_factory()
        try:
            stmt = (
                select(RenderJob)
                .where(RenderJob.status == "queued")
                .order_by(RenderJob.created_at, RenderJob.id)
            )
            job = session.scalars(stmt).first()
            if job is None:
                return None
            job.status = "rendering"
            job.updated_at = datetime.now(UTC)
            session.commit()
            return job.id
        finally:
            session.close()

    def process_job(self, job_id: str) -> None:
        session = self._session_factory()
        event_payload: dict[str, Any] | None = None
        try:
            job = session.get(RenderJob, job_id)
            if job is None:
                return
            persona = session.get(Persona, job.persona_id)
            try:
                if persona is None:
                    raise PresenterError("Persona not found")
                watermark_token = unique_token(session)
                record_watermark(
                    session,
                    watermark_token,
                    content_type="presenter_render",
                    content_id=job.id,
                    persona_id=job.persona_id,
                )
                # Release the SQLite write lock before the slow render so live calls, chats and
                # uploads never hit "database is locked" while a clip is rendering.
                session.commit()
                compliance_profile = load_compliance(self._settings)["profile"]
                video = render_persona_video(
                    self._settings,
                    self._voice,
                    persona,
                    job.script,
                    job.language,
                    job.voice_id,
                    watermark_token=watermark_token,
                    aspect=job.aspect,
                    captions=job.captions,
                    spoken_notice=spoken_notice_text(compliance_profile),
                )
                video, _brand_applied = apply_brand_overlay(self._settings, video)
                if compliance_profile == "cn_gb45438":
                    video, _banner_applied = apply_opening_banner(self._settings, video)
                video_sha256 = hashlib.sha256(video).hexdigest()
                job.status = "ready"
                job.error = None
                session.flush()
                manifest = build_persona_manifest(
                    session,
                    self._settings,
                    persona,
                    job,
                    content_type="presenter_render",
                    content_id=job.id,
                    watermark_token=watermark_token,
                    video_sha256=video_sha256,
                    aspect=job.aspect,
                    captions=job.captions,
                )
                packaged = embed_manifest_in_mp4(
                    video, manifest, producer=self._settings.aigc_producer
                )
                directory = self._settings.home / "renders"
                directory.mkdir(parents=True, exist_ok=True)
                final_path = directory / f"{job.id}.mp4"
                temp_path = directory / f".{job.id}.{uuid.uuid4().hex}.tmp"
                try:
                    temp_path.write_bytes(packaged)
                    os.replace(temp_path, final_path)
                finally:
                    temp_path.unlink(missing_ok=True)
            except Exception as exc:  # noqa: BLE001 - recorded for the UI
                session.rollback()
                job = session.get(RenderJob, job_id)
                if job is None:
                    return
                job.status = "failed"
                job.error = str(exc)[:480] or exc.__class__.__name__
            job.updated_at = datetime.now(UTC)
            session.commit()
            event_payload = {
                "job_id": job.id,
                "persona_id": job.persona_id,
                "title": job.title,
                "status": job.status,
                "error": (job.error or "")[:300],
            }
        finally:
            session.close()
        if event_payload is not None:
            enqueue_webhook_event(
                self._session_factory,
                self._settings,
                "render.completed",
                event_payload,
                transport=self.webhook_transport,
            )

    def _run(self) -> None:
        while not self._stop:
            self._wake.clear()
            job_id = self._next_job_id()
            if job_id is not None:
                self.process_job(job_id)
                continue
            self._wake.wait(timeout=2.0)


def render_job_path(settings: Settings, job_id: str) -> Path:
    return settings.home / "renders" / f"{job_id}.mp4"
