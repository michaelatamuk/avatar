"""Sound: local-only text-to-audio clips for Avatar Apps (rain, wind, footsteps, chimes...).

Uses the optional local worker audio model when available and enabled; otherwise falls back to
a deterministic pure-Python synthesizer so the app works offline. A non-loopback worker URL is
ignored: prompts never leave this machine.
"""

from __future__ import annotations

import array
import hashlib
import io
import json
import math
import os
import random
import re
import sys
import uuid
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from avatar.config import Settings
from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

SAMPLE_RATE = 16000
MIN_DURATION = 1
MAX_DURATION = 30
ALLOWED_DURATIONS = [3, 5, 10]
AI_LABEL = "AI-generated"

PRESETS: list[dict[str, str]] = [
    {
        "id": "rain",
        "title": "Rain on a roof",
        "description": "Steady rain with soft distant rumble.",
        "prompt": "gentle steady rain on a roof, soft distant thunder",
    },
    {
        "id": "wind",
        "title": "Wind in trees",
        "description": "Calm outdoor wind through leaves.",
        "prompt": "soft wind through leaves, calm outdoor ambience",
    },
    {
        "id": "footsteps",
        "title": "Footsteps",
        "description": "Slow steps on a wooden floor.",
        "prompt": "slow footsteps on a wooden floor",
    },
    {
        "id": "chime",
        "title": "Chimes",
        "description": "Gentle bright wind chimes.",
        "prompt": "gentle wind chimes, bright sparkling tones",
    },
    {
        "id": "hum",
        "title": "Room hum",
        "description": "Warm low engine hum.",
        "prompt": "warm low spaceship engine hum, steady ambience",
    },
    {
        "id": "celebration",
        "title": "Celebration",
        "description": "Short bright fanfare with sparkles.",
        "prompt": "short bright fanfare with sparkles and claps",
    },
]
PRESET_BY_ID = {item["id"]: item for item in PRESETS}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id() -> str:
    return f"snd-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _root(settings: Settings) -> Path:
    return settings.home / "sound"


def _clips_dir(settings: Settings) -> Path:
    return _root(settings) / "clips"


def _gallery_path(settings: Settings) -> Path:
    return _root(settings) / "gallery.json"


