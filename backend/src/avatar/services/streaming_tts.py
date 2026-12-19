"""Sentence-chunked streaming TTS helpers for faster first audio (A8)."""

from __future__ import annotations

import re
from typing import Any

DEFAULT_MAX_CHARS = 180
DEFAULT_FIRST_CHARS = 90
SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+")
CLAUSE_SPLIT = re.compile(r"(?<=[,;:])\s+")


def _split_long(sentence: str, max_chars: int) -> list[str]:
    cleaned = " ".join(sentence.split())
    if len(cleaned) <= max_chars:
        return [cleaned] if cleaned else []
    clauses = [part.strip() for part in CLAUSE_SPLIT.split(cleaned) if part.strip()]
    pieces: list[str] = []
    for clause in clauses:
        if len(clause) <= max_chars:
            pieces.append(clause)
            continue
        words = clause.split()
        current = ""
        for word in words:
            probe = f"{current} {word}".strip()
            if len(probe) <= max_chars:
                current = probe
            else:
                if current:
                    pieces.append(current)
                current = word
        if current:
            pieces.append(current)
    merged: list[str] = []
    for piece in pieces:
        if merged and len(merged[-1]) + 1 + len(piece) <= max_chars:
            merged[-1] = f"{merged[-1]} {piece}"
        else:
            merged.append(piece)
    return merged


def split_streaming_chunks(
    text: str,
    *,
    max_chars: int = DEFAULT_MAX_CHARS,
    first_chars: int = DEFAULT_FIRST_CHARS,
) -> list[str]:
    """Split text into short first chunk and sentence-sized follow-up chunks."""
    cleaned = " ".join(text.split())
    if not cleaned:
        raise ValueError("Text cannot be empty")
    if max_chars < 20 or first_chars < 20:
        raise ValueError("Chunk sizes must be at least 20 characters")
    if first_chars > max_chars:
        raise ValueError("first_chars cannot exceed max_chars")
    raw_chunks: list[str] = []
    for sentence in SENTENCE_SPLIT.split(cleaned):
        sentence = sentence.strip()
        if not sentence:
            continue
        raw_chunks.extend(_split_long(sentence, max_chars))
    if not raw_chunks:
        raise ValueError("Text cannot be empty")
    first_parts = _split_long(raw_chunks[0], first_chars)
    chunks: list[str] = []
    if len(first_parts) > 1:
        chunks.append(first_parts[0])
        rest = first_parts[1:] + raw_chunks[1:]
    else:
        chunks.append(raw_chunks[0])
        rest = raw_chunks[1:]
    for piece in rest:
        if len(chunks) == 1:
            if len(chunks[0]) + 1 + len(piece) <= first_chars:
                chunks[0] = f"{chunks[0]} {piece}"
            else:
                chunks.append(piece)
        elif len(chunks[-1]) + 1 + len(piece) <= max_chars:
            chunks[-1] = f"{chunks[-1]} {piece}"
        else:
            chunks.append(piece)
    return chunks


def chunk_metrics(chunks: list[str], *, max_chars: int = DEFAULT_MAX_CHARS) -> dict[str, Any]:
    return {
        "chunk_count": len(chunks),
        "characters": sum(len(chunk) for chunk in chunks),
        "first_chunk_chars": len(chunks[0]) if chunks else 0,
        "max_chunk_chars": max((len(chunk) for chunk in chunks), default=0),
        "configured_max_chars": max_chars,
    }
