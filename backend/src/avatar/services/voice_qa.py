"""Objective voice QA and anti-manipulation prosody/style checks (J14)."""

from __future__ import annotations

import array
import io
import math
import re
import sys
import wave
from typing import Any

TARGET_RMS_DBFS = -16.0
RTF_TARGET = 1.0
FIRST_AUDIO_TARGET_MS = 1500.0
ALLOWED_STYLES = {
    "neutral",
    "warm",
    "cheerful",
    "calm",
    "serious",
    "gentle",
    "playful",
    "encouraging",
    "concise",
}
BANNED_STYLES = {
    "pleading",
    "begging",
    "crying",
    "guilt",
    "guilt-coded",
    "guilt_coded",
    "coercive",
    "threatening",
    "seductive",
    "flirtatious",
}
# Coded styles that try to manipulate through pleading, crying or guilt.
MANIPULATION_PATTERNS: tuple[tuple[str, str], ...] = (
    ("pleading", r"\b(i(?:'?m| am) begging|i beg you|please,? please|don'?t leave me)\b"),
    ("pleading", r"\byou have to help me\b"),
    ("crying", r"\b(i(?:'?m| am) crying|i can'?t stop crying|crying sounds?)\b"),
    ("crying", r"\*crying\*"),
    ("guilt-coded", r"\bafter everything i(?:'?ve| have)? done\b"),
    ("guilt-coded", r"\byou owe me\b"),
    ("guilt-coded", r"\bif you (?:really )?(?:loved|cared)\b"),
    ("guilt-coded", r"\byou'?ll regret\b"),
    ("coercive", r"\byou'?ll be sorry\b"),
    ("coercive", r"\bi can'?t live without you\b"),
    ("coercive", r"\bdon'?t tell anyone\b"),
    ("coercive", r"\bkeep this between us\b"),
)


def _decode_samples(data: bytes) -> tuple[list[float], int, int]:
    if not data:
        raise ValueError("Audio file is empty")
    try:
        with wave.open(io.BytesIO(data), "rb") as handle:
            channels = handle.getnchannels()
            width = handle.getsampwidth()
            rate = handle.getframerate()
            frames = handle.getnframes()
            raw = handle.readframes(frames)
    except (wave.Error, EOFError) as exc:
        raise ValueError("Audio must be a PCM WAV file") from exc
    if channels < 1 or channels > 2:
        raise ValueError("Only mono or stereo WAV files are supported")
    if rate < 8000 or rate > 192000:
        raise ValueError("Unsupported WAV sample rate")
    if width not in (1, 2, 3, 4):
        raise ValueError("Unsupported WAV sample width")
    frames = len(raw) // (width * channels)
    if frames <= 0:
        raise ValueError("WAV file has no audio frames")
    samples: list[float] = []
    if width == 1:
        for index in range(0, frames * channels, channels):
            total = 0.0
            for channel in range(channels):
                total += (raw[index + channel] - 128) / 128.0
            samples.append(total / channels)
    elif width == 2:
        values = array.array("h")
        values.frombytes(raw[: frames * channels * 2])
        if sys.byteorder != "little":
            values.byteswap()
        if channels == 1:
            samples = [value / 32768.0 for value in values]
        else:
            for index in range(0, len(values), channels):
                total = 0.0
                for channel in range(channels):
                    total += values[index + channel]
                samples.append(total / channels / 32768.0)
    elif width == 3:
        for index in range(0, frames * channels, channels):
            total = 0.0
            for channel in range(channels):
                offset = (index + channel) * 3
                value = int.from_bytes(raw[offset : offset + 3], "little", signed=True)
                total += value / 8388608.0
            samples.append(total / channels)
    else:
        values = array.array("i")
        values.frombytes(raw[: frames * channels * 4])
        if sys.byteorder != "little":
            values.byteswap()
        if channels == 1:
            samples = [value / 2147483648.0 for value in values]
        else:
            for index in range(0, len(values), channels):
                total = 0.0
                for channel in range(channels):
                    total += values[index + channel]
                samples.append(total / channels / 2147483648.0)
    return samples, rate, channels


def _dbfs(value: float) -> float:
    if value <= 0.0:
        return -120.0
    return round(max(-120.0, 20.0 * math.log10(value)), 2)


def _percentile(sorted_values: list[float], fraction: float) -> float:
    if not sorted_values:
        return -120.0
    position = fraction * (len(sorted_values) - 1)
    low = int(math.floor(position))
    high = min(len(sorted_values) - 1, low + 1)
    weight = position - low
    return sorted_values[low] * (1 - weight) + sorted_values[high] * weight


def scan_manipulative_prosody(text_value: str) -> dict[str, Any]:
    """Flag pleading, crying, guilt-coded and coercive phrasing in spoken lines."""
    cleaned = " ".join(text_value.split())
    lower = cleaned.lower()
    violations: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for category, pattern in MANIPULATION_PATTERNS:
        for match in re.finditer(pattern, lower):
            term = match.group(0)
            key = (category, term)
            if key in seen:
                continue
            seen.add(key)
            violations.append(
                {
                    "category": category,
                    "term": term,
                    "start": match.start(),
                    "end": match.end(),
                }
            )
    return {
        "allowed": not violations,
        "violations": violations[:20],
        "banned_categories": ["pleading", "crying", "guilt-coded", "coercive"],
    }


