"""Visitor-channel helpers shared by the API and the embed CORS middleware."""

from __future__ import annotations

import re


def origin_allowed(allowed_origins: str, origin: str | None) -> bool:
    """Return True when a browser origin may use a channel (empty list allows any website)."""
    rules = [
        item.strip().lower().rstrip("/")
        for item in re.split(r"[,\n\s]+", allowed_origins or "")
        if item.strip()
    ]
    if not rules or not origin:
        return True
    clean = origin.strip().lower().rstrip("/")
    host = re.sub(r"^https?://", "", clean)
    for rule in rules:
        normalized = re.sub(r"^https?://", "", rule)
        if rule == "*" or clean == rule or host == normalized:
            return True
        if normalized.startswith("*.") and host.endswith(normalized[1:]):
            return True
    return False
