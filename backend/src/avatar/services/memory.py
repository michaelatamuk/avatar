"""Automatic extraction of durable user facts from companion/coach conversations."""

from __future__ import annotations

import re
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from avatar.config import Settings
from avatar.models import Memory, MemoryCandidate, MemoryProvenance, Persona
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
MAX_PENDING_CANDIDATES = 20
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


def _request_fact_lines(
    llm: LLMProvider,
    user_text: str,
    assistant_text: str,
) -> list[str]:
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
    return parse_fact_lines(reply)


def _is_known_fact(folded: str, known_folded: set[str]) -> bool:
    if folded in known_folded:
        return True
    return any(folded in known or known in folded for known in known_folded if len(known) > 8)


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

    created: list[Memory] = []
    for fact in _request_fact_lines(llm, user_text, assistant_text):
        folded = fact.casefold()
        if _is_known_fact(folded, existing_folded):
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


def propose_memories(
    session: Session,
    settings: Settings,
    llm: LLMProvider,
    persona_id: str,
    user_text: str,
    assistant_text: str,
    conversation_id: str | None = None,
    message_id: str | None = None,
) -> list[MemoryCandidate]:
    """Ask the provider for durable facts and store them as pending candidates.

    Candidates are not part of the persona's prompt until the user accepts (optionally edited)
    them. Deduplicated against existing memories and other pending proposals. Never raises.
    """

    del settings
    persona = session.get(Persona, persona_id)
    if persona is None:
        return []
    existing = list(session.scalars(select(Memory).where(Memory.persona_id == persona_id)).all())
    if len(existing) >= MAX_AUTO_MEMORIES_PER_PERSONA:
        return []
    pending = list(
        session.scalars(
            select(MemoryCandidate).where(
                MemoryCandidate.persona_id == persona_id,
                MemoryCandidate.status == "pending",
            )
        ).all()
    )
    if len(pending) >= MAX_PENDING_CANDIDATES:
        return []
    known_folded = {memory.content.strip().casefold() for memory in existing}
    known_folded.update(candidate.content.strip().casefold() for candidate in pending)

    created: list[MemoryCandidate] = []
    for fact in _request_fact_lines(llm, user_text, assistant_text):
        folded = fact.casefold()
        if _is_known_fact(folded, known_folded):
            continue
        candidate = MemoryCandidate(
            persona_id=persona_id,
            content=fact,
            source_quote=source_excerpt(user_text),
            conversation_id=conversation_id,
            message_id=message_id,
            status="pending",
        )
        session.add(candidate)
        known_folded.add(folded)
        created.append(candidate)
        if len(pending) + len(created) >= MAX_PENDING_CANDIDATES:
            break
    if created:
        try:
            session.commit()
        except Exception:
            session.rollback()
            return []
        for candidate in created:
            session.refresh(candidate)
    return created


def accept_candidate(
    session: Session,
    candidate: MemoryCandidate,
    content: str | None = None,
) -> tuple[Memory, bool]:
    """Turn a pending candidate into a durable memory (optionally edited) with provenance."""
    chosen = candidate.content if content is None else content
    cleaned = " ".join(chosen.split())
    if not cleaned:
        raise ValueError("Memory cannot be empty")
    if len(cleaned) > 1000:
        raise ValueError("Memory is longer than 1000 characters")
    edited = cleaned != candidate.content
    existing = list(
        session.scalars(select(Memory).where(Memory.persona_id == candidate.persona_id)).all()
    )
    match = next(
        (memory for memory in existing if memory.content.strip().casefold() == cleaned.casefold()),
        None,
    )
    if match is None:
        memory = Memory(persona_id=candidate.persona_id, content=cleaned)
        session.add(memory)
        session.flush()
        session.add(
            MemoryProvenance(
                memory_id=memory.id,
                persona_id=candidate.persona_id,
                source_type="auto",
                source_quote=source_excerpt(candidate.source_quote or ""),
                conversation_id=candidate.conversation_id,
                message_id=candidate.message_id,
            )
        )
    else:
        memory = match
    candidate.status = "accepted"
    candidate.resolved_memory_id = memory.id
    candidate.resolved_at = datetime.now(UTC)
    session.commit()
    session.refresh(memory)
    return memory, edited
