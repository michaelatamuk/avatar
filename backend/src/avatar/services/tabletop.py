"""Local tabletop RPG game-master / NPC mode: dice, inventory, notes, campaign memory (P3)."""

from __future__ import annotations

import io
import json
import os
import random
import re
import secrets
import textwrap
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from avatar.config import Settings
from avatar.services.llm import ChatMessage, LLMProvider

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
        "scribe": None,
        "rules": "local dice, shared inventory and campaign notes; no per-line cloud calls",
    }
    campaigns = _load(settings)
    campaigns.append(campaign)
    _save(settings, campaigns)
    return campaign


def update_campaign(
    settings: Settings, campaign_id: str, *, name: str | None = None
) -> dict[str, Any] | None:
    campaigns = _load(settings)
    target = _find(campaigns, campaign_id)
    if target is None:
        return None
    if name is not None:
        clean_name = " ".join(str(name).split())
        if not clean_name:
            raise ValueError("Campaign name cannot be empty")
        if len(clean_name) > 100:
            raise ValueError("Campaign name cannot exceed 100 characters")
        target["name"] = clean_name
        _save(settings, campaigns)
    return target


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


def campaign_turn(
    settings: Settings,
    campaign_id: str,
    *,
    action: str,
    npc_id: str = "",
    llm: LLMProvider | None = None,
) -> dict[str, Any] | None:
    campaigns = _load(settings)
    target = _find(campaigns, campaign_id)
    if target is None:
        return None
    clean_action = " ".join(str(action or "").split())[:600]
    if not clean_action:
        raise ValueError("Player action cannot be empty")
    npcs = target.get("npcs") if isinstance(target.get("npcs"), list) else []
    npc = next((item for item in npcs if item.get("id") == npc_id), None)
    if npc is None and npcs:
        npc = npcs[0]
    if npc is None:
        npc = {"id": "", "name": "Game Master", "role": "Narrator"}
    preset = NPC_PRESETS.get(str(npc.get("id") or ""), {})
    reply = ""
    source = "demo"
    if llm is not None and not getattr(llm, "is_mock", True):
        try:
            reply = llm.complete(
                [
                    ChatMessage(
                        role="system",
                        content=(
                            "You are a local tabletop game master. Reply as the named NPC in "
                            "2-3 short sentences, advancing the scene and ending with a clear "
                            "hook for the player's next action. No markdown."
                        ),
                    ),
                    ChatMessage(
                        role="user",
                        content=(
                            f"Campaign: {target.get('name', '')}\n"
                            f"NPC: {npc.get('name', '')} ({npc.get('role', '')})\n"
                            f"NPC hook: {preset.get('hook', '')}\n"
                            f"Player action: {clean_action}"
                        ),
                    ),
                ]
            )
            cleaned_reply = " ".join(str(reply or "").split())[:800]
            if cleaned_reply:
                reply = cleaned_reply
                source = "llm"
        except Exception:
            reply = ""
    if not reply:
        hook = preset.get("hook") or "The scene shifts and waits for your next move."
        reply = (
            f"{npc.get('name', 'Game Master')} reacts to your move: \"{clean_action[:160]}\". "
            f"{hook}"
        )
    entry: dict[str, Any] = {
        "type": "gm",
        "at": datetime.now(UTC).isoformat(timespec="seconds"),
        "npc_id": npc.get("id", ""),
        "npc_name": npc.get("name", "Game Master"),
        "action": clean_action,
        "text": reply,
        "source": source,
    }
    target.setdefault("log", []).append(entry)
    target["log"] = target["log"][-200:]
    _save(settings, campaigns)
    return entry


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


