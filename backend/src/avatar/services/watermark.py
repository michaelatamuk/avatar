"""Audio watermarking: keyed spread-spectrum watermark for PCM16 WAV speech (plan F10).

The watermark adds a low-level pseudo-random chip sequence (relative to each block's RMS) whose
sign encodes a 32-bit registry token plus an 8-bit checksum. Extraction correlates the same
deterministic chips, majority-votes across repeats and returns the token only when the checksum
matches; the verification endpoint then looks the token up in ``watermark_records``. Pure stdlib
so it works on CPU-only installs; the scheme resists PCM re-saving, volume scaling and moderate
added noise.
"""

from __future__ import annotations

import array
import io
import math
import secrets
import sys
import wave
import zlib
from functools import lru_cache
from typing import Any

from sqlalchemy.orm import Session

from avatar.models import WatermarkRecord

WATERMARK_SCHEME = "avatar-dsss-v1"
WATERMARK_LABEL = "AI-generated content"
TOKEN_BYTES = 4
PAYLOAD_BYTES = TOKEN_BYTES + 1  # 32-bit token + 8-bit CRC
TOTAL_BITS = PAYLOAD_BYTES * 8
BLOCK_CANDIDATES = (512, 384, 256)
MAX_REPEATS = 3
AMPLITUDE = 0.14


def new_watermark_token() -> str:
    return secrets.token_hex(TOKEN_BYTES)


@lru_cache(maxsize=128)
def _chips(bit_index: int, block_size: int) -> tuple[int, ...]:
    import random

    rng = random.Random(0xA71A70 + bit_index * 97 + block_size)
    return tuple(1 if rng.getrandbits(1) else -1 for _ in range(block_size))


def _token_payload(token: str) -> bytes:
    cleaned = token.strip().lower()
    try:
        raw = bytes.fromhex(cleaned)
    except ValueError as exc:
        raise ValueError("Invalid watermark token") from exc
    if len(raw) != TOKEN_BYTES:
        raise ValueError("Invalid watermark token")
    return raw + bytes([zlib.crc32(raw) & 0xFF])


def _payload_bits(payload: bytes) -> list[int]:
    return [(byte >> (7 - shift)) & 1 for byte in payload for shift in range(8)]


def _bits_to_payload(bits: list[int]) -> bytes:
    out = bytearray()
    for index in range(0, len(bits), 8):
        chunk = bits[index : index + 8]
        byte = 0
        for bit in chunk:
            byte = (byte << 1) | bit
        out.append(byte)
    return bytes(out)


def _parse_wav(wav_bytes: bytes) -> tuple[Any, list[array.array]] | None:
    try:
        with wave.open(io.BytesIO(wav_bytes), "rb") as handle:
            params = handle.getparams()
            if params.sampwidth != 2 or params.nchannels < 1 or params.nchannels > 2:
                return None
            frames = handle.readframes(params.nframes)
    except (wave.Error, EOFError, OSError, ValueError):
        return None
    samples = array.array("h")
    samples.frombytes(frames[: len(frames) - (len(frames) % 2)])
    if sys.byteorder != "little":
        samples.byteswap()
    channels = [samples[ch :: params.nchannels] for ch in range(params.nchannels)]
    if not channels or any(len(channel) != len(channels[0]) for channel in channels):
        return None
    return params, channels


def _to_wav_bytes(params: Any, channels: list[array.array]) -> bytes:
    interleaved = array.array("h")
    count = len(channels[0])
    if len(channels) == 1:
        interleaved = array.array("h", channels[0])
    else:
        interleaved = array.array("h")
        left, right = channels[0], channels[1]
        for index in range(count):
            interleaved.append(left[index])
            interleaved.append(right[index])
    if sys.byteorder != "little":
        interleaved.byteswap()
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(params.nchannels)
        handle.setsampwidth(params.sampwidth)
        handle.setframerate(params.framerate)
        handle.writeframes(interleaved.tobytes())
    return buffer.getvalue()


def _mono(channels: list[array.array]) -> list[float]:
    if len(channels) == 1:
        return [float(value) for value in channels[0]]
    left, right = channels[0], channels[1]
    return [(float(left[i]) + float(right[i])) * 0.5 for i in range(len(left))]


