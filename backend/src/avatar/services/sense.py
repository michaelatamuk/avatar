"""Sense: deterministic transcript-only coaching heuristics (basic, no audio/face model).

Counts words, estimates speaking pace when a duration is given, measures filler-word ratio,
uses simple positive/negative/neutral word lists for tone and computes a 0-100 engagement
score. Everything is rule-based and deterministic; real emotion/prosody/face signals need a
local worker and are never faked here.
"""

from __future__ import annotations

import re
from typing import Any

LABEL = "Basic transcript heuristics"
NOTE = "No audio/face model; needs local emotion/prosody worker for real signals"
METHOD = "basic transcript heuristics"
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
_POSITIVE_SET = frozenset(POSITIVE_WORDS)
_NEGATIVE_SET = frozenset(NEGATIVE_WORDS)
_FILLER_SET = frozenset(FILLER_WORDS)
_FILLER_PHRASE_RES = [
    (phrase, re.compile(r"(?<![^\W_])" + r"\s+".join(re.escape(part) for part in phrase.split()) + r"(?![^\W_])", re.UNICODE)) for phrase in FILLER_PHRASES
]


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
