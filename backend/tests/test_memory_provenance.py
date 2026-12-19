from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.llm import ChatMessage


class ProvenanceLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self) -> None:
        self.calls: list[str] = []

    def complete(self, messages: list[ChatMessage]) -> str:
        system = messages[0].content if messages else ""
        self.calls.append(system)
        if "durable facts" in system:
            return "- Prefers short answers\n- Has a cat named Mochi"
        return "Noted!"


def _client(tmp_path: Path, llm: ProvenanceLLM | None = None) -> tuple[TestClient, ProvenanceLLM]:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=True,
        memory_proposals=False,
        _env_file=None,  # type: ignore[call-arg]
    )
    app = create_app(settings)
    fake = llm or ProvenanceLLM()
    app.state.llm = fake
    return TestClient(app), fake


def test_manual_memory_has_provenance_and_can_be_edited(tmp_path: Path) -> None:
    client, _ = _client(tmp_path)
    with client:
        persona_id = next(
            p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"
        )
        created = client.post(
            f"/api/personas/{persona_id}/memories",
            json={"content": "Prefers tea over coffee", "source_quote": "I usually drink tea"},
        )
        assert created.status_code == 201
        body = created.json()
        assert body["source_type"] == "manual"
        assert body["source_quote"] == "I usually drink tea"
        memory_id = body["id"]

        edited = client.patch(
            f"/api/personas/{persona_id}/memories/{memory_id}",
            json={"content": "Prefers green tea over coffee"},
        )
        assert edited.status_code == 200
        assert edited.json()["content"] == "Prefers green tea over coffee"
        assert edited.json()["source_quote"] == "I usually drink tea"

        empty = client.patch(
            f"/api/personas/{persona_id}/memories/{memory_id}", json={"content": "   "}
        )
        assert empty.status_code == 422
        missing = client.patch(
            f"/api/personas/{persona_id}/memories/missing", json={"content": "x"}
        )
        assert missing.status_code == 404

        audit = client.get("/api/audit").json()
        events = [entry["event"] for entry in audit]
        assert "memory_added" in events and "memory_edited" in events
        assert "Prefers green tea" not in str(audit)


def test_auto_memory_stores_source_quote_and_message_link(tmp_path: Path) -> None:
    client, _ = _client(tmp_path)
    with client:
        persona_id = next(
            p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"
        )
        conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        sent = client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "I prefer short answers and I have a cat named Mochi."},
        )
        assert sent.status_code == 200
        user_message_id = sent.json()["user_message"]["id"]
        memories = client.get(f"/api/personas/{persona_id}/memories").json()
        assert len(memories) == 2
        for memory in memories:
            assert memory["source_type"] == "auto"
            assert "short answers and I have a cat" in memory["source_quote"]
            assert memory["conversation_id"] == conversation["id"]
            assert memory["message_id"] == user_message_id

        # "Remember this" on a chat message stores a chat-sourced memory with its provenance.
        remembered = client.post(
            f"/api/conversations/{conversation['id']}/messages/{user_message_id}/remember"
        )
        assert remembered.status_code == 201
        body = remembered.json()
        assert body["source_type"] == "chat"
        assert body["conversation_id"] == conversation["id"]
        assert body["message_id"] == user_message_id
        assert body["source_quote"].startswith("I prefer short answers")
        duplicate = client.post(
            f"/api/conversations/{conversation['id']}/messages/{user_message_id}/remember"
        )
        assert duplicate.status_code == 200
        assert duplicate.json()["id"] == body["id"]
        bad = client.post(f"/api/conversations/{conversation['id']}/messages/missing/remember")
        assert bad.status_code == 404
        after = client.get(f"/api/personas/{persona_id}/memories").json()
        assert len(after) == 3


def test_memory_delete_single_and_forget_all(tmp_path: Path) -> None:
    client, _ = _client(tmp_path)
    with client:
        persona_id = next(
            p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"
        )
        first = client.post(f"/api/personas/{persona_id}/memories", json={"content": "One"}).json()
        client.post(f"/api/personas/{persona_id}/memories", json={"content": "Two"})
        deleted = client.delete(f"/api/personas/{persona_id}/memories/{first['id']}")
        assert deleted.status_code == 204
        remaining = client.get(f"/api/personas/{persona_id}/memories").json()
        assert [memory["content"] for memory in remaining] == ["Two"]

        cleared = client.delete(f"/api/personas/{persona_id}/memories")
        assert cleared.status_code == 204
        assert client.get(f"/api/personas/{persona_id}/memories").json() == []
        audit = client.get("/api/audit").json()
        cleared_events = [entry for entry in audit if entry["event"] == "memories_cleared"]
        assert cleared_events and cleared_events[0]["count"] == 1


def test_meta_exposes_auto_memory_flag(tmp_path: Path) -> None:
    client, _ = _client(tmp_path)
    with client:
        assert client.get("/api/meta").json()["capabilities"]["auto_memory"] is True
