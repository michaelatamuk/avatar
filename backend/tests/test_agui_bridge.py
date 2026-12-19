from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.agui import encode_sse, extract_user_text
from avatar.services.llm import ChatMessage, LLMError


class FailingLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def complete(self, messages: list[ChatMessage]) -> str:
        raise LLMError("provider offline")


def _client(tmp_path: Path) -> TestClient:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        _env_file=None,  # type: ignore[call-arg]
    )
    return TestClient(create_app(settings))


def _events(response) -> list[dict]:  # type: ignore[no-untyped-def]
    events = []
    for line in response.text.splitlines():
        if line.startswith("data: "):
            events.append(json.loads(line[6:]))
    return events


def test_agui_event_helpers_and_user_text_extraction() -> None:
    assert json.loads(encode_sse({"type": "RUN_STARTED"}).strip()[6:]) == {"type": "RUN_STARTED"}
    assert (
        extract_user_text(
            [
                {"role": "assistant", "content": "hi"},
                {"role": "user", "content": "  Hello  "},
            ]
        )
        == "Hello"
    )
    assert (
        extract_user_text(
            [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": "Part one"},
                        {"type": "image", "url": "ignored"},
                        {"type": "text", "text": "part two"},
                    ],
                }
            ]
        )
        == "Part one part two"
    )
    assert extract_user_text([{"role": "assistant", "content": "only"}]) == ""


def test_agui_run_streams_lifecycle_and_persists_conversation(tmp_path: Path) -> None:
    client = _client(tmp_path)
    with client:
        persona_id = next(
            p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"
        )
        response = client.post(
            "/api/agui",
            json={
                "threadId": "thread-1",
                "runId": "run-1",
                "messages": [{"id": "m1", "role": "user", "content": "Hello AG-UI bridge"}],
                "forwardedProps": {"persona_id": persona_id},
                "state": {},
                "context": [],
                "tools": [],
            },
        )
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        assert response.headers["cache-control"] == "no-cache"
        events = _events(response)
        assert [event["type"] for event in events] == [
            "RUN_STARTED",
            "TEXT_MESSAGE_START",
            "TEXT_MESSAGE_CONTENT",
            "TEXT_MESSAGE_END",
            "RUN_FINISHED",
        ]
        assert events[0]["threadId"] == "thread-1"
        assert events[0]["runId"] == "run-1"
        assert events[-1]["threadId"] == "thread-1"
        assert events[1]["role"] == "assistant"
        assert events[2]["delta"]
        assert events[1]["messageId"] == events[2]["messageId"] == events[3]["messageId"]

        conversations = client.get(f"/api/conversations?persona_id={persona_id}").json()
        assert len(conversations) == 1
        detail = client.get(f"/api/conversations/{conversations[0]['id']}").json()
        assert [message["role"] for message in detail["messages"]] == ["user", "assistant"]
        assert detail["messages"][0]["content"] == "Hello AG-UI bridge"

        # Content parts and default persona/thread/run ids also work.
        parts = client.post(
            "/api/agui",
            json={
                "messages": [
                    {
                        "role": "user",
                        "content": [{"type": "text", "text": "Hello parts"}],
                    }
                ]
            },
        )
        assert parts.status_code == 200
        part_events = _events(parts)
        assert part_events[0]["type"] == "RUN_STARTED"
        assert part_events[0]["threadId"] and part_events[0]["runId"]
        assert part_events[-1]["type"] == "RUN_FINISHED"


def test_agui_validation_and_provider_error_event(tmp_path: Path) -> None:
    client = _client(tmp_path)
    with client:
        persona_id = next(
            p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"
        )
        missing = client.post("/api/agui", json={"messages": []})
        assert missing.status_code == 422
        assert "user message" in missing.json()["detail"].lower()
        empty = client.post("/api/agui", json={"messages": [{"role": "user", "content": "   "}]})
        assert empty.status_code == 422
        too_long = client.post(
            "/api/agui",
            json={"messages": [{"role": "user", "content": "x" * 8001}]},
        )
        assert too_long.status_code == 422
        unknown_persona = client.post(
            "/api/agui",
            json={
                "messages": [{"role": "user", "content": "Hello"}],
                "forwardedProps": {"persona_id": "missing"},
            },
        )
        assert unknown_persona.status_code == 404

        before = len(client.get(f"/api/conversations?persona_id={persona_id}").json())
        client.app.state.llm = FailingLLM()  # type: ignore[attr-defined]
        failed = client.post(
            "/api/agui",
            json={
                "threadId": "thread-2",
                "runId": "run-2",
                "messages": [{"role": "user", "content": "Hello"}],
                "forwardedProps": {"persona_id": persona_id},
            },
        )
        assert failed.status_code == 200
        events = _events(failed)
        assert [event["type"] for event in events] == ["RUN_STARTED", "RUN_ERROR"]
        assert events[0]["threadId"] == "thread-2"
        assert "unavailable" in events[1]["message"].lower()
        after = len(client.get(f"/api/conversations?persona_id={persona_id}").json())
        assert after == before