def _choose_layout(total_frames: int) -> tuple[int, int] | None:
    for block_size in BLOCK_CANDIDATES:
        one_pass = TOTAL_BITS * block_size
        if total_frames >= one_pass:
            repeats = max(1, min(MAX_REPEATS, total_frames // one_pass))
            return block_size, repeats
    return None


def _rms(samples: list[float], start: int, block_size: int) -> float:
    total = 0.0
    for index in range(start, start + block_size):
        value = samples[index]
        total += value * value
    return math.sqrt(total / block_size)


def embed_wav_watermark(wav_bytes: bytes, token: str) -> bytes | None:
    """Return a watermarked PCM16 WAV copy, or None if the WAV is unusable or too short."""
    parsed = _parse_wav(wav_bytes)
    if parsed is None:
        return None
    params, channels = parsed
    total_frames = len(channels[0])
    layout = _choose_layout(total_frames)
    if layout is None:
        return None
    block_size, repeats = layout
    payload = _token_payload(token)
    bits = _payload_bits(payload)
    mono = _mono(channels)

    for bit_index, bit in enumerate(bits):
        chips = _chips(bit_index, block_size)
        sign = 1.0 if bit else -1.0
        for repeat in range(repeats):
            start = (bit_index * repeats + repeat) * block_size
            if start + block_size > total_frames:
                break
            amp = max(0.5, AMPLITUDE * _rms(mono, start, block_size))
            for offset in range(block_size):
                delta = amp * sign * chips[offset]
                pos = start + offset
                for channel in channels:
                    value = int(round(channel[pos] + delta))
                    channel[pos] = max(-32768, min(32767, value))
    return _to_wav_bytes(params, channels)


def _decode_layout(mono: list[float], block_size: int, repeats: int) -> bytes | None:
    bits: list[int] = []
    for bit_index in range(TOTAL_BITS):
        chips = _chips(bit_index, block_size)
        yes = 0
        no = 0
        for repeat in range(repeats):
            start = (bit_index * repeats + repeat) * block_size
            if start + block_size > len(mono):
                break
            energy = 0.0
            correlation = 0.0
            for offset in range(block_size):
                value = mono[start + offset]
                energy += value * value
                correlation += value * chips[offset]
            rms = math.sqrt(energy / block_size)
            normalized = correlation / block_size / max(rms, 0.5)
            if normalized > 0:
                yes += 1
            else:
                no += 1
        bits.append(1 if yes > no else 0)
    payload = _bits_to_payload(bits)
    if len(payload) != PAYLOAD_BYTES:
        return None
    raw, checksum = payload[:TOKEN_BYTES], payload[TOKEN_BYTES]
    if (zlib.crc32(raw) & 0xFF) != checksum:
        return None
    return raw


def extract_wav_watermark(wav_bytes: bytes) -> str | None:
    """Extract a watermark token from a PCM16 WAV, or None when no valid mark is present."""
    parsed = _parse_wav(wav_bytes)
    if parsed is None:
        return None
    _params, channels = parsed
    total_frames = len(channels[0])
    layout = _choose_layout(total_frames)
    if layout is None:
        return None
    block_size, repeats = layout
    mono = _mono(channels)
    raw = _decode_layout(mono, block_size, repeats)
    if raw is not None:
        return raw.hex()
    # A re-saved/trimmed clip may use another block layout; try the remaining candidates.
    for candidate in BLOCK_CANDIDATES:
        if candidate == block_size or total_frames < TOTAL_BITS * candidate:
            continue
        alt_repeats = max(1, min(MAX_REPEATS, total_frames // (TOTAL_BITS * candidate)))
        raw = _decode_layout(mono, candidate, alt_repeats)
        if raw is not None:
            return raw.hex()
    return None


def unique_token(session: Session | None = None) -> str:
    for _ in range(8):
        token = new_watermark_token()
        if session is None or session.get(WatermarkRecord, token) is None:
            return token
    return new_watermark_token()


def record_watermark(
    session: Session,
    token: str,
    *,
    content_type: str,
    content_id: str,
    persona_id: str | None = None,
    label: str = WATERMARK_LABEL,
) -> WatermarkRecord:
    row = session.get(WatermarkRecord, token)
    if row is None:
        row = WatermarkRecord(
            token=token,
            scheme=WATERMARK_SCHEME,
            label=label[:120],
            content_type=content_type[:32],
            content_id=content_id[:64],
            persona_id=persona_id,
        )
        session.add(row)
        session.flush()
    return row


def watermark_wav_audio(
    session: Session,
    wav_bytes: bytes,
    *,
    content_type: str,
    content_id: str,
    persona_id: str | None = None,
    label: str = WATERMARK_LABEL,
) -> bytes:
    """Embed a fresh registered watermark in WAV bytes; return input unchanged if too short."""
    token = unique_token(session)
    watermarked = embed_wav_watermark(wav_bytes, token)
    if watermarked is None:
        return wav_bytes
    record_watermark(
        session,
        token,
        content_type=content_type,
        content_id=content_id,
        persona_id=persona_id,
        label=label,
    )
    return watermarked


def watermark_record_read(record: WatermarkRecord) -> dict[str, Any]:
    created = record.created_at
    if created is not None and created.tzinfo is None:
        from datetime import UTC

        created = created.replace(tzinfo=UTC)
    return {
        "token": record.token,
        "scheme": record.scheme,
        "label": record.label,
        "content_type": record.content_type,
        "content_id": record.content_id,
        "persona_id": record.persona_id,
        "created_at": created.isoformat(timespec="seconds") if created else None,
    }
