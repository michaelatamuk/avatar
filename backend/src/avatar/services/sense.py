"""Sense: deterministic transcript-only coaching heuristics (basic, no audio/face model).

Counts words, estimates speaking pace when a duration is given, measures filler-word ratio,
uses simple positive/negative/neutral word lists for tone and computes a 0-100 engagement
score. Everything is rule-based and deterministic; real emotion/prosody/face signals need a
local worker and are never faked here.
"""

from __future__ import annotations

import io
import re
from pathlib import Path
from typing import Any

from PIL import Image

from avatar.config import Settings
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

LABEL = "Basic transcript heuristics"
NOTE = "No audio/face model; needs local emotion/prosody worker for real signals"
METHOD = "basic transcript heuristics"
AUDIO_LABEL = "Audio emotion/prosody gate"
AUDIO_NOTE = "Audio emotion/prosody analysis needs local audio emotion/prosody worker; no fake scores are produced."
AUDIO_MESSAGE = "Audio emotion/prosody analysis needs local audio emotion/prosody worker; no fake scores were produced."
FACE_LABEL = "Face/posture signals gate"
FACE_NOTE = "Face/posture/eye-contact analysis needs local face-signals worker; no fake face signals are produced."
FACE_MESSAGE = "Face/posture/eye-contact analysis needs local face-signals worker; no fake face signals are produced."
AUDIO_SUFFIXES = {".wav", ".mp3", ".m4a", ".ogg", ".flac", ".webm", ".mp4", ".aac"}
VIDEO_SUFFIXES = {".mp4", ".webm", ".mov"}
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif"}
MAX_TEXT = 50000
TOKEN_RE = re.compile(r"[^\W\d_]+(?:'[^\W\d_]+)?", re.UNICODE)
SENTENCE_RE = re.compile(r"[.!?]+")
FILLER_WORDS = (
    "um",
    "uh",
    "umm",
    "uhh",
    "er",
    "erm",
    "hmm",
    "like",
    "actually",
    "basically",
    "literally",
    "well",
    "okay",
    "right",
    "so",
)
FILLER_PHRASES = ("you know", "i mean", "kind of", "sort of")
POSITIVE_WORDS = (
    "good",
    "great",
    "excellent",
    "happy",
    "love",
    "wonderful",
    "amazing",
    "kind",
    "clear",
    "strong",
    "confident",
    "helpful",
    "best",
    "win",
    "calm",
    "warm",
    "bright",
    "hope",
    "joy",
    "success",
    "easy",
    "enjoy",
    "glad",
    "pleasant",
    "positive",
)
NEGATIVE_WORDS = (
    "bad",
    "terrible",
    "awful",
    "sad",
    "angry",
    "hate",
    "worst",
    "confusing",
    "difficult",
    "hard",
    "weak",
    "nervous",
    "worried",
    "afraid",
    "fear",
    "problem",
    "fail",
    "failed",
    "boring",
    "ugly",
    "pain",
    "tired",
    "stress",
    "stressed",
    "anxious",
    "negative",
    "sorry",
)


class SenseUnavailable(RuntimeError):
    """Raised when a gated Sense audio/face analysis cannot run on this machine."""


_POSITIVE_SET = frozenset(POSITIVE_WORDS)
_NEGATIVE_SET = frozenset(NEGATIVE_WORDS)
_FILLER_SET = frozenset(FILLER_WORDS)
_FILLER_PHRASE_RES = [
    (phrase, re.compile(r"(?<![^\W_])" + r"\s+".join(re.escape(part) for part in phrase.split()) + r"(?![^\W_])", re.UNICODE)) for phrase in FILLER_PHRASES
]


def audio_worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "sense_audio")
    status["worker_sense_audio_available"] = bool(status.pop("worker_available"))
    return status


def face_worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "sense_face")
    status["worker_sense_face_available"] = bool(status.pop("worker_available"))
    return status


