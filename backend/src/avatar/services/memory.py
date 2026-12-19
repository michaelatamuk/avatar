"""Automatic extraction of durable user facts from companion/coach conversations."""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from avatar.config import Settings
from avatar.models import Memory, MemoryProvenance, Persona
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


def provenance_for(session: Session, memory_ids: list[str]) -> dict[str, MemoryProvenance]:
    if not memory_ids:
        return {}
    rows = session.scalars(
        select(MemoryProvenance).where(MemoryProvenance.memory_id.in_(memory_ids))
    ).all()
    return {row.memory_id: row for row in rows}


def source_excerpt(text: str, limit: int = 360) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= limit:
        return cleaned
    return cleaned[: limit - 1].rstrip() + "…"


def record_provenance(
    session: Session,
    memory: Memory,
    *,
    source_type: str,
    source_quote: str = "",
    conversation_id: str | None = None,
    message_id: str | None = None,
) -> MemoryProvenance:
    session.flush()
    row = MemoryProvenance(
        memory_id=memory.id,
        persona_id=memory.persona_id,
        source_type=source_type,
        source_quote=source_excerpt(source_quote),
        conversation_id=conversation_id,
        message_id=message_id,
    )
    session.add(row)
    return row


def extract_memories(
    session: Session,
    settings: Settings,
    llm: LLMProvider,
    persona_id: str,
    user_text: str,
    assistant_text: str,
    conversation_id: str | None = None,
    message_id: str | None = None,
) -> list[Memory]:
    """Ask the provider for durable facts and store new ones for the persona.

    Each new memory stores provenance (source type, quote from the user's message, conversation
    and message ids). Never raises: extraction is best-effort background work.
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
        session.flush()
        session.add(
            MemoryProvenance(
                memory_id=memory.id,
                persona_id=persona_id,
                source_type="auto",
                source_quote=source_excerpt(user_text),
                conversation_id=conversation_id,
                message_id=message_id,
            )
        )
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