def _read_gallery(settings: Settings) -> list[dict[str, Any]]:
    path = _gallery_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("clips") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_gallery(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _gallery_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"clips": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_presets() -> list[dict[str, str]]:
    return [dict(item) for item in PRESETS]


def list_clips(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_gallery(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )


def audio_path(settings: Settings, clip_id: str) -> Path:
    if not re.fullmatch(r"snd-[a-z0-9-]+", clip_id):
        raise KeyError("Sound clip not found")
    path = _clips_dir(settings) / f"{clip_id}.wav"
    if not path.is_file():
        raise KeyError("Sound clip not found")
    return path


def delete_clip(settings: Settings, clip_id: str) -> bool:
    items = _read_gallery(settings)
    remaining = [item for item in items if item.get("id") != clip_id]
    if len(remaining) == len(items):
        return False
    _write_gallery(settings, remaining)
    if re.fullmatch(r"snd-[a-z0-9-]+", clip_id):
        (_clips_dir(settings) / f"{clip_id}.wav").unlink(missing_ok=True)
    return True


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "sound")
    status["worker_sound_available"] = status.pop("worker_available")
    return status


def _call_worker_sound(
    settings: Settings, *, prompt: str, duration: int, seed: int
) -> bytes | None:
    base_url = worker_base_url(settings)
    if not base_url:
        return None
    try:
        with httpx.Client(timeout=float(settings.worker_timeout_seconds)) as client:
            response = client.post(
                f"{base_url}/v1/sound",
                data={"prompt": prompt, "duration": str(duration), "seed": str(seed)},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError:
        return None
    if response.status_code != 200 or not response.content:
        return None
    if not response.content.startswith(b"RIFF") or len(response.content) < 64:
        return None
    return response.content


def _infer_mode(prompt: str, preset_id: str) -> str:
    if preset_id in PRESET_BY_ID:
        return preset_id
    lowered = prompt.lower()
    if any(word in lowered for word in ("rain", "дожд", "storm", "гроза")):
        return "rain"
    if any(word in lowered for word in ("wind", "ветер", "breeze", "лес")):
        return "wind"
    if any(word in lowered for word in ("step", "walk", "шаг", "foot")):
        return "footsteps"
    if any(word in lowered for word in ("chime", "bell", "колокол", "sparkle", "звон")):
        return "chime"
    if any(word in lowered for word in ("hum", "engine", "гул", "drone", "мотор")):
        return "hum"
    if any(word in lowered for word in ("fanfare", "party", "celebrat", "фанфар", "празд")):
        return "celebration"
    return "ambience"


def _wav_from_samples(samples: list[float], sample_rate: int) -> bytes:
    buffer = io.BytesIO()
    pcm = array.array(
        "h",
        (max(-32767, min(32767, int(round(value * 32767)))) for value in samples),
    )
    if sys.byteorder != "little":
        pcm.byteswap()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(sample_rate)
        handle.writeframes(pcm.tobytes())
    return buffer.getvalue()


def _add_bell(
    mix: list[float], sr: int, start: float, freq: float, amp: float, decay: float
) -> None:
    start_index = int(start * sr)
    if start_index >= len(mix):
        return
    length = min(len(mix) - start_index, int(decay * 6 * sr))
    two_pi = 2.0 * math.pi
    for offset in range(length):
        t = offset / sr
        env = math.exp(-t / decay) * min(1.0, t / 0.008)
        value = (
            math.sin(two_pi * freq * t)
            + 0.42 * math.sin(two_pi * freq * 2.01 * t)
            + 0.2 * math.sin(two_pi * freq * 3.02 * t)
        )
        mix[start_index + offset] += value * amp * env


def _demo_sound_wav(prompt: str, preset_id: str, duration: int) -> bytes:
    sr = SAMPLE_RATE
    n = max(1, int(sr * duration))
    mix = [0.0] * n
    seed = int(hashlib.sha256(f"{prompt}|{preset_id}|{duration}".encode()).hexdigest()[:8], 16)
    rng = random.Random(seed)
    mode = _infer_mode(prompt, preset_id)
    tau = 2.0 * math.pi

    if mode in {"rain", "wind", "ambience"}:
        alpha = {"rain": 0.42, "wind": 0.06, "ambience": 0.16}[mode]
        state = 0.0
        state2 = 0.0
        base_gain = {"rain": 0.55, "wind": 0.85, "ambience": 0.4}[mode]
        for index in range(n):
            t = index / sr
            noise = rng.uniform(-1.0, 1.0)
            state += alpha * (noise - state)
            state2 += (alpha * 0.25) * (state - state2)
            if mode == "wind":
                lfo = 0.55 + 0.45 * math.sin(tau * (0.13 + 0.05 * math.sin(tau * 0.07 * t)) * t)
                value = state2 * 3.4 * lfo * base_gain
            elif mode == "rain":
                value = state * 1.3 * base_gain
                if rng.random() < 0.0018:
                    value += rng.uniform(-0.5, 0.5)
            else:
                value = state * 1.1 * base_gain + 0.05 * math.sin(
                    tau * 110.0 * t
                ) * math.sin(tau * 0.2 * t)
            mix[index] = value
    elif mode == "footsteps":
        step_period = 0.56
        index = 0
        step_no = 0
        while index < n:
            step_amp = 0.62 if step_no % 2 == 0 else 0.52
            step_start = int(step_no * step_period * sr)
            step_len = min(n - step_start, int(0.24 * sr))
            if step_len <= 0:
                break
            phase = rng.uniform(0, tau)
            for offset in range(step_len):
                t = offset / sr
                env = math.exp(-t / 0.055)
                thump = math.sin(tau * 82.0 * t + phase) * 0.8 + math.sin(tau * 150.0 * t) * 0.25
                click = rng.uniform(-1.0, 1.0) * math.exp(-t / 0.012) * 0.35
                mix[step_start + offset] += (thump + click) * env * step_amp
            step_no += 1
            index = step_start + step_len
    elif mode == "hum":
        for index in range(n):
            t = index / sr
            wobble = 0.85 + 0.15 * math.sin(tau * 0.35 * t)
            value = (
                0.38 * math.sin(tau * 55.0 * t)
                + 0.18 * math.sin(tau * 82.5 * t + 0.4)
                + 0.1 * math.sin(tau * 110.0 * t + 1.1)
                + 0.04 * math.sin(tau * 220.0 * t)
            )
            mix[index] = value * wobble
    elif mode == "chime":
        notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66]
        time_pos = 0.1
        while time_pos < duration - 0.2:
            freq = rng.choice(notes)
            _add_bell(mix, sr, time_pos, freq, rng.uniform(0.08, 0.16), rng.uniform(0.5, 1.1))
            time_pos += rng.uniform(0.28, 0.65)
    else:  # celebration
        arpeggio = [523.25, 659.25, 783.99, 1046.5, 1318.5]
        for repeat in range(max(1, int(duration // 3))):
            base = repeat * 2.8
            for step, freq in enumerate(arpeggio):
                _add_bell(mix, sr, base + step * 0.16, freq, 0.14, 0.45)
            for _ in range(5):
                _add_bell(
                    mix,
                    sr,
                    base + rng.uniform(0.7, 2.0),
                    rng.choice([1046.5, 1318.5, 1568.0, 2093.0]),
                    rng.uniform(0.04, 0.09),
                    0.3,
                )

    # Fade in/out and normalise.
    fade = min(int(sr * 0.05), n // 4)
    for index in range(fade):
        factor = index / max(1, fade)
        mix[index] *= factor
        mix[n - 1 - index] *= factor
    peak = max((abs(value) for value in mix), default=0.0)
    if peak > 0.82:
        scale = 0.82 / peak
        mix = [value * scale for value in mix]
    return _wav_from_samples(mix, sr)


def create_clip(
    settings: Settings,
    *,
    title: str = "",
    prompt: str = "",
    preset: str = "",
    duration: int = 5,
) -> dict[str, Any]:
    preset_id = str(preset or "").strip().lower()
    if preset_id and preset_id not in PRESET_BY_ID:
        raise ValueError(f"preset must be one of {', '.join(PRESET_BY_ID)}")
    preset_spec = PRESET_BY_ID.get(preset_id)
    cleaned_prompt = " ".join(str(prompt or "").split())[:400]
    if not cleaned_prompt and preset_spec is not None:
        cleaned_prompt = preset_spec["prompt"]
    if not cleaned_prompt:
        raise ValueError("Describe the sound or choose a preset")
    try:
        duration_value = int(duration)
    except (TypeError, ValueError) as exc:
        raise ValueError(
            f"duration must be between {MIN_DURATION} and {MAX_DURATION} seconds"
        ) from exc
    if duration_value < MIN_DURATION or duration_value > MAX_DURATION:
        raise ValueError(f"duration must be between {MIN_DURATION} and {MAX_DURATION} seconds")
    effective_preset = preset_id or _infer_mode(cleaned_prompt, "")
    preset_title = PRESET_BY_ID.get(effective_preset, {}).get("title", "Custom sound")
    clean_title = " ".join(str(title or "").split())[:120]
    if not clean_title:
        if preset_spec is not None:
            clean_title = preset_spec["title"]
        else:
            words = re.findall(r"[^\W_]+", cleaned_prompt, flags=re.UNICODE)[:6]
            clean_title = " ".join(words)[:80] or "Custom sound"

    generator = "local-demo"
    model_name = "local-demo"
    note = (
        "Local demo sound generated by the built-in synthesizer; enable the local audio worker "
        "for real text-to-audio generation."
    )
    wav_bytes: bytes | None = None
    status = worker_status(settings)
    if status["worker_sound_available"]:
        seed = int(hashlib.sha256(cleaned_prompt.encode()).hexdigest()[:8], 16)
        wav_bytes = _call_worker_sound(
            settings, prompt=cleaned_prompt, duration=duration_value, seed=seed
        )
        if wav_bytes:
            generator = "worker-model"
            model_name = status["worker_model"] or "diffusers"
            note = "Generated locally by the worker audio model."
    if not wav_bytes:
        wav_bytes = _demo_sound_wav(cleaned_prompt, preset_id, duration_value)

    clip_id = _new_id()
    directory = _clips_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{clip_id}.wav"
    temp = directory / f".{clip_id}.wav.tmp"
    try:
        temp.write_bytes(wav_bytes)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)

    record: dict[str, Any] = {
        "id": clip_id,
        "title": clean_title,
        "prompt": cleaned_prompt,
        "preset": effective_preset,
        "preset_title": preset_title,
        "duration": duration_value,
        "sample_rate": SAMPLE_RATE,
        "generator": generator,
        "model": model_name,
        "label": AI_LABEL,
        "note": note,
        "created_at": _now_iso(),
        "audio_url": f"/api/sound/clips/{clip_id}",
    }
    items = _read_gallery(settings)
    items.insert(0, record)
    _write_gallery(settings, items)
    return record
def clip_snapshot(settings: Settings, clip_id: str) -> dict[str, Any]:
    """Return the stored metadata for an existing Sound clip; raises KeyError if missing."""
    cleaned = str(clip_id or "").strip()
    if not cleaned:
        raise KeyError("Sound clip not found")
    audio_path(settings, cleaned)
    clip = next((item for item in list_clips(settings) if item.get("id") == cleaned), None)
    if clip is None:
        clip = {
            "id": cleaned,
            "title": cleaned,
            "audio_url": f"/api/sound/clips/{cleaned}",
        }
    return {
        "id": str(clip.get("id") or cleaned),
        "sound_id": str(clip.get("id") or cleaned),
        "title": str(clip.get("title") or ""),
        "prompt": str(clip.get("prompt") or ""),
        "preset": str(clip.get("preset") or ""),
        "preset_title": str(clip.get("preset_title") or ""),
        "duration": clip.get("duration", 0),
        "sample_rate": clip.get("sample_rate", SAMPLE_RATE),
        "generator": str(clip.get("generator") or "local-demo"),
        "model": str(clip.get("model") or "local-demo"),
        "label": str(clip.get("label") or AI_LABEL),
        "note": str(clip.get("note") or ""),
        "created_at": str(clip.get("created_at") or ""),
        "audio_url": str(clip.get("audio_url") or f"/api/sound/clips/{cleaned}"),
        "attached_at": _now_iso(),
    }