def info(settings: Settings) -> dict[str, Any]:
    audio_worker = audio_worker_status(settings)
    face_worker = face_worker_status(settings)
    audio_available = bool(audio_worker["worker_sense_audio_available"])
    face_available = bool(face_worker["worker_sense_face_available"])
    return {
        "label": LABEL,
        "note": NOTE,
        "local_only": True,
        "worker_required": False,
        "transcript": {
            "available": True,
            "label": LABEL,
            "note": NOTE,
        },
        "capabilities": {
            "transcript": {
                "available": True,
                "worker_required": False,
                "label": LABEL,
                "note": NOTE,
            },
            "audio_emotion": {
                "available": audio_available,
                "worker_required": True,
                "needs_local_audio_worker": not audio_available,
                "label": "Local audio emotion/prosody" if audio_available else AUDIO_LABEL,
                "worker": audio_worker,
                "note": ("Local wav2vec2 emotion classifier plus numpy energy/pitch prosody on the local worker." if audio_available else AUDIO_NOTE),
            },
            "face_signals": {
                "available": face_available,
                "worker_required": True,
                "needs_local_face_worker": not face_available,
                "label": "Local MediaPipe face signals" if face_available else FACE_LABEL,
                "worker": face_worker,
                "note": ("Local MediaPipe FaceLandmarker landmarks/blendshapes with simple geometric heuristics." if face_available else FACE_NOTE),
            },
        },
        "endpoints": [
            "POST /api/sense/analyze",
            "POST /api/sense/analyze-audio",
            "POST /api/sense/analyze-face",
        ],
    }


