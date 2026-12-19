"""Outbound egress policy and metadata-only receipts (plan B14).

Avatar only contacts destinations the operator configured: an optional OpenAI-compatible LLM
endpoint, an optional JiuwenSwarm service, and the GPU worker. ``AVATAR_EGRESS_ALLOWLIST`` adds a
host allowlist for cloud/swarm calls (exact host or ``*.example.com`` wildcard) and acts as a kill
switch: when set, any LLM or swarm call to an unlisted host is refused. Each attempted call is
written to the hash-chained audit log as ``egress_sent`` with host/component/character count —
never message content.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

from avatar.config import Settings
from avatar.services.audit import AuditLog


def url_host(url: str) -> str:
    try:
        return (urlsplit(url).hostname or "").lower()
    except ValueError:
        return ""


def allowlist_rules(settings: Settings) -> list[str]:
    return [rule.strip().lower() for rule in settings.egress_allowlist.split(",") if rule.strip()]


def host_allowed(host: str, rules: list[str]) -> bool:
    host = host.lower()
    for rule in rules:
        normalized = rule.removeprefix("https://").removeprefix("http://").split("/")[0]
        if normalized == host or normalized == "*":
            return True
        if normalized.startswith("*.") and host.endswith(normalized[1:]):
            return True
    return False


def egress_allowed(settings: Settings, url: str) -> bool:
    rules = allowlist_rules(settings)
    if not rules:
        return True
    return host_allowed(url_host(url), rules)


def record_egress(
    settings: Settings,
    component: str,
    url: str,
    *,
    characters: int,
    purpose: str,
    redacted: bool = False,
) -> None:
    AuditLog(settings.home).record(
        "egress_sent",
        component=component,
        host=url_host(url),
        characters=characters,
        purpose=purpose,
        redacted=redacted,
    )


def destinations(settings: Settings) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = [
        {
            "component": "llm",
            "configured": bool(settings.llm_base_url and settings.llm_provider != "mock"),
            "host": url_host(settings.llm_base_url) if settings.llm_base_url else None,
            "endpoint": settings.llm_base_url.rstrip("/") if settings.llm_base_url else None,
            "provider": settings.llm_provider,
        },
        {
            "component": "worker",
            "configured": bool(settings.worker_url),
            "host": url_host(settings.worker_url) if settings.worker_url else None,
            "endpoint": settings.worker_url.rstrip("/") if settings.worker_url else None,
            "provider": "avatar-worker",
        },
        {
            "component": "swarm",
            "configured": bool(settings.swarm_url),
            "host": url_host(settings.swarm_url) if settings.swarm_url else None,
            "endpoint": settings.swarm_url.rstrip("/") if settings.swarm_url else None,
            "provider": "jiuwenswarm",
        },
    ]
    return entries


def policy_snapshot(settings: Settings, limit: int = 50) -> dict[str, Any]:
    audit = AuditLog(settings.home)
    receipts = [
        entry for entry in audit.recent(max(limit * 4, 200)) if entry.get("event") == "egress_sent"
    ][:limit]
    return {
        "destinations": destinations(settings),
        "allowlist": allowlist_rules(settings),
        "enabled": settings.egress_allowlist.strip() != "",
        "redact_cloud": settings.redact_cloud,
        "receipts": receipts,
    }


def summary_snapshot(settings: Settings, limit: int = 50) -> dict[str, Any]:
    """Egress summary for the trust pill and Settings: configured destinations and reasons."""
    snapshot = policy_snapshot(settings, limit=limit)
    entries = list(snapshot["destinations"])
    if settings.vision_base_url or settings.vision_model:
        entries.append(
            {
                "component": "vision",
                "configured": bool(settings.vision_base_url and settings.vision_model),
                "host": url_host(settings.vision_base_url) if settings.vision_base_url else None,
                "endpoint": settings.vision_base_url.rstrip("/") if settings.vision_base_url else None,
                "provider": "one-shot vision (per request)",
            }
        )
    if settings.embedding_url:
        entries.append(
            {
                "component": "embeddings",
                "configured": True,
                "host": url_host(settings.embedding_url),
                "endpoint": settings.embedding_url.rstrip("/"),
                "provider": settings.embedding_model or "embeddings",
            }
        )
    configured = [item for item in entries if item.get("configured")]
    snapshot["destinations"] = entries
    snapshot["configured"] = configured
    snapshot["local_only"] = len(configured) == 0
    snapshot["provider"] = settings.llm_provider
    snapshot["mock"] = settings.llm_provider == "mock"
    snapshot["vision"] = {
        "configured": bool(settings.vision_base_url and settings.vision_model),
        "host": url_host(settings.vision_base_url) if settings.vision_base_url else None,
        "per_request": True,
    }
    snapshot["egress_receipts"] = len(snapshot["receipts"])
    return snapshot
