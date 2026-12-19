"""Tool risk tiers and policy for the openJiuwen assistant runtime.

Safe, read-only tools run automatically. Reversible writes require an explicit on-screen
approval and support editing their arguments before the action runs. Unknown tools are denied.
"""

from __future__ import annotations

from dataclasses import dataclass, field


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
    "save_note": ToolPolicy(
        name="save_note",
        risk="confirm",
        approval_required=True,
        summary="Save a note to the local Avatar notes folder",
        editable_fields=("note",),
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
