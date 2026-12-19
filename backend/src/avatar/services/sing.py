"""Sing: local-only song generation for Avatar Apps.

Uses the optional local worker music model (ACE-Step via diffusers) when available and
enabled; otherwise falls back to a deterministic local synth melody with a vocal-like lead
so the app works offline. A non-loopback worker URL is ignored: lyrics never leave this machine.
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

STYLES: list[dict[str, Any]] = [
    {
        "id": "pop",
        "title": "Pop",
        "description": "Bright, upbeat pop melody.",
        "prompt": "upbeat pop song, catchy melody, bright synths, clear vocals",
        "bpm": 116,
        "root": 60,
        "scale": "major",
    },
    {
        "id": "ballad",
        "title": "Ballad",
        "description": "Slow, emotional piano ballad.",
        "prompt": "emotional piano ballad, slow tempo, warm vocals",
        "bpm": 76,
        "root": 57,
        "scale": "minor",
    },
    {
        "id": "anthem",
        "title": "Anthem",
        "description": "Big, uplifting stadium anthem.",
        "prompt": "uplifting cinematic anthem, big drums, powerful vocals",
        "bpm": 98,
        "root": 62,
        "scale": "major",
    },
    {
        "id": "lullaby",
        "title": "Lullaby",
        "description": "Gentle bedtime lullaby.",
        "prompt": "gentle lullaby, soft music box, soothing vocals",
        "bpm": 80,
        "root": 65,
        "scale": "major",
    },
    {
        "id": "folk",
        "title": "Folk",
        "description": "Warm acoustic folk tune.",
        "prompt": "warm acoustic folk song, guitar strum, honest vocals",
        "bpm": 100,
        "root": 60,
        "scale": "major",
    },
    {
        "id": "synthwave",
        "title": "Synthwave",
        "description": "Neon retro-future synthwave.",
        "prompt": "retro synthwave, analog arpeggios, neon night drive, airy vocals",
        "bpm": 104,
        "root": 57,
        "scale": "minor",
    },
]
STYLE_BY_ID = {item["id"]: item for item in STYLES}

VOICES: list[dict[str, str]] = [
    {"id": "any", "title": "Any voice", "prompt": ""},
    {"id": "female", "title": "Female vocals", "prompt": "female vocals"},
    {"id": "male", "title": "Male vocals", "prompt": "male vocals"},
]
VOICE_BY_ID = {item["id"]: item for item in VOICES}

SAMPLE_RATE = 16000
DEFAULT_DURATION = 20
AI_LABEL = "AI-generated"
MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10, 12]
MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11, 12]


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id() -> str:
    return f"sing-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _root(settings: Settings) -> Path:
    return settings.home / "sing"


def _audio_dir(settings: Settings) -> Path:
    return _root(settings) / "songs"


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
    items = loaded.get("songs") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_gallery(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _gallery_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"songs": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_styles() -> list[dict[str, str]]:
    return [
        {"id": item["id"], "title": item["title"], "description": item["description"]}
        for item in STYLES
    ]


def list_voices() -> list[dict[str, str]]:
    return [{"id": item["id"], "title": item["title"]} for item in VOICES]


def list_songs(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_gallery(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )


def audio_path(settings: Settings, song_id: str) -> Path:
    if not re.fullmatch(r"sing-[a-z0-9-]+", song_id):
        raise KeyError("Song not found")
    path = _audio_dir(settings) / f"{song_id}.wav"
    if not path.is_file():
        raise KeyError("Song not found")
    return path


def delete_song(settings: Settings, song_id: str) -> bool:
    items = _read_gallery(settings)
    remaining = [item for item in items if item.get("id") != song_id]
    if len(remaining) == len(items):
        return False
    _write_gallery(settings, remaining)
    if re.fullmatch(r"sing-[a-z0-9-]+", song_id):
        (_audio_dir(settings) / f"{song_id}.wav").unlink(missing_ok=True)
    return True


def worker_status(settings: Settings) -> dict[str, Any]:
    status = worker_capability(settings, "sing")
    status["worker_sing_available"] = status.pop("worker_available")
    return status


def _call_worker_sing(
    settings: Settings, *, lyrics: str, prompt: str, duration: int
) -> bytes | None:
    base_url = worker_base_url(settings)
    if not base_url:
        return None
    try:
        with httpx.Client(timeout=float(settings.worker_timeout_seconds)) as client:
            response = client.post(
                f"{base_url}/v1/sing",
                data={"lyrics": lyrics, "prompt": prompt, "duration": str(duration)},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError:
        return None
    if response.status_code != 200 or not response.content:
        return None
    if not response.content.startswith(b"RIFF") or len(response.content) < 64:
        return None
    return response.content


def _wav_seconds(wav_bytes: bytes) -> float:
    try:
        with wave.open(io.BytesIO(wav_bytes), "rb") as handle:
            frames = handle.getnframes()
            rate = handle.getframerate()
        if rate > 0:
            return round(frames / rate, 2)
    except (wave.Error, EOFError, OSError, ValueError):
        pass
    return 0.0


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


def _midi_to_hz(note: float) -> float:
    return 440.0 * (2.0 ** ((note - 69.0) / 12.0))


def _add_tone(
    mix: list[float],
    *,
    sample_rate: int,
    start: float,
    duration: float,
    freq: float,
    amplitude: float,
    harmonics: tuple[float, ...],
    attack: float = 0.02,
    release: float = 0.06,
    vibrato: float = 0.0,
    vibrato_hz: float = 5.5,
) -> None:
    total_samples = len(mix)
    start_index = int(start * sample_rate)
    if start_index >= total_samples:
        return
    length = max(1, int(duration * sample_rate))
    end_index = min(total_samples, start_index + length)
    attack_samples = max(1, int(attack * sample_rate))
    release_samples = max(1, int(release * sample_rate))
    two_pi = 2.0 * math.pi
    vibrato_w = two_pi * vibrato_hz
    harmonic_list = list(enumerate(harmonics, start=1))
    for offset in range(end_index - start_index):
        envelope = offset / attack_samples if offset < attack_samples else 1.0
        remaining = (end_index - start_index) - offset
        if remaining < release_samples:
            envelope = min(envelope, remaining / release_samples)
        t = offset / sample_rate
        frequency = freq * (1.0 + vibrato * math.sin(vibrato_w * t))
        phase = two_pi * frequency * t
        value = 0.0
        for harmonic, weight in harmonic_list:
            value += weight * math.sin(phase * harmonic)
        mix[start_index + offset] += value * amplitude * envelope


def _demo_song_wav(lyrics: str, style_spec: dict[str, Any], voice_id: str) -> bytes:
    """Build a deterministic local demo song: chords, bass, kick and a vocal-like lead."""
    sr = SAMPLE_RATE
    bpm = float(style_spec["bpm"])
    beat = 60.0 / bpm
    bars = 8
    total_beats = bars * 4
    total_seconds = total_beats * beat
    n_samples = int(total_seconds * sr) + sr // 4
    mix = [0.0] * n_samples
    seed = int(
        hashlib.sha256(f"{lyrics}|{style_spec['id']}|{voice_id}".encode()).hexdigest()[:8],
        16,
    )
    rng = random.Random(seed)
    root = int(style_spec["root"]) + rng.choice((-2, -1, 0, 0, 1))
    if voice_id == "female":
        lead_shift = 12
    elif voice_id == "male":
        lead_shift = 0
    else:
        lead_shift = 7 if rng.random() < 0.5 else 0
    scale = MINOR_SCALE if style_spec["scale"] == "minor" else MAJOR_SCALE
    chord_offsets = [0, 5, 3, 4] if style_spec["scale"] == "major" else [0, 3, 5, 4]
    chord_quality = [0, 4, 7] if style_spec["scale"] == "major" else [0, 3, 7]
    lead_wave = (1.0, 0.52, 0.3, 0.16, 0.08)
    pad_wave = (1.0, 0.3, 0.12)
    bass_wave = (1.0, 0.42)

    for bar in range(bars):
        bar_start = bar * 4.0 * beat
        root_offset = chord_offsets[bar % len(chord_offsets)]
        chord_root = root + root_offset
        # Sustained pad triad for the whole bar.
        for step in chord_quality:
            _add_tone(
                mix,
                sample_rate=sr,
                start=bar_start,
                duration=beat * 4.0 * 0.96,
                freq=_midi_to_hz(chord_root + step - 12),
                amplitude=0.042,
                harmonics=pad_wave,
                attack=0.12,
                release=0.22,
            )
        # Bass pulse on every beat.
        for beat_index in range(4):
            _add_tone(
                mix,
                sample_rate=sr,
                start=bar_start + beat_index * beat,
                duration=beat * 0.88,
                freq=_midi_to_hz(chord_root - 24 + (chord_quality[2] if beat_index == 3 else 0)),
                amplitude=0.105,
                harmonics=bass_wave,
                attack=0.012,
                release=0.08,
            )
        # Soft kick on beats 1 and 3.
        for beat_index in (0, 2):
            _add_tone(
                mix,
                sample_rate=sr,
                start=bar_start + beat_index * beat,
                duration=0.13,
                freq=54.0,
                amplitude=0.15,
                harmonics=(1.0, 0.2),
                attack=0.004,
                release=0.09,
            )
        # Vocal-like lead: eight eighth-notes per bar walking through the scale.
        degree = rng.randint(0, len(scale) - 1)
        for eighth in range(8):
            degree = max(0, min(len(scale) - 1, degree + rng.choice((-2, -1, -1, 1, 1, 2))))
            lift = 12 if eighth in (3, 7) and rng.random() < 0.35 else 0
            note = root + lead_shift + scale[degree] + lift
            _add_tone(
                mix,
                sample_rate=sr,
                start=bar_start + eighth * beat * 0.5,
                duration=beat * 0.46,
                freq=_midi_to_hz(note),
                amplitude=0.19 if eighth % 2 == 0 else 0.145,
                harmonics=lead_wave,
                attack=0.02,
                release=0.06,
                vibrato=0.006,
                vibrato_hz=5.4,
            )
    # Tiny fade in/out and peak normalisation.
    fade = int(sr * 0.08)
    for index in range(min(fade, n_samples)):
        factor = index / fade
        mix[index] *= factor
        mix[n_samples - 1 - index] *= factor
    peak = max((abs(value) for value in mix), default=0.0)
    gain = 0.86 / peak if peak > 0.86 else 1.0
    if gain != 1.0:
        mix = [value * gain for value in mix]
    return _wav_from_samples(mix, sr)


def create_song(
    settings: Settings,
    *,
    title: str = "",
    style: str = "pop",
    voice: str = "any",
    lyrics: str,
    persona_id: str = "",
) -> dict[str, Any]:
    style_id = style.strip().lower()
    if style_id not in STYLE_BY_ID:
        raise ValueError(f"style must be one of {', '.join(STYLE_BY_ID)}")
    voice_id = voice.strip().lower() or "any"
    if voice_id not in VOICE_BY_ID:
        raise ValueError(f"voice must be one of {', '.join(VOICE_BY_ID)}")
    cleaned_lyrics = str(lyrics or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    if not cleaned_lyrics:
        raise ValueError("Lyrics cannot be empty")
    if len(cleaned_lyrics) > 1200:
        raise ValueError("Lyrics cannot exceed 1200 characters")
    style_spec = STYLE_BY_ID[style_id]
    voice_spec = VOICE_BY_ID[voice_id]
    clean_title = " ".join(str(title or "").split())[:120]
    if not clean_title:
        first_line = next(
            (line.strip() for line in cleaned_lyrics.splitlines() if line.strip()), ""
        )
        words = re.findall(r"[^\W_]+", first_line, flags=re.UNICODE)[:6]
        clean_title = " ".join(words)[:80] or "Untitled song"

    prompt_parts = [str(style_spec["prompt"])]
    if voice_spec["prompt"]:
        prompt_parts.append(str(voice_spec["prompt"]))
    prompt = ", ".join(prompt_parts)

    generator = "local-demo"
    model_name = "local-demo"
    note = (
        "Local demo melody with a synth lead; enable the local music worker (ACE-Step) "
        "for real sung vocals."
    )
    wav_bytes: bytes | None = None

    status = worker_status(settings)
    if status["worker_sing_available"]:
        wav_bytes = _call_worker_sing(
            settings, lyrics=cleaned_lyrics, prompt=prompt, duration=DEFAULT_DURATION
        )
        if wav_bytes:
            generator = "worker-model"
            model_name = status["worker_model"] or "ACE-Step"
            note = "Generated locally by the worker music model."

    if not wav_bytes:
        wav_bytes = _demo_song_wav(cleaned_lyrics, style_spec, voice_id)

    seconds = _wav_seconds(wav_bytes) or float(DEFAULT_DURATION)
    song_id = _new_id()
    directory = _audio_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{song_id}.wav"
    temp = directory / f".{song_id}.wav.tmp"
    try:
        temp.write_bytes(wav_bytes)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)

    record: dict[str, Any] = {
        "id": song_id,
        "title": clean_title,
        "style": style_id,
        "style_title": style_spec["title"],
        "voice": voice_id,
        "voice_title": voice_spec["title"],
        "lyrics": cleaned_lyrics,
        "seconds": seconds,
        "sample_rate": SAMPLE_RATE,
        "generator": generator,
        "model": model_name,
        "label": AI_LABEL,
        "note": note,
        "persona_id": persona_id.strip(),
        "created_at": _now_iso(),
        "audio_url": f"/api/sing/songs/{song_id}",
    }
    items = _read_gallery(settings)
    items.insert(0, record)
    _write_gallery(settings, items)
    return record
