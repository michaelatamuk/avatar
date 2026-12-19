from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.llm import ChatMessage


class CandidateLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self, facts: str = "- Prefers short answers\n- Has a cat named Mochi") -> None:
        self.facts = facts
        self.calls = 0

    def complete(self, messages: list[ChatMessage]) -> str:
        self.calls += 1
        system = messages[0].content if messages else ""
        if "durable facts" in system:
            return self.facts
        return "Noted!"


def _client(
    tmp_path: Path,
    llm: CandidateLLM | None = None,
    *,
    memory_proposals: bool = True,
    auto_memory: bool = True,
) -> tuple[TestClient, CandidateLLM]:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=auto_memory,
        memory_proposals=memory_proposals,
        _env_file=None,  # type: ignore[call-arg]
    )
    app = create_app(settings)
    fake = llm or CandidateLLM()
    app.state.llm = fake
    return TestClient(app), fake


def _nova(client: TestClient) -> str:
    return next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova")


def _chat(client: TestClient, persona_id: str, text: str) -> dict[str, object]:
    conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
    response = client.post(
        f"/api/conversations/{conversation['id']}/messages", json={"content": text}
    )
    assert response.status_code == 200
    return response.json()


def test_extraction_proposes_candidates_until_accepted_or_forgotten(tmp_path: Path) -> None:
    client, llm = _client(tmp_path)
    with client:
        persona_id = _nova(client)
        sent = _chat(client, persona_id, "I prefer short answers and I have a cat named Mochi.")
        user_message_id = sent["user_message"]["id"]  # type: ignore[index]
        conversation_id = sent["conversation"]["id"]  # type: ignore[index]

        # Nothing durable is saved automatically in proposal mode.
        assert client.get(f"/api/personas/{persona_id}/memories").json() == []
        candidates = client.get(f"/api/personas/{persona_id}/memory-candidates").json()
        assert [item["content"] for item in candidates] == [
            "Prefers short answers",
            "Has a cat named Mochi",
        ]
        for candidate in candidates:
            assert candidate["status"] == "pending"
            assert candidate["conversation_id"] == conversation_id
            assert candidate["message_id"] == user_message_id
            assert "short answers and I have a cat" in candidate["source_quote"]
        audit = client.get("/api/audit").json()
        assert any(
            entry["event"] == "memory_candidates_proposed" and entry.get("count") == 2
            for entry in audit
        )
        assert "Mochi" not in str(audit)

        # Repeating the same exchange does not propose duplicate pending candidates.
        _chat(client, persona_id, "I prefer short answers and I have a cat named Mochi.")
        assert len(client.get(f"/api/personas/{persona_id}/memory-candidates").json()) == 2

        # Accept the first candidate with an edit; provenance and source quote are preserved.
        first = candidates[0]
        accepted = client.post(
            f"/api/personas/{persona_id}/memory-candidates/{first['id']}/accept",
            json={"content": "Prefers very short answers"},
        )
        assert accepted.status_code == 200
        memory = accepted.json()
        assert memory["content"] == "Prefers very short answers"
        assert memory["source_type"] == "auto"
        assert memory["source_quote"] == first["source_quote"]
        assert memory["conversation_id"] == conversation_id
        assert memory["message_id"] == user_message_id
        again = client.post(f"/api/personas/{persona_id}/memory-candidates/{first['id']}/accept")
        assert again.status_code == 409

        # Accept the second without edits and without a request body.
        second = candidates[1]
        accepted_second = client.post(
            f"/api/personas/{persona_id}/memory-candidates/{second['id']}/accept"
        )
        assert accepted_second.status_code == 200
        assert accepted_second.json()["content"] == "Has a cat named Mochi"
        assert client.get(f"/api/personas/{persona_id}/memory-candidates").json() == []
        memories = client.get(f"/api/personas/{persona_id}/memories").json()
        assert [item["content"] for item in memories] == [
            "Prefers very short answers",
            "Has a cat named Mochi",
        ]

        # New facts can be forgotten individually without creating a memory.
        llm.facts = "- Works as a nurse\n- Drinks tea every morning"
        _chat(client, persona_id, "I am a nurse and I drink tea every morning.")
        new_candidates = client.get(f"/api/personas/{persona_id}/memory-candidates").json()
        assert [item["content"] for item in new_candidates] == [
            "Works as a nurse",
            "Drinks tea every morning",
        ]
        dismiss_id = new_candidates[0]["id"]
        assert (
            client.delete(f"/api/personas/{persona_id}/memory-candidates/{dismiss_id}").status_code
            == 204
        )
        assert (
            client.delete(f"/api/personas/{persona_id}/memory-candidates/{dismiss_id}").status_code
            == 409
        )
        remaining = client.get(f"/api/personas/{persona_id}/memory-candidates").json()
        assert [item["content"] for item in remaining] == ["Drinks tea every morning"]

        # Validation and ownership checks.
        blank = client.post(
            f"/api/personas/{persona_id}/memory-candidates/{remaining[0]['id']}/accept",
            json={"content": "   "},
        )
        assert blank.status_code == 422
        assert (
            client.post(f"/api/personas/{persona_id}/memory-candidates/missing/accept").status_code
            == 404
        )
        assert (
            client.delete(f"/api/personas/{persona_id}/memory-candidates/missing").status_code
            == 404
        )
        atlas = next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Atlas")
        assert (
            client.post(
                f"/api/personas/{atlas}/memory-candidates/{remaining[0]['id']}/accept"
            ).status_code
            == 404
        )
        assert client.get("/api/personas/missing/memory-candidates").status_code == 404

        audit = client.get("/api/audit").json()
        events = [entry["event"] for entry in audit]
        assert "memory_candidate_accepted" in events
        assert "memory_candidate_dismissed" in events
        assert "nurse" not in str(audit).lower() and "Mochi" not in str(audit)


