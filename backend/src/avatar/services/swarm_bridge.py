"""Optional bridge to a separately running JiuwenSwarm service.

Avatar never starts, restarts or modifies JiuwenSwarm. When ``AVATAR_SWARM_URL`` is configured,
Avatar can probe its health endpoint and forward chat turns to its OpenAI-compatible
``/api/v1/chat/completions`` endpoint. The bridge is deliberately one-way for actions: any
consequential Avatar tool still requires the normal on-screen approval in Avatar's own studio.
"""

from __future__ import annotations

from typing import Any

import httpx

from avatar.config import Settings
from avatar.services.egress import egress_allowed, record_egress


class SwarmError(RuntimeError):
    """User-safe JiuwenSwarm bridge error."""


def _extract_reply(body: Any) -> str:
    if not isinstance(body, dict):
        return ""
    choices = body.get("choices")
    if isinstance(choices, list) and choices:
        first = choices[0]
        if isinstance(first, dict):
            message = first.get("message")
            if isinstance(message, dict) and isinstance(message.get("content"), str):
                return message["content"].strip()
            if isinstance(first.get("text"), str):
                return first["text"].strip()
    for key in ("content", "reply", "output", "text"):
        value = body.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
        if isinstance(value, dict):
            inner = value.get("content") or value.get("text")
            if isinstance(inner, str) and inner.strip():
                return inner.strip()
    data = body.get("data")
    if isinstance(data, dict):
        return _extract_reply(data)
    return ""


class SwarmBridge:
    def __init__(
        self,
        settings: Settings,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._settings = settings
        self._url = settings.swarm_url.strip().rstrip("/")
        self._token = settings.swarm_token.strip()
        self._model = settings.swarm_model.strip() or "default"
        self._timeout = settings.swarm_timeout_seconds
        self._transport = transport

    @property
    def configured(self) -> bool:
        return bool(self._url)

    @property
    def url(self) -> str:
        return self._url

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self._token:
            headers["Authorization"] = f"Bearer {self._token}"
        return headers

    def _client(self, timeout: float) -> httpx.Client:
        return httpx.Client(timeout=timeout, transport=self._transport)

    def status(self) -> dict[str, Any]:
        if not self.configured:
            return {
                "configured": False,
                "reachable": False,
                "url": "",
                "detail": "Set AVATAR_SWARM_URL to bridge to a running JiuwenSwarm service",
            }
        try:
            with self._client(timeout=min(3.0, self._timeout)) as client:
                response = client.get(f"{self._url}/api/v1/health", headers=self._headers())
        except httpx.HTTPError as exc:
            return {
                "configured": True,
                "reachable": False,
                "url": self._url,
                "detail": f"JiuwenSwarm is unreachable ({exc.__class__.__name__})",
            }
        reachable = response.status_code == 200
        detail = None
        if not reachable:
            detail = f"JiuwenSwarm health returned HTTP {response.status_code}"
        return {"configured": True, "reachable": reachable, "url": self._url, "detail": detail}

    def chat(
        self,
        message: str,
        *,
        system_prompt: str = "",
        session_id: str | None = None,
    ) -> dict[str, Any]:
        if not self.configured:
            raise SwarmError("JiuwenSwarm bridge is not configured")
        if not egress_allowed(self._settings, self._url):
            raise SwarmError("JiuwenSwarm request blocked by outbound egress allowlist")
        text = message.strip()
        if not text:
            raise SwarmError("Message cannot be empty")
        record_egress(
            self._settings,
            "swarm",
            self._url,
            characters=len(text),
            purpose="chat",
        )
        messages: list[dict[str, str]] = []
        if system_prompt.strip():
            messages.append({"role": "system", "content": system_prompt.strip()})
        messages.append({"role": "user", "content": text})
        payload: dict[str, Any] = {
            "model": self._model,
            "messages": messages,
            "stream": False,
        }
        if session_id:
            payload["session_id"] = session_id
        try:
            with self._client(timeout=self._timeout) as client:
                response = client.post(
                    f"{self._url}/api/v1/chat/completions",
                    headers=self._headers(),
                    json=payload,
                )
        except httpx.HTTPError as exc:
            raise SwarmError(f"JiuwenSwarm is unreachable ({exc.__class__.__name__})") from exc
        if response.status_code != 200:
            raise SwarmError(f"JiuwenSwarm returned HTTP {response.status_code}")
        try:
            body = response.json()
        except ValueError as exc:
            raise SwarmError("JiuwenSwarm returned a non-JSON response") from exc
        reply = _extract_reply(body)
        if not reply:
            raise SwarmError("JiuwenSwarm returned an empty reply")
        return {"reply": reply, "session_id": session_id or ""}
