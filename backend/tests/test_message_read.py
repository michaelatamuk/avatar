from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_get_single_conversation_message(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        conversation = client.post("/api/conversations", json={"persona_id": persona["id"]}).json()
        detail = client.get(f"/api/conversations/{conversation['id']}").json()
        assert detail["messages"] == []
        sent = client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "Hello single message"},
        )
        assert sent.status_code == 200
        user_id = sent.json()["user_message"]["id"]
        response = client.get(f"/api/conversations/{conversation['id']}/messages/{user_id}")
        assert response.status_code == 200
        body = response.json()
        assert body["id"] == user_id
        assert body["role"] == "user"
        assert body["content"] == "Hello single message"
        assert (
            client.get(f"/api/conversations/{conversation['id']}/messages/missing").status_code
            == 404
        )
        other = client.post("/api/conversations", json={"persona_id": persona["id"]}).json()
        assert client.get(f"/api/conversations/{other['id']}/messages/{user_id}").status_code == 404
