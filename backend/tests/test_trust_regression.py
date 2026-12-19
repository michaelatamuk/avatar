from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.guardrails import break_copy
from avatar.services.voice import VoiceClient


def _settings(tmp_path: Path, **overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "auto_memory": False,
        "_env_file": None,
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def test_egress_summary_local_mock_cloud_vision_and_embeddings(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        summary = client.get("/api/egress/summary").json()
        assert summary["local_only"] is True
        assert summary["mock"] is True
        assert summary["configured"] == []
        assert summary["vision"]["configured"] is False
        components = {item["component"]: item for item in summary["destinations"]}
        assert set(components) >= {"llm", "worker", "swarm"}

    cloud = _settings(
        tmp_path / "cloud",
        llm_provider="openai",
        llm_base_url="https://api.example.com/v1",
        llm_model="gpt-test",
        vision_model="vision-test",
        vision_base_url="https://vision.example.com/v1",
        embedding_url="http://127.0.0.1:11434/v1",
        worker_url="http://127.0.0.1:8793",
    )
    with TestClient(create_app(cloud)) as client:
        summary = client.get("/api/egress/summary").json()
        assert summary["local_only"] is False
        assert summary["mock"] is False
        configured = {item["component"]: item for item in summary["configured"]}
        assert set(configured) >= {"llm", "worker", "vision", "embeddings"}
        assert configured["llm"]["host"] == "api.example.com"
        assert configured["vision"]["host"] == "vision.example.com"
        assert configured["embeddings"]["host"] == "127.0.0.1"
        assert summary["vision"]["per_request"] is True
        assert summary["receipts"] == []


def test_meta_reasons_and_availability_manifest(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        meta = client.get("/api/meta").json()
        reasons = meta["capabilities"]["reasons"]
        assert "voice worker" in reasons["voice"]
        assert "renderer" in reasons["renderer"]
        assert "agent extra" in reasons["tools"]
        if not meta["capabilities"]["vision"]:
            assert "vision model" in reasons["vision"]

        manifest = client.get("/api/system/availability").json()
        components = {item["id"]: item for item in manifest["components"]}
        assert components["text_chat"]["status"] == "available"
        assert components["voice"]["status"] == "needs_setup"
        assert components["lipsync"]["status"] == "needs_setup"
        assert components["vision"]["status"] == "needs_setup"
        assert components["tools"]["status"] == "needs_setup"
        assert components["embeddings"]["status"] == "needs_setup"
        assert components["mcp"]["status"] == "available"
        assert all(item["setup"].startswith("/") for item in components.values())
        assert manifest["reasons"]["voice"]


def test_voice_consent_required_and_recorded_on_upload(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/stt":
            return httpx.Response(200, json={"text": "Consent sample", "language": "en"})
        return httpx.Response(404)

    settings = _settings(tmp_path, worker_url="http://worker.test")
    app = create_app(settings, voice=VoiceClient(settings, transport=httpx.MockTransport(handler)))
    with TestClient(app) as client:
        persona_id = client.get("/api/personas").json()[0]["id"]
        wav = b"RIFF" + b"0" * 32
        refused = client.post(
            f"/api/personas/{persona_id}/voice",
            data={"consent": "false"},
            files={"voice_sample": ("sample.wav", wav, "audio/wav")},
        )
        assert refused.status_code == 400
        assert "consent" in refused.json()["detail"].lower()
        assert client.get(f"/api/personas/{persona_id}").json()["voice_ready"] is False

        uploaded = client.post(
            f"/api/personas/{persona_id}/voice",
            data={"consent": "true"},
            files={"voice_sample": ("sample.wav", wav, "audio/wav")},
        )
        assert uploaded.status_code == 200
        assert uploaded.json()["voice_ready"] is True
        consent = client.get(f"/api/personas/{persona_id}/consent")
        if consent.status_code == 200:
            record = consent.json()
            assert record
            text = json.dumps(record)
            assert "voice" in text.lower()


def test_minor_mode_and_cn_compliance_validation(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        nova = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        assert client.put("/api/wellbeing/settings", json={"minor_mode": True}).status_code == 200
        conversation = client.post("/api/conversations", json={"persona_id": nova["id"]}).json()
        blocked = client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "Hello"},
        )
        assert blocked.status_code == 403
        assert "minor mode" in blocked.json()["detail"].lower()
        refused = client.post("/api/personas", json={"name": "Companion", "mode": "companion"})
        assert refused.status_code == 403

        assert (
            client.put("/api/compliance/settings", json={"profile": "strict"}).status_code == 422
        )
        cn = client.put("/api/compliance/settings", json={"profile": "cn_gb45438"})
        assert cn.status_code == 200
        assert cn.json()["profile"] == "cn_gb45438"
        assert client.put("/api/compliance/settings", json={"profile": "standard"}).status_code == 200


def test_break_prompt_copy_has_no_lock_or_block() -> None:
    copy = break_copy("en")
    assert copy["break"] == "Take a break"
    assert copy["message"]
    assert copy["break"].strip()
    lower = " ".join(str(value).lower() for value in copy.values())
    assert "locked" not in lower
    assert "blocked" not in lower
    assert "deleted" not in lower


def test_approval_required_tool_never_executes_before_click(tmp_path: Path) -> None:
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
        async def invoke(self, *args: Any, **kwargs: Any) -> Any:
            return tool_call("save_note", "call_regression", {"note": "Needs a click"})

        async def stream(self, *args: Any, **kwargs: Any) -> Any:
            response = tool_call("save_note", "call_regression", {"note": "Needs a click"})
            yield AssistantMessageChunk(
                content=response.content,
                tool_calls=response.tool_calls,
                usage_metadata=response.usage_metadata,
            )

    model = ScriptedModel()
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="openai",
        llm_base_url="http://127.0.0.1:9/v1",
        llm_model="scripted",
        llm_api_key="test-key",
        _env_file=None,  # type: ignore[call-arg]
    )
    with (
        patch("openjiuwen.core.foundation.llm.model.Model.invoke", new=model.invoke),
        patch("openjiuwen.core.foundation.llm.model.Model.stream", new=model.stream),
        TestClient(create_app(settings)) as client,
    ):
        atlas = next(p for p in client.get("/api/personas").json() if p["name"] == "Atlas")
        conversation_id = client.post(
            "/api/conversations", json={"persona_id": atlas["id"]}
        ).json()["id"]
        first = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Save a note: Needs a click"},
        )
        assert first.status_code == 200
        assert first.json()["pending_action"]["tool_name"] == "save_note"
        # No note file exists until the user approves on screen.
        assert not list((tmp_path / "home" / "notes").glob("*.md"))
        approved = client.post(
            f"/api/conversations/{conversation_id}/approvals", json={"approved": True}
        )
        assert approved.status_code == 200
        files = list((tmp_path / "home" / "notes").glob("*.md"))
        assert len(files) == 1
        assert "Needs a click" in files[0].read_text(encoding="utf-8")
