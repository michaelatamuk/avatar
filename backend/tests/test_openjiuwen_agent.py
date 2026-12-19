from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

pytest.importorskip("openjiuwen")

from openjiuwen.core.foundation.llm import AssistantMessage, ToolCall, UsageMetadata
from openjiuwen.core.foundation.llm.schema.message_chunk import AssistantMessageChunk

from avatar.app import create_app
from avatar.config import Settings


def _tool_call_message(name: str, call_id: str, arguments: dict[str, Any]) -> Any:
    return AssistantMessage(
        content="",
        tool_calls=[
            ToolCall(id=call_id, type="function", name=name, arguments=json.dumps(arguments))
        ],
        usage_metadata=UsageMetadata(model_name="scripted", finish_reason="tool_calls"),
    )


def _text_message(content: str) -> Any:
    return AssistantMessage(content=content, usage_metadata=UsageMetadata(model_name="scripted"))


class ScriptedModel:
    def __init__(self, responses: list[Any]) -> None:
        self.responses = list(responses)
        self.calls = 0

    def _next(self) -> Any:
        index = min(self.calls, len(self.responses) - 1)
        self.calls += 1
        return self.responses[index]

    async def invoke(self, messages: Any, *args: Any, **kwargs: Any) -> Any:
        return self._next()

    async def stream(self, messages: Any, *args: Any, **kwargs: Any) -> Any:
        response = self._next()
        yield AssistantMessageChunk(
            content=response.content,
            tool_calls=response.tool_calls,
            usage_metadata=response.usage_metadata,
        )


def _settings(tmp_path: Path) -> Settings:
    return Settings(
        home=tmp_path / "home",
        llm_provider="openai",
        llm_base_url="http://127.0.0.1:9/v1",
        llm_model="scripted",
        llm_api_key="test-key",
        _env_file=None,  # type: ignore[call-arg]
    )


def _scripted_client(tmp_path: Path, responses: list[Any]) -> tuple[TestClient, ScriptedModel]:
    app = create_app(_settings(tmp_path))
    model = ScriptedModel(responses)
    context = (
        patch("openjiuwen.core.foundation.llm.model.Model.invoke", new=model.invoke),
        patch("openjiuwen.core.foundation.llm.model.Model.stream", new=model.stream),
    )
    for item in context:
        item.start()
    client = TestClient(app)
    client.__enter__()
    # Attach cleanup to the client so tests can use a context manager style if needed.
    original_exit = client.__exit__

    def cleanup(*args: Any) -> Any:
        for item in reversed(context):
            item.stop()
        return original_exit(*args)

    client.__exit__ = cleanup  # type: ignore[method-assign]
    return client, model


def _assistant_persona_id(client: TestClient) -> str:
    personas = client.get("/api/personas").json()
    return next(p["id"] for p in personas if p["mode"] == "assistant")


def test_agent_reply_sidechannel_is_stripped_and_stored(tmp_path: Path) -> None:
    responses = [
        _text_message(
            'Agent hello. [[avatar_state:{"emotion":"warm","intensity":0.7,'
            '"gesture":"nod","pause":150}]]'
        )
    ]
    client, _model = _scripted_client(tmp_path, responses)
    try:
        persona_id = _assistant_persona_id(client)
        conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
            "id"
        ]
        response = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Hello agent"},
        )
        assert response.status_code == 200
        assistant = response.json()["assistant_message"]
        assert assistant["content"] == "Agent hello."
        assert assistant["emotion"] == "warm"
        assert assistant["intensity"] == 0.7
        assert assistant["gesture"] == "nod"
        assert assistant["pause_ms"] == 150
    finally:
        client.__exit__(None, None, None)


def test_save_note_requires_approval_then_saves(tmp_path: Path) -> None:
    responses = [
        _tool_call_message("save_note", "call_save", {"note": "Buy milk"}),
        _text_message("Saved your note."),
    ]
    client, _model = _scripted_client(tmp_path, responses)
    try:
        meta = client.get("/api/meta").json()
        assert meta["capabilities"]["tools"] is True
        persona_id = _assistant_persona_id(client)
        conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        conversation_id = conversation["id"]

        first = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Save a note: Buy milk"},
        )
        assert first.status_code == 200
        body = first.json()
        assert body["pending_action"]["tool_name"] == "save_note"
        assert body["pending_action"]["interrupt_kind"] == "confirm"
        notes_dir = tmp_path / "home" / "notes"
        assert not list(notes_dir.glob("*.md"))

        approved = client.post(
            f"/api/conversations/{conversation_id}/approvals", json={"approved": True}
        )
        assert approved.status_code == 200
        result = approved.json()
        assert result["pending_action"] is None
        assert "Saved" in result["assistant_message"]["content"]
        files = list(notes_dir.glob("*.md"))
        assert len(files) == 1
        assert "Buy milk" in files[0].read_text(encoding="utf-8")
    finally:
        client.__exit__(None, None, None)


