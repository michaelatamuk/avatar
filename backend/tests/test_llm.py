from __future__ import annotations

import json

import httpx
import pytest

from avatar.config import Settings
from avatar.services.llm import ChatMessage, LLMError, MockLLM, OpenAICompatibleLLM


def _settings(**overrides: object) -> Settings:
    data: dict[str, object] = {
        "home": "tmp-home",
        "llm_provider": "openai",
        "llm_base_url": "https://example.test/v1/",
        "llm_model": "demo-model",
        "llm_api_key": "test-key",
        "llm_timeout_seconds": 5.0,
        "_env_file": None,
    }
    data.update(overrides)
    return Settings(**data)  # type: ignore[arg-type]


def test_mock_llm_echoes_last_user_message() -> None:
    reply = MockLLM().complete([ChatMessage(role="user", content="hello world")])
    assert "hello world" in reply
    assert "mock" in reply


def test_openai_compatible_request_and_reply() -> None:
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("Authorization")
        captured["body"] = json.loads(request.content.decode())
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "  real reply  "}}]},
        )

    llm = OpenAICompatibleLLM(_settings(), transport=httpx.MockTransport(handler))
    reply = llm.complete(
        [
            ChatMessage(role="system", content="Be nice"),
            ChatMessage(role="user", content="Hi"),
        ]
    )
    assert reply == "real reply"
    assert captured["url"] == "https://example.test/v1/chat/completions"
    assert captured["auth"] == "Bearer test-key"
    body = captured["body"]
    assert isinstance(body, dict)
    assert body["model"] == "demo-model"
    assert body["messages"][1] == {"role": "user", "content": "Hi"}


def test_openai_compatible_errors_do_not_leak_key() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": "invalid test-key"})

    llm = OpenAICompatibleLLM(_settings(), transport=httpx.MockTransport(handler))
    with pytest.raises(LLMError) as excinfo:
        llm.complete([ChatMessage(role="user", content="Hi")])
    message = str(excinfo.value)
    assert "HTTP 401" in message
    assert "test-key" not in message


def test_openai_compatible_rejects_empty_reply_and_missing_config() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": [{"message": {"content": "   "}}]})

    llm = OpenAICompatibleLLM(_settings(), transport=httpx.MockTransport(handler))
    with pytest.raises(LLMError):
        llm.complete([ChatMessage(role="user", content="Hi")])

    with pytest.raises(LLMError):
        OpenAICompatibleLLM(_settings(llm_base_url="", llm_model=""))


def test_openai_compatible_network_error_is_bounded() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("boom")

    llm = OpenAICompatibleLLM(_settings(), transport=httpx.MockTransport(handler))
    with pytest.raises(LLMError) as excinfo:
        llm.complete([ChatMessage(role="user", content="Hi")])
    assert "ConnectError" in str(excinfo.value)
