"""AIGC metadata label helpers for GB 45438-2025 Annex E (plan F9, first slice).

Annex E requires a file metadata field whose name or keyword contains ``AIGC`` and whose value
is a JSON string with seven keys: ``Label``, ``ContentProducer``, ``ProduceID``,
``ReservedCode1``, ``ContentPropagator``, ``PropagateID`` and ``ReservedCode2``. ``Label`` is
``"1"`` for generated content. The helpers below write and read that field in MP4 ``uuid``
boxes, PNG ``AIGC`` text chunks and WAV ``aigc`` RIFF chunks.
"""

from __future__ import annotations

import json
import os
import zlib
from typing import Any

AIGC_KEYWORD = "AIGC"
AIGC_SCHEME = "GB 45438-2025 Annex E"
AIGC_LABEL_GENERATED = "1"
AIGC_MP4_USER_TYPE = b"avatar-aigc-v1\x00\x00"
AIGC_WAV_CHUNK_ID = b"aigc"
DEFAULT_AIGC_PRODUCER = "Avatar self-hosted"
AIGC_REQUIRED_KEYS = (
    "Label",
    "ContentProducer",
    "ProduceID",
    "ReservedCode1",
    "ContentPropagator",
    "PropagateID",
    "ReservedCode2",
)
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_HEX_CHARS = set("0123456789abcdefABCDEF")


def build_aigc_metadata(
    manifest: dict[str, Any] | None = None,
    *,
    producer: str = "",
    produce_id: str = "",
    reserved_code: str = "",
) -> dict[str, str]:
    """Build the seven-key Annex E metadata object for generated content."""
    provider = (
        producer
        or os.environ.get("AVATAR_AIGC_PRODUCER", "")
        or os.environ.get("AIGC_PRODUCER", "")
        or DEFAULT_AIGC_PRODUCER
    ).strip()[:200] or DEFAULT_AIGC_PRODUCER
    source: dict[str, Any] = manifest if isinstance(manifest, dict) else {}
    raw_content = source.get("content")
    content: dict[str, Any] = raw_content if isinstance(raw_content, dict) else {}
    identifier = str(produce_id or content.get("id") or source.get("content_id") or "")
    raw_signature = source.get("signature")
    signature: dict[str, Any] = raw_signature if isinstance(raw_signature, dict) else {}
    reserved = (
        reserved_code or str(signature.get("value") or "") or str(content.get("sha256") or "")
    )
    return {
        "Label": AIGC_LABEL_GENERATED,
        "ContentProducer": provider,
        "ProduceID": identifier[:200],
        "ReservedCode1": reserved[:512],
        "ContentPropagator": provider,
        "PropagateID": identifier[:200],
        "ReservedCode2": "",
    }


