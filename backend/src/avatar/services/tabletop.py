"""Local tabletop RPG game-master / NPC mode: dice, inventory, notes, campaign memory (P3)."""

from __future__ import annotations

import json
import os
import random
import re
import secrets
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

DICE_RE = re.compile(r"^(\d{1,2})?d(\d{1,4})(?:(kh|kl)(\d{1,2}))?([+-]\d{1,4})?$")

NPC_PRESETS: dict[str, dict[str, Any]] = {
    "innkeeper": {
        "name": "Mara the Innkeeper",
        "role": "Innkeeper",
        "traits": ["warm", "gossipy", "protective of the village"],
        "hook": "Knows every rumour that passes through the common room.",
        "voice_hint": "Chatty, practical, always wiping a mug.",
    },
    "guard-captain": {
        "name": "Captain Orin",
        "role": "Guard captain",
        "traits": ["stern", "fair", "tired"],
        "hook": "Needs help with a problem the watch cannot officially handle.",
        "voice_hint": "Short sentences, asks for specifics.",
    },
    "village-elder": {
        "name": "Elder Sable",
        "role": "Village elder",
        "traits": ["patient", "mysterious", "kind"],
        "hook": "Remembers an old promise tied to the party's quest.",
        "voice_hint": "Slow and thoughtful, uses riddles.",
    },
    "merchant": {
        "name": "Pim Quickcoin",
        "role": "Travelling merchant",
        "traits": ["cheerful", "shrewd", "restless"],
        "hook": "Has a map fragment for sale or trade.",
        "voice_hint": "Fast-talking, always offers a deal.",
    },
    "rival-adventurer": {
        "name": "Vex the Bold",
        "role": "Rival adventurer",
        "traits": ["confident", "competitive", "secretly generous"],
        "hook": "Wants the same prize as the party.",
        "voice_hint": "Boastful, then unexpectedly helpful.",
    },
}


def list_npc_presets() -> list[dict[str, Any]]:
    return [{"id": preset_id, **data} for preset_id, data in NPC_PRESETS.items()]


def roll_dice(
    notation: str, rng: random.Random | random.SystemRandom | None = None
) -> dict[str, Any]:
    """Roll NdS with optional keep-highest/lowest and a flat modifier."""
    raw = " ".join(notation.split()).lower().replace(" ", "")
    if not raw:
        raise ValueError("Dice notation cannot be empty")
    match = DICE_RE.fullmatch(raw)
    if match is None:
        raise ValueError("Use dice notation like d20, 2d6+3 or 4d6kh3")
    count = int(match.group(1) or 1)
    sides = int(match.group(2))
    if count < 1 or count > 50:
        raise ValueError("Dice count must be between 1 and 50")
    if sides < 2 or sides > 1000:
        raise ValueError("Dice sides must be between 2 and 1000")
    keep_mode = match.group(3)
    keep_raw = match.group(4)
    modifier = int(match.group(5) or 0)
    if abs(modifier) > 1000:
        raise ValueError("Modifier must be between -1000 and 1000")
    source = rng or secrets.SystemRandom()
    rolls = [int(source.randint(1, sides)) for _ in range(count)]
    kept = list(rolls)
    if keep_mode is not None:
        keep_n = int(keep_raw)
        if keep_n < 1 or keep_n > count:
            raise ValueError("keep count must be between 1 and the number of dice")
        ordered = sorted(range(count), key=lambda index: rolls[index], reverse=keep_mode == "kh")
        keep_indexes = set(ordered[:keep_n])
        kept = [rolls[index] for index in range(count) if index in keep_indexes]
    total = sum(kept) + modifier
    return {
        "notation": raw,
        "count": count,
        "sides": sides,
        "rolls": rolls,
        "kept": kept,
        "modifier": modifier,
        "total": total,
        "keep": f"{keep_mode}{keep_raw}" if keep_mode else None,
    }


def _root(settings: Settings) -> Path:
    return settings.home / "tabletop"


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


def _load(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_root(settings) / "campaigns.json", {"campaigns": []})
    items = payload.get("campaigns")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save(settings: Settings, campaigns: list[dict[str, Any]]) -> None:
    _write_json(_root(settings) / "campaigns.json", {"campaigns": campaigns})


def _find(campaigns: list[dict[str, Any]], campaign_id: str) -> dict[str, Any] | None:
    return next((item for item in campaigns if item.get("id") == campaign_id), None)


def list_campaigns(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_load(settings), key=lambda item: str(item.get("created_at", "")), reverse=True)


def get_campaign(settings: Settings, campaign_id: str) -> dict[str, Any] | None:
    return _find(_load(settings), campaign_id)


