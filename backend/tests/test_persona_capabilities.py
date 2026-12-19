from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text

from avatar.app import create_app
from avatar.config import Settings
from avatar.db import apply_light_migrations
from avatar.services.llm import ChatMessage

HANDBOOK = (
    "Solar panel warranty is 25 years. Battery storage costs fell by 12 percent in Q3. "
    "Contact support at help@example.com for warranty claims and installation questions."
)


class CaptureLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self, reply: str = "Grounded answer [handbook.txt].") -> None:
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


def _create(client: TestClient, **payload: Any) -> dict[str, Any]:
    body = {"name": "Cap persona", "mode": "companion", "language": "en", **payload}
    response = client.post("/api/personas", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def _upload_handbook(client: TestClient, persona_id: str) -> None:
    response = client.post(
        f"/api/personas/{persona_id}/knowledge",
        files={"file": ("handbook.txt", HANDBOOK.encode(), "text/plain")},
    )
    assert response.status_code == 201, response.text


def test_persona_capability_fields_templates_and_legacy_fallback(
    tmp_path: Path,
) -> None:
    client, _ = _client(tmp_path)
    try:
        presets = {p["name"]: p for p in client.get("/api/personas").json()}
        assert presets["Nova"]["role_label"] == "Companion"
        assert set(presets["Nova"]["enabled_jobs"]) >= {"talk", "practice"}
        assert set(presets["Vera"]["enabled_jobs"]) >= {"practice", "talk"}
        assert set(presets["Lyra"]["enabled_jobs"]) >= {"present", "talk"}
        assert set(presets["Atlas"]["enabled_jobs"]) >= {"ask", "talk"}
        assert presets["Atlas"]["tools_enabled"] is True

        # Legacy clients creating a persona with only a mode still get derived capabilities.
        derived = _create(client, name="Derived companion", mode="companion")
        assert derived["enabled_jobs"] == ["talk"]
        assert derived["tools_enabled"] is False
        derived_coach = _create(client, name="Derived coach", mode="coach")
        assert derived_coach["enabled_jobs"] == ["practice", "talk"]
        derived_assistant = _create(client, name="Derived assistant", mode="assistant")
        assert set(derived_assistant["enabled_jobs"]) == {"ask", "talk", "tools"}
        assert derived_assistant["tools_enabled"] is True

        explicit = _create(
            client,
            name="Multi job",
            mode="companion",
            role_label="Story guide",
            purpose="Playful stories with sources.",
            enabled_jobs=["talk", "present"],
        )
        assert explicit["role_label"] == "Story guide"
        assert explicit["purpose"] == "Playful stories with sources."
        assert explicit["enabled_jobs"] == ["present", "talk"]
        patched = client.patch(
            f"/api/personas/{explicit['id']}",
            json={"enabled_jobs": ["practice", "ask", "tools"], "tools_enabled": True},
        ).json()
        assert patched["enabled_jobs"] == ["practice", "ask", "tools"]
        assert patched["tools_enabled"] is True

        catalog = client.get("/api/persona-templates").json()
        ids = [item["id"] for item in catalog]
        assert ids[:4] == [
            "companion",
            "storybook-narrator",
            "family-interviewer",
            "venue-docent",
        ]
        assert {"speaking-coach", "course-presenter", "document-guide", "scratch"} <= set(ids)
        nova_template = next(item for item in catalog if item["id"] == "companion")
        assert nova_template["builtin_example"] == "Nova"
        assert nova_template["mode_legacy"] is True
        assert nova_template["default_jobs"] == ["talk", "practice"]
        assert nova_template["starter_prompt"]
        doc_template = next(item for item in catalog if item["id"] == "document-guide")
        assert doc_template["tools_enabled"] is True
    finally:
        client.close()


def test_persona_capability_migration_adds_columns(tmp_path: Path) -> None:
    engine = create_engine(f"sqlite:///{(tmp_path / 'legacy.db').as_posix()}")
    with engine.begin() as connection:
        connection.execute(
            text(
                "CREATE TABLE personas (id VARCHAR(36) PRIMARY KEY, name VARCHAR(60), "
                "mode VARCHAR(24), language VARCHAR(16), system_prompt TEXT, voice_id VARCHAR(80))"
            )
        )
    apply_light_migrations(engine)
    columns = {column["name"] for column in inspect(engine).get_columns("personas")}
    assert {"role_label", "purpose", "enabled_jobs", "tools_enabled"} <= columns


def test_workspace_chat_context_and_capability_checks(tmp_path: Path) -> None:
    client, llm = _client(tmp_path)
    try:
        talk_only = _create(client, name="Talk only", mode="companion", enabled_jobs=["talk"])
        conversation_id = client.post(
            "/api/conversations", json={"persona_id": talk_only["id"]}
        ).json()["id"]
        refused = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Let's rehearse", "workspace": "practice"},
        )
        assert refused.status_code == 400
        assert "Enable Practice" in refused.json()["detail"]

        client.patch(
            f"/api/personas/{talk_only['id']}",
            json={"enabled_jobs": ["practice", "ask", "talk"]},
        )
        practice_reply = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Let's rehearse", "workspace": "practice"},
        )
        assert practice_reply.status_code == 200
        assert "coach mode" in llm.calls[-1][0].content

        # Ask workspace grounds answers from documents for a non-assistant legacy mode.
        client.patch(
            f"/api/personas/{talk_only['id']}",
            json={"knowledge_enabled": True},
        )
        _upload_handbook(client, talk_only["id"])
        ask_reply = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "What is the solar panel warranty?", "workspace": "ask"},
        )
        assert ask_reply.status_code == 200
        assert "Solar panel warranty is 25 years" in llm.calls[-1][0].content
        assert "assistant mode" in llm.calls[-1][0].content

        no_talk = _create(client, name="No talk", mode="companion", enabled_jobs=["practice"])
        no_talk_conversation = client.post(
            "/api/conversations", json={"persona_id": no_talk["id"]}
        ).json()["id"]
        no_talk_reply = client.post(
            f"/api/conversations/{no_talk_conversation}/messages",
            json={"content": "Hi", "workspace": "talk"},
        )
        assert no_talk_reply.status_code == 400
        assert "Enable Talk" in no_talk_reply.json()["detail"]

        # Clients that send no workspace keep the legacy mode mapping.
        legacy = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Just chatting"},
        )
        assert legacy.status_code == 200
    finally:
        client.close()


