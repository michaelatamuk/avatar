"""Emotion/gesture side-channel: hidden LLM delivery directives mapped to voice and avatar state.

The model may append at most one ``[[avatar_state:{...}]]`` directive to a reply. The parser
strips every such directive before the reply is stored, displayed or spoken, validates the
fields against small allowlists and falls back to a neutral delivery (plan D7).
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass

EMOTIONS: tuple[str, ...] = (
    "neutral",
    "warm",
    "happy",
    "playful",
    "calm",
    "concerned",
    "serious",
    "excited",
    "sad",
)
GESTURES: tuple[str, ...] = ("none", "smile", "nod", "wave", "lean_in", "think", "tilt")
DEFAULT_INTENSITY = 0.5
MAX_PAUSE_MS = 3000
MAX_INSTRUCT_CHARS = 200

DIRECTIVE_PATTERN = re.compile(
    r"\[\[\s*avatar_state\s*:\s*(\{.*?\})\s*\]\]", re.DOTALL | re.IGNORECASE
)
STRAY_DIRECTIVE_PATTERN = re.compile(
    r"\[\[\s*avatar_state\s*:.*?\]\]\]?", re.DOTALL | re.IGNORECASE
)

_STYLE_PHRASES: dict[str, str] = {
    "neutral": "",
    "warm": "Speak warmly and kindly",
    "happy": "Speak happily with a bright smile",
    "playful": "Speak playfully with light, teasing energy",
    "calm": "Speak calmly and gently, slower and softer",
    "concerned": "Speak with gentle, caring concern",
    "serious": "Speak clearly and seriously, steady and measured",
    "excited": "Speak with lively, energetic excitement",
    "sad": "Speak softly with a somber, tender tone",
}

SIDE_CHANNEL_INSTRUCTION = (
    "Delivery side-channel (optional): you may append at most one hidden directive at the very end "
    'of your reply, for example [[avatar_state:{"emotion":"warm","intensity":0.6,'
    '"gesture":"smile","pause":300}]]. emotion is one of '
    + "|".join(EMOTIONS)
    + "; gesture is one of "
    + "|".join(GESTURES)
    + "; intensity is 0.0–1.0; pause is milliseconds (0–3000). The directive is stripped before "
    "display and speech and only adjusts voice style and small avatar gestures. Never mention the "
    "directive or its fields in the visible reply; omit it or use neutral/none when unsure."
)


@dataclass(frozen=True)
class Delivery:
    text: str
    emotion: str = "neutral"
    intensity: float = DEFAULT_INTENSITY
    gesture: str = "none"
    pause_ms: int = 0


def sanitize_emotion(value: object) -> str:
    if isinstance(value, str):
        cleaned = value.strip().lower()
        if cleaned in EMOTIONS:
            return cleaned
    return "neutral"


def sanitize_gesture(value: object) -> str:
    if isinstance(value, str):
        cleaned = value.strip().lower()
        if cleaned in GESTURES:
            return cleaned
    return "none"


def sanitize_intensity(value: object) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return DEFAULT_INTENSITY
    try:
        number = float(value)
    except (TypeError, ValueError):
        return DEFAULT_INTENSITY
    if number != number:  # NaN
        return DEFAULT_INTENSITY
    return round(min(1.0, max(0.0, number)), 2)


def sanitize_pause(value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return 0
    try:
        number = float(value)
    except (TypeError, ValueError):
        return 0
    if number != number:
        return 0
    return int(min(float(MAX_PAUSE_MS), max(0.0, number)))


def style_instruction(emotion: str, intensity: float = DEFAULT_INTENSITY) -> str:
    """Map an emotion + intensity to a short TTS style instruction (empty for neutral)."""
    clean_emotion = sanitize_emotion(emotion)
    base = _STYLE_PHRASES[clean_emotion]
    if not base:
        return ""
    level = sanitize_intensity(intensity)
    if level >= 0.75:
        qualifier = "with pronounced expression"
    elif level <= 0.3:
        qualifier = "with subtle expression"
    else:
        qualifier = "with warm expression"
    if clean_emotion == "sad":
        qualifier = qualifier.replace("warm ", "gentle ")
    text = f"{base}, {qualifier}."
    return text[:MAX_INSTRUCT_CHARS]


def _clean_reply(text: str) -> str:
    cleaned = STRAY_DIRECTIVE_PATTERN.sub("", text)
    cleaned = re.sub(r"[ \t]+\n", "\n", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def parse_sidechannel(reply: str) -> Delivery:
    """Strip all side-channel directives from a reply and return validated delivery metadata."""
    emotion = "neutral"
    emotion_set = False
    gesture = "none"
    gesture_set = False
    intensity = DEFAULT_INTENSITY
    pause_ms = 0
    inner_text = ""
    for match in DIRECTIVE_PATTERN.finditer(reply):
        try:
            data = json.loads(match.group(1))
        except ValueError:
            continue
        if not isinstance(data, dict):
            continue
        if "emotion" in data:
            emotion = sanitize_emotion(data.get("emotion"))
            emotion_set = True
        if "gesture" in data:
            gesture = sanitize_gesture(data.get("gesture"))
            gesture_set = True
        if "intensity" in data:
            intensity = sanitize_intensity(data.get("intensity"))
        if "pause" in data:
            pause_ms = sanitize_pause(data.get("pause"))
        elif "pause_ms" in data:
            pause_ms = sanitize_pause(data.get("pause_ms"))
        candidate = data.get("text")
        if isinstance(candidate, str) and candidate.strip():
            inner_text = candidate.strip()
    text = _clean_reply(reply)
    if not text:
        text = inner_text
    if not emotion_set:
        emotion = "neutral"
    if not gesture_set:
        gesture = "none"
    return Delivery(
        text=text,
        emotion=emotion,
        intensity=intensity,
        gesture=gesture,
        pause_ms=pause_ms,
    )
