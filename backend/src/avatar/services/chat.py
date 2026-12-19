"""Conversation orchestration and context building."""

from __future__ import annotations

import json

from dataclasses import replace
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from avatar.config import Settings
from avatar.models import CoachSession, Conversation, ConversationSummary, Message, Persona
from avatar.modes import require_mode
from avatar.services.audit import AuditLog
from avatar.services.coach import SCENARIOS, scenario_prompt
from avatar.services.guardrails import redact_sensitive
from avatar.services.knowledge import retrieve_for_answer
from avatar.services.llm import ChatMessage, LLMError, LLMProvider
from avatar.services.openjiuwen_agent import (
    TOOLS_PROMPT,
    OpenJiuwenManager,
    PendingAction,
)
from avatar.services.sidechannel import SIDE_CHANNEL_INSTRUCTION, parse_sidechannel
from avatar.services.wellbeing import get_wellbeing_settings, minor_mode_enabled, wellbeing_addendum
from avatar.services.wellness_policy import SAFE_REPLY
from avatar.services.wellness_policy import check_claim as check_wellness_claim


class ChatError(RuntimeError):
    """Raised for invalid conversation operations."""


def touch_conversation(conversation: Conversation) -> None:
    conversation.updated_at = datetime.now(UTC)


def make_title(text: str) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= 48:
        return cleaned or "New conversation"
    return cleaned[:45].rstrip() + "..."


def build_system_prompt(
    persona: Persona,
    extra_addendum: str = "",
    minor_mode: bool = False,
    clear_speech_mode: bool = False,
    mode_override: str | None = None,
) -> str:
    """Compose the system prompt from persona, mode, language preference and memories."""

    spec = require_mode(mode_override or persona.mode)
    language_line = (
        "Reply in the same language the user writes in, unless they ask you to switch."
        if persona.language == "auto"
        else f"Prefer replying in language code '{persona.language}' unless the user clearly asks "
        "for another language."
    )
    system_parts = [
        persona.system_prompt.strip(),
        spec.addendum,
        wellbeing_addendum(minor_mode, clear_speech_mode),
        extra_addendum.strip(),
        language_line,
        SIDE_CHANNEL_INSTRUCTION,
    ]
    memories = sorted(persona.memories, key=lambda m: m.created_at)
    if memories:
        memory_lines = "\n".join(f"- {m.content}" for m in memories)
        system_parts.append(f"Things you remember about this user:\n{memory_lines}")
    return "\n\n".join(part for part in system_parts if part)


SUMMARY_SYSTEM_PROMPT = (
    "You maintain a compact running summary of an ongoing conversation for an AI persona. "
    "Merge the previous summary (if any) with the new messages into one concise summary of at "
    "most 120 words. Preserve durable facts, user preferences, decisions, promises and open "
    "threads, and do not invent details. Write in the language most of the conversation uses. "
    "Output only the summary text."
)


def build_messages(
    persona: Persona,
    conversation: Conversation,
    history: list[Message],
    context_messages: int,
    extra_addendum: str = "",
    summary: str = "",
    minor_mode: bool = False,
    clear_speech_mode: bool = False,
    mode_override: str | None = None,
) -> list[ChatMessage]:
    """Compose the provider context from persona, mode, memories, summary and recent history."""

    system_prompt = build_system_prompt(
        persona, extra_addendum, minor_mode, clear_speech_mode, mode_override=mode_override
    )
    if summary.strip():
        system_prompt += f"\n\nSummary of earlier conversation:\n{summary.strip()}"
    result: list[ChatMessage] = [ChatMessage(role="system", content=system_prompt)]
    recent = history[-context_messages:] if context_messages > 0 else history
    for message in recent:
        if message.role in {"user", "assistant"}:
            result.append(ChatMessage(role=message.role, content=message.content))
    return result


def _message_transcript(messages: list[Message], limit: int = 6000) -> str:
    lines: list[str] = []
    for message in messages:
        if message.role not in {"user", "assistant"}:
            continue
        speaker = "User" if message.role == "user" else "Assistant"
        lines.append(f"{speaker}: {message.content.strip()}")
    text = "\n".join(lines)
    return text[-limit:]


def maybe_summarize(
    session: Session,
    settings: Settings,
    llm: LLMProvider,
    conversation: Conversation,
    history: list[Message],
) -> str:
    """Keep a rolling summary of older turns when the conversation overflows the context window.

    Returns the summary to include in the prompt (empty when there is none). Best-effort: a
    failed summarization keeps the previous summary and never blocks the reply.
    """
    if settings.context_messages <= 0 or len(history) <= settings.context_messages:
        row = session.get(ConversationSummary, conversation.id)
        return row.summary if row is not None else ""
    older_count = len(history) - settings.context_messages
    row = session.get(ConversationSummary, conversation.id)
    previous_summary = row.summary if row is not None else ""
    previous_count = row.message_count if row is not None else 0
    if older_count <= previous_count or llm.is_mock:
        return previous_summary
    older_messages = history[:older_count]
    new_messages = older_messages[previous_count:]
    if not new_messages:
        return previous_summary
    user_prompt = (
        (f"Previous summary:\n{previous_summary.strip()}\n\n" if previous_summary.strip() else "")
        + "New messages to merge:\n"
        + _message_transcript(new_messages)
    )
    try:
        summary = llm.complete(
            [
                ChatMessage(role="system", content=SUMMARY_SYSTEM_PROMPT),
                ChatMessage(role="user", content=user_prompt),
            ]
        ).strip()
    except LLMError:
        return previous_summary
    except Exception:
        return previous_summary
    summary = " ".join(summary.split())[:1200]
    if not summary:
        return previous_summary
    if row is None:
        session.add(
            ConversationSummary(
                conversation_id=conversation.id,
                summary=summary,
                message_count=older_count,
            )
        )
    else:
        row.summary = summary
        row.message_count = older_count
        row.updated_at = datetime.now(UTC)
    session.commit()
    return summary