def create_campaign(
    settings: Settings, *, name: str, npcs: list[str] | None = None
) -> dict[str, Any]:
    clean_name = " ".join(name.split())
    if not clean_name:
        raise ValueError("Campaign name cannot be empty")
    if len(clean_name) > 100:
        raise ValueError("Campaign name cannot exceed 100 characters")
    npc_ids = npcs or ["innkeeper"]
    if len(npc_ids) > 6:
        raise ValueError("At most six NPC presets can join a campaign")
    unknown = [npc_id for npc_id in npc_ids if npc_id not in NPC_PRESETS]
    if unknown:
        raise ValueError(f"Unknown NPC preset: {unknown[0]}")
    now = datetime.now(UTC)
    campaign: dict[str, Any] = {
        "id": f"campaign-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}",
        "name": clean_name,
        "created_at": now.isoformat(timespec="seconds"),
        "npcs": [
            {"id": npc_id, "name": NPC_PRESETS[npc_id]["name"], "role": NPC_PRESETS[npc_id]["role"]}
            for npc_id in dict.fromkeys(npc_ids)
        ],
        "inventory": [],
        "notes": [],
        "log": [],
        "rules": "local dice, shared inventory and campaign notes; no per-line cloud calls",
    }
    campaigns = _load(settings)
    campaigns.append(campaign)
    _save(settings, campaigns)
    return campaign


def delete_campaign(settings: Settings, campaign_id: str) -> bool:
    campaigns = _load(settings)
    remaining = [item for item in campaigns if item.get("id") != campaign_id]
    if len(remaining) == len(campaigns):
        return False
    _save(settings, remaining)
    return True


def campaign_roll(
    settings: Settings,
    campaign_id: str,
    *,
    notation: str,
    label: str = "",
    rng: random.Random | random.SystemRandom | None = None,
) -> dict[str, Any] | None:
    campaigns = _load(settings)
    target = _find(campaigns, campaign_id)
    if target is None:
        return None
    result = roll_dice(notation, rng=rng)
    entry = {
        "type": "roll",
        "at": datetime.now(UTC).isoformat(timespec="seconds"),
        "label": " ".join(label.split())[:80],
        **result,
    }
    target.setdefault("log", []).append(entry)
    target["log"] = target["log"][-200:]
    _save(settings, campaigns)
    return entry


def update_inventory(
    settings: Settings,
    campaign_id: str,
    *,
    action: str,
    item: str,
    quantity: int = 1,
    note: str = "",
) -> dict[str, Any] | None:
    campaigns = _load(settings)
    target = _find(campaigns, campaign_id)
    if target is None:
        return None
    clean_item = " ".join(item.split())[:80]
    if not clean_item:
        raise ValueError("Item name cannot be empty")
    if quantity < 1 or quantity > 999:
        raise ValueError("quantity must be between 1 and 999")
    mode = action.strip().lower()
    if mode not in {"add", "remove"}:
        raise ValueError("action must be add or remove")
    inventory: list[dict[str, Any]] = target.setdefault("inventory", [])
    existing = next(
        (entry for entry in inventory if str(entry.get("item", "")).lower() == clean_item.lower()),
        None,
    )
    clean_note = " ".join(note.split())[:160]
    if mode == "add":
        if existing is None:
            inventory.append({"item": clean_item, "quantity": quantity, "note": clean_note})
        else:
            existing["quantity"] = int(existing.get("quantity", 0)) + quantity
            if clean_note:
                existing["note"] = clean_note
    else:
        if existing is None or int(existing.get("quantity", 0)) < quantity:
            raise ValueError("Not enough of that item in the inventory")
        existing["quantity"] = int(existing.get("quantity", 0)) - quantity
        if existing["quantity"] == 0:
            inventory.remove(existing)
    target.setdefault("log", []).append(
        {
            "type": "inventory",
            "at": datetime.now(UTC).isoformat(timespec="seconds"),
            "action": mode,
            "item": clean_item,
            "quantity": quantity,
            "note": clean_note,
        }
    )
    target["log"] = target["log"][-200:]
    _save(settings, campaigns)
    return {"campaign_id": campaign_id, "inventory": inventory, "last": target["log"][-1]}


def add_note(
    settings: Settings, campaign_id: str, *, text: str, title: str = ""
) -> dict[str, Any] | None:
    campaigns = _load(settings)
    target = _find(campaigns, campaign_id)
    if target is None:
        return None
    clean_text = " ".join(text.split())[:2000]
    if not clean_text:
        raise ValueError("Note text cannot be empty")
    note = {
        "id": f"note-{uuid.uuid4().hex[:8]}",
        "title": " ".join(title.split())[:100],
        "text": clean_text,
        "at": datetime.now(UTC).isoformat(timespec="seconds"),
    }
    target.setdefault("notes", []).append(note)
    target["notes"] = target["notes"][-200:]
    target.setdefault("log", []).append({"type": "note", "at": note["at"], "title": note["title"]})
    target["log"] = target["log"][-200:]
    _save(settings, campaigns)
    return note