def test_presenter_endpoints_accept_personas_with_present_capability(tmp_path: Path) -> None:
    client, _ = _client(tmp_path)
    try:
        coach = _create(
            client,
            name="Coach who presents",
            mode="coach",
            enabled_jobs=["practice", "talk", "present"],
        )
        companion = _create(
            client,
            name="Companion who presents",
            mode="companion",
            enabled_jobs=["talk", "present"],
        )
        assistant = _create(
            client,
            name="Guide who presents",
            mode="assistant",
            enabled_jobs=["ask", "talk", "present"],
        )
        for persona in (coach, companion, assistant):
            draft = client.post(
                "/api/presenter/draft",
                json={"persona_id": persona["id"], "brief": "A short welcome"},
            )
            assert draft.status_code == 200, draft.text
            assert draft.json()["script"].strip()
            translated = client.post(
                "/api/presenter/translate",
                json={"persona_id": persona["id"], "text": "Hello", "target_language": "ru"},
            )
            assert translated.status_code == 200, translated.text
            segments = client.post(
                "/api/presenter/segments/translate",
                json={"persona_id": persona["id"], "segments": ["Hello"], "target_language": "ru"},
            )
            assert segments.status_code == 200, segments.text
            saved = client.post(
                "/api/presenter/scripts",
                json={"persona_id": persona["id"], "script": "Hello from the studio"},
            )
            assert saved.status_code == 201, saved.text
        # Built-in presenter keeps working through the legacy mode default.
        lyra = next(p for p in client.get("/api/personas").json() if p["name"] == "Lyra")
        assert "present" in lyra["enabled_jobs"]
        assert (
            client.post(
                "/api/presenter/draft",
                json={"persona_id": lyra["id"], "brief": "A short welcome"},
            ).status_code
            == 200
        )
    finally:
        client.close()


def test_persona_card_capabilities_roundtrip_and_legacy_import(tmp_path: Path) -> None:
    client, _ = _client(tmp_path)
    try:
        persona = _create(
            client,
            name="Card persona",
            mode="companion",
            role_label="Storybook narrator",
            purpose="Bedtime stories in a familiar voice.",
            enabled_jobs=["talk", "practice"],
        )
        card = json.loads(client.get(f"/api/personas/{persona['id']}/export").text)
        exported = card["persona"]
        assert exported["role_label"] == "Storybook narrator"
        assert exported["purpose"] == "Bedtime stories in a familiar voice."
        assert exported["enabled_jobs"] == ["practice", "talk"]
        assert exported["tools_enabled"] is False

        imported = client.post("/api/personas/import", json=card)
        assert imported.status_code == 201, imported.text
        body = imported.json()
        assert body["role_label"] == "Storybook narrator"
        assert body["purpose"] == "Bedtime stories in a familiar voice."
        assert body["enabled_jobs"] == ["practice", "talk"]
        assert body["tools_enabled"] is False

        legacy_card = {
            "format": "avatar-persona",
            "version": 1,
            "persona": {"name": "Legacy coach card", "mode": "coach", "system_prompt": "Help"},
        }
        legacy = client.post("/api/personas/import", json=legacy_card)
        assert legacy.status_code == 201
        assert legacy.json()["enabled_jobs"] == ["practice", "talk"]
        assert legacy.json()["tools_enabled"] is False

        v2 = {"spec": "chara_card_v2", "data": {"name": "Card buddy", "description": "Friendly"}}
        character = client.post("/api/personas/import", json=v2)
        assert character.status_code == 201
        assert character.json()["enabled_jobs"] == ["talk"]
        assert character.json()["tools_enabled"] is False
    finally:
        client.close()


