from __future__ import annotations

from dataclasses import dataclass, field

from fastapi.testclient import TestClient


def _persona_id(client: TestClient) -> str:
    return client.get("/api/personas").json()[0]["id"]


def test_conversation_chat_roundtrip_and_title(client: TestClient) -> None:
    persona_id = _persona_id(client)
    created = client.post("/api/conversations", json={"persona_id": persona_id})
    assert created.status_code == 201
    conversation = created.json()
    assert conversation["title"] == "New conversation"
    conversation_id = conversation["id"]

    reply = client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"content": "Hello Avatar, can you hear me?"},
    )
    assert reply.status_code == 200
    body = reply.json()
    assert body["user_message"]["role"] == "user"
    assert body["assistant_message"]["role"] == "assistant"
    assert "Hello Avatar" in body["assistant_message"]["content"]
    assert "mock" in body["assistant_message"]["content"]
    assert body["conversation"]["title"] == "Hello Avatar, can you hear me?"

    detail = client.get(f"/api/conversations/{conversation_id}").json()
    assert len(detail["messages"]) == 2
    assert detail["messages"][0]["role"] == "user"
    assert detail["messages"][1]["role"] == "assistant"

    listed = client.get("/api/conversations").json()
    assert any(c["id"] == conversation_id for c in listed)


def test_empty_message_and_unknown_ids(client: TestClient) -> None:
    persona_id = _persona_id(client)
    conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
        "id"
    ]
    empty = client.post(f"/api/conversations/{conversation_id}/messages", json={"content": ""})
    assert empty.status_code == 422
    missing = client.post("/api/conversations/does-not-exist/messages", json={"content": "hello"})
    assert missing.status_code == 404
    missing_persona = client.post("/api/conversations", json={"persona_id": "does-not-exist"})
    assert missing_persona.status_code == 404


def test_deleting_persona_cascades_conversations(client: TestClient) -> None:
    created = client.post(
        "/api/personas", json={"name": "Temp", "mode": "companion", "system_prompt": "Hi"}
    ).json()
    conversation_id = client.post("/api/conversations", json={"persona_id": created["id"]}).json()[
        "id"
    ]
    client.post(f"/api/conversations/{conversation_id}/messages", json={"content": "hello"})
    assert client.delete(f"/api/personas/{created['id']}").status_code == 204
    assert client.get(f"/api/conversations/{conversation_id}").status_code == 404


@dataclass
class CapturingLLM:
    name: str = "capture"
    model: str = "capture"
    is_mock: bool = False
    seen: list[list[tuple[str, str]]] = field(default_factory=list)

    def complete(self, messages) -> str:  # type: ignore[no-untyped-def]
        self.seen.append([(m.role, m.content) for m in messages])
        return "captured reply"


def test_context_includes_persona_memories_and_history(client: TestClient) -> None:
    persona = client.post(
        "/api/personas",
        json={
            "name": "Kai",
            "mode": "coach",
            "language": "ru",
            "system_prompt": "You are Kai.",
        },
    ).json()
    persona_id = persona["id"]
    assert (
        client.post(
            f"/api/personas/{persona_id}/memories", json={"content": "Likes tea"}
        ).status_code
        == 201
    )
    memories = client.get(f"/api/personas/{persona_id}/memories").json()
    assert len(memories) == 1
    memory_id = memories[0]["id"]

    llm = CapturingLLM()
    client.app.state.llm = llm  # type: ignore[attr-defined]
    client.app.state.settings.auto_memory = False  # type: ignore[attr-defined]
    conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
        "id"
    ]
    first = client.post(
        f"/api/conversations/{conversation_id}/messages", json={"content": "Hi there"}
    )
    assert first.status_code == 200
    second = client.post(
        f"/api/conversations/{conversation_id}/messages", json={"content": "Still here?"}
    )
    assert second.status_code == 200
    assert len(llm.seen) == 2
    system_content = llm.seen[-1][0][1]
    assert "You are Kai." in system_content
    assert "coach mode" in system_content
    assert "language code 'ru'" in system_content
    assert "Likes tea" in system_content
    roles = [role for role, _ in llm.seen[-1][1:]]
    assert roles == ["user", "assistant", "user"]

    assert client.delete(f"/api/personas/{persona_id}/memories/{memory_id}").status_code == 204
    assert client.get(f"/api/personas/{persona_id}/memories").json() == []