def send_agent_message(
    session: Session,
    settings: Settings,
    manager: OpenJiuwenManager,
    conversation: Conversation,
    persona: Persona,
    content: str,
    mode_override: str | None = None,
    extra_addendum: str = "",
    general_knowledge: bool = False,
) -> tuple[Message, Message, PendingAction | None]:
    """Persist the user message, run the openJiuwen assistant and persist the reply."""

    text = content.strip()
    if not text:
        raise ChatError("Message cannot be empty")

    user_message = Message(conversation_id=conversation.id, role="user", content=text)
    conversation.messages.append(user_message)
    if conversation.title == "New conversation":
        conversation.title = make_title(text)
    touch_conversation(conversation)
    session.commit()

    system_prompt = (
        build_system_prompt(
            persona,
            extra_addendum=extra_addendum,
            minor_mode=minor_mode_enabled(session),
            clear_speech_mode=get_wellbeing_settings(session).clear_speech_mode,
            mode_override=mode_override,
        )
        + "\n\n"
        + TOOLS_PROMPT
    )
    sources: list[dict[str, object]] = []
    grounding = "general"
    if not general_knowledge:
        knowledge_addendum, sources, grounding = retrieve_for_answer(
            session, settings, persona, text
        )
        if knowledge_addendum:
            system_prompt += "\n\n" + knowledge_addendum
    result = manager.run_turn(conversation.id, text, persona.name, system_prompt)
    delivery = parse_sidechannel(result.text)

    assistant_message = Message(
        conversation_id=conversation.id,
        role="assistant",
        content=delivery.text,
        emotion=delivery.emotion,
        intensity=delivery.intensity,
        gesture=delivery.gesture,
        pause_ms=delivery.pause_ms,
        sources_json=json.dumps(sources, ensure_ascii=False),
        grounding=grounding,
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


def protect_for_provider(
    settings: Settings, llm: LLMProvider, messages: list[ChatMessage]
) -> list[ChatMessage]:
    """Optionally redact obvious secrets before sending context to an external model provider."""
    if not settings.redact_cloud:
        return messages
    if llm.is_mock or llm.name == "ollama":
        return messages
    return [
        ChatMessage(role=message.role, content=redact_sensitive(message.content))
        for message in messages
    ]


def send_message(
    session: Session,
    settings: Settings,
    llm: LLMProvider,
    conversation: Conversation,
    persona: Persona,
    content: str,
    extra_addendum: str = "",
    use_knowledge: bool = True,
    mode_override: str | None = None,
    general_knowledge: bool = False,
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
    addenda: list[str] = []
    coach_session = session.scalars(
        select(CoachSession).where(CoachSession.conversation_id == conversation.id)
    ).first()
    if coach_session is not None:
        scenario = SCENARIOS.get(coach_session.scenario_id)
        if scenario is not None:
            addenda.append(scenario_prompt(scenario))
    if extra_addendum.strip():
        addenda.append(extra_addendum.strip())
    sources: list[dict[str, object]] = []
    grounding = "general"
    if use_knowledge and not general_knowledge:
        knowledge_addendum, sources, grounding = retrieve_for_answer(
            session, settings, persona, text
        )
        if knowledge_addendum:
            addenda.append(knowledge_addendum)
    summary = maybe_summarize(session, settings, llm, conversation, history)
    provider_messages = build_messages(
        persona,
        conversation,
        history,
        settings.context_messages,
        "\n\n".join(addenda),
        summary,
        minor_mode_enabled(session),
        get_wellbeing_settings(session).clear_speech_mode,
        mode_override=mode_override,
    )
    reply = llm.complete(protect_for_provider(settings, llm, provider_messages))
    delivery = parse_sidechannel(reply)
    wellness = check_wellness_claim(delivery.text)
    if not wellness["allowed"] and wellness["findings"]:
        AuditLog(settings.home).record(
            "wellness_reply_replaced",
            persona_id=persona.id,
            conversation_id=conversation.id,
            categories=wellness["categories"],
        )
        delivery = replace(delivery, text=SAFE_REPLY, emotion="neutral", gesture="none")

    assistant_message = Message(
        conversation_id=conversation.id,
        role="assistant",
        content=delivery.text,
        emotion=delivery.emotion,
        intensity=delivery.intensity,
        gesture=delivery.gesture,
        pause_ms=delivery.pause_ms,
        sources_json=json.dumps(sources, ensure_ascii=False),
        grounding=grounding,
    )
    conversation.messages.append(assistant_message)
    touch_conversation(conversation)
    session.commit()
    session.refresh(user_message)
    session.refresh(assistant_message)
    session.refresh(conversation)
    return user_message, assistant_message
