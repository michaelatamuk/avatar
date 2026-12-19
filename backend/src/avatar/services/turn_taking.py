"""Turn-taking and barge-in controller with latency SLO publication (A2).

Energy/confidence fallback controller matching the live-call protocol: 32 ms
frames, 300 ms pre-roll, 200 ms stop window, 30 s utterance cap, higher threshold
while the assistant speaks plus a 300 ms echo tail, pure-backchannel filtering,
stop-word transcript handling, epoch advancing on barge-in and the
``[Interrupted by user]`` transcript marker. Optional ONNX turn models are not
bundled; this deterministic fallback is always available and unit-tested.
"""

from __future__ import annotations

import json
import os
import re
from collections import deque
from pathlib import Path
from typing import Any

from avatar.config import Settings

FRAME_MS = 32
PRE_ROLL_MS = 300
STOP_WINDOW_MS = 200
MAX_UTTERANCE_MS = 30000
BASE_THRESHOLD = 0.70
SPEAKING_THRESHOLD = 0.85
ECHO_TAIL_MS = 300
MIN_SPEECH_MS = 160
TARGET_STOP_TO_SPEECH_MS = 1200.0
RMS_FULL_SCALE = 640.0
BACKCHANNELS = {
    "mm",
    "mm-hmm",
    "mhm",
    "uh-huh",
    "uhhuh",
    "yeah",
    "yep",
    "ok",
    "okay",
    "right",
    "sure",
    "hmm",
    "ah",
    "oh",
}
STOP_WORDS = {"stop", "wait", "cancel", "pause", "quiet", "enough"}


def rms_to_level(rms: float) -> float:
    """Map PCM RMS (16-bit samples) to a 0..1 confidence-like level."""
    return max(0.0, min(1.0, float(rms) / RMS_FULL_SCALE))


def is_pure_backchannel(text: str) -> bool:
    words = re.findall(r"[^\W_]+", text.lower(), flags=re.UNICODE)
    if not words:
        return False
    joined = " ".join(words)
    return all(word in BACKCHANNELS for word in words) and len(words) <= 3 and joined != ""


def contains_stop_word(text: str) -> bool:
    words = re.findall(r"[^\W_]+", text.lower(), flags=re.UNICODE)
    return any(word in STOP_WORDS for word in words)


def interrupted_transcript(heard_prefix: str) -> str:
    prefix = " ".join(heard_prefix.split())
    marker = "[Interrupted by user]"
    if not prefix:
        return marker
    if prefix.endswith(marker):
        return prefix
    return f"{prefix} {marker}"


def turn_taking_config() -> dict[str, Any]:
    return {
        "mode": "energy-confidence-fallback",
        "onnx_turn_model": False,
        "frame_ms": FRAME_MS,
        "pre_roll_ms": PRE_ROLL_MS,
        "stop_window_ms": STOP_WINDOW_MS,
        "max_utterance_ms": MAX_UTTERANCE_MS,
        "base_threshold": BASE_THRESHOLD,
        "speaking_threshold": SPEAKING_THRESHOLD,
        "echo_tail_ms": ECHO_TAIL_MS,
        "min_speech_ms": MIN_SPEECH_MS,
        "backchannels": sorted(BACKCHANNELS),
        "stop_words": sorted(STOP_WORDS),
        "interrupted_marker": "[Interrupted by user]",
        "stop_to_speech_target_ms": TARGET_STOP_TO_SPEECH_MS,
        "note": (
            "Server fallback controller; optional ONNX turn models can be plugged in "
            "behind the same API."
        ),
    }