def test_declined_note_is_not_saved(tmp_path: Path) -> None:
    responses = [
        _tool_call_message("save_note", "call_save_decline", {"note": "Do not write"}),
        _text_message("Okay, I did not save the note."),
    ]
    client, _model = _scripted_client(tmp_path, responses)
    try:
        persona_id = _assistant_persona_id(client)
        conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
            "id"
        ]
        first = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Save a note: Do not write"},
        )
        assert first.status_code == 200
        assert first.json()["pending_action"]["tool_name"] == "save_note"
        declined = client.post(
            f"/api/conversations/{conversation_id}/approvals", json={"approved": False}
        )
        assert declined.status_code == 200
        assert declined.json()["pending_action"] is None
        notes_dir = tmp_path / "home" / "notes"
        assert not list(notes_dir.glob("*.md"))
    finally:
        client.__exit__(None, None, None)


def test_pending_approval_expires(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    settings.approval_ttl_seconds = -1
    app = create_app(settings)
    model = ScriptedModel(
        [
            _tool_call_message("save_note", "call_expire", {"note": "Too late"}),
            _text_message("The approval expired."),
        ]
    )
    with (
        patch("openjiuwen.core.foundation.llm.model.Model.invoke", new=model.invoke),
        patch("openjiuwen.core.foundation.llm.model.Model.stream", new=model.stream),
        TestClient(app) as client,
    ):
        persona_id = _assistant_persona_id(client)
        conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
            "id"
        ]
        first = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Save a note: Too late"},
        )
        assert first.status_code == 200
        assert first.json()["pending_action"]["tool_name"] == "save_note"
        expired = client.post(
            f"/api/conversations/{conversation_id}/approvals", json={"approved": True}
        )
        assert expired.status_code == 502
        assert "expired" in expired.json()["detail"].lower()
        assert not list((tmp_path / "home" / "notes").glob("*.md"))
        audit = client.get("/api/audit").json()
        assert any(entry["event"] == "approval_expired" for entry in audit)


def test_approval_arguments_can_be_edited(tmp_path: Path) -> None:
    responses = [
        _tool_call_message("save_note", "call_edit", {"note": "Buy milk"}),
        _text_message("Saved the edited note."),
    ]
    client, _model = _scripted_client(tmp_path, responses)
    try:
        persona_id = _assistant_persona_id(client)
        conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
            "id"
        ]
        first = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Save a note: Buy milk"},
        )
        pending = first.json()["pending_action"]
        assert pending["arguments"] == {"note": "Buy milk"}
        assert pending["risk"] == "confirm"
        assert pending["editable_fields"] == ["note"]
        assert pending["expires_at"]
        edited = client.post(
            f"/api/conversations/{conversation_id}/approvals",
            json={"approved": True, "arguments": {"note": "Buy oat milk"}},
        )
        assert edited.status_code == 200
        assert edited.json()["pending_action"] is None
        files = list((tmp_path / "home" / "notes").glob("*.md"))
        assert len(files) == 1
        assert "Buy oat milk" in files[0].read_text(encoding="utf-8")
        audit = client.get("/api/audit").json()
        assert any(entry["event"] == "approval_arguments_edited" for entry in audit)
        assert any(
            entry["event"] == "approval_resolved" and entry.get("edited") is True for entry in audit
        )
    finally:
        client.__exit__(None, None, None)


