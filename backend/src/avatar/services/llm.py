"""LLM provider abstraction: offline mock and OpenAI-compatible endpoints."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

import httpx

from avatar.config import Settings
from avatar.services.egress import egress_allowed, record_egress


class LLMError(RuntimeError):
    """Raised when the configured LLM provider cannot produce a reply."""


@dataclass(frozen=True)
class ChatMessage:
    role: str
    content: str


class LLMProvider(Protocol):
    @property
    def name(self) -> str: ...

    @property
    def model(self) -> str: ...

    @property
    def is_mock(self) -> bool: ...

    def complete(self, messages: list[ChatMessage]) -> str:
        """Return the assistant reply for the supplied conversation context."""


class MockLLM:
    """Deterministic offline provider used for tests and first-run exploration."""

    @property
    def name(self) -> str:
        return "mock"

    @property
    def model(self) -> str:
        return "mock-echo"

    @property
    def is_mock(self) -> bool:
        return True

    def complete(self, messages: list[ChatMessage]) -> str:
        last_user = next((m.content for m in reversed(messages) if m.role == "user"), "")
        snippet = " ".join(last_user.strip().split())
        if len(snippet) > 220:
            snippet = snippet[:217].rstrip() + "..."
        if not snippet:
            return (
                "I'm running in offline mock mode right now. Once an LLM provider is configured, "
                "I'll be able to hold a real conversation."
            )
        return (
            f'I hear you: "{snippet}". I\'m a local mock model in this milestone, so this reply '
            "only proves the conversation loop works — connect an OpenAI-compatible provider or "
            "Ollama to unlock real answers."
        )


class OpenAICompatibleLLM:
    """Calls any OpenAI-compatible /chat/completions endpoint (OpenAI, Ollama, vLLM, etc.)."""

    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None) -> None:
        if not settings.llm_base_url or not settings.llm_model:
            raise LLMError(
                "LLM provider is not configured: set AVATAR_LLM_BASE_URL and AVATAR_LLM_MODEL"
            )
        self._settings = settings
        self._base_url = settings.llm_base_url.rstrip("/")
        self._api_key = settings.llm_api_key
        self._timeout = settings.llm_timeout_seconds
        self._temperature = settings.llm_temperature
        self.model = settings.llm_model
        self.is_mock = False
        self._transport = transport

    @property
    def name(self) -> str:
        return "ollama" if "11434" in self._base_url else "openai-compatible"

    def complete(self, messages: list[ChatMessage]) -> str:
        if not egress_allowed(self._settings, self._base_url):
            raise LLMError("LLM request blocked by outbound egress allowlist")
        record_egress(
            self._settings,
            "llm",
            self._base_url,
            characters=sum(len(message.content) for message in messages),
            purpose="chat",
            redacted=self._settings.redact_cloud,
        )
        headers = {"Content-Type": "application/json"}
        if self._api_key:
            headers["Authorization"] = f"Bearer {self._api_key}"
        payload = {
            "model": self.model,
            "messages": [{"role": m.role, "content": m.content} for m in messages],
            "temperature": self._temperature,
        }
        try:
            with httpx.Client(timeout=self._timeout, transport=self._transport) as client:
                response = client.post(
                    f"{self._base_url}/chat/completions", json=payload, headers=headers
                )
        except httpx.HTTPError as exc:
            raise LLMError(f"LLM provider request failed: {exc.__class__.__name__}") from exc
        if response.status_code >= 400:
            raise LLMError(f"LLM provider returned HTTP {response.status_code}")
        try:
            body = response.json()
            content = body["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise LLMError("LLM provider returned an unexpected response shape") from exc
        if not isinstance(content, str) or not content.strip():
            raise LLMError("LLM provider returned an empty reply")
        return content.strip()


def build_llm(settings: Settings, transport: httpx.BaseTransport | None = None) -> LLMProvider:
    provider = settings.llm_provider.strip().lower()
    if provider == "mock":
        return MockLLM()
    if provider in {"openai", "openai-compatible", "ollama"}:
        return OpenAICompatibleLLM(settings, transport=transport)
    raise LLMError(f"Unknown LLM provider: {settings.llm_provider!r}")
