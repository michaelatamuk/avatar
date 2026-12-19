from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _client(tmp_path: Path) -> TestClient:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    return TestClient(create_app(settings))


def test_conversation_rename_normalizes_and_audits(tmp_path: Path) -> None:
    client = _client(tmp_path)
    with client:
        persona_id = next(
            p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"
        )
        conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        response = client.patch(
            f"/api/conversations/{conversation['id']}",
            json={"title": "  Quarterly   launch plan  "},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["title"] == "Quarterly launch plan"
        assert body["id"] == conversation["id"]
        listed = client.get("/api/conversations").json()
        assert any(item["title"] == "Quarterly launch plan" for item in listed)
        assert (
            client.patch(
                f"/api/conversations/{conversation['id']}", json={"title": "   "}
            ).status_code
            == 422
        )
        assert (
            client.patch(
                f"/api/conversations/{conversation['id']}", json={"title": "x" * 121}
            ).status_code
            == 422
        )
        assert client.patch("/api/conversations/missing", json={"title": "New"}).status_code == 404
        audit = client.get("/api/audit").json()
        event = next(
            entry
            for entry in audit
            if entry["event"] == "conversation_renamed"
            and entry.get("conversation_id") == conversation["id"]
        )
        assert event["characters"] == len("Quarterly launch plan")
        assert "title" not in event
