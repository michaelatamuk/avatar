"""Helpers for optional local-only model workers (Imagine, Animate, Look).

Avatar only talks to a worker on this machine. A non-loopback worker URL is ignored so a
feature can never silently send photos to a remote service.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import urlparse

import httpx

from avatar.config import Settings

LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1", "0.0.0.0"}


def loopback_base_url(raw: str) -> str:
    """Return a normalised base URL only when it points at loopback, else an empty string."""
    value = str(raw or "").strip().rstrip("/")
    if not value:
        return ""
    try:
        parsed = urlparse(value)
        host = (parsed.hostname or "").strip().lower()
    except ValueError:
        return ""
    if parsed.scheme not in {"http", "https"} or host not in LOOPBACK_HOSTS:
        return ""
    return value


def worker_headers(settings: Settings) -> dict[str, str]:
    headers: dict[str, str] = {}
    if settings.worker_token:
        headers["X-Avatar-Token"] = settings.worker_token
    return headers


def worker_base_url(settings: Settings) -> str:
    if not settings.worker_configured:
        return ""
    return loopback_base_url(settings.worker_url)


def worker_health(settings: Settings) -> dict[str, Any]:
    """Return the worker /health payload plus local-only status details."""
    result: dict[str, Any] = {
        "worker_configured": bool(settings.worker_configured),
        "worker_local": False,
        "body": None,
        "error": None,
    }
    if not settings.worker_configured:
        return result
    base_url = worker_base_url(settings)
    if not base_url:
        result["error"] = "Only a local worker on this machine is used"
        return result
    result["worker_local"] = True
    try:
        with httpx.Client(timeout=6.0) as client:
            response = client.get(f"{base_url}/health", headers=worker_headers(settings))
    except httpx.HTTPError as exc:
        result["error"] = f"Worker unreachable ({exc.__class__.__name__})"
        return result
    if response.status_code != 200:
        result["error"] = f"Worker returned HTTP {response.status_code}"
        return result
    try:
        body = response.json()
    except ValueError:
        result["error"] = "Worker returned an invalid response"
        return result
    if not isinstance(body, dict):
        result["error"] = "Worker returned an invalid response"
        return result
    result["body"] = body
    return result


def worker_capability(settings: Settings, key: str) -> dict[str, Any]:
    """Describe whether a named worker capability (image/animate/vision) is available."""
    health = worker_health(settings)
    body = health.get("body") if isinstance(health.get("body"), dict) else {}
    capabilities = body.get("capabilities", {}) if isinstance(body, dict) else {}
    models = body.get("models", {}) if isinstance(body, dict) else {}
    info = models.get(key, {}) if isinstance(models, dict) else {}
    available = bool(isinstance(capabilities, dict) and capabilities.get(key, False))
    return {
        "worker_configured": health["worker_configured"],
        "worker_local": health["worker_local"],
        "worker_available": available,
        "worker_model": str(info.get("model", "")) if isinstance(info, dict) else "",
        "worker_error": health["error"],
    }
