from __future__ import annotations

import json

from fastapi.testclient import TestClient


def _conversation_with_messages(client: TestClient) -> tuple[str, str]:
    persona = client.get("/api/personas").json()[0]
    conversation = client.post("/api/conversations", json={"persona_id": persona["id"]}).json()
    client.post(
        f"/api/conversations/{conversation['id']}/messages", json={"content": "Hi there, coach"}
    )
    return str(conversation["id"]), str(persona["name"])


def test_conversation_export_markdown_text_and_json(client: TestClient) -> None:
    conversation_id, persona_name = _conversation_with_messages(client)

    markdown = client.get(f"/api/conversations/{conversation_id}/export?format=md")
    assert markdown.status_code == 200
    assert markdown.headers["content-type"].startswith("text/markdown")
    assert "attachment" in markdown.headers["content-disposition"]
    assert "# Hi there, coach" in markdown.text
    assert f"**Persona:** {persona_name}" in markdown.text
    assert "AI-generated content" in markdown.text
    assert "Hi there, coach" in markdown.text

    text = client.get(f"/api/conversations/{conversation_id}/export?format=txt")
    assert text.status_code == 200
    assert text.headers["content-type"].startswith("text/plain")
    assert "You:" in text.text and f"{persona_name}:" in text.text

    data = client.get(f"/api/conversations/{conversation_id}/export?format=json")
    assert data.status_code == 200
    body = json.loads(data.text)
    assert body["title"] == "Hi there, coach"
    assert body["persona"]["name"] == persona_name
    assert body["label"] == "AI-generated content"
    assert [m["role"] for m in body["messages"]] == ["user", "assistant"]

    bad = client.get(f"/api/conversations/{conversation_id}/export?format=pdf")
    assert bad.status_code == 422
    missing = client.get("/api/conversations/missing/export")
    assert missing.status_code == 404
