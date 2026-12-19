from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from avatar.app import create_app
from avatar.config import Settings
from avatar.models import KnowledgeChunk, Persona
from avatar.services.embeddings import embed_texts
from avatar.services.knowledge import build_knowledge_addendum

TOPICS = [
    ("feline", "cat", "kitten", "purr", "кот", "кошка"),
    ("rocket", "space", "orbit", "launch", "spacecraft"),
    ("solar", "warranty", "panel", "inverter", "energy"),
    ("recipe", "cook", "kitchen", "food"),
]


def _embedding_for(text_value: str) -> list[float]:
    lowered = text_value.lower()
    vector = [0.05, 0.05, 0.05, 0.05, 0.05]
    for index, keywords in enumerate(TOPICS):
        if any(word in lowered for word in keywords):
            vector[index] = 1.0
    return vector


class _EmbeddingHandler(BaseHTTPRequestHandler):
    server_version = "TestEmbed/1.0"

    def do_POST(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        state = self.server.state  # type: ignore[attr-defined]
        length = int(self.headers.get("content-length", "0") or 0)
        body = json.loads(self.rfile.read(length) or b"{}")
        inputs = body.get("input") or []
        if not isinstance(inputs, list):
            inputs = [inputs]
        state["requests"].append(
            {
                "path": self.path,
                "auth": self.headers.get("authorization"),
                "model": body.get("model"),
                "count": len(inputs),
            }
        )
        if state["fail"]:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(b'{"error":"unavailable"}')
            return
        mode = state["mode"]
        vectors = [_embedding_for(str(item)) for item in inputs]
        if self.path.endswith("/api/embed") and mode == "ollama":
            payload: dict[str, Any] = {"model": body.get("model"), "embeddings": vectors}
        elif self.path.endswith("/embeddings") and mode != "ollama":
            payload = {
                "object": "list",
                "data": [
                    {"object": "embedding", "index": index, "embedding": vector}
                    for index, vector in enumerate(vectors)
                ],
                "model": body.get("model"),
            }
        else:
            self.send_response(404)
            self.end_headers()
            return
        data = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        return


@pytest.fixture()
def embedding_server() -> Any:
    state: dict[str, Any] = {"requests": [], "fail": False, "mode": "openai"}
    server = ThreadingHTTPServer(("127.0.0.1", 0), _EmbeddingHandler)
    server.state = state  # type: ignore[attr-defined]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield server, state
    finally:
        server.shutdown()
        server.server_close()


def _client(tmp_path: Path, **extra: object) -> tuple[TestClient, Settings]:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(extra)
    settings = Settings(**values)  # type: ignore[arg-type]
    app = create_app(settings)
    return TestClient(app), settings


def _persona_id(client: TestClient) -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"))


def _upload(client: TestClient, persona_id: str, filename: str, text_value: str) -> None:
    response = client.post(
        f"/api/personas/{persona_id}/knowledge",
        files={"file": (filename, text_value.encode("utf-8"), "text/plain")},
    )
    assert response.status_code == 201, response.text


def test_embedding_status_and_openai_compatible_hybrid_search(
    tmp_path: Path, embedding_server: Any
) -> None:
    server, state = embedding_server
    base = f"http://127.0.0.1:{server.server_port}/v1"
    client, settings = _client(
        tmp_path,
        embedding_url=base,
        embedding_model="test-embed",
        embedding_api_key="secret-token",
    )
    with client:
        status = client.get("/api/knowledge/status")
        assert status.status_code == 200
        assert status.json() == {
            "configured": True,
            "model": "test-embed",
            "provider": "openai-compatible/ollama",
        }
        persona_id = _persona_id(client)
        _upload(
            client,
            persona_id,
            "cats.txt",
            "A feline companion purrs softly beside the window every morning.",
        )
        _upload(
            client,
            persona_id,
            "space.txt",
            "Rocket launches into orbit above the clouds every week.",
        )
        _upload(
            client,
            persona_id,
            "solar.txt",
            "Solar panel warranty lasts 25 years with free inverter checks.",
        )
        assert state["requests"]
        assert all(item["path"].endswith("/embeddings") for item in state["requests"])
        assert {item["auth"] for item in state["requests"]} == {"Bearer secret-token"}
        assert {item["model"] for item in state["requests"]} == {"test-embed"}

        with client.app.state.session_factory() as session:  # type: ignore[attr-defined]
            chunks = list(session.scalars(select(KnowledgeChunk)))
            assert chunks and all(chunk.embedding for chunk in chunks)
            stored_vectors = [json.loads(str(chunk.embedding)) for chunk in chunks]
            assert all(len(vector) == 5 for vector in stored_vectors)

            # Semantic-only match: no shared keywords between query and the feline chunk.
            semantic = client.post(
                f"/api/personas/{persona_id}/knowledge/search",
                json={"query": "cat", "limit": 3},
            )
            assert semantic.status_code == 200
            results = semantic.json()["results"]
            assert results[0]["filename"] == "cats.txt"
            assert results[0]["retrieval"] == "semantic"
            assert results[0]["score"] > 0.4
            assert all(item["score"] < results[0]["score"] for item in results[1:])

            hybrid = client.post(
                f"/api/personas/{persona_id}/knowledge/search",
                json={"query": "solar warranty", "limit": 3},
            ).json()["results"]
            assert hybrid[0]["filename"] == "solar.txt"
            assert hybrid[0]["retrieval"] == "hybrid"
            assert 0.0 < hybrid[0]["score"] <= 1.0
            assert "25 years" in hybrid[0]["excerpt"]

            persona = session.get(Persona, persona_id)
            assert persona is not None
            persona.knowledge_enabled = True
            session.commit()
            addendum = build_knowledge_addendum(session, settings, persona, "cat")
            assert "feline companion" in addendum
            assert "[cats.txt]" in addendum or "cats.txt (chunk" in addendum

        # Batched embedding requests (32 texts per call).
        state["requests"].clear()
        vectors = embed_texts(settings, ["cat"] * 40)
        assert vectors is not None and len(vectors) == 40
        assert [item["count"] for item in state["requests"]] == [32, 8]


def test_ollama_native_endpoint_fallback(tmp_path: Path, embedding_server: Any) -> None:
    server, state = embedding_server
    state["mode"] = "ollama"
    base = f"http://127.0.0.1:{server.server_port}"
    client, _settings = _client(
        tmp_path,
        embedding_url=base,
        embedding_model="qwen3-embedding:0.6b",
    )
    with client:
        persona_id = _persona_id(client)
        _upload(
            client,
            persona_id,
            "kittens.txt",
            "A small kitten purrs on the sofa while the rain falls outside.",
        )
        paths = [item["path"] for item in state["requests"]]
        assert "/embeddings" in paths and "/api/embed" in paths
        assert {item["model"] for item in state["requests"]} == {"qwen3-embedding:0.6b"}
        search = client.post(
            f"/api/personas/{persona_id}/knowledge/search",
            json={"query": "кот", "limit": 3},
        ).json()["results"]
        assert search and search[0]["filename"] == "kittens.txt"
        assert search[0]["retrieval"] == "semantic"


def test_embedding_failure_falls_back_to_fts_and_unconfigured_default(
    tmp_path: Path, embedding_server: Any
) -> None:
    server, state = embedding_server
    state["fail"] = True
    base = f"http://127.0.0.1:{server.server_port}/v1"
    client, _settings = _client(tmp_path / "failing", embedding_url=base)
    with client:
        persona_id = _persona_id(client)
        _upload(
            client,
            persona_id,
            "solar.txt",
            "Solar panel warranty lasts 25 years with free inverter checks.",
        )
        with client.app.state.session_factory() as session:  # type: ignore[attr-defined]
            chunks = list(session.scalars(select(KnowledgeChunk)))
            assert chunks and all(chunk.embedding is None for chunk in chunks)
        search = client.post(
            f"/api/personas/{persona_id}/knowledge/search",
            json={"query": "solar warranty", "limit": 3},
        )
        assert search.status_code == 200
        results = search.json()["results"]
        assert results and results[0]["filename"] == "solar.txt"
        assert results[0]["retrieval"] == "fts"
        assert "25 years" in results[0]["excerpt"]
    client.close()

    default_client, _default_settings = _client(tmp_path / "default")
    with default_client:
        status = default_client.get("/api/knowledge/status").json()
        assert status == {
            "configured": False,
            "model": "",
            "provider": "sqlite-fts5",
        }
        persona_id = _persona_id(default_client)
        _upload(
            default_client,
            persona_id,
            "cats.txt",
            "A feline companion purrs softly beside the window every morning.",
        )
        with default_client.app.state.session_factory() as session:  # type: ignore[attr-defined]
            chunks = list(session.scalars(select(KnowledgeChunk)))
            assert chunks and all(chunk.embedding is None for chunk in chunks)
        # Without embeddings, a semantic-only query finds nothing via FTS5.
        empty = default_client.post(
            f"/api/personas/{persona_id}/knowledge/search",
            json={"query": "cat", "limit": 3},
        ).json()["results"]
        assert empty == []
        keyword = default_client.post(
            f"/api/personas/{persona_id}/knowledge/search",
            json={"query": "feline", "limit": 3},
        ).json()["results"]
        assert keyword and keyword[0]["filename"] == "cats.txt"
        assert keyword[0]["retrieval"] == "fts"