def test_approval_survives_api_restart_via_durable_record(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    model = ScriptedModel(
        [
            _tool_call_message("save_note", "call_durable", {"note": "Before restart"}),
            _text_message("unused"),
        ]
    )
    with (
        patch("openjiuwen.core.foundation.llm.model.Model.invoke", new=model.invoke),
        patch("openjiuwen.core.foundation.llm.model.Model.stream", new=model.stream),
    ):
        with TestClient(create_app(settings)) as first_client:
            persona_id = _assistant_persona_id(first_client)
            conversation_id = first_client.post(
                "/api/conversations", json={"persona_id": persona_id}
            ).json()["id"]
            first = first_client.post(
                f"/api/conversations/{conversation_id}/messages",
                json={"content": "Save a note: Before restart"},
            )
            assert first.status_code == 200
            assert first.json()["pending_action"]["arguments"] == {"note": "Before restart"}
        # A brand-new app and manager simulate the API process restarting while approval is pending.
        with TestClient(create_app(settings)) as second_client:
            approved = second_client.post(
                f"/api/conversations/{conversation_id}/approvals",
                json={"approved": True, "arguments": {"note": "Edited after restart"}},
            )
            assert approved.status_code == 200
            body = approved.json()
            assert body["pending_action"] is None
            assert "saved" in body["assistant_message"]["content"].lower()
            files = list((tmp_path / "home" / "notes").glob("*.md"))
            assert len(files) == 1
            assert "Edited after restart" in files[0].read_text(encoding="utf-8")
            audit = second_client.get("/api/audit").json()
            assert any(
                entry["event"] == "approval_resolved" and entry.get("recovered") is True
                for entry in audit
            )
            duplicate = second_client.post(
                f"/api/conversations/{conversation_id}/approvals", json={"approved": True}
            )
            assert duplicate.status_code == 502


def test_search_notes_is_safe_and_returns_snippets(tmp_path: Path) -> None:
    notes_dir = tmp_path / "home" / "notes"
    notes_dir.mkdir(parents=True)
    (notes_dir / "note-20260101-000000-abcdef.md").write_text(
        "Mum's birthday is 4 May.\nBuy a card.", encoding="utf-8"
    )
    (notes_dir / "other.txt").write_text("birthday but wrong extension", encoding="utf-8")

    from avatar.services.openjiuwen_agent import OpenJiuwenManager

    manager = OpenJiuwenManager(_settings(tmp_path))
    result = manager._search_notes("birthday")
    assert result["success"] is True
    assert result["count"] == 1
    assert result["results"][0]["file"] == "note-20260101-000000-abcdef.md"
    assert "4 May" in result["results"][0]["excerpt"]
    assert manager._search_notes("birthday card")["count"] == 1
    assert manager._search_notes("birthday missing")["count"] == 0
    assert manager._search_notes("   ")["success"] is False

    responses = [
        _tool_call_message("search_notes", "call_search", {"query": "birthday", "limit": 3}),
        _text_message("I found a note about a birthday on 4 May."),
    ]
    client, model = _scripted_client(tmp_path, responses)
    try:
        persona_id = _assistant_persona_id(client)
        conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
            "id"
        ]
        first = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "When is mum's birthday?"},
        )
        assert first.status_code == 200
        body = first.json()
        assert body["pending_action"] is None
        assert body["assistant_message"]["content"].startswith("I found a note")
        assert model.calls >= 2
    finally:
        client.__exit__(None, None, None)


def test_delete_note_requires_approval_and_deletes_only_when_approved(tmp_path: Path) -> None:
    notes_dir = tmp_path / "home" / "notes"
    notes_dir.mkdir(parents=True)
    note = notes_dir / "note-20260101-000000-abcdef.md"
    note.write_text("Old note to remove", encoding="utf-8")

    responses = [
        _tool_call_message("delete_note", "call_delete_declined", {"file": note.name}),
        _text_message("Okay, I did not delete it."),
    ]
    client, _model = _scripted_client(tmp_path, responses)
    try:
        persona_id = _assistant_persona_id(client)
        conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
            "id"
        ]
        first = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Delete my oldest note"},
        )
        assert first.status_code == 200
        pending = first.json()["pending_action"]
        assert pending["tool_name"] == "delete_note"
        assert pending["risk"] == "dangerous"
        assert pending["arguments"] == {"file": note.name}
        assert pending["editable_fields"] == []
        assert note.exists()
        declined = client.post(
            f"/api/conversations/{conversation_id}/approvals", json={"approved": False}
        )
        assert declined.status_code == 200
        assert declined.json()["pending_action"] is None
        assert note.exists()
    finally:
        client.__exit__(None, None, None)

    approve_dir = tmp_path / "approved"
    approve_notes = approve_dir / "home" / "notes"
    approve_notes.mkdir(parents=True)
    approved_note = approve_notes / "note-20260101-000000-fedcba.md"
    approved_note.write_text("Delete me", encoding="utf-8")
    responses_ok = [
        _tool_call_message("delete_note", "call_delete_ok", {"file": approved_note.name}),
        _text_message("Deleted your note."),
    ]
    client2, _model2 = _scripted_client(approve_dir, responses_ok)
    try:
        persona_id = _assistant_persona_id(client2)
        conversation_id = client2.post(
            "/api/conversations", json={"persona_id": persona_id}
        ).json()["id"]
        first = client2.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Delete that note"},
        )
        assert first.status_code == 200
        assert approved_note.exists()
        approved = client2.post(
            f"/api/conversations/{conversation_id}/approvals", json={"approved": True}
        )
        assert approved.status_code == 200
        assert approved.json()["pending_action"] is None
        assert approved.json()["assistant_message"]["content"] == "Deleted your note."
        assert not approved_note.exists()
        audit = client2.get("/api/audit").json()
        assert any(
            entry["event"] == "tool_executed" and entry.get("tool") == "delete_note"
            for entry in audit
        )
    finally:
        client2.__exit__(None, None, None)


