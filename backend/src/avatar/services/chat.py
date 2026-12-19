"""Conversation orchestration and context building."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from avatar.config import Settings
from avatar.models import CoachSession, Conversation, Message, Persona
from avatar.modes import require_mode
from avatar.services.coach import SCENARIOS, scenario_prompt
from avatar.services.llm import ChatMessage, LLMProvider
from avatar.services.openjiuwen_agent import (
    TOOLS_PROMPT,
    OpenJiuwenManager,
    PendingAction,
)


class ChatError(RuntimeError):
    """Raised for invalid conversation operations."""


def touch_conversation(conversation: Conversation) -> None:
    conversation.updated_at = datetime.now(UTC)


def make_title(text: str) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= 48:
        return cleaned or "New conversation"
    return cleaned[:45].rstrip() + "..."


def build_system_prompt(persona: Persona, extra_addendum: str = "") -> str:
    """Compose the system prompt from persona, mode, language preference and memories."""

    spec = require_mode(persona.mode)
    language_line = (
        "Reply in the same language the user writes in, unless they ask you to switch."
        if persona.language == "auto"
        else f"Prefer replying in language code '{persona.language}' unless the user clearly asks "
        "for another language."
    )
    system_parts = [
        persona.system_prompt.strip(),
        spec.addendum,
        extra_addendum.strip(),
        language_line,
    ]
    memories = sorted(persona.memories, key=lambda m: m.created_at)
    if memories:
        memory_lines = "\n".join(f"- {m.content}" for m in memories)
        system_parts.append(f"Things you remember about this user:\n{memory_lines}")
    return "\n\n".join(part for part in system_parts if part)


def build_messages(
    persona: Persona,
    conversation: Conversation,
    history: list[Message],
    context_messages: int,
    extra_addendum: str = "",
) -> list[ChatMessage]:
    """Compose the provider context from persona, mode, memories and recent history."""

    result: list[ChatMessage] = [
        ChatMessage(role="system", content=build_system_prompt(persona, extra_addendum))
    ]
    recent = history[-context_messages:] if context_messages > 0 else history
    for message in recent:
        if message.role in {"user", "assistant"}:
            result.append(ChatMessage(role=message.role, content=message.content))
    return result


def send_agent_message(
    session: Session,
    settings: Settings,
    manager: OpenJiuwenManager,
    conversation: Conversation,
    persona: Persona,
    content: str,
) -> tuple[Message, Message, PendingAction | None]:
    """Persist the user message, run the openJiuwen assistant and persist the reply."""

    del settings
    text = content.strip()
    if not text:
        raise ChatError("Message cannot be empty")

    user_message = Message(conversation_id=conversation.id, role="user", content=text)
    conversation.messages.append(user_message)
    if conversation.title == "New conversation":
        conversation.title = make_title(text)
    touch_conversation(conversation)
    session.commit()

    system_prompt = build_system_prompt(persona) + "\n\n" + TOOLS_PROMPT
    result = manager.run_turn(conversation.id, text, persona.name, system_prompt)

    assistant_message = Message(
        conversation_id=conversation.id,
        role="assistant",
        content=result.text,
    )
    conversation.messages.append(assistant_message)
    touch_conversation(conversation)
    session.commit()
    session.refresh(user_message)
    session.refresh(assistant_message)
    session.refresh(conversation)
    return user_message, assistant_message, result.pending_action


def list_messages(session: Session, conversation_id: str) -> list[Message]:
    stmt = (
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at, Message.id)
    )
    return list(session.scalars(stmt).all())


def send_message(
    session: Session,
    settings: Settings,
    llm: LLMProvider,
    conversation: Conversation,
    persona: Persona,
    content: str,
) -> tuple[Message, Message]:
    """Persist the user message, call the provider and persist the assistant reply."""

    text = content.strip()
    if not text:
        raise ChatError("Message cannot be empty")

    user_message = Message(conversation_id=conversation.id, role="user", content=text)
    conversation.messages.append(user_message)
    if conversation.title == "New conversation":
        conversation.title = make_title(text)
    touch_conversation(conversation)
    session.commit()

    history = list_messages(session, conversation.id)
    # The freshly added user message is already included in history.
    extra_addendum = ""
    coach_session = session.scalars(
        select(CoachSession).where(CoachSession.conversation_id == conversation.id)
    ).first()
    if coach_session is not None:
        scenario = SCENARIOS.get(coach_session.scenario_id)
        if scenario is not None:
            extra_addendum = scenario_prompt(scenario)
    provider_messages = build_messages(
        persona, conversation, history, settings.context_messages, extra_addendum
    )
    reply = llm.complete(provider_messages)

    assistant_message = Message(
        conversation_id=conversation.id,
        role="assistant",
        content=reply,
    )
    conversation.messages.append(assistant_message)
    touch_conversation(conversation)
    session.commit()
    session.refresh(user_message)
    session.refresh(assistant_message)
    session.refresh(conversation)
    return user_message, assistant_message