def test_persona_x_job_matrix_for_builtin_presets(tmp_path: Path) -> None:
    client, llm = _client(tmp_path)
    try:
        presets = {p["name"]: p for p in client.get("/api/personas").json()}
        expectations = {
            "Nova": {"practice", "talk"},
            "Vera": {"practice", "talk"},
            "Lyra": {"present", "talk"},
            "Atlas": {"ask", "talk", "tools"},
        }
        for name, jobs in expectations.items():
            assert set(presets[name]["enabled_jobs"]) == jobs
        # Practice works for Vera and Nova (both have Practice capability).
        for name in ("Vera", "Nova"):
            started = client.post(
                "/api/coach/sessions",
                json={"persona_id": presets[name]["id"], "scenario_id": "interview"},
            )
            assert started.status_code == 201, name
        # Present works for Lyra and for Nova once Present is enabled.
        draft = client.post(
            "/api/presenter/draft",
            json={"persona_id": presets["Lyra"]["id"], "brief": "Hello"},
        )
        assert draft.status_code == 200
        client.patch(
            f"/api/personas/{presets['Nova']['id']}",
            json={"enabled_jobs": ["practice", "talk", "present"]},
        )
        nova_draft = client.post(
            "/api/presenter/draft",
            json={"persona_id": presets["Nova"]["id"], "brief": "Hello"},
        )
        assert nova_draft.status_code == 200
        # Ask workspace works for Atlas and for Vera after enabling Ask + knowledge.
        atlas_conversation = client.post(
            "/api/conversations", json={"persona_id": presets["Atlas"]["id"]}
        ).json()["id"]
        atlas_reply = client.post(
            f"/api/conversations/{atlas_conversation}/messages",
            json={"content": "Say hello", "workspace": "ask"},
        )
        assert atlas_reply.status_code == 200
        client.patch(
            f"/api/personas/{presets['Vera']['id']}",
            json={"enabled_jobs": ["practice", "ask", "talk"], "knowledge_enabled": True},
        )
        _upload_handbook(client, presets["Vera"]["id"])
        vera_conversation = client.post(
            "/api/conversations", json={"persona_id": presets["Vera"]["id"]}
        ).json()["id"]
        vera_reply = client.post(
            f"/api/conversations/{vera_conversation}/messages",
            json={"content": "What is the warranty?", "workspace": "ask"},
        )
        assert vera_reply.status_code == 200
        assert "Solar panel warranty is 25 years" in llm.calls[-1][0].content
        # Talk stays available on every preset.
        for name in expectations:
            convo = client.post(
                "/api/conversations", json={"persona_id": presets[name]["id"]}
            ).json()["id"]
            assert (
                client.post(
                    f"/api/conversations/{convo}/messages",
                    json={"content": "Hi", "workspace": "talk"},
                ).status_code
                == 200
            )
    finally:
        client.close()


def test_tool_approval_in_ask_workspace_for_non_assistant_persona(tmp_path: Path) -> None:
    pytest.importorskip("openjiuwen")
    from openjiuwen.core.foundation.llm import AssistantMessage, ToolCall, UsageMetadata
    from openjiuwen.core.foundation.llm.schema.message_chunk import AssistantMessageChunk

    def tool_call(name: str, call_id: str, arguments: dict[str, Any]) -> Any:
        return AssistantMessage(
            content="",
            tool_calls=[
                ToolCall(id=call_id, type="function", name=name, arguments=json.dumps(arguments))
            ],
            usage_metadata=UsageMetadata(model_name="scripted", finish_reason="tool_calls"),
        )

    class ScriptedModel:
        def __init__(self) -> None:
            self.calls = 0

        async def invoke(self, *args: Any, **kwargs: Any) -> Any:
            self.calls += 1
            return tool_call("save_note", "call_workspace", {"note": "Workspace note"})

        async def stream(self, *args: Any, **kwargs: Any) -> Any:
            response = tool_call("save_note", "call_workspace", {"note": "Workspace note"})
            yield AssistantMessageChunk(
                content=response.content,
                tool_calls=response.tool_calls,
                usage_metadata=response.usage_metadata,
            )

    settings = Settings(
        home=tmp_path / "tool-home",
        llm_provider="openai",
        llm_base_url="http://127.0.0.1:9/v1",
        llm_model="scripted",
        llm_api_key="test-key",
        _env_file=None,  # type: ignore[call-arg]
    )
    model = ScriptedModel()
    with (
        patch("openjiuwen.core.foundation.llm.model.Model.invoke", new=model.invoke),
        patch("openjiuwen.core.foundation.llm.model.Model.stream", new=model.stream),
        TestClient(create_app(settings)) as client,
    ):
        persona = _create(
            client,
            name="Companion with tools",
            mode="companion",
            enabled_jobs=["ask", "talk", "tools"],
            tools_enabled=True,
        )
        conversation_id = client.post(
            "/api/conversations", json={"persona_id": persona["id"]}
        ).json()["id"]
        first = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Save a note: Workspace note", "workspace": "ask"},
        )
        assert first.status_code == 200, first.text
        assert first.json()["pending_action"]["tool_name"] == "save_note"
        declined = client.post(
            f"/api/conversations/{conversation_id}/approvals", json={"approved": False}
        )
        assert declined.status_code == 200
        assert not list((tmp_path / "tool-home" / "notes").glob("*.md"))
