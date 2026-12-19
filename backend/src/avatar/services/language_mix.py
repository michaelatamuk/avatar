"""Pure helpers: language-mix analysis, Presenter chapters, A/V sync SLO and endpointing."""

from __future__ import annotations

import re
from typing import Any

from avatar.services.presenter import split_segments

SLO_MS = 80.0
HARD_POSITIVE_MS = 45.0
HARD_NEGATIVE_MS = -125.0


def analyze_language_mix(text_value: str) -> dict[str, Any]:
    cleaned = " ".join(text_value.split())
    zh_chars = len(re.findall(r"[\u4e00-\u9fff]", cleaned))
    latin_words = len(re.findall(r"[A-Za-z]+", cleaned))
    cyrillic_words = len(re.findall(r"[\u0400-\u04ff]+", cleaned))
    total = zh_chars + latin_words + cyrillic_words
    if total == 0:
        raise ValueError("Text has no words to analyse")
    zh_ratio = round(zh_chars / total, 3)
    latin_ratio = round(latin_words / total, 3)
    cyr_ratio = round(cyrillic_words / total, 3)
    if zh_chars and latin_words:
        dominant = "mixed-zh-en"
    elif zh_chars:
        dominant = "zh"
    elif latin_words >= cyrillic_words:
        dominant = "en"
    else:
        dominant = "ru"
    switch_score = round(2 * min(zh_ratio, latin_ratio), 3)
    return {
        "text": cleaned,
        "zh_chars": zh_chars,
        "latin_words": latin_words,
        "cyrillic_words": cyrillic_words,
        "zh_ratio": zh_ratio,
        "latin_ratio": latin_ratio,
        "cyrillic_ratio": cyr_ratio,
        "dominant": dominant,
        "mixed": bool(zh_chars and (latin_words or cyrillic_words)),
        "zh_en_code_switch_score": switch_score,
    }


def build_chapters(script: str, max_chapters: int = 6) -> dict[str, Any]:
    text = " ".join(script.split())
    if not text:
        raise ValueError("Script cannot be empty")
    limit = max(1, min(12, int(max_chapters)))
    segments = split_segments(text, limit=limit)
    chapters: list[dict[str, Any]] = []
    cursor = 0.0
    for segment in segments:
        chunk = str(segment["text"])
        words = max(1, len(chunk.split()))
        duration = max(1.0, round(words / 150 * 60 + 0.35, 2))
        title = " ".join(chunk.split()[:6])[:60]
        chapters.append(
            {
                "index": int(segment["index"]),
                "title": title,
                "text": chunk,
                "start_seconds": round(cursor, 2),
                "end_seconds": round(cursor + duration, 2),
            }
        )
        cursor += duration
    return {"chapters": chapters, "total_seconds": round(cursor, 2)}


def validate_av_offset(offset_ms: float) -> dict[str, Any]:
    value = float(offset_ms)
    if value > HARD_POSITIVE_MS or value < HARD_NEGATIVE_MS:
        return {
            "offset_ms": value,
            "status": "reject",
            "within_slo": False,
            "reason": "Offset is outside the acceptable +45/-125 ms hard bounds",
        }
    within = abs(value) <= SLO_MS
    return {
        "offset_ms": value,
        "status": "ok" if within else "warn",
        "within_slo": within,
        "reason": (
            "Within +/-80 ms A/V sync SLO"
            if within
            else "Outside +/-80 ms SLO but within hard bounds"
        ),
    }


class EndpointDetector:
    """Pure energy-based endpointing state machine matching live-call VAD settings."""

    def __init__(
        self,
        threshold: int = 450,
        silence_ms: float = 700.0,
        min_speech_ms: float = 250.0,
        max_utterance_ms: float = 15000.0,
        frame_ms: float = 20.0,
    ) -> None:
        self.threshold = threshold
        self.silence_ms = silence_ms
        self.min_speech_ms = min_speech_ms
        self.max_utterance_ms = max_utterance_ms
        self.frame_ms = frame_ms
        self.speech_started = False
        self.speech_ms = 0.0
        self.silence_ms_current = 0.0

    def reset(self) -> None:
        self.speech_started = False
        self.speech_ms = 0.0
        self.silence_ms_current = 0.0

    def push(self, rms: float) -> str:
        if rms >= self.threshold:
            if not self.speech_started:
                self.speech_started = True
                self.speech_ms = 0.0
                self.silence_ms_current = 0.0
            self.speech_ms += self.frame_ms
            self.silence_ms_current = 0.0
            if self.speech_ms >= self.max_utterance_ms:
                self.reset()
                return "end"
            return "speech"
        if self.speech_started:
            self.silence_ms_current += self.frame_ms
            if self.silence_ms_current >= self.silence_ms:
                voiced = self.speech_ms
                self.reset()
                return "end" if voiced >= self.min_speech_ms else "idle"
            return "speech"
        return "idle"