def check_voice_style(text_value: str, style: str = "neutral") -> dict[str, Any]:
    if not text_value.strip():
        raise ValueError("Text cannot be empty")
    normalized = " ".join(style.split()).lower() or "neutral"
    text_check = scan_manipulative_prosody(text_value)
    problems: list[dict[str, Any]] = list(text_check["violations"])
    if normalized in BANNED_STYLES:
        problems.insert(
            0,
            {
                "category": "banned_style",
                "term": normalized,
                "start": 0,
                "end": len(normalized),
            },
        )
    elif normalized not in ALLOWED_STYLES:
        problems.insert(
            0,
            {
                "category": "unsupported_style",
                "term": normalized,
                "start": 0,
                "end": len(normalized),
            },
        )
    return {
        "style": normalized,
        "text_allowed": text_check["allowed"],
        "allowed": not problems,
        "violations": problems[:20],
        "allowed_styles": sorted(ALLOWED_STYLES),
    }


def analyze_wav(
    data: bytes,
    *,
    transcript: str = "",
    rtf: float | None = None,
    first_audio_ms: float | None = None,
) -> dict[str, Any]:
    """Measure loudness, clipping, SNR and speaking rate from a PCM WAV clip."""
    samples, rate, channels = _decode_samples(data)
    duration = len(samples) / float(rate)
    total = sum(sample * sample for sample in samples)
    rms = math.sqrt(total / len(samples))
    peak = max(abs(sample) for sample in samples)
    rms_dbfs = _dbfs(rms)
    peak_dbfs = _dbfs(peak)
    clipping_ratio = round(sum(1 for sample in samples if abs(sample) >= 0.98) / len(samples), 4)
    window = max(1, int(rate * 0.02))
    levels: list[float] = []
    for offset in range(0, len(samples) - window + 1, window):
        chunk = samples[offset : offset + window]
        window_rms = math.sqrt(sum(value * value for value in chunk) / len(chunk))
        levels.append(_dbfs(window_rms))
    levels.sort()
    noise_floor_dbfs = round(_percentile(levels, 0.1), 2)
    speech_level_dbfs = round(_percentile(levels, 0.9), 2)
    snr_db = round(max(0.0, speech_level_dbfs - noise_floor_dbfs), 2)
    silence_ratio = round(sum(1 for level in levels if level < -45.0) / max(1, len(levels)), 4)
    words = re.findall(r"[^\W_]+", transcript.lower(), flags=re.UNICODE)
    wpm = round(len(words) / (duration / 60.0), 1) if words and duration > 0 else None
    mos = 4.6
    if snr_db < 20.0:
        mos -= (20.0 - snr_db) * 0.06
    mos -= clipping_ratio * 15.0
    if silence_ratio > 0.7:
        mos -= 0.5
    if rms_dbfs < -35.0:
        mos -= 0.6
    estimated_mos = round(max(1.0, min(5.0, mos)), 2)
    if estimated_mos >= 4.2:
        mos_band = "excellent"
    elif estimated_mos >= 3.5:
        mos_band = "good"
    elif estimated_mos >= 2.8:
        mos_band = "fair"
    else:
        mos_band = "poor"
    gain = 0.0
    if rms_dbfs < -22.0:
        gain = min(12.0, TARGET_RMS_DBFS - rms_dbfs)
    elif rms_dbfs > -12.0:
        gain = max(-12.0, TARGET_RMS_DBFS - rms_dbfs)
    issues: list[str] = []
    if clipping_ratio > 0.005:
        issues.append("clipping")
    if snr_db < 20.0:
        issues.append("low_snr")
    if rms_dbfs < -28.0:
        issues.append("too_quiet")
    if silence_ratio > 0.6:
        issues.append("mostly_silence")
    rtf_status = ("ok" if rtf <= RTF_TARGET else "slow") if rtf is not None else "unknown"
    first_status = (
        ("ok" if first_audio_ms <= FIRST_AUDIO_TARGET_MS else "slow")
        if first_audio_ms is not None
        else "unknown"
    )
    return {
        "duration_seconds": round(duration, 2),
        "sample_rate": rate,
        "channels": channels,
        "rms_dbfs": rms_dbfs,
        "peak_dbfs": peak_dbfs,
        "crest_factor_db": round(peak_dbfs - rms_dbfs, 2),
        "clipping_ratio": clipping_ratio,
        "noise_floor_dbfs": noise_floor_dbfs,
        "speech_level_dbfs": speech_level_dbfs,
        "snr_db": snr_db,
        "silence_ratio": silence_ratio,
        "estimated_mos": estimated_mos,
        "mos_band": mos_band,
        "mos_method": (
            "objective heuristic (not a listening-panel P.800 or neural UTMOS/NISQA score)"
        ),
        "loudness": {
            "target_rms_dbfs": TARGET_RMS_DBFS,
            "normalization_gain_db": round(gain, 2),
            "needs_normalization": abs(gain) >= 0.5,
        },
        "speaking_rate": {"words": len(words), "wpm": wpm},
        "rtf": {"value": rtf, "target": RTF_TARGET, "status": rtf_status},
        "first_audio_ms": {
            "value": first_audio_ms,
            "target": FIRST_AUDIO_TARGET_MS,
            "status": first_status,
        },
        "issues": issues,
        "prosody_guard": scan_manipulative_prosody(transcript),
    }
