"""Opt-in temporal facts with supersession and citations (C10).

This is a local-first, clean-room fact timeline (not enabled by default). It keeps
what changed and when something was said, always linked to a citation.
"""

from __future__ import annotations

import json
import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

DEFAULT_SETTINGS: dict[str, Any] = {"enabled": False}


def _root(settings: Settings) -> Path:
    return settings.home / "temporal_facts"


def _read_json(path: Path, default: dict[str, Any]) -> dict[str, Any]:
    if not path.is_file():
        return json.loads(json.dumps(default))
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return json.loads(json.dumps(default))
    return loaded if isinstance(loaded, dict) else json.loads(json.dumps(default))


def _write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def get_settings(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "settings.json", DEFAULT_SETTINGS)
    return {"enabled": bool(stored.get("enabled", False))}


def update_settings(settings: Settings, enabled: bool) -> dict[str, Any]:
    current = {"enabled": bool(enabled)}
    _write_json(_root(settings) / "settings.json", current)
    return current


def _require_enabled(settings: Settings) -> None:
    if not get_settings(settings)["enabled"]:
        raise PermissionError("Temporal facts are opt-in; enable them in settings first")


def _load_facts(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_root(settings) / "facts.json", {"facts": []})
    items = payload.get("facts")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save_facts(settings: Settings, facts: list[dict[str, Any]]) -> None:
    _write_json(_root(settings) / "facts.json", {"facts": facts})


def _clean(value: str, field: str, limit: int) -> str:
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValueError(f"{field} cannot be empty")
    if len(cleaned) > limit:
        raise ValueError(f"{field} cannot exceed {limit} characters")
    return cleaned


def _parse_effective(value: str) -> datetime:
    raw = value.strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", raw):
        raw = f"{raw}T00:00:00+00:00"
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError("valid_from must be an ISO date or datetime") from exc
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def add_fact(
    settings: Settings,
    *,
    persona_id: str,
    subject: str,
    attribute: str,
    value: str,
    valid_from: str,
    citation_quote: str,
    citation_id: str = "manual",
) -> dict[str, Any]:
    """Add a cited fact, superseding the active fact for the same subject/attribute."""
    _require_enabled(settings)
    persona = _clean(persona_id, "persona_id", 80)
    subj = _clean(subject, "subject", 80)
    attr = _clean(attribute, "attribute", 80)
    val = _clean(value, "value", 300)
    quote = _clean(citation_quote, "citation_quote", 500)
    source_id = " ".join(citation_id.split())[:120] or "manual"
    effective = _parse_effective(valid_from)
    facts = _load_facts(settings)
    active = [
        item
        for item in facts
        if item.get("active")
        and item.get("persona_id") == persona
        and str(item.get("subject", "")).lower() == subj.lower()
        and str(item.get("attribute", "")).lower() == attr.lower()
    ]
    previous: dict[str, Any] | None = None
    if active:
        previous = max(active, key=lambda item: str(item.get("valid_from", "")))
        previous_effective = _parse_effective(str(previous["valid_from"]))
        if effective < previous_effective:
            raise ValueError("valid_from must not be earlier than the active fact")
    now = datetime.now(UTC)
    fact_id = f"fact-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
    if previous is not None:
        previous["active"] = False
        previous["valid_to"] = effective.isoformat()
        previous["superseded_by"] = fact_id
    record: dict[str, Any] = {
        "id": fact_id,
        "persona_id": persona,
        "subject": subj,
        "attribute": attr,
        "value": val,
        "valid_from": effective.isoformat(),
        "valid_to": None,
        "recorded_at": now.isoformat(timespec="seconds"),
        "active": True,
        "supersedes": previous["id"] if previous is not None else None,
        "superseded_by": None,
        "citation": {"source": source_id, "quote": quote},
    }
    facts.append(record)
    _save_facts(settings, facts)
    return record


def delete_fact(settings: Settings, fact_id: str) -> bool:
    facts = _load_facts(settings)
    remaining = [item for item in facts if item.get("id") != fact_id]
    if len(remaining) == len(facts):
        return False
    _save_facts(settings, remaining)
    return True


def _is_active_at(item: dict[str, Any], at: datetime) -> bool:
    start = _parse_effective(str(item.get("valid_from", "")))
    if at < start:
        return False
    end_raw = item.get("valid_to")
    if end_raw:
        end = _parse_effective(str(end_raw))
        return at < end
    return bool(item.get("active", True))


def query_facts(
    settings: Settings,
    *,
    persona_id: str | None = None,
    subject: str | None = None,
    attribute: str | None = None,
    question: str | None = None,
    at: str | None = None,
) -> dict[str, Any]:
    """Answer 'what changed / when did I say' with timeline, supersession and citations."""
    _require_enabled(settings)
    at_time = _parse_effective(at) if at else None
    needle = " ".join(question.split()).lower() if question else ""
    subject_l = " ".join(subject.split()).lower() if subject else ""
    attribute_l = " ".join(attribute.split()).lower() if attribute else ""
    matched: list[dict[str, Any]] = []
    for item in _load_facts(settings):
        if persona_id and item.get("persona_id") != persona_id.strip():
            continue
        if subject_l and str(item.get("subject", "")).lower() != subject_l:
            continue
        if attribute_l and str(item.get("attribute", "")).lower() != attribute_l:
            continue
        if needle:
            haystack = " ".join(
                [
                    str(item.get("subject", "")),
                    str(item.get("attribute", "")),
                    str(item.get("value", "")),
                    str(item.get("citation", {}).get("quote", "")),
                ]
            ).lower()
            if needle not in haystack:
                continue
        if at_time is not None and not _is_active_at(item, at_time):
            continue
        matched.append(item)
    matched.sort(key=lambda item: str(item.get("valid_from", "")))
    groups: dict[str, list[dict[str, Any]]] = {}
    for item in matched:
        key = (
            f"{item.get('persona_id')}|{str(item.get('subject', '')).lower()}|"
            f"{str(item.get('attribute', '')).lower()}"
        )
        groups.setdefault(key, []).append(item)
    timeline = []
    for items in groups.values():
        current = next((entry for entry in reversed(items) if entry.get("active")), items[-1])
        timeline.append(
            {
                "persona_id": items[0].get("persona_id"),
                "subject": items[0].get("subject"),
                "attribute": items[0].get("attribute"),
                "current": current,
                "changed": len(items) > 1,
                "history": [
                    {
                        "id": entry.get("id"),
                        "value": entry.get("value"),
                        "valid_from": entry.get("valid_from"),
                        "valid_to": entry.get("valid_to"),
                        "active": entry.get("active"),
                        "supersedes": entry.get("supersedes"),
                        "superseded_by": entry.get("superseded_by"),
                        "citation": entry.get("citation"),
                    }
                    for entry in items
                ],
            }
        )
    return {
        "mode": "as_of" if at_time is not None else "timeline",
        "at": at_time.isoformat() if at_time is not None else None,
        "count": len(matched),
        "groups": timeline,
        "facts": matched,
    }
