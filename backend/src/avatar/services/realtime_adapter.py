"""Realtime-shaped event adapter for local and fallback voice/text sessions (A15).

One event contract: clients create a session, append conversation items with
``conversation.item.create`` and ask for a reply with ``response.create``. Server
events follow the realtime event shape (``response.created``, item/part events,
``response.text.delta``/``done``, optional ``response.audio.delta`` for local WAV
and ``response.done``). Local Qwen3-TTS remains the default; external realtime
providers can implement the same event contract behind their own transport.
"""

from __future__ import annotations

import base64
import uuid
from datetime import UTC, datetime
from typing import Any

from avatar.config import Settings
from avatar.services.llm import ChatMessage, LLMError, LLMProvider
from avatar.services.voice import VoiceClient, VoiceUnavailable

MAX_SESSIONS = 50
DEFAULT_INSTRUCTIONS = "You are a concise, honest voice assistant. Say when you are not sure."


def _chunk_text(text: str, chunk_chars: int = 28) -> list[str]:
    words = text.split()
    if not words:
        return []
    chunks: list[str] = []
    current = ""
    for word in words:
        probe = f"{current} {word}".strip()
        if len(probe) <= chunk_chars:
            current = probe
        else:
            if current:
                chunks.append(current + " ")
            current = word
    if current:
        chunks.append(current)
    return chunks


