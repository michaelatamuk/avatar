"""Automatic extraction of durable user facts from companion/coach conversations."""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from avatar.config import Settings
from avatar.models import Memory, Persona
from avatar.services.llm import ChatMessage, LLMProvider

EXTRACTION_SYSTEM_PROMPT = (
    "Read one exchange between a user and their AI companion. Extract at most two durable facts "
    "the user explicitly stated about themselves that would help personalize future replies "
    "(preferences, people, pets, work, routines, ongoing projects, boundaries). Do not guess, do "
    "not store sensitive identifiers such as passwords, IDs, card or phone numbers, and do not "
    "store one-off small talk. Write each fact as a short standalone sentence on its own line "
    "starting with '- '. Use the user's language. If there is nothing worth remembering, return "
    "exactly NONE."
)

MAX_AUTO_MEMORIES_PER_PERSONA = 40
MAX_LINE_LENGTH = 240
SUMMARY_PREFIXES = re.compile(r"^\s*(?:[-*•]|\d+[.)])\s*")


def parse_fact_lines(text: str) -> list[str]:
    """Parse the model output into clean, bounded, de-duplicated fact strings."""

    if text.strip().upper() == "NONE":
        return []
    facts: list[str] = []
    seen: set[str] = set()
    for raw_line in text.splitlines():
        line = SUMMARY_PREFIXES.sub("", raw_line).strip().strip("\"'")
        if not line or line.upper() == "NONE":
            continue
        if len(line) < 4 or len(line) > MAX_LINE_LENGTH:
            continue
        lowered = line.casefold()
        if lowered in seen:
            continue
        seen.add(lowered)
        facts.append(line)
        if len(facts) >= 2:
            break
    return facts


def extract_memories(
    session: Session,
    settings: Settings,
    llm: LLMProvider,
    persona_id: str,
    user_text: str,
    assistant_text: str,
) -> list[Memory]:
    """Ask the provider for durable facts and store new ones for the persona.

    Never raises: extraction is best-effort background work. Returns the inserted memories.
    """

    del settings
    persona = session.get(Persona, persona_id)
    if persona is None:
        return []
    existing = list(session.scalars(select(Memory).where(Memory.persona_id == persona_id)).all())
    if len(existing) >= MAX_AUTO_MEMORIES_PER_PERSONA:
        return []
    existing_folded = {memory.content.strip().casefold() for memory in existing}

    exchange = f"User: {user_text.strip()[:1500]}\n\nCompanion: {assistant_text.strip()[:1500]}"
    try:
        reply = llm.complete(
            [
                ChatMessage(role="system", content=EXTRACTION_SYSTEM_PROMPT),
                ChatMessage(role="user", content=exchange),
            ]
        )
    except Exception:
        return []

    created: list[Memory] = []
    for fact in parse_fact_lines(reply):
        folded = fact.casefold()
        if folded in existing_folded:
            continue
        if any(folded in known or known in folded for known in existing_folded if len(known) > 8):
            continue
        memory = Memory(persona_id=persona_id, content=fact)
        session.add(memory)
        existing_folded.add(folded)
        created.append(memory)
    if created:
        try:
            session.commit()
        except Exception:
            session.rollback()
            return []
        for memory in created:
            session.refresh(memory)
    return created
