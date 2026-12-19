from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.llm import ChatMessage

HANDBOOK = (
    "Solar panel warranty is 25 years. Battery storage costs fell by 12 percent in Q3. "
    "Contact support at help@example.com for warranty claims and installation questions."
)


class CaptureLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self, reply: str = "The warranty is 25 years [1].") -> None:
        self.reply = reply
        self.calls: list[list[ChatMessage]] = []

    def complete(self, messages: list[ChatMessage]) -> str:
        self.calls.append(messages)
        return self.reply


def _client(tmp_path: Path) -> tuple[TestClient, CaptureLLM]:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=False,
        _env_file=None,  # type: ignore[call-arg]
    )
    app = create_app(settings)
    llm = CaptureLLM()
    app.state.llm = llm
    return TestClient(app), llm


def _persona(client: TestClient, *, knowledge: bool = True) -> str:
    created = client.post(
        "/api/personas",
        json={
            "name": "Ask Tester",
            "mode": "companion",
            "language": "en",
            "enabled_jobs": ["ask", "talk"],
            "knowledge_enabled": knowledge,
        },
    )
    assert created.status_code == 201, created.text
    return str(created.json()["id"])


def _upload(client: TestClient, persona_id: str, text: str = HANDBOOK, filename: str = "handbook.txt"):
    return client.post(
        f"/api/personas/{persona_id}/knowledge",
        files={"file": (filename, text.encode(), "text/plain")},
    )


def _ask(client: TestClient, persona_id: str, content: str, **extra: Any) -> dict[str, Any]:
    conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
    response = client.post(
        f"/api/conversations/{conversation['id']}/messages",
        json={"content": content, "workspace": "ask", **extra},
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_knowledge_search_returns_structured_metadata(tmp_path: Path) -> None:
    client, _llm = _client(tmp_path)
    try:
        persona_id = _persona(client)
        assert _upload(client, persona_id).status_code == 201
        search = client.post(
            f"/api/personas/{persona_id}/knowledge/search", json={"query": "solar warranty"}
        )
        assert search.status_code == 200
        result = search.json()["results"][0]
        assert result["document_id"]
        assert result["title"] == "handbook"
        assert result["filename"] == "handbook.txt"
        assert result["chunk_index"] == 0
        assert "solar panel warranty" in result["snippet"].lower()
        assert "score" in result and "retrieval" in result
    finally:
        client.close()


def test_grounded_answer_has_structured_sources_and_persists(tmp_path: Path) -> None:
    client, _llm = _client(tmp_path)
    try:
        persona_id = _persona(client)
        upload = _upload(client, persona_id)
        assert upload.status_code == 201
        document_id = upload.json()["id"]
        body = _ask(client, persona_id, "What is the solar panel warranty?")
        assistant = body["assistant_message"]
        assert assistant["grounding"] == "documents"
        assert len(assistant["sources"]) == 1
        source = assistant["sources"][0]
        assert source["index"] == 1
        assert source["document_id"] == document_id
        assert source["filename"] == "handbook.txt"
        assert "Solar panel warranty" in source["snippet"]
        assert source["chunk_index"] == 0

        detail = client.get(f"/api/conversations/{body['conversation']['id']}").json()
        stored = detail["messages"][1]
        assert stored["grounding"] == "documents"
        assert stored["sources"][0]["filename"] == "handbook.txt"
        assert stored["sources"][0]["title"] == "handbook"
    finally:
        client.close()


def test_grounding_none_when_documents_do_not_cover_and_general_mode(tmp_path: Path) -> None:
    client, llm = _client(tmp_path)
    try:
        persona_id = _persona(client)
        assert _upload(client, persona_id).status_code == 201
        no_cover = _ask(client, persona_id, "Tell me about quantum bananas")
        assistant = no_cover["assistant_message"]
        assert assistant["grounding"] == "none"
        assert assistant["sources"] == []
        prompt = llm.calls[-1][0].content
        assert "do not cover" in prompt
        assert "Do not guess from the documents" in prompt

        general = _ask(
            client, persona_id, "What is the solar panel warranty?", general_knowledge=True
        )
        assistant = general["assistant_message"]
        assert assistant["grounding"] == "general"
        assert assistant["sources"] == []
        assert "knowledge_excerpts" not in llm.calls[-1][0].content

        # A persona without knowledge enabled always answers in general mode.
        plain_id = _persona(client, knowledge=False)
        plain = _ask(client, plain_id, "Hello there")
        assert plain["assistant_message"]["grounding"] == "general"
    finally:
        client.close()


def test_suggested_questions_and_document_replace(tmp_path: Path) -> None:
    client, _llm = _client(tmp_path)
    try:
        persona_id = _persona(client)
        assert _upload(client, persona_id).status_code == 201
        empty = client.get(f"/api/personas/{persona_id}/suggested-questions").json()
        assert empty["questions"]
        assert any("handbook" in q.lower() for q in empty["questions"])

        conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        first = client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "What is the solar panel warranty?", "workspace": "ask"},
        ).json()
        old_title = first["assistant_message"]["sources"][0]["title"]

        docs = client.get(f"/api/personas/{persona_id}/knowledge").json()
        document_id = docs[0]["id"]
        updated_text = (
            "Return policy: every course bundle can be refunded within 30 days. "
            "Mentoring sessions are booked through the calendar page."
        )
        replaced = client.post(
            f"/api/personas/{persona_id}/knowledge/{document_id}/replace",
            files={"file": ("refund-policy.txt", updated_text.encode(), "text/plain")},
            data={"title": "Refund policy"},
        )
        assert replaced.status_code == 200, replaced.text
        assert replaced.json()["id"] == document_id
        assert replaced.json()["title"] == "Refund policy"
        assert replaced.json()["chunk_count"] >= 1

        old_search = client.post(
            f"/api/personas/{persona_id}/knowledge/search", json={"query": "solar warranty"}
        ).json()
        assert all("solar" not in item["excerpt"].lower() for item in old_search["results"])
        new_search = client.post(
            f"/api/personas/{persona_id}/knowledge/search", json={"query": "refund policy"}
        ).json()
        assert new_search["results"]
        assert new_search["results"][0]["filename"] == "refund-policy.txt"
        # Older stored citations keep the title they were saved with.
        detail = client.get(f"/api/conversations/{conversation['id']}").json()
        assert detail["messages"][1]["sources"][0]["title"] == old_title
    finally:
        client.close()


def test_note_provenance_roundtrip(tmp_path: Path) -> None:
    client, _llm = _client(tmp_path)
    try:
        note = client.post(
            "/api/notes",
            json={
                "content": "Warranty answer saved from Ask.",
                "conversation_id": "conv-source",
                "message_id": "msg-answer",
            },
        )
        assert note.status_code == 201
        body = note.json()
        assert body["conversation_id"] == "conv-source"
        assert body["message_id"] == "msg-answer"
        listed = client.get("/api/notes").json()
        assert listed[0]["conversation_id"] == "conv-source"
        fetched = client.get(f"/api/notes/{body['id']}").json()
        assert fetched["conversation_id"] == "conv-source"
        assert client.delete(f"/api/notes/{body['id']}").status_code == 204
    finally:
        client.close()
