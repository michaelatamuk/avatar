"""Tool risk tiers and policy for the openJiuwen assistant runtime.

Safe, read-only tools run automatically. Reversible writes require an explicit on-screen
approval and support editing their arguments before the action runs. Unknown tools are denied.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

NOTE_FILE_PATTERN = re.compile(r"^note-[A-Za-z0-9-]+\.md$")


@dataclass(frozen=True)
class ToolPolicy:
    name: str
    risk: str  # safe | confirm | dangerous
    approval_required: bool
    summary: str
    editable_fields: tuple[str, ...] = field(default_factory=tuple)


TOOL_POLICIES: dict[str, ToolPolicy] = {
    "get_current_time": ToolPolicy(
        name="get_current_time",
        risk="safe",
        approval_required=False,
        summary="Read the current local time",
    ),
    "search_notes": ToolPolicy(
        name="search_notes",
        risk="safe",
        approval_required=False,
        summary="Search the local Avatar notes folder",
    ),
    "save_note": ToolPolicy(
        name="save_note",
        risk="confirm",
        approval_required=True,
        summary="Save a note to the local Avatar notes folder",
        editable_fields=("note",),
    ),
    "delete_note": ToolPolicy(
        name="delete_note",
        risk="dangerous",
        approval_required=True,
        summary="Permanently delete a note from the local Avatar notes folder",
    ),
    "set_reminder": ToolPolicy(
        name="set_reminder",
        risk="confirm",
        approval_required=True,
        summary="Schedule a local reminder that appears in the Avatar studio",
    ),
}


class PolicyError(PermissionError):
    """Raised when a tool or its arguments are rejected by policy."""


def allowed_tool_names(raw: str) -> set[str]:
    """Parse a comma-separated allowlist; empty means the built-in policies."""
    names = {part.strip() for part in raw.split(",") if part.strip()}
    known = names & TOOL_POLICIES.keys()
    return known or set(TOOL_POLICIES)


def tool_policy(name: str, allowed: set[str] | None = None) -> ToolPolicy:
    policy = TOOL_POLICIES.get(name)
    if policy is None:
        raise PolicyError(f"Tool {name!r} is not allowed")
    if allowed is not None and name not in allowed:
        raise PolicyError(f"Tool {name!r} is disabled by configuration")
    return policy


def validate_tool_arguments(name: str, arguments: dict[str, object]) -> dict[str, object]:
    """Validate and normalize arguments for a supported tool."""
    if name == "get_current_time":
        return {}
    if name == "search_notes":
        query = arguments.get("query", "")
        if not isinstance(query, str):
            raise PolicyError("Search query must be text")
        cleaned = " ".join(query.split())
        if not cleaned:
            raise PolicyError("Search query cannot be empty")
        if len(cleaned) > 200:
            raise PolicyError("Search query is longer than 200 characters")
        raw_limit = arguments.get("limit", 5)
        try:
            limit = int(raw_limit) if isinstance(raw_limit, (int, str)) else 5
        except ValueError:
            limit = 5
        return {"query": cleaned, "limit": max(1, min(10, limit))}
    if name == "set_reminder":
        text = arguments.get("text", "")
        if not isinstance(text, str):
            raise PolicyError("Reminder text must be text")
        cleaned_text = " ".join(text.split())
        if not cleaned_text:
            raise PolicyError("Reminder text cannot be empty")
        if len(cleaned_text) > 300:
            raise PolicyError("Reminder text is longer than 300 characters")
        raw_minutes = arguments.get("minutes", 30)
        try:
            minutes = float(raw_minutes) if isinstance(raw_minutes, (int, float, str)) else 30.0
        except ValueError as exc:
            raise PolicyError("Reminder minutes must be a number") from exc
        if not 0 < minutes <= 7 * 24 * 60:
            raise PolicyError("Reminder minutes must be greater than 0 and at most 10080")
        return {"text": cleaned_text, "minutes": round(minutes, 2)}
    if name == "delete_note":
        file_name = arguments.get("file", "")
        if not isinstance(file_name, str) or not NOTE_FILE_PATTERN.match(file_name.strip()):
            raise PolicyError("Invalid note file name")
        return {"file": file_name.strip()}
    if name == "save_note":
        note = arguments.get("note", "")
        if not isinstance(note, str):
            raise PolicyError("Note must be text")
        text = note.strip()
        if not text:
            raise PolicyError("Note cannot be empty")
        if len(text) > 2000:
            raise PolicyError("Note is longer than 2000 characters")
        return {"note": text}
    raise PolicyError(f"Tool {name!r} is not allowed")


def action_summary(name: str) -> str:
    policy = TOOL_POLICIES.get(name)
    return policy.summary if policy is not None else f"Run {name}"