def scribe_campaign(settings: Settings, campaign_id: str) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scribe_analyze

    campaigns = _load(settings)
    target = _find(campaigns, campaign_id)
    if target is None:
        return None
    lines: list[str] = []
    for note in target.get("notes") or []:
        if not isinstance(note, dict):
            continue
        text = str(note.get("text") or "").strip()
        title = str(note.get("title") or "").strip()
        if text:
            lines.append(f"{title}: {text}" if title else text)
        elif title:
            lines.append(title)
    for entry in target.get("log") or []:
        if not isinstance(entry, dict):
            continue
        kind = str(entry.get("type") or "")
        if kind == "gm":
            speaker = str(entry.get("npc_name") or "Game Master").strip()
            text = str(entry.get("text") or "").strip() or str(entry.get("action") or "").strip()
            if text:
                lines.append(f"{speaker}: {text}")
        elif kind == "roll":
            label = str(entry.get("label") or "Roll").strip()
            lines.append(f"{label}: {entry.get('notation') or ''} = {entry.get('total')}")
        elif kind == "inventory":
            action = str(entry.get("action") or "").strip()
            item = str(entry.get("item") or "").strip()
            quantity = entry.get("quantity") or 0
            if item:
                lines.append(f"Inventory: {action} {quantity} x {item}")
        elif kind == "note":
            title = str(entry.get("title") or "").strip()
            if title:
                lines.append(f"Note: {title}")
    if not lines:
        raise ValueError("Add session notes or campaign log entries before labeling speakers")
    target["scribe"] = scribe_analyze("\n".join(lines))
    _save(settings, campaigns)
    return target


def _pdf_font(size: int) -> Any:
    for candidate in ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"):
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def export_pdf(settings: Settings, campaign_id: str) -> bytes | None:
    campaign = get_campaign(settings, campaign_id)
    if campaign is None:
        return None
    width, height = 900, 1200
    pages: list[Image.Image] = []
    page = Image.new("RGB", (width, height), (252, 249, 242))
    draw = ImageDraw.Draw(page)
    margin = 60
    y = 60

    def finish() -> None:
        draw.text(
            (margin, height - 38),
            "Local campaign recap - dice, inventory and notes are stored on this machine - no per-line cloud calls.",
            font=_pdf_font(9),
            fill=(118, 105, 86),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (252, 249, 242))
        draw = ImageDraw.Draw(page)
        y = 60

    def lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int = 76, step: int = 21) -> None:
        nonlocal y
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y + step > height - 75:
                    new_page()
                draw.text((margin, y), line, font=font, fill=fill)
                y += step

    draw.text((margin, y), "SESSION RECAP", font=_pdf_font(12), fill=(146, 64, 14))
    y += 24
    lines(str(campaign.get("name") or "Campaign"), _pdf_font(30), (43, 33, 24), wrap=38, step=36)
    y += 2
    lines(
        f"Created {campaign.get('created_at') or ''} - {len(campaign.get('npcs') or [])} NPC(s) - "
        f"{len(campaign.get('inventory') or [])} inventory item(s) - {len(campaign.get('notes') or [])} note(s)",
        _pdf_font(11),
        (118, 105, 86),
    )
    y += 16
    draw.text((margin, y), "CAST", font=_pdf_font(11), fill=(146, 64, 14))
    y += 20
    npcs = campaign.get("npcs") or []
    if not npcs:
        lines("No NPCs in this campaign.", _pdf_font(12), (118, 105, 86))
    for npc in npcs:
        lines(f"- {npc.get('name') or ''} - {npc.get('role') or ''}", _pdf_font(13), (43, 33, 24), wrap=78, step=20)
    y += 14
    draw.text((margin, y), "INVENTORY", font=_pdf_font(11), fill=(146, 64, 14))
    y += 20
    inventory = campaign.get("inventory") or []
    if not inventory:
        lines("(empty)", _pdf_font(12), (118, 105, 86))
    for entry in inventory:
        note = f" ({entry.get('note')})" if entry.get("note") else ""
        lines(f"- {entry.get('item') or ''} x {entry.get('quantity') or 0}{note}", _pdf_font(13), (43, 33, 24), wrap=78, step=20)
    y += 14
    draw.text((margin, y), "NOTES", font=_pdf_font(11), fill=(146, 64, 14))
    y += 20
    notes = campaign.get("notes") or []
    if not notes:
        lines("No notes yet.", _pdf_font(12), (118, 105, 86))
    for note in notes:
        if note.get("title"):
            lines(str(note.get("title") or ""), _pdf_font(14), (43, 33, 24), wrap=70, step=22)
        lines(str(note.get("text") or ""), _pdf_font(12), (61, 52, 42), wrap=80, step=19)
        y += 8
    y += 8
    draw.text((margin, y), "RECENT ROLLS", font=_pdf_font(11), fill=(146, 64, 14))
    y += 20
    rolls = [entry for entry in (campaign.get("log") or []) if entry.get("type") == "roll"][-20:]
    if not rolls:
        lines("No dice rolls recorded yet.", _pdf_font(12), (118, 105, 86))
    for entry in rolls:
        values = ", ".join(str(item) for item in (entry.get("kept") or entry.get("rolls") or []))
        label = f" ({entry.get('label')})" if entry.get("label") else ""
        lines(
            f"- {entry.get('notation') or ''}{label}: {values} = {entry.get('total')}",
            _pdf_font(12),
            (61, 52, 42),
            wrap=82,
            step=19,
        )
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def delete_note(settings: Settings, campaign_id: str, note_id: str) -> bool:
    campaigns = _load(settings)
    target = _find(campaigns, campaign_id)
    if target is None:
        return False
    notes = target.get("notes") if isinstance(target.get("notes"), list) else []
    remaining = [note for note in notes if note.get("id") != note_id]
    if len(remaining) == len(notes):
        return False
    target["notes"] = remaining
    _save(settings, campaigns)
    return True


