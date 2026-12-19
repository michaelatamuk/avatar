from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _client(tmp_path: Path) -> TestClient:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    return TestClient(create_app(settings))


def test_conversation_search_matches_messages_case_insensitively(tmp_path: Path) -> None:
    client = _client(tmp_path)
    with client:
        persona_id = next(
            p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"
        )
        first = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        assert (
            client.post(
                f"/api/conversations/{first['id']}/messages",
                json={"content": "The Solar Panel warranty question"},
            ).status_code
            == 200
        )
        second = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        assert (
            client.post(
                f"/api/conversations/{second['id']}/messages",
                json={"content": "A completely unrelated recipe note"},
            ).status_code
            == 200
        )

        results = client.get("/api/conversations/search?q=solar%20panel&limit=5").json()
        assert results
        top = results[0]
        assert top["conversation_id"] == first["id"]
        assert top["persona_id"] == persona_id
        assert top["role"] in {"user", "assistant"}
        assert "Solar Panel warranty" in top["snippet"]
        assert any(item["role"] == "user" for item in results)
        assert top["title"] == "The Solar Panel warranty question"
        assert all(item["conversation_id"] != second["id"] for item in results)
        assert len(results) <= 5

        limited = client.get("/api/conversations/search?q=solar&limit=1").json()
        assert len(limited) == 1
        assert client.get("/api/conversations/search?q=%20%20").status_code == 422
        assert client.get("/api/conversations/search?q=").status_code == 422
        assert client.get("/api/conversations/search?q=solar&limit=0").status_code == 422
        assert client.get("/api/conversations/search?q=solar&limit=51").status_code == 422
        assert client.get("/api/conversations/search?q=nomatchxyz").json() == []
