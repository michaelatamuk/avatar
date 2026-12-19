"""AG-UI 1.0 event bridge (plan B10): map Avatar chat turns to AG-UI SSE events."""

from __future__ import annotations

import json
from typing import Any

AGUI_PROTOCOL = "ag-ui-1.0"


def agui_event(event_type: str, **fields: Any) -> dict[str, Any]:
    return {"type": event_type, **fields}


def encode_sse(event: dict[str, Any]) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False, separators=(',', ':'))}\n\n"


def extract_user_text(messages: list[dict[str, Any]]) -> str:
    """Return the text of the latest user message (string or AG-UI content parts)."""
    for item in reversed(messages):
        if not isinstance(item, dict) or item.get("role") != "user":
            continue
        content = item.get("content")
        if isinstance(content, str):
            text_value = content.strip()
        elif isinstance(content, list):
            parts: list[str] = []
            for part in content:
                if not isinstance(part, dict):
                    continue
                if part.get("type") in {None, "text"}:
                    value = part.get("text")
                    if isinstance(value, str) and value.strip():
                        parts.append(value.strip())
            text_value = " ".join(parts).strip()
        else:
            text_value = ""
        if text_value:
            return text_value
    return ""


def agui_run_events(
    *, thread_id: str, run_id: str, message_id: str, text: str
) -> list[dict[str, Any]]:
    events = [
        agui_event("RUN_STARTED", threadId=thread_id, runId=run_id),
        agui_event("TEXT_MESSAGE_START", messageId=message_id, role="assistant"),
    ]
    if text:
        events.append(agui_event("TEXT_MESSAGE_CONTENT", messageId=message_id, delta=text))
    events.append(agui_event("TEXT_MESSAGE_END", messageId=message_id))
    events.append(agui_event("RUN_FINISHED", threadId=thread_id, runId=run_id))
    return events


def agui_error_events(*, thread_id: str, run_id: str, message: str) -> list[dict[str, Any]]:
    return [
        agui_event("RUN_STARTED", threadId=thread_id, runId=run_id),
        agui_event("RUN_ERROR", message=message),
    ]