def export_json(settings: Settings, item_id: str) -> str | None:
    project = get_project(settings, item_id) if 'get_project' in globals() else get_campaign(settings, item_id)
    if project is None:
        return None
    return json.dumps(project, ensure_ascii=False, indent=2)


def illustrate_campaign(
    settings: Settings,
    campaign_id: str,
    *,
    prompt: str,
    kind: str = "scene",
    npc_id: str = "",
) -> dict[str, Any] | None:
    from avatar.services import imagine as imagine_service

    campaigns = _load(settings)
    campaign = _find(campaigns, campaign_id)
    if campaign is None:
        return None
    cleaned = " ".join(str(prompt or "").split())[:500]
    if not cleaned:
        raise ValueError("Describe the scene or portrait to illustrate")
    art_kind = "portrait" if str(kind or "").strip().lower() == "portrait" else "scene"
    image = imagine_service.generate_image(
        settings,
        prompt=cleaned,
        style="portrait" if art_kind == "portrait" else "cinematic",
        aspect="1:1" if art_kind == "portrait" else "16:9",
    )
    item = {
        "id": f"tti-{uuid.uuid4().hex[:10]}",
        "kind": art_kind,
        "npc_id": " ".join(str(npc_id or "").split())[:80],
        "prompt": cleaned,
        "image_id": image.get("id", ""),
        "image_url": image.get("image_url", ""),
        "generator": image.get("generator", "local-demo"),
        "label": image.get("label", "AI-generated"),
        "note": image.get("note", ""),
        "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
    }
    illustrations = campaign.get("illustrations") if isinstance(campaign.get("illustrations"), list) else []
    illustrations.insert(0, item)
    campaign["illustrations"] = illustrations[:30]
    campaign["updated_at"] = item["created_at"]
    _save(settings, campaigns)
    return campaign


def add_campaign_ambience(
    settings: Settings,
    campaign_id: str,
    *,
    prompt: str = "",
    preset: str = "",
    duration: int = 5,
) -> dict[str, Any] | None:
    from avatar.services import sound as sound_service

    campaigns = _load(settings)
    campaign = _find(campaigns, campaign_id)
    if campaign is None:
        return None
    clip = sound_service.create_clip(
        settings,
        title=f"{campaign.get('name', 'Campaign')} ambience",
        prompt=prompt,
        preset=preset,
        duration=duration,
    )
    item = {
        "id": f"tta-{uuid.uuid4().hex[:10]}",
        "clip_id": clip.get("id", ""),
        "title": clip.get("title", "Ambience"),
        "prompt": clip.get("prompt", ""),
        "preset": clip.get("preset", ""),
        "duration": clip.get("duration", duration),
        "audio_url": clip.get("audio_url", ""),
        "generator": clip.get("generator", "local-demo"),
        "label": clip.get("label", "AI-generated"),
        "note": clip.get("note", ""),
        "created_at": clip.get("created_at", ""),
    }
    ambience = campaign.get("ambience") if isinstance(campaign.get("ambience"), list) else []
    ambience.insert(0, item)
    campaign["ambience"] = ambience[:20]
    campaign["updated_at"] = item["created_at"] or datetime.now(UTC).isoformat(timespec="seconds")
    _save(settings, campaigns)
    return campaign