class TurnTakingController:
    """Deterministic frame-based turn-taking state machine with barge-in epochs."""

    def __init__(
        self,
        *,
        frame_ms: int = FRAME_MS,
        pre_roll_ms: int = PRE_ROLL_MS,
        stop_window_ms: int = STOP_WINDOW_MS,
        max_utterance_ms: int = MAX_UTTERANCE_MS,
        base_threshold: float = BASE_THRESHOLD,
        speaking_threshold: float = SPEAKING_THRESHOLD,
        echo_tail_ms: int = ECHO_TAIL_MS,
        min_speech_ms: int = MIN_SPEECH_MS,
    ) -> None:
        if frame_ms < 10 or frame_ms > 200:
            raise ValueError("frame_ms must be between 10 and 200")
        if not 0 <= base_threshold < speaking_threshold <= 1:
            raise ValueError("thresholds must satisfy 0 <= base < speaking <= 1")
        self.frame_ms = frame_ms
        self.pre_roll_ms = pre_roll_ms
        self.stop_window_ms = stop_window_ms
        self.max_utterance_ms = max_utterance_ms
        self.base_threshold = base_threshold
        self.speaking_threshold = speaking_threshold
        self.echo_tail_ms = echo_tail_ms
        self.min_speech_ms = min_speech_ms
        self.pre_roll_frames = max(1, pre_roll_ms // frame_ms)
        self.epoch = 1
        self.state = "idle"
        self.preroll: deque[float] = deque(maxlen=self.pre_roll_frames)
        self.utterance_ms = 0.0
        self.voiced_ms = 0.0
        self.silence_ms = 0.0
        self.echo_tail_remaining_ms = 0.0
        self.last_threshold = base_threshold

    def reset(self) -> None:
        self.state = "idle"
        self.preroll.clear()
        self.utterance_ms = 0.0
        self.voiced_ms = 0.0
        self.silence_ms = 0.0

    def _threshold(self, assistant_speaking: bool) -> float:
        if assistant_speaking or self.echo_tail_remaining_ms > 0:
            return self.speaking_threshold
        return self.base_threshold

    def feed(
        self,
        level: float,
        *,
        assistant_speaking: bool = False,
        echo_tail_ms: int | None = None,
    ) -> dict[str, Any]:
        """Feed one frame (0..1 level) and return an event dictionary."""
        clamped = max(0.0, min(1.0, float(level)))
        tail_ms = self.echo_tail_ms if echo_tail_ms is None else echo_tail_ms
        if assistant_speaking:
            self.echo_tail_remaining_ms = float(tail_ms)
        threshold = self._threshold(assistant_speaking)
        self.last_threshold = threshold
        if self.state == "idle":
            if clamped >= threshold:
                pre_roll_frames = len(self.preroll)
                barge_in = bool(assistant_speaking)
                if barge_in:
                    self.epoch += 1
                self.state = "listening"
                self.utterance_ms = float((pre_roll_frames + 1) * self.frame_ms)
                self.voiced_ms = float(self.frame_ms)
                self.silence_ms = 0.0
                self.preroll.clear()
                self._decay_echo_tail(assistant_speaking)
                return {
                    "event": "speech_start",
                    "barge_in": barge_in,
                    "epoch": self.epoch,
                    "threshold": threshold,
                    "pre_roll_ms": pre_roll_frames * self.frame_ms,
                    "utterance_ms": self.utterance_ms,
                    "interrupted": barge_in,
                }
            self.preroll.append(clamped)
            self._decay_echo_tail(assistant_speaking)
            return {"event": "idle", "epoch": self.epoch, "threshold": threshold}

        # Listening / in-utterance.
        self.utterance_ms += self.frame_ms
        if clamped >= threshold:
            self.silence_ms = 0.0
            self.voiced_ms += self.frame_ms
            if self.utterance_ms >= self.max_utterance_ms:
                result = {
                    "event": "max_utterance",
                    "epoch": self.epoch,
                    "threshold": threshold,
                    "utterance_ms": self.utterance_ms,
                    "voiced_ms": self.voiced_ms,
                }
                self.reset()
                self._decay_echo_tail(assistant_speaking)
                return result
            self._decay_echo_tail(assistant_speaking)
            return {
                "event": "speech",
                "epoch": self.epoch,
                "threshold": threshold,
                "utterance_ms": self.utterance_ms,
                "voiced_ms": self.voiced_ms,
            }
        self.silence_ms += self.frame_ms
        if self.silence_ms >= self.stop_window_ms:
            voiced = self.voiced_ms
            utterance = self.utterance_ms
            result = {
                "event": "speech_end" if voiced >= self.min_speech_ms else "discard",
                "epoch": self.epoch,
                "threshold": threshold,
                "utterance_ms": utterance,
                "voiced_ms": voiced,
            }
            self.reset()
            self._decay_echo_tail(assistant_speaking)
            return result
        self._decay_echo_tail(assistant_speaking)
        return {
            "event": "speech",
            "epoch": self.epoch,
            "threshold": threshold,
            "utterance_ms": self.utterance_ms,
            "voiced_ms": self.voiced_ms,
            "silence_ms": self.silence_ms,
        }

    def _decay_echo_tail(self, assistant_speaking: bool) -> None:
        if assistant_speaking:
            return
        if self.echo_tail_remaining_ms > 0:
            self.echo_tail_remaining_ms = max(0.0, self.echo_tail_remaining_ms - self.frame_ms)


def _root(settings: Settings) -> Path:
    return settings.home / "turn_taking"


def _load_latencies(settings: Settings) -> list[float]:
    path = _root(settings) / "metrics.json"
    if not path.is_file():
        return []
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    values = payload.get("stop_to_speech_ms") if isinstance(payload, dict) else None
    if not isinstance(values, list):
        return []
    return [float(value) for value in values if isinstance(value, (int, float))]


def _percentile(values: list[float], fraction: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    position = fraction * (len(ordered) - 1)
    low = int(position)
    high = min(len(ordered) - 1, low + 1)
    weight = position - low
    return round(ordered[low] * (1 - weight) + ordered[high] * weight, 2)


def summarize_latencies(latencies: list[float]) -> dict[str, Any]:
    cleaned = [max(0.0, float(value)) for value in latencies if 0 <= float(value) <= 10000]
    if not cleaned:
        return {
            "count": 0,
            "p50_ms": 0.0,
            "p95_ms": 0.0,
            "mean_ms": 0.0,
            "target_ms": TARGET_STOP_TO_SPEECH_MS,
            "meets_target": None,
        }
    p50 = _percentile(cleaned, 0.50)
    p95 = _percentile(cleaned, 0.95)
    return {
        "count": len(cleaned),
        "p50_ms": p50,
        "p95_ms": p95,
        "mean_ms": round(sum(cleaned) / len(cleaned), 2),
        "target_ms": TARGET_STOP_TO_SPEECH_MS,
        "meets_target": p50 < TARGET_STOP_TO_SPEECH_MS,
    }


def record_latencies(settings: Settings, latencies: list[float]) -> dict[str, Any]:
    if not latencies:
        raise ValueError("At least one latency sample is required")
    cleaned: list[float] = []
    for value in latencies[:200]:
        sample = float(value)
        if sample < 0 or sample > 10000:
            raise ValueError("Latency samples must be between 0 and 10000 ms")
        cleaned.append(round(sample, 2))
    stored = (_load_latencies(settings) + cleaned)[-1000:]
    path = _root(settings) / "metrics.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    temp.write_text(json.dumps({"stop_to_speech_ms": stored}), encoding="utf-8")
    os.replace(temp, path)
    return {**summarize_latencies(stored), "samples_added": len(cleaned)}


def published_metrics(settings: Settings) -> dict[str, Any]:
    return {**summarize_latencies(_load_latencies(settings)), "config": turn_taking_config()}