def analyze_audio(
    settings: Settings,
    *,
    audio_bytes: bytes,
    filename: str = "audio.wav",
    media_type: str = "",
) -> dict[str, Any]:
    if not audio_bytes:
        raise ValueError("Upload an audio clip to analyze")
    if len(audio_bytes) > settings.max_audio_upload_bytes:
        raise ValueError("Audio is too large")
    suffix = Path(filename or "").suffix.lower()
    looks_audio = (media_type or "").lower().startswith(("audio/", "video/")) or suffix in AUDIO_SUFFIXES
    if not looks_audio:
        raise ValueError("Audio must be WAV, MP3, M4A, OGG, FLAC or WebM")
    worker = audio_worker_status(settings)
    if not worker["worker_sense_audio_available"]:
        raise SenseUnavailable(AUDIO_MESSAGE)
    base_url = worker_base_url(settings)
    if not base_url:
        raise SenseUnavailable(AUDIO_MESSAGE)
    import httpx

    try:
        with httpx.Client(timeout=max(60.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/sense/audio",
                files={"audio": (filename or "audio.wav", audio_bytes, media_type or "application/octet-stream")},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        raise SenseUnavailable(f"Local audio emotion/prosody worker is unreachable ({exc.__class__.__name__}); no fake scores were produced.") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise SenseUnavailable(detail or f"Local audio emotion/prosody worker returned HTTP {response.status_code}; no fake scores were produced.")
    try:
        result = response.json()
    except ValueError as exc:
        raise SenseUnavailable("Local audio emotion/prosody worker returned an invalid response; no fake scores were produced.") from exc
    if not isinstance(result, dict):
        raise SenseUnavailable("Local audio emotion/prosody worker returned an invalid response; no fake scores were produced.")
    result["worker_required"] = True
    return result


def analyze_face(
    settings: Settings,
    *,
    media_bytes: bytes,
    filename: str = "face.png",
    media_type: str = "",
) -> dict[str, Any]:
    if not media_bytes:
        raise ValueError("Upload an image or video to analyze")
    if len(media_bytes) > max(settings.max_upload_bytes, settings.max_audio_upload_bytes):
        raise ValueError("Media is too large")
    lower_type = (media_type or "").lower()
    suffix = Path(filename or "").suffix.lower()
    is_video = lower_type.startswith("video/") or (not lower_type.startswith("image/") and suffix in VIDEO_SUFFIXES)
    if is_video:
        if suffix not in VIDEO_SUFFIXES:
            raise ValueError("Video must be MP4, WebM or MOV (or upload a PNG/JPEG/WebP image)")
    else:
        try:
            with Image.open(io.BytesIO(media_bytes)) as image:
                image.verify()
        except Exception as exc:
            raise ValueError("Media is not a readable image or video") from exc
        if suffix and suffix not in IMAGE_SUFFIXES and not lower_type.startswith("image/"):
            raise ValueError("Media is not a readable image or video")
    worker = face_worker_status(settings)
    if not worker["worker_sense_face_available"]:
        raise SenseUnavailable(FACE_MESSAGE)
    base_url = worker_base_url(settings)
    if not base_url:
        raise SenseUnavailable(FACE_MESSAGE)
    import httpx

    try:
        with httpx.Client(timeout=max(60.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/sense/face",
                files={"media": (filename or "face.png", media_bytes, media_type or "application/octet-stream")},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        raise SenseUnavailable(f"Local face-signals worker is unreachable ({exc.__class__.__name__}); no fake face signals were produced.") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise SenseUnavailable(detail or f"Local face-signals worker returned HTTP {response.status_code}; no fake face signals were produced.")
    try:
        result = response.json()
    except ValueError as exc:
        raise SenseUnavailable("Local face-signals worker returned an invalid response; no fake face signals were produced.") from exc
    if not isinstance(result, dict):
        raise SenseUnavailable("Local face-signals worker returned an invalid response; no fake face signals were produced.")
    result["worker_required"] = True
    result["media_type"] = "video" if is_video else "image"
    return result


def analyze(
    *,
    text: str = "",
    transcript: str = "",
    duration_s: float | None = None,
) -> dict[str, Any]:
    content = str(text or "").strip() or str(transcript or "").strip()
    if not content:
        raise ValueError("Text cannot be empty")
    if len(content) > MAX_TEXT:
        raise ValueError(f"Text is too long (max {MAX_TEXT} characters)")
    if duration_s is not None:
        try:
            duration = float(duration_s)
        except (TypeError, ValueError) as exc:
            raise ValueError("duration_s must be a number greater than 0") from exc
        if duration <= 0:
            raise ValueError("duration_s must be greater than 0")
    else:
        duration = None

    lowered = content.casefold()
    tokens = [match.group(0).casefold() for match in TOKEN_RE.finditer(lowered)]
    word_count = len(tokens)
    unique_word_count = len(set(tokens))
    sentence_count = len([part for part in SENTENCE_RE.split(content) if part.strip()]) or 1

    filler_counts: dict[str, int] = {}
    for token in tokens:
        if token in _FILLER_SET:
            filler_counts[token] = filler_counts.get(token, 0) + 1
    for phrase, pattern in _FILLER_PHRASE_RES:
        hits = len(pattern.findall(lowered))
        if hits:
            filler_counts[phrase] = hits
    filler_count = sum(filler_counts.values())
    filler_ratio = round(filler_count / max(1, word_count), 4)

    positive_hits = [token for token in tokens if token in _POSITIVE_SET]
    negative_hits = [token for token in tokens if token in _NEGATIVE_SET]
    positive_count = len(positive_hits)
    negative_count = len(negative_hits)
    if positive_count > negative_count:
        tone_label = "positive"
    elif negative_count > positive_count:
        tone_label = "negative"
    else:
        tone_label = "neutral"

    words_per_minute: float | None = None
    pace_label: str | None = None
    if duration is not None:
        words_per_minute = round(word_count / duration * 60.0, 1)
        if words_per_minute < 110:
            pace_label = "slow"
        elif words_per_minute > 170:
            pace_label = "fast"
        else:
            pace_label = "steady"

    unique_ratio = unique_word_count / max(1, word_count)
    score = 62.0
    if word_count < 8:
        score -= 22.0
    elif word_count < 25:
        score -= 8.0
    elif word_count >= 80:
        score += 8.0
    elif word_count >= 45:
        score += 4.0
    score -= min(25.0, filler_ratio * 180.0)
    if words_per_minute is not None:
        if 110.0 <= words_per_minute <= 170.0:
            score += 10.0
        elif words_per_minute < 80.0 or words_per_minute > 210.0:
            score -= 8.0
        else:
            score += 2.0
    if unique_ratio >= 0.65:
        score += 4.0
    if positive_count > negative_count:
        score += 4.0
    elif negative_count > positive_count:
        score -= 4.0
    engagement_score = int(round(max(0.0, min(100.0, score))))
    if engagement_score >= 75:
        engagement_band = "strong"
    elif engagement_score >= 50:
        engagement_band = "steady"
    else:
        engagement_band = "low"

    return {
        "label": LABEL,
        "method": METHOD,
        "note": NOTE,
        "local_only": True,
        "worker_required": False,
        "audio_model_used": False,
        "text": content,
        "word_count": word_count,
        "unique_word_count": unique_word_count,
        "sentence_count": sentence_count,
        "filler_count": filler_count,
        "filler_ratio": filler_ratio,
        "fillers": [{"word": word, "count": count} for word, count in sorted(filler_counts.items(), key=lambda item: (-item[1], item[0]))],
        "duration_s": duration,
        "words_per_minute": words_per_minute,
        "pace_wpm": words_per_minute,
        "pace_label": pace_label,
        "tone": tone_label,
        "tone_label": tone_label,
        "positive_words": sorted(set(positive_hits)),
        "negative_words": sorted(set(negative_hits)),
        "tone_detail": {
            "label": tone_label,
            "positive": positive_count,
            "negative": negative_count,
            "positive_words": sorted(set(positive_hits)),
            "negative_words": sorted(set(negative_hits)),
        },
        "engagement_score": engagement_score,
        "engagement_band": engagement_band,
    }
