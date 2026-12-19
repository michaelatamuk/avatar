from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.llm import ChatMessage
from avatar.services.memory import parse_fact_lines


class MemoryFakeLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self, extraction: str = "- Likes green tea\n- Has a cat named Mochi") -> None:
        self.extraction = extraction
        self.calls: list[str] = []

    def complete(self, messages: list[ChatMessage]) -> str:
        system = messages[0].content if messages else ""
        self.calls.append(system)
        if "durable facts" in system:
            return self.extraction
        return "That sounds lovely!"


def _client_with_llm(tmp_path: Path, llm: MemoryFakeLLM) -> tuple[TestClient, MemoryFakeLLM]:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=True,
        memory_proposals=False,
        _env_file=None,  # type: ignore[call-arg]
    )
    app = create_app(settings)
    app.state.llm = llm
    return TestClient(app), llm


def _persona_id(client: TestClient, name: str) -> str:
    return next(p["id"] for p in client.get("/api/personas").json() if p["name"] == name)


def test_parse_fact_lines_bounds_and_dedupes() -> None:
    assert parse_fact_lines("NONE") == []
    parsed = parse_fact_lines(
        "- Likes green tea\n- likes green tea\n* \n1. Works as a nurse\n- extra fact ignored\n"
    )
    assert parsed == ["Likes green tea", "Works as a nurse"]
    long_line = "- " + "x" * 300
    assert parse_fact_lines(long_line) == []


def test_chat_extracts_memories_in_background(tmp_path: Path) -> None:
    llm = MemoryFakeLLM()
    client, _ = _client_with_llm(tmp_path, llm)
    with client:
        persona_id = _persona_id(client, "Nova")
        conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        response = client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "I love green tea and I have a cat named Mochi."},
        )
        assert response.status_code == 200
        assert any("durable facts" in system for system in llm.calls)
        memories = client.get(f"/api/personas/{persona_id}/memories").json()
        contents = [m["content"] for m in memories]
        assert "Likes green tea" in contents
        assert "Has a cat named Mochi" in contents

        # A second identical extraction must not duplicate existing facts.
        client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "Still love green tea."},
        )
        memories_again = client.get(f"/api/personas/{persona_id}/memories").json()
        assert [m["content"] for m in memories_again].count("Likes green tea") == 1


def test_auto_memory_skipped_for_assistant_and_mock(tmp_path: Path) -> None:
    llm = MemoryFakeLLM()
    client, _ = _client_with_llm(tmp_path, llm)
    with client:
        # Assistant mode is not enabled with the mock provider path in this setup; but even for
        # a model-backed assistant persona auto extraction is skipped. Use presenter here: no
        # extraction prompt should be sent for non companion/coach modes.
        persona_id = _persona_id(client, "Lyra")
        conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "Write a short speech."},
        )
        assert not any("durable facts" in system for system in llm.calls)
        assert client.get(f"/api/personas/{persona_id}/memories").json() == []