def test_accept_links_existing_duplicate_memory(tmp_path: Path) -> None:
    client, llm = _client(tmp_path, CandidateLLM("- Has a cat named Mochi"))
    with client:
        persona_id = _nova(client)
        _chat(client, persona_id, "I have a cat named Mochi.")
        candidate = client.get(f"/api/personas/{persona_id}/memory-candidates").json()[0]
        manual = client.post(
            f"/api/personas/{persona_id}/memories", json={"content": "Has a cat named Mochi"}
        ).json()
        accepted = client.post(
            f"/api/personas/{persona_id}/memory-candidates/{candidate['id']}/accept"
        )
        assert accepted.status_code == 200
        assert accepted.json()["id"] == manual["id"]
        memories = client.get(f"/api/personas/{persona_id}/memories").json()
        assert len(memories) == 1


def test_forget_paths_clear_candidates_and_auto_save_fallback(tmp_path: Path) -> None:
    client, llm = _client(tmp_path, CandidateLLM("- Has a cat named Mochi"))
    with client:
        persona_id = _nova(client)
        _chat(client, persona_id, "I have a cat named Mochi.")
        assert len(client.get(f"/api/personas/{persona_id}/memory-candidates").json()) == 1
        summary = client.get(f"/api/personas/{persona_id}/data-summary").json()
        assert summary["counts"]["memory_candidates"] == 1

        cleared = client.delete(f"/api/personas/{persona_id}/memories")
        assert cleared.status_code == 204
        assert client.get(f"/api/personas/{persona_id}/memory-candidates").json() == []
        audit = client.get("/api/audit").json()
        cleared_event = next(entry for entry in audit if entry["event"] == "memories_cleared")
        assert cleared_event["candidates_cleared"] == 1

        # Privacy scoped forget with "memories" also removes pending candidates.
        llm.facts = "- Prefers short answers"
        _chat(client, persona_id, "I prefer short answers.")
        receipt = client.post(
            f"/api/personas/{persona_id}/forget", json={"scopes": ["memories"]}
        ).json()
        assert receipt["deleted"]["memory_candidates"] == 1
        assert client.get(f"/api/personas/{persona_id}/memory-candidates").json() == []

        # Forgetting conversations removes candidates that came from those chats.
        llm.facts = "- Has a cat named Mochi"
        _chat(client, persona_id, "I have a cat named Mochi.")
        receipt = client.post(
            f"/api/personas/{persona_id}/forget", json={"scopes": ["conversations"]}
        ).json()
        assert receipt["deleted"]["memory_candidates"] == 1
        assert client.get(f"/api/personas/{persona_id}/memory-candidates").json() == []
        assert client.get(f"/api/personas/{persona_id}/memories").json() == []

    # Legacy direct auto-save remains available when memory_proposals is off.
    legacy_client, _ = _client(tmp_path / "legacy", memory_proposals=False)
    with legacy_client:
        persona_id = _nova(legacy_client)
        _chat(legacy_client, persona_id, "I prefer short answers and I have a cat named Mochi.")
        assert legacy_client.get(f"/api/personas/{persona_id}/memory-candidates").json() == []
        memories = legacy_client.get(f"/api/personas/{persona_id}/memories").json()
        assert [item["content"] for item in memories] == [
            "Prefers short answers",
            "Has a cat named Mochi",
        ]
        meta = legacy_client.get("/api/meta").json()
        assert meta["capabilities"]["memory_proposals"] is False

    # With auto_memory off, neither candidates nor memories are created.
    off_client, _ = _client(tmp_path / "off", auto_memory=False)
    with off_client:
        persona_id = _nova(off_client)
        _chat(off_client, persona_id, "I have a cat named Mochi.")
        assert off_client.get(f"/api/personas/{persona_id}/memory-candidates").json() == []
        assert off_client.get(f"/api/personas/{persona_id}/memories").json() == []
