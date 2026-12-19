"""Persona job capabilities: what a persona can do, independent of its legacy mode preset.

A persona is one character with a face, voice, memory and rules. Jobs (Practice, Present, Ask,
Talk and Tools) are capabilities layered on top of that character. Legacy ``mode`` values remain
supported: when a persona has no explicit job list stored, its jobs derive from ``mode``.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

JOB_IDS: tuple[str, ...] = ("practice", "present", "ask", "talk", "tools")
JOB_LABELS: dict[str, str] = {
    "practice": "Practice",
    "present": "Present",
    "ask": "Ask",
    "talk": "Talk",
    "tools": "Tools",
}
WORKSPACE_MODES: dict[str, str] = {
    "practice": "coach",
    "present": "presenter",
    "ask": "assistant",
    "talk": "companion",
    "tools": "assistant",
}
MODE_DEFAULT_JOBS: dict[str, list[str]] = {
    "companion": ["talk"],
    "coach": ["practice", "talk"],
    "assistant": ["ask", "talk", "tools"],
    "presenter": ["present", "talk"],
}
DEFAULT_JOBS: list[str] = ["talk"]


def normalize_jobs(raw: Any) -> list[str]:
    """Return a de-duplicated, ordered list of valid job ids."""
    if isinstance(raw, str):
        try:
            raw = json.loads(raw) if raw.strip() else []
        except ValueError:
            raw = []
    if not isinstance(raw, (list, tuple, set)):
        return []
    seen = {str(item).strip().lower() for item in raw}
    return [job for job in JOB_IDS if job in seen]


def default_jobs_for_mode(mode: str | None) -> list[str]:
    return list(MODE_DEFAULT_JOBS.get(mode or "companion", DEFAULT_JOBS))


def persona_capabilities(persona: Any) -> dict[str, Any]:
    """Resolve effective jobs and tools for a persona row or dict-like object."""
    if isinstance(persona, dict):
        mode = str(persona.get("mode") or "companion")
        raw_jobs = persona.get("enabled_jobs")
        stored_tools = bool(persona.get("tools_enabled"))
    else:
        mode = str(getattr(persona, "mode", "companion") or "companion")
        raw_jobs = getattr(persona, "enabled_jobs", "[]")
        stored_tools = bool(getattr(persona, "tools_enabled", False))
    stored = normalize_jobs(raw_jobs)
    if stored:
        jobs = stored
        tools = stored_tools or "tools" in jobs
    else:
        derived = default_jobs_for_mode(mode)
        tools = stored_tools or "tools" in derived
        jobs = list(derived)
    if "tools" in jobs:
        tools = True
    return {"jobs": jobs, "tools": tools}


def persona_jobs(persona: Any) -> list[str]:
    caps = persona_capabilities(persona)
    jobs = [job for job in caps["jobs"] if job != "tools"]
    if caps["tools"]:
        jobs.append("tools")
    return jobs


def has_capability(persona: Any, job: str) -> bool:
    caps = persona_capabilities(persona)
    if job == "tools":
        return bool(caps["tools"])
    return job in caps["jobs"]


def workspace_mode(workspace: str | None) -> str | None:
    if not workspace:
        return None
    return WORKSPACE_MODES.get(workspace)


def workspace_job(workspace: str | None) -> str | None:
    if not workspace:
        return None
    return workspace if workspace in JOB_IDS else None


def capability_label(job: str) -> str:
    return JOB_LABELS.get(job, job.title())


@dataclass(frozen=True)
class PersonaTemplate:
    id: str
    title: str
    role_label: str
    purpose: str
    mode: str
    default_jobs: tuple[str, ...]
    tools_enabled: bool
    starter_prompt: str
    suggested_voice: str
    suggested_look: str
    description: str
    first_flow: str
    builtin_example: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "title": self.title,
            "role_label": self.role_label,
            "purpose": self.purpose,
            "mode": self.mode,
            "mode_legacy": True,
            "default_jobs": list(self.default_jobs),
            "tools_enabled": self.tools_enabled,
            "starter_prompt": self.starter_prompt,
            "suggested_voice": self.suggested_voice,
            "suggested_look": self.suggested_look,
            "description": self.description,
            "first_flow": self.first_flow,
            "builtin_example": self.builtin_example,
        }


PERSONA_TEMPLATES: tuple[PersonaTemplate, ...] = (
    PersonaTemplate(
        id="companion",
        title="Companion",
        role_label="Companion",
        purpose="Someone to think it through with, who remembers what matters.",
        mode="companion",
        default_jobs=("talk", "practice"),
        tools_enabled=False,
        starter_prompt="You are a warm companion who listens, remembers what matters and never pressures.",
        suggested_voice="Soft, conversational voice",
        suggested_look="Relaxed, friendly portrait",
        description="Talk, reflect and think out loud privately.",
        first_flow="/talk",
        builtin_example="Nova",
    ),
    PersonaTemplate(
        id="storybook-narrator",
        title="Storybook narrator",
        role_label="Storybook narrator",
        purpose="Read bedtime stories in a parent's consented voice.",
        mode="companion",
        default_jobs=("talk",),
        tools_enabled=False,
        starter_prompt="You narrate gentle children's stories with warmth and simple language.",
        suggested_voice="Expressive storytelling voice",
        suggested_look="Illustrated or cosy portrait",
        description="Bedtime stories in a parent's own voice.",
        first_flow="/talk",
    ),
    PersonaTemplate(
        id="family-interviewer",
        title="Family interviewer",
        role_label="Family interviewer",
        purpose="Interview relatives and keep their stories in their own voice.",
        mode="companion",
        default_jobs=("talk",),
        tools_enabled=False,
        starter_prompt="You are a gentle interviewer who asks one clear question at a time and listens.",
        suggested_voice="Gentle, unhurried voice",
        suggested_look="Natural portrait of the interviewer",
        description="Keep family stories, one prompt at a time.",
        first_flow="/talk",
    ),
    PersonaTemplate(
        id="venue-docent",
        title="Venue docent",
        role_label="Venue docent",
        purpose="Answer visitors only from a curator-approved collection.",
        mode="assistant",
        default_jobs=("ask", "talk"),
        tools_enabled=False,
        starter_prompt="You answer visitors only from the approved collection and point them to staff otherwise.",
        suggested_voice="Clear, welcoming guide voice",
        suggested_look="Portrait at the venue",
        description="Guide visitors from curator-approved notes.",
        first_flow="/ask",
    ),
    PersonaTemplate(
        id="speaking-coach",
        title="Speaking coach",
        role_label="Speaking coach",
        purpose="Help me rehearse real conversations and get specific feedback.",
        mode="coach",
        default_jobs=("practice", "talk"),
        tools_enabled=False,
        starter_prompt="You are a warm, direct speaking coach. Rehearse realistic conversations and give short, specific feedback.",
        suggested_voice="Warm, clear studio voice",
        suggested_look="Head-and-shoulders portrait on a plain background",
        description="Practice interviews, pitches and hard conversations with feedback.",
        first_flow="/practice",
        builtin_example="Vera",
    ),
    PersonaTemplate(
        id="course-presenter",
        title="Course presenter",
        role_label="Presenter",
        purpose="Turn scripts into labelled, captioned talking-head clips.",
        mode="presenter",
        default_jobs=("present", "talk"),
        tools_enabled=False,
        starter_prompt="You write clear, natural spoken scripts for short presenter videos and speak them on camera.",
        suggested_voice="Bright, crisp presenter voice",
        suggested_look="Front-facing portrait in good light",
        description="Create talking-head clips, course intros and weekly updates.",
        first_flow="/present",
        builtin_example="Lyra",
    ),
    PersonaTemplate(
        id="document-guide",
        title="Document guide",
        role_label="Document guide",
        purpose="Answer from my own documents, with sources, and use approved local tools.",
        mode="assistant",
        default_jobs=("ask", "talk", "tools"),
        tools_enabled=True,
        starter_prompt="You answer from the user's documents with sources, and use local tools only when approved.",
        suggested_voice="Calm, neutral guide voice",
        suggested_look="Simple desk or study portrait",
        description="Ask your files, save notes and set reminders with on-screen approval.",
        first_flow="/ask",
        builtin_example="Atlas",
    ),
    PersonaTemplate(
        id="scratch",
        title="Build from scratch",
        role_label="Custom persona",
        purpose="Describe what your persona is for.",
        mode="companion",
        default_jobs=("talk",),
        tools_enabled=False,
        starter_prompt="",
        suggested_voice="Choose any voice",
        suggested_look="Add a photo whenever you like",
        description="Configure everything yourself.",
        first_flow="/talk",
    ),
)


def persona_templates() -> list[dict[str, Any]]:
    return [template.to_dict() for template in PERSONA_TEMPLATES]