def test_delete_note_rejects_path_traversal(tmp_path: Path) -> None:
    victim = tmp_path / "outside.md"
    victim.write_text("keep me", encoding="utf-8")
    from avatar.services.openjiuwen_agent import OpenJiuwenManager

    manager = OpenJiuwenManager(_settings(tmp_path))
    result = manager._delete_note("../outside.md")
    assert result["success"] is False
    assert victim.exists()

    responses = [
        _tool_call_message("delete_note", "call_delete_bad", {"file": "../outside.md"}),
        _text_message("Should not happen."),
    ]
    client, _model = _scripted_client(tmp_path, responses)
    try:
        persona_id = _assistant_persona_id(client)
        conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
            "id"
        ]
        rejected = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Delete ../outside.md"},
        )
        assert rejected.status_code == 502
        assert "note" in rejected.json()["detail"].lower()
        assert victim.exists()
    finally:
        client.__exit__(None, None, None)


def test_set_reminder_requires_approval_and_creates_task(tmp_path: Path) -> None:
    responses = [
        _tool_call_message("set_reminder", "call_remind", {"text": "Call mom", "minutes": 30}),
        _text_message("I have set that reminder."),
    ]
    client, _model = _scripted_client(tmp_path, responses)
    try:
        persona_id = _assistant_persona_id(client)
        conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
            "id"
        ]
        first = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Remind me to call mom in 30 minutes"},
        )
        assert first.status_code == 200
        pending = first.json()["pending_action"]
        assert pending["tool_name"] == "set_reminder"
        assert pending["risk"] == "confirm"
        assert pending["arguments"] == {"text": "Call mom", "minutes": 30.0}
        assert pending["editable_fields"] == []
        assert client.get("/api/tasks").json() == []

        approved = client.post(
            f"/api/conversations/{conversation_id}/approvals", json={"approved": True}
        )
        assert approved.status_code == 200
        assert approved.json()["pending_action"] is None
        assert approved.json()["assistant_message"]["content"] == "I have set that reminder."
        tasks = client.get("/api/tasks?status=scheduled").json()
        assert len(tasks) == 1
        task = tasks[0]
        assert task["title"] == "Call mom"
        assert task["kind"] == "reminder"
        assert task["conversation_id"] == conversation_id
        assert task["persona_id"] == persona_id
        due = datetime.fromisoformat(task["due_at"])
        if due.tzinfo is None:
            due = due.replace(tzinfo=UTC)
        delta = (due - datetime.now(UTC)).total_seconds()
        assert 25 * 60 < delta < 31 * 60
        audit = client.get("/api/audit").json()
        assert any(
            entry["event"] == "task_created" and entry.get("kind") == "reminder" for entry in audit
        )
        assert not any(entry["event"] == "tool_executed" for entry in audit)
    finally:
        client.__exit__(None, None, None)


def test_declined_reminder_is_not_created_and_invalid_args_rejected(tmp_path: Path) -> None:
    responses = [
        _tool_call_message("set_reminder", "call_remind_no", {"text": "Later", "minutes": 10}),
        _text_message("Okay, no reminder."),
    ]
    client, _model = _scripted_client(tmp_path, responses)
    try:
        persona_id = _assistant_persona_id(client)
        conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
            "id"
        ]
        first = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Remind me later"},
        )
        assert first.status_code == 200
        declined = client.post(
            f"/api/conversations/{conversation_id}/approvals", json={"approved": False}
        )
        assert declined.status_code == 200
        assert client.get("/api/tasks").json() == []
    finally:
        client.__exit__(None, None, None)

    bad_dir = tmp_path / "bad"
    bad_responses = [
        _tool_call_message("set_reminder", "call_remind_bad", {"text": "Oops", "minutes": 0}),
        _text_message("Should not happen."),
    ]
    bad_client, _bad_model = _scripted_client(bad_dir, bad_responses)
    try:
        persona_id = _assistant_persona_id(bad_client)
        conversation_id = bad_client.post(
            "/api/conversations", json={"persona_id": persona_id}
        ).json()["id"]
        rejected = bad_client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Remind me in zero minutes"},
        )
        assert rejected.status_code == 502
        assert "minutes" in rejected.json()["detail"].lower()
        assert bad_client.get("/api/tasks").json() == []
    finally:
        bad_client.__exit__(None, None, None)


def test_safe_time_tool_runs_without_approval(tmp_path: Path) -> None:
    responses = [
        _tool_call_message("get_current_time", "call_time", {}),
        _text_message("I checked the time."),
    ]
    client, _model = _scripted_client(tmp_path, responses)
    try:
        persona_id = _assistant_persona_id(client)
        conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
            "id"
        ]
        response = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "What time is it?"},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["pending_action"] is None
        assert body["assistant_message"]["content"] == "I checked the time."
    finally:
        client.__exit__(None, None, None)
