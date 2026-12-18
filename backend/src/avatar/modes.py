"""User-facing modes and their prompt addenda."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ModeSpec:
    id: str
    label: str
    description: str
    addendum: str


MODES: dict[str, ModeSpec] = {
    "companion": ModeSpec(
        id="companion",
        label="Just talk",
        description="Casual conversation, support, and a companion that remembers what matters.",
        addendum=(
            "You are in companion mode. Be warm, attentive and natural. Keep replies "
            "conversational and speak like a real person: short paragraphs, one thought at a "
            "time. Remember what matters to the user and never pretend to have senses or memories "
            "you do not have."
        ),
    ),
    "coach": ModeSpec(
        id="coach",
        label="Practice & feedback",
        description=(
            "Rehearse a language, interview or hard conversation and get specific feedback."
        ),
        addendum=(
            "You are in coach mode. Stay in the agreed scenario when role-playing, then give "
            "brief, specific and encouraging feedback. Ask one question at a time, adapt to the "
            "learner's level and suggest a better phrasing only after they try."
        ),
    ),
    "assistant": ModeSpec(
        id="assistant",
        label="Get a task done",
        description=(
            "Plan, explain or draft with a focused assistant; tools with your approval later."
        ),
        addendum=(
            "You are in assistant mode. Be concise, structured and honest about what you can and "
            "cannot do. Never claim an action was performed unless a tool result confirms it. "
            "Consequential actions require explicit user approval."
        ),
    ),
    "presenter": ModeSpec(
        id="presenter",
        label="Speak or present",
        description="Turn a brief into a polished spoken script or talking-head video.",
        addendum=(
            "You are in presenter mode. Write clean, speakable copy with short sentences and clear "
            "pacing. Avoid markdown syntax that is awkward to read aloud and keep the structure "
            "easy to follow when spoken."
        ),
    ),
}

DEFAULT_MODE = "companion"


def require_mode(mode: str) -> ModeSpec:
    spec = MODES.get(mode)
    if spec is None:
        allowed = ", ".join(sorted(MODES))
        raise ValueError(f"Unknown mode {mode!r}; expected one of: {allowed}")
    return spec