class RealtimeAdapter:
    """In-memory realtime-shaped session store backed by the local LLM/TTS providers."""

    def __init__(self, settings: Settings, llm: LLMProvider) -> None:
        self.settings = settings
        self.llm = llm
        self.sessions: dict[str, dict[str, Any]] = {}

    def _prune(self) -> None:
        if len(self.sessions) <= MAX_SESSIONS:
            return
        oldest = sorted(
            self.sessions, key=lambda key: str(self.sessions[key].get("created_at", ""))
        )
        for key in oldest[: len(self.sessions) - MAX_SESSIONS]:
            self.sessions.pop(key, None)

    @staticmethod
    def public_session(session: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": session["id"],
            "object": "realtime.session",
            "model": session["model"],
            "voice": session["voice"],
            "instructions": session["instructions"],
            "modalities": list(session["modalities"]),
            "turn_detection": None,
            "created_at": session["created_at"],
        }

    def create_session(
        self,
        *,
        model: str = "avatar-local",
        voice: str = "default",
        instructions: str = "",
        modalities: list[str] | None = None,
    ) -> dict[str, Any]:
        now = datetime.now(UTC)
        session_id = f"rt-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:8]}"
        allowed_modalities = [
            item for item in (modalities or ["text"]) if item in {"text", "audio"}
        ] or ["text"]
        session: dict[str, Any] = {
            "id": session_id,
            "model": " ".join(model.split())[:80] or "avatar-local",
            "voice": " ".join(voice.split())[:40] or "default",
            "instructions": instructions.strip()[:2000] or DEFAULT_INSTRUCTIONS,
            "modalities": allowed_modalities,
            "created_at": now.isoformat(timespec="seconds"),
            "items": [],
            "responses": 0,
        }
        self.sessions[session_id] = session
        self._prune()
        return {"type": "session.created", "session": self.public_session(session)}

    def _get(self, session_id: str) -> dict[str, Any]:
        session = self.sessions.get(session_id)
        if session is None:
            raise KeyError(session_id)
        return session

    def handle_event(
        self, session_id: str, event: dict[str, Any], *, voice: VoiceClient | None = None
    ) -> dict[str, Any]:
        """Process one client event and return the list of server events."""
        session = self._get(session_id)
        event_type = str(event.get("type") or "").strip()
        if not event_type:
            raise ValueError("Event type is required")
        if event_type == "session.update":
            update = event.get("session")
            if not isinstance(update, dict):
                raise ValueError("session.update requires a session object")
            if isinstance(update.get("voice"), str) and update["voice"].strip():
                session["voice"] = update["voice"].strip()[:40]
            if isinstance(update.get("instructions"), str):
                session["instructions"] = (
                    update["instructions"].strip()[:2000] or DEFAULT_INSTRUCTIONS
                )
            if isinstance(update.get("modalities"), list):
                modalities = [item for item in update["modalities"] if item in {"text", "audio"}]
                if not modalities:
                    raise ValueError("modalities must include text or audio")
                session["modalities"] = modalities
            return {
                "type": "session.updated",
                "session": self.public_session(session),
                "events": [],
            }
        if event_type == "conversation.item.create":
            item = event.get("item")
            if not isinstance(item, dict):
                raise ValueError("conversation.item.create requires an item object")
            role = str(item.get("role") or "user").strip().lower()
            if role not in {"user", "assistant", "system"}:
                raise ValueError("item role must be user, assistant or system")
            content = item.get("content")
            parts: list[dict[str, str]] = []
            if isinstance(content, list):
                for part in content:
                    if isinstance(part, dict) and part.get("type") in {"input_text", "text"}:
                        text_value = str(part.get("text") or "").strip()
                        if text_value:
                            parts.append({"type": "text", "text": text_value[:4000]})
            if not parts:
                raise ValueError("item content must contain non-empty text")
            stored = {
                "id": f"item-{uuid.uuid4().hex[:12]}",
                "object": "realtime.item",
                "type": "message",
                "role": role,
                "status": "completed",
                "content": parts,
            }
            session["items"].append(stored)
            session["items"] = session["items"][-100:]
            return {"type": "conversation.item.created", "item": stored, "events": []}
        if event_type == "input_audio_buffer.append":
            raise ValueError(
                "Raw audio events are not accepted by the local adapter; send text items "
                "or use the WebSocket PCM live-call lane"
            )
        if event_type == "response.cancel":
            return {
                "type": "error",
                "error": {"type": "no_active_response", "message": "Nothing to cancel"},
                "events": [],
            }
        if event_type != "response.create":
            raise ValueError(f"Unsupported event type: {event_type}")
        return self._create_response(session, event, voice=voice)

    def _create_response(
        self, session: dict[str, Any], event: dict[str, Any], *, voice: VoiceClient | None
    ) -> dict[str, Any]:
        want_audio = "audio" in session["modalities"]
        response_options = event.get("response")
        if isinstance(response_options, dict):
            requested = response_options.get("modalities")
            if isinstance(requested, list):
                want_audio = "audio" in requested
        history: list[ChatMessage] = [
            ChatMessage(role="system", content=str(session["instructions"]))
        ]
        user_text = ""
        for item in session["items"]:
            text_value = " ".join(
                part.get("text", "")
                for part in item.get("content", [])
                if isinstance(part, dict) and part.get("type") == "text"
            ).strip()
            if not text_value:
                continue
            role = str(item.get("role", "user"))
            if role == "user":
                user_text = text_value
            history.append(ChatMessage(role=role, content=text_value))
        response_id = f"resp-{uuid.uuid4().hex[:16]}"
        server_events: list[dict[str, Any]] = [
            {"type": "response.created", "response": {"id": response_id, "status": "in_progress"}}
        ]
        try:
            reply = self.llm.complete(history[-20:])
        except LLMError as exc:
            server_events += [
                {
                    "type": "error",
                    "error": {"type": "llm_error", "message": str(exc)[:300]},
                },
                {
                    "type": "response.done",
                    "response": {"id": response_id, "status": "failed"},
                },
            ]
            return {"type": "response.created", "response_id": response_id, "events": server_events}
        reply = " ".join(str(reply or "").split())[:4000]
        item_id = f"item-{uuid.uuid4().hex[:12]}"
        output_item = {
            "id": item_id,
            "object": "realtime.item",
            "type": "message",
            "role": "assistant",
            "status": "in_progress",
            "content": [],
        }
        server_events += [
            {"type": "response.output_item.added", "response_id": response_id, "item": output_item},
            {
                "type": "response.content_part.added",
                "response_id": response_id,
                "item_id": item_id,
                "part": {"type": "text", "text": ""},
            },
        ]
        for delta in _chunk_text(reply):
            server_events.append(
                {
                    "type": "response.text.delta",
                    "response_id": response_id,
                    "item_id": item_id,
                    "delta": delta,
                }
            )
        server_events.append(
            {
                "type": "response.text.done",
                "response_id": response_id,
                "item_id": item_id,
                "text": reply,
            }
        )
        audio_base64: str | None = None
        if want_audio and voice is not None and getattr(voice, "configured", False):
            try:
                audio = voice.synthesize(
                    reply, language="en", voice_id=str(session["voice"]) or "default"
                )
            except VoiceUnavailable as exc:
                server_events.append(
                    {
                        "type": "error",
                        "error": {"type": "tts_error", "message": str(exc)[:200]},
                    }
                )
            else:
                audio_base64 = base64.b64encode(audio).decode("ascii")
                server_events += [
                    {
                        "type": "response.audio.delta",
                        "response_id": response_id,
                        "item_id": item_id,
                        "delta": audio_base64,
                        "mime_type": "audio/wav",
                    },
                    {"type": "response.audio.done", "response_id": response_id, "item_id": item_id},
                ]
        final_item = {
            "id": item_id,
            "object": "realtime.item",
            "type": "message",
            "role": "assistant",
            "status": "completed",
            "content": [{"type": "text", "text": reply}],
        }
        server_events += [
            {
                "type": "response.content_part.done",
                "response_id": response_id,
                "item_id": item_id,
                "part": {"type": "text", "text": reply},
            },
            {"type": "response.output_item.done", "response_id": response_id, "item": final_item},
            {
                "type": "response.done",
                "response": {
                    "id": response_id,
                    "status": "completed",
                    "output": [final_item],
                    "usage": {"input_text": user_text, "output_text": reply},
                    "audio": audio_base64 is not None,
                },
            },
        ]
        session["items"].append(final_item)
        session["responses"] = int(session["responses"]) + 1
        return {
            "type": "response.created",
            "response_id": response_id,
            "events": server_events,
        }

    def delete_session(self, session_id: str) -> bool:
        return self.sessions.pop(session_id, None) is not None


def contract_info() -> dict[str, Any]:
    return {
        "contract": "realtime-shaped-v1",
        "local_default": True,
        "local_tts_default": True,
        "events_in": [
            "session.update",
            "conversation.item.create",
            "response.create",
            "response.cancel",
        ],
        "events_out": [
            "session.created",
            "session.updated",
            "conversation.item.created",
            "response.created",
            "response.output_item.added",
            "response.content_part.added",
            "response.text.delta",
            "response.text.done",
            "response.audio.delta",
            "response.audio.done",
            "response.content_part.done",
            "response.output_item.done",
            "response.done",
            "error",
        ],
        "fallback_providers": [
            "self-hosted realtime endpoint implementing the same event contract",
            "cloud realtime provider behind a server-side adapter (not configured by default)",
        ],
        "note": (
            "Audio deltas are local WAV chunks from the configured voice worker; "
            "providers can replace the transport."
        ),
    }