def encode_aigc_metadata(metadata: dict[str, Any]) -> bytes:
    return json.dumps(metadata, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def parse_aigc_metadata(payload: bytes) -> dict[str, Any] | None:
    try:
        parsed = json.loads(payload.decode("utf-8").strip("\x00"))
    except (UnicodeDecodeError, ValueError):
        return None
    if not isinstance(parsed, dict):
        return None
    if isinstance(parsed.get("AIGC"), dict):
        parsed = parsed["AIGC"]
    if not isinstance(parsed, dict) or not all(key in parsed for key in AIGC_REQUIRED_KEYS):
        return None
    return {key: str(parsed.get(key, "")) for key in AIGC_REQUIRED_KEYS}


def is_sha256_hex(value: str) -> bool:
    return len(value) == 64 and all(char in _HEX_CHARS for char in value)


def verify_aigc_metadata(
    metadata: dict[str, Any] | None, expected_sha256: str = ""
) -> tuple[bool, str]:
    """Check Label and, when ReservedCode1 holds a SHA-256, the stripped media hash."""
    if metadata is None:
        return False, "No AIGC metadata label was found."
    if str(metadata.get("Label", "")) != AIGC_LABEL_GENERATED:
        return False, "The AIGC metadata does not mark this content as AI-generated."
    reserved = str(metadata.get("ReservedCode1", ""))
    if (
        reserved
        and is_sha256_hex(reserved)
        and expected_sha256
        and reserved.lower() != expected_sha256.lower()
    ):
        return False, "The media bytes do not match the hash in the AIGC metadata label."
    return True, "AIGC metadata label is valid."


# --- PNG ---------------------------------------------------------------------


def _png_chunks(data: bytes) -> list[tuple[bytes, bytes]] | None:
    if not data.startswith(PNG_SIGNATURE):
        return None
    chunks: list[tuple[bytes, bytes]] = []
    offset = 8
    while offset + 12 <= len(data):
        length = int.from_bytes(data[offset : offset + 4], "big")
        chunk_type = data[offset + 4 : offset + 8]
        end = offset + 12 + length
        if end > len(data):
            return None
        chunks.append((chunk_type, data[offset + 8 : offset + 8 + length]))
        offset = end
    if offset != len(data) or not chunks:
        return None
    return chunks


def _png_chunk(chunk_type: bytes, payload: bytes) -> bytes:
    return (
        len(payload).to_bytes(4, "big")
        + chunk_type
        + payload
        + zlib.crc32(chunk_type + payload).to_bytes(4, "big")
    )


def _itxt_payload(keyword: str, text_value: str) -> bytes:
    # keyword NUL, compression flag 0, compression method 0, empty language tag NUL,
    # empty translated keyword NUL, UTF-8 text.
    return keyword.encode("latin-1") + b"\x00\x00\x00\x00\x00" + text_value.encode("utf-8")


def _is_aigc_png_chunk(chunk_type: bytes, payload: bytes) -> bool:
    if chunk_type not in {b"iTXt", b"tEXt"}:
        return False
    return payload.partition(b"\x00")[0] == AIGC_KEYWORD.encode("latin-1")


def extract_aigc_from_png(data: bytes) -> dict[str, Any] | None:
    chunks = _png_chunks(data)
    if chunks is None:
        return None
    for chunk_type, payload in chunks:
        if not _is_aigc_png_chunk(chunk_type, payload):
            continue
        if chunk_type == b"iTXt":
            remainder = payload.partition(b"\x00")[2]
            if len(remainder) < 4:
                continue
            remainder = remainder[2:]  # compression flag + compression method
            _language, _, remainder = remainder.partition(b"\x00")
            _translated, _, text_bytes = remainder.partition(b"\x00")
        else:
            text_bytes = payload.partition(b"\x00")[2]
        metadata = parse_aigc_metadata(text_bytes)
        if metadata is not None:
            return metadata
    return None


def embed_aigc_in_png(data: bytes, metadata: dict[str, Any]) -> bytes:
    """Insert the AIGC ``iTXt`` chunk after IHDR (replacing any previous AIGC text chunk)."""
    chunks = _png_chunks(data)
    if chunks is None:
        return data
    encoded = _png_chunk(
        b"iTXt", _itxt_payload(AIGC_KEYWORD, encode_aigc_metadata(metadata).decode("utf-8"))
    )
    out = bytearray(PNG_SIGNATURE)
    inserted = False
    for chunk_type, payload in chunks:
        if _is_aigc_png_chunk(chunk_type, payload):
            continue
        out += _png_chunk(chunk_type, payload)
        if not inserted and chunk_type == b"IHDR":
            out += encoded
            inserted = True
    if not inserted:
        out += encoded
    return bytes(out)


def png_bytes_without_aigc(data: bytes) -> bytes:
    chunks = _png_chunks(data)
    if chunks is None:
        return data
    kept = [
        (chunk_type, payload)
        for chunk_type, payload in chunks
        if not _is_aigc_png_chunk(chunk_type, payload)
    ]
    if len(kept) == len(chunks):
        return data
    return PNG_SIGNATURE + b"".join(_png_chunk(chunk_type, payload) for chunk_type, payload in kept)


# --- WAV ---------------------------------------------------------------------


def _wav_chunks(data: bytes) -> list[tuple[bytes, bytes]] | None:
    if len(data) < 12 or data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        return None
    chunks: list[tuple[bytes, bytes]] = []
    offset = 12
    while offset + 8 <= len(data):
        chunk_id = data[offset : offset + 4]
        size = int.from_bytes(data[offset + 4 : offset + 8], "little")
        end = offset + 8 + size
        if end > len(data):
            return None
        chunks.append((chunk_id, data[offset + 8 : end]))
        offset = end + (size & 1)
    if offset > len(data) or not chunks:
        return None
    return chunks


def _wav_chunk_bytes(chunk_id: bytes, payload: bytes) -> bytes:
    padding = b"\x00" if len(payload) & 1 else b""
    return chunk_id + len(payload).to_bytes(4, "little") + payload + padding


def extract_aigc_from_wav(data: bytes) -> dict[str, Any] | None:
    chunks = _wav_chunks(data)
    if chunks is None:
        return None
    for chunk_id, payload in chunks:
        if chunk_id == AIGC_WAV_CHUNK_ID:
            metadata = parse_aigc_metadata(payload)
            if metadata is not None:
                return metadata
    return None


def embed_aigc_in_wav(data: bytes, metadata: dict[str, Any]) -> bytes:
    """Insert an ``aigc`` RIFF chunk before ``data`` (replacing any previous one)."""
    chunks = _wav_chunks(data)
    if chunks is None:
        return data
    payload = encode_aigc_metadata(metadata)
    out_chunks: list[bytes] = []
    inserted = False
    for chunk_id, chunk_payload in chunks:
        if chunk_id == AIGC_WAV_CHUNK_ID:
            continue
        if chunk_id == b"data" and not inserted:
            out_chunks.append(_wav_chunk_bytes(AIGC_WAV_CHUNK_ID, payload))
            inserted = True
        out_chunks.append(_wav_chunk_bytes(chunk_id, chunk_payload))
    if not inserted:
        out_chunks.append(_wav_chunk_bytes(AIGC_WAV_CHUNK_ID, payload))
    body = b"WAVE" + b"".join(out_chunks)
    return b"RIFF" + len(body).to_bytes(4, "little") + body


def wav_bytes_without_aigc(data: bytes) -> bytes:
    chunks = _wav_chunks(data)
    if chunks is None:
        return data
    kept = [(chunk_id, payload) for chunk_id, payload in chunks if chunk_id != AIGC_WAV_CHUNK_ID]
    if len(kept) == len(chunks):
        return data
    body = b"WAVE" + b"".join(_wav_chunk_bytes(chunk_id, payload) for chunk_id, payload in kept)
    return b"RIFF" + len(body).to_bytes(4, "little") + body
