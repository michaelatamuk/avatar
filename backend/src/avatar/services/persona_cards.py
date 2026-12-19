"""Portable persona cards: Avatar export/import plus untrusted Character Card import.

Exports contain only configuration and optional memories — never photo/voice binaries or auth
data. Imports treat the incoming JSON as untrusted: re-validate every field, generate a new id,
ignore unknown properties, and for Character Card V2/V3 payloads strip embedded assets, lorebooks,
regex scripts, alternate greetings and the card's own ``system_prompt`` override (only description
and personality are mapped into persona instructions).
"""

from __future__ import annotations

import re
from typing import Any

from avatar.models import Memory, MemoryProvenance, Persona
from avatar.services.capabilities import JOB_IDS, default_jobs_for_mode, normalize_jobs

CARD_FORMAT = "avatar-persona"
CARD_VERSION = 1
MAX_IMPORT_MEMORIES = 200
VALID_MODES = {"companion", "coach", "assistant", "presenter"}
VALID_SOURCES = {"manual", "auto", "chat"}
VOICE_ID_PATTERN = re.compile(r"^[a-z0-9_-]{1,80}$")


class PersonaCardError(ValueError):
    """User-safe persona import error."""


def _bounded_text(value: Any, limit: int, field: str, required: bool = False) -> str:
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise PersonaCardError(f"{field} must be text")
    cleaned = value.strip()
    if required and not cleaned:
        raise PersonaCardError(f"{field} is required")
    if len(cleaned) > limit:
        raise PersonaCardError(f"{field} is longer than {limit} characters")
    return cleaned


def export_persona_card(
    persona: Persona,
    memories: list[Memory],
    provenance: dict[str, MemoryProvenance],
    include_memories: bool = True,
) -> dict[str, Any]:
    stored_jobs = normalize_jobs(getattr(persona, "enabled_jobs", "[]"))
    effective_jobs = stored_jobs or default_jobs_for_mode(persona.mode)
    card: dict[str, Any] = {
        "format": CARD_FORMAT,
        "version": CARD_VERSION,
        "persona": {
            "name": persona.name,
            "tagline": persona.tagline,
            "mode": persona.mode,
            "role_label": getattr(persona, "role_label", "") or "",
            "purpose": getattr(persona, "purpose", "") or "",
            "enabled_jobs": effective_jobs,
            "tools_enabled": bool(
                getattr(persona, "tools_enabled", False) or "tools" in effective_jobs
            ),
            "language": persona.language,
            "system_prompt": persona.system_prompt,
            "voice_id": persona.voice_id if persona.voice_id != "custom" else "",
            "has_photo": bool(persona.photo_path),
            "has_custom_voice": bool(persona.voice_sample_path),
            "memories": [],
        },
    }
    if include_memories:
        items: list[dict[str, str]] = []
        for memory in memories:
            row = provenance.get(memory.id)
            items.append(
                {
                    "content": memory.content,
                    "source_type": row.source_type if row is not None else "manual",
                    "source_quote": row.source_quote if row is not None else "",
                }
            )
        card["persona"]["memories"] = items
    return card


def _parse_memories(raw: Any) -> list[dict[str, str]]:
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise PersonaCardError("memories must be a list")
    if len(raw) > MAX_IMPORT_MEMORIES:
        raise PersonaCardError(f"Too many memories (maximum {MAX_IMPORT_MEMORIES})")
    parsed: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in raw:
        if isinstance(item, str):
            item = {"content": item}
        if not isinstance(item, dict):
            continue
        content = _bounded_text(item.get("content"), 1000, "memory content")
        if not content:
            continue
        folded = content.casefold()
        if folded in seen:
            continue
        seen.add(folded)
        source_type = str(item.get("source_type", "manual")).strip().lower()
        if source_type not in VALID_SOURCES:
            source_type = "manual"
        quote = _bounded_text(item.get("source_quote", ""), 600, "memory source quote")
        parsed.append({"content": content, "source_type": source_type, "source_quote": quote})
    return parsed


def _from_avatar_card(payload: dict[str, Any]) -> dict[str, Any]:
    version = payload.get("version", CARD_VERSION)
    if not isinstance(version, int) or version > CARD_VERSION or version < 1:
        raise PersonaCardError("Unsupported persona card version")
    raw = payload.get("persona")
    if not isinstance(raw, dict):
        raise PersonaCardError("The card is missing its persona object")
    name = _bounded_text(raw.get("name"), 60, "name", required=True)
    mode = str(raw.get("mode", "companion")).strip().lower()
    if mode not in VALID_MODES:
        mode = "companion"
    language = _bounded_text(raw.get("language", "auto"), 16, "language") or "auto"
    voice_id = str(raw.get("voice_id", "")).strip()
    if not VOICE_ID_PATTERN.match(voice_id):
        voice_id = ""
    raw_jobs = normalize_jobs(raw.get("enabled_jobs"))
    jobs = raw_jobs or default_jobs_for_mode(mode)
    raw_tools = raw.get("tools_enabled")
    tools_enabled = bool(raw_tools) if isinstance(raw_tools, bool) else "tools" in jobs
    if "tools" in jobs:
        tools_enabled = True
    return {
        "name": name,
        "tagline": _bounded_text(raw.get("tagline", ""), 120, "tagline"),
        "mode": mode,
        "role_label": _bounded_text(raw.get("role_label", ""), 80, "role_label"),
        "purpose": _bounded_text(raw.get("purpose", ""), 400, "purpose"),
        "enabled_jobs": [job for job in JOB_IDS if job in jobs],
        "tools_enabled": tools_enabled,
        "language": language,
        "system_prompt": _bounded_text(raw.get("system_prompt", ""), 4000, "instructions"),
        "voice_id": voice_id,
        "memories": _parse_memories(raw.get("memories")),
        "source_format": CARD_FORMAT,
    }


def _from_character_card(payload: dict[str, Any]) -> dict[str, Any]:
    raw = payload.get("data") if isinstance(payload.get("data"), dict) else payload
    assert isinstance(raw, dict)
    name = _bounded_text(raw.get("name"), 60, "name", required=True)
    description = _bounded_text(raw.get("description", ""), 3000, "description")
    personality = _bounded_text(raw.get("personality", ""), 1200, "personality")
    parts: list[str] = []
    if description:
        parts.append(description)
    if personality:
        parts.append(f"Personality: {personality}")
    prompt = "\n\n".join(parts)[:4000]
    return {
        "name": name,
        "tagline": "Imported character card",
        "mode": "companion",
        "role_label": "",
        "purpose": "",
        "enabled_jobs": default_jobs_for_mode("companion"),
        "tools_enabled": False,
        "language": "auto",
        "system_prompt": prompt,
        "voice_id": "",
        "memories": [],
        "source_format": "character-card",
    }


def parse_import_card(payload: Any) -> dict[str, Any]:
    """Validate an untrusted persona/card payload and return normalized Avatar fields."""
    if not isinstance(payload, dict):
        raise PersonaCardError("Expected a JSON object")
    if payload.get("format") == CARD_FORMAT:
        return _from_avatar_card(payload)
    spec = str(payload.get("spec", ""))
    if spec in {"chara_card_v2", "chara_card_v3"} or isinstance(payload.get("data"), dict):
        return _from_character_card(payload)
    if isinstance(payload.get("persona"), dict):
        # Lenient Avatar-style cards without a format marker still go through strict validation.
        return _from_avatar_card({"format": CARD_FORMAT, "version": 1, **payload})
    if "name" in payload:
        return _from_character_card(payload)
    raise PersonaCardError("Unrecognized persona card format")
