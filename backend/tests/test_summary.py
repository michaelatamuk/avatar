from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.llm import ChatMessage


class SummaryLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self) -> None:
        self.main_calls: list[list[ChatMessage]] = []
        self.summary_calls: list[list[ChatMessage]] = []

    def complete(self, messages: list[ChatMessage]) -> str:
        system = messages[0].content if messages else ""
        if "running summary" in system:
            self.summary_calls.append(messages)
            return f"Compact summary #{len(self.summary_calls)}: user likes tea."
        self.main_calls.append(messages)
        return f"Reply {len(self.main_calls)}"


def test_long_conversation_uses_rolling_summary(tmp_path: Path) -> None:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        context_messages=4,
        auto_memory=False,
        _env_file=None,  # type: ignore[call-arg]
    )
    app = create_app(settings)
    llm = SummaryLLM()
    app.state.llm = llm
    with TestClient(app) as client:
        persona_id = next(
            p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"
        )
        conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        url = f"/api/conversations/{conversation['id']}/messages"

        # Three turns = 6 messages > context_messages (4): the third turn triggers a summary.
        for index in range(1, 4):
            response = client.post(url, json={"content": f"User message {index}"})
            assert response.status_code == 200
        assert len(llm.summary_calls) == 1
        first_summary_prompt = llm.summary_calls[0][1].content
        assert "User message 1" in first_summary_prompt
        assert "User message 2" not in first_summary_prompt
        system_third = llm.main_calls[2][0].content
        assert "Summary of earlier conversation:" in system_third
        assert "Compact summary #1" in system_third
        # Only the last 4 messages are sent as chat turns; older ones live in the summary.
        assert [m.content for m in llm.main_calls[2][1:]] == [
            "Reply 1",
            "User message 2",
            "Reply 2",
            "User message 3",
        ]

        # The fourth turn merges the previous summary with the newly aged-out messages.
        client.post(url, json={"content": "User message 4"})
        assert len(llm.summary_calls) == 2
        second_prompt = llm.summary_calls[1][1].content
        assert "Previous summary:" in second_prompt
        assert "Compact summary #1" in second_prompt
        assert "User message 2" in second_prompt
        assert "Summary of earlier conversation:" in llm.main_calls[3][0].content
        assert "Compact summary #2" in llm.main_calls[3][0].content

        # A short conversation never calls the summarizer.
        fresh = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        before = len(llm.summary_calls)
        client.post(f"/api/conversations/{fresh['id']}/messages", json={"content": "Hi"})
        assert len(llm.summary_calls) == before
        assert client.get("/api/audit").status_code == 200


def test_mock_provider_skips_summarizer(client: TestClient) -> None:
    """The built-in mock provider keeps conversations working without extra summary calls."""
    persona_id = next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova")
    conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
    url = f"/api/conversations/{conversation['id']}/messages"
    for index in range(4):
        assert client.post(url, json={"content": f"Message {index}"}).status_code == 200
