from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_list_conversation_messages(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        nova = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        conversation = client.post("/api/conversations", json={"persona_id": nova["id"]}).json()
        cid = conversation["id"]
        assert client.get(f"/api/conversations/{cid}/messages").json() == []
        sent = client.post(
            f"/api/conversations/{cid}/messages", json={"content": "List my messages"}
        )
        assert sent.status_code == 200
        messages = client.get(f"/api/conversations/{cid}/messages").json()
        assert [item["role"] for item in messages] == ["user", "assistant"]
        assert messages[0]["content"] == "List my messages"
        assert client.get("/api/conversations/missing/messages").status_code == 404
