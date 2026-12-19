"""Optional local embedding tier for knowledge RAG (plan C9).

Defaults to SQLite FTS5 only. When ``AVATAR_EMBEDDING_URL`` is set, chunk and query vectors are
requested from a local OpenAI-compatible or Ollama endpoint (llama.cpp server, Ollama,
infinity, ...), stored as JSON on each chunk and blended with BM25 at retrieval time. Any
embedding failure falls back silently to keyword search.
"""

from __future__ import annotations

import json
import math
from typing import Any

import httpx

from avatar.config import Settings

EMBEDDING_TIMEOUT_SECONDS = 20.0
EMBEDDING_BATCH_SIZE = 32


def embeddings_configured(settings: Settings) -> bool:
    return bool(settings.embedding_url.strip() and settings.embedding_model.strip())


def embedding_status(settings: Settings) -> dict[str, Any]:
    configured = embeddings_configured(settings)
    return {
        "configured": configured,
        "model": settings.embedding_model.strip() if configured else "",
        "provider": "openai-compatible/ollama" if configured else "sqlite-fts5",
    }


def _endpoint_candidates(base_url: str) -> list[tuple[str, str]]:
    base = base_url.strip().rstrip("/")
    if base.endswith("/embeddings"):
        return [("openai", base)]
    if base.endswith("/api/embed"):
        return [("ollama", base)]
    candidates = [("openai", f"{base}/embeddings")]
    if not base.endswith("/v1"):
        candidates.append(("ollama", f"{base}/api/embed"))
    return candidates


def _parse_embeddings(body: Any, expected: int, kind: str) -> list[list[float]] | None:
    if not isinstance(body, dict):
        return None
    raw_items: Any = None
    if kind == "openai":
        data = body.get("data")
        if isinstance(data, list):
            ordered = sorted(
                data,
                key=lambda item: (
                    int(item.get("index", 0))
                    if isinstance(item, dict) and isinstance(item.get("index", 0), int)
                    else 0
                ),
            )
            raw_items = [
                item.get("embedding") if isinstance(item, dict) else None for item in ordered
            ]
    else:
        if isinstance(body.get("embeddings"), list):
            raw_items = body["embeddings"]
        elif isinstance(body.get("embedding"), list):
            raw_items = [body["embedding"]]
    if not isinstance(raw_items, list) or len(raw_items) != expected:
        return None
    vectors: list[list[float]] = []
    for item in raw_items:
        if not isinstance(item, list) or not item:
            return None
        try:
            vector = [float(value) for value in item]
        except (TypeError, ValueError):
            return None
        if not all(math.isfinite(value) for value in vector):
            return None
        vectors.append(vector)
    return vectors


def _embed_batch(settings: Settings, texts: list[str]) -> list[list[float]] | None:
    headers = {"Content-Type": "application/json"}
    api_key = settings.embedding_api_key.strip()
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    payload = {"model": settings.embedding_model.strip(), "input": texts}
    for kind, url in _endpoint_candidates(settings.embedding_url):
        try:
            with httpx.Client(timeout=EMBEDDING_TIMEOUT_SECONDS) as client:
                response = client.post(url, json=payload, headers=headers)
        except httpx.HTTPError:
            continue
        if response.status_code != 200:
            continue
        try:
            body = response.json()
        except ValueError:
            continue
        vectors = _parse_embeddings(body, len(texts), kind)
        if vectors is not None:
            return vectors
    return None


def embed_texts(
    settings: Settings, texts: list[str], batch_size: int = EMBEDDING_BATCH_SIZE
) -> list[list[float]] | None:
    """Return one vector per text, or None when the optional endpoint is unavailable."""
    if not texts or not embeddings_configured(settings):
        return None
    size = max(1, batch_size)
    vectors: list[list[float]] = []
    for start in range(0, len(texts), size):
        batch = texts[start : start + size]
        batch_vectors = _embed_batch(settings, batch)
        if batch_vectors is None:
            return None
        vectors.extend(batch_vectors)
    return vectors


def encode_embedding(vector: list[float]) -> str:
    return json.dumps(vector, separators=(",", ":"))


def decode_embedding(raw: str | None) -> list[float] | None:
    if not raw:
        return None
    try:
        value = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(value, list) or not value:
        return None
    try:
        return [float(item) for item in value]
    except (TypeError, ValueError):
        return None


def cosine_similarity(left: list[float], right: list[float]) -> float:
    if len(left) != len(right) or not left:
        return 0.0
    dot = sum(a * b for a, b in zip(left, right, strict=True))
    left_norm = math.sqrt(sum(a * a for a in left))
    right_norm = math.sqrt(sum(b * b for b in right))
    if left_norm == 0.0 or right_norm == 0.0:
        return 0.0
    return dot / (left_norm * right_norm)
