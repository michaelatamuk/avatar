"""Legacy/estate lifecycle settings, triggers and real-vs-generated labels (F14)."""

from __future__ import annotations

import json
import os
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

TRIGGERS = {"none", "documented_instruction", "executor_request", "incapacity"}
REQUESTERS = {"executor", "next_of_kin", "staff", "guest"}
PLAYBACK_MODES = {"real_recording", "generated_in_style"}
DEFAULT_SETTINGS: dict[str, Any] = {
    "trigger": "none",
    "posthumous_playback_enabled": False,
    "retention_years": 10,
    "executor_name": "",
    "executor_contact": "",
    "trusted_contact_name": "",
    "trusted_contact_contact": "",
    "documented_instruction": "",
    "labels": {
        "real_recording": "Real recording (original voice)",
        "generated_in_style": "Generated in style - synthetic, not the real recording",
    },
    "consequences": {
        "posthumous_off": (
            "Nothing plays after death unless you turn this on and record a verified executor."
        ),
        "posthumous_on": (
            "After the recorded trigger, your verified executor or next of kin can open your chapters."
        ),
        "real_recording": "Family hears your own recorded voice.",
        "generated_in_style": (
            "Family hears a synthetic voice generated in your style, always labelled as not the "
            "real recording."
        ),
    },
}


def _root(settings: Settings) -> Path:
    return settings.home / "memoir"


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
    stored = _read_json(_root(settings) / "estate.json", DEFAULT_SETTINGS)
    merged = json.loads(json.dumps(DEFAULT_SETTINGS))
    for key in (
        "trigger",
        "executor_name",
        "executor_contact",
        "trusted_contact_name",
        "trusted_contact_contact",
        "documented_instruction",
    ):
        if isinstance(stored.get(key), str):
            merged[key] = stored[key].strip()
    if merged["trigger"] not in TRIGGERS:
        merged["trigger"] = "none"
    merged["posthumous_playback_enabled"] = bool(stored.get("posthumous_playback_enabled", False))
    raw_years = stored.get("retention_years", 10)
    years = int(raw_years) if isinstance(raw_years, (int, float)) else 10
    merged["retention_years"] = max(1, min(100, years))
    merged["labels"] = dict(DEFAULT_SETTINGS["labels"])
    merged["consequences"] = dict(DEFAULT_SETTINGS["consequences"])
    return merged


def update_settings(settings: Settings, changes: dict[str, Any]) -> dict[str, Any]:
    current = get_settings(settings)
    if changes.get("trigger") is not None:
        trigger = str(changes["trigger"]).strip().lower()
        if trigger not in TRIGGERS:
            raise ValueError(f"trigger must be one of {', '.join(sorted(TRIGGERS))}")
        current["trigger"] = trigger
    for key, limit in (
        ("executor_name", 120),
        ("executor_contact", 160),
        ("trusted_contact_name", 120),
        ("trusted_contact_contact", 160),
        ("documented_instruction", 500),
    ):
        if changes.get(key) is not None:
            current[key] = " ".join(str(changes[key]).split())[:limit]
    if changes.get("posthumous_playback_enabled") is not None:
        current["posthumous_playback_enabled"] = bool(changes["posthumous_playback_enabled"])
    if changes.get("retention_years") is not None:
        years = int(changes["retention_years"])
        if years < 1 or years > 100:
            raise ValueError("retention_years must be between 1 and 100")
        current["retention_years"] = years
    # Posthumous playback or an executor/incapacity trigger requires verified contacts.
    needs_executor = current["posthumous_playback_enabled"] or current["trigger"] in {
        "executor_request",
        "documented_instruction",
        "incapacity",
    }
    if needs_executor:
        if not current["executor_name"] or not current["executor_contact"]:
            raise ValueError("Executor name and contact are required for estate triggers")
        if current["trigger"] in {"documented_instruction", "executor_request", "incapacity"}:
            if not current["trusted_contact_name"] or not current["trusted_contact_contact"]:
                raise ValueError(
                    "A trusted next-of-kin contact is required for documented triggers"
                )
            if not current["documented_instruction"]:
                raise ValueError("documented_instruction is required for this trigger")
    _write_json(_root(settings) / "estate.json", current)
    return current


def evaluate_access(
    settings: Settings,
    *,
    requester: str,
    trigger: str,
    playback: str,
) -> dict[str, Any]:
    """Determine who may play what, applying real-vs-generated labels and triggers."""
    clean_requester = requester.strip().lower()
    clean_trigger = trigger.strip().lower()
    clean_playback = playback.strip().lower()
    if clean_requester not in REQUESTERS:
        raise ValueError(f"requester must be one of {', '.join(sorted(REQUESTERS))}")
    if clean_trigger not in TRIGGERS:
        raise ValueError(f"trigger must be one of {', '.join(sorted(TRIGGERS))}")
    if clean_playback not in PLAYBACK_MODES:
        raise ValueError(f"playback must be one of {', '.join(sorted(PLAYBACK_MODES))}")
    prefs = get_settings(settings)
    label = prefs["labels"][clean_playback]
    allowed = True
    reason = (
        "real recording is the family default"
        if clean_playback == "real_recording"
        else "generated-in-style playback"
    )
    if clean_trigger != "none":
        if not prefs["posthumous_playback_enabled"]:
            allowed = False
            reason = "estate triggers are not enabled"
        elif clean_trigger != prefs["trigger"]:
            allowed = False
            reason = "trigger does not match the recorded estate instruction"
        elif clean_requester not in {"executor", "next_of_kin"}:
            allowed = False
            reason = "only the verified executor or next of kin may use an estate trigger"
        elif clean_requester == "next_of_kin" and not prefs["trusted_contact_contact"]:
            allowed = False
            reason = "next-of-kin contact is not on file"
        elif clean_requester == "executor" and not prefs["executor_contact"]:
            allowed = False
            reason = "executor contact is not on file"
    if clean_playback == "generated_in_style":
        reason = (
            f"{reason}; generated-in-style playback is synthetic and must always carry its label"
            if allowed
            else reason
        )
    return {
        "allowed": allowed,
        "requester": clean_requester,
        "trigger": clean_trigger,
        "playback": clean_playback,
        "label": label,
        "real_recording": clean_playback == "real_recording",
        "family_default": "real_recording",
        "reason": reason,
        "posthumous_playback_enabled": prefs["posthumous_playback_enabled"],
        "retention_years": prefs["retention_years"],
        "evaluated_at": datetime.now(UTC).isoformat(timespec="seconds"),
    }
