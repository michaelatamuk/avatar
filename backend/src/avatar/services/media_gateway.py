"""WebRTC media-gateway contract, DataChannel events and pacing helpers (A1).

FastAPI keeps auth/persona/agent; a media process owns the PeerConnection and
pacing. No WebRTC stack is bundled here: an answer engine implementing
``create_answer`` is injected (the optional aiortc adapter is used when present
and reports an honest unavailable error otherwise).
"""

from __future__ import annotations

import importlib.util
import json
import uuid
from datetime import UTC, datetime
from typing import Any

from avatar.config import Settings
from avatar.services.llm import ChatMessage, LLMError, LLMProvider

DATA_CHANNELS = ("chat", "human", "interrupt_talk", "is_speaking", "action")
CODECS = {"audio": "Opus", "video": "H.264 constrained-baseline", "video_optional": "VP8"}
PACING_MS = 20


class MediaEngineUnavailable(RuntimeError):
    """No WebRTC media engine implementation is available in this process."""


class NullMediaEngine:
    """Default engine: reports unavailable until an aiortc or native engine is wired."""

    name = "unavailable"

    @property
    def available(self) -> bool:
        # Even when the optional package exists, no peer connection runs in this process.
        return False

    def create_answer(
        self,
        offer_sdp: str,
        *,
        ice_servers: list[dict[str, Any]],
        persona_id: str,
        conversation_id: str,
    ) -> str:
        del offer_sdp, ice_servers, persona_id, conversation_id
        detail = (
            "Media engine is not enabled in this process"
            if importlib.util.find_spec("aiortc") is not None
            else (
                "aiortc is not installed; run the optional media-gateway process "
                "with a media engine"
            )
        )
        raise MediaEngineUnavailable(detail)


class OpusPacer:
    """Produce independent 20 ms packet schedule entries aligned to one common t0."""

    def __init__(self, pacing_ms: int = PACING_MS) -> None:
        if pacing_ms < 10 or pacing_ms > 40:
            raise ValueError("pacing_ms must be between 10 and 40")
        self.pacing_ms = pacing_ms

    def plan(
        self,
        duration_ms: int,
        *,
        t0_ms: float,
        turn_epoch: int,
        burst_group_ms: int | None = None,
    ) -> list[dict[str, Any]]:
        if duration_ms <= 0 or duration_ms > 600000:
            raise ValueError("duration_ms must be between 1 and 600000")
        if burst_group_ms is not None and burst_group_ms > self.pacing_ms:
            # Refuse grouped audio releases: every packet gets its own release time.
            raise ValueError(
                "Grouped audio bursts are not allowed; keep one packet per pacing slot"
            )
        packets: list[dict[str, Any]] = []
        elapsed = 0
        sequence = 0
        while elapsed < duration_ms:
            packets.append(
                {
                    "sequence": sequence,
                    "t0_ms": round(t0_ms, 3),
                    "send_at_ms": round(t0_ms + elapsed, 3),
                    "duration_ms": self.pacing_ms,
                    "turn_epoch": int(turn_epoch),
                    "independent": True,
                }
            )
            elapsed += self.pacing_ms
            sequence += 1
        return packets

    @staticmethod
    def cap_idle_gap(gap_ms: float, max_idle_gap_ms: float = 8000.0) -> float:
        if gap_ms < 0:
            raise ValueError("gap_ms cannot be negative")
        return round(min(gap_ms, max_idle_gap_ms), 3)

    @staticmethod
    def align_t0(*candidate_ms: float) -> float:
        if not candidate_ms:
            raise ValueError("At least one timestamp is required")
        return round(max(0.0, min(float(value) for value in candidate_ms)), 3)


def pli_keyframe_response(*, turn_epoch: int, request_time_ms: float) -> dict[str, Any]:
    """Immediate IDR request on RTCP PLI, tagged with the current turn epoch."""
    return {
        "rtcp": "PLI",
        "idr_requested": True,
        "immediate": True,
        "turn_epoch": int(turn_epoch),
        "request_time_ms": round(float(request_time_ms), 3),
    }


class MediaGateway:
    """In-memory gateway session controller coordinating signaling and events."""

    def __init__(
        self,
        settings: Settings,
        engine: Any | None = None,
        llm: LLMProvider | None = None,
    ) -> None:
        self.settings = settings
        self.engine = engine or NullMediaEngine()
        self.llm = llm
        self.sessions: dict[str, dict[str, Any]] = {}
        self.pacer = OpusPacer()

    def _require(self, session_id: str) -> dict[str, Any]:
        session = self.sessions.get(session_id)
        if session is None:
            raise KeyError(session_id)
        return session

    def create_offer(
        self,
        *,
        offer_sdp: str,
        persona_id: str,
        conversation_id: str = "",
        ice_servers: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        sdp = offer_sdp.strip()
        if not sdp.startswith("v=0") or "m=audio" not in sdp:
            raise ValueError("offer_sdp must be a valid SDP offer starting with v=0 and m=audio")
        clean_persona = " ".join(persona_id.split())[:80]
        if not clean_persona:
            raise ValueError("persona_id is required")
        # The engine raises MediaEngineUnavailable itself when it is not wired.
        answer = self.engine.create_answer(
            sdp,
            ice_servers=ice_servers or [],
            persona_id=clean_persona,
            conversation_id=conversation_id,
        )
        if not isinstance(answer, str) or not answer.strip():
            raise MediaEngineUnavailable("Media engine returned an empty answer SDP")
        now = datetime.now(UTC)
        session_id = f"rtc-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:8]}"
        t0_ms = 0.0
        session: dict[str, Any] = {
            "id": session_id,
            "persona_id": clean_persona,
            "conversation_id": conversation_id.strip()[:80] or None,
            "created_at": now.isoformat(timespec="seconds"),
            "status": "active",
            "turn_epoch": 1,
            "is_speaking": False,
            "human_mode": "chat",
            "t0_ms": t0_ms,
            "pacing_ms": self.pacer.pacing_ms,
            "codecs": dict(CODECS),
            "queue": [],
            "pending_action": None,
            "receiver_state": {"idle": False, "cached_idle": False},
        }
        self.sessions[session_id] = session
        return {
            "session_id": session_id,
            "answer_sdp": answer,
            "turn_epoch": 1,
            "t0_ms": t0_ms,
            "pacing_ms": self.pacer.pacing_ms,
            "codecs": dict(CODECS),
            "datachannels": list(DATA_CHANNELS),
            "ice_servers": list(ice_servers or []),
            "common_t0": True,
            "idle_gap_cap_ms": 8000,
        }

    def get_session(self, session_id: str) -> dict[str, Any]:
        session = self._require(session_id)
        return {key: value for key, value in session.items() if key not in {"queue"}} | {
            "queue": list(session.get("queue", []))
        }

    def delete_session(self, session_id: str) -> bool:
        return self.sessions.pop(session_id, None) is not None

    def handle_datachannel(self, session_id: str, message: dict[str, Any]) -> dict[str, Any]:
        session = self._require(session_id)
        if not isinstance(message, dict):
            raise ValueError("DataChannel message must be an object")
        kind = str(message.get("type") or message.get("channel") or "").strip().lower()
        if kind not in DATA_CHANNELS:
            raise ValueError(f"type must be one of {', '.join(DATA_CHANNELS)}")
        epoch = int(session["turn_epoch"])
        if kind == "human":
            mode = str(message.get("mode") or "chat").strip().lower()
            if mode not in {"chat", "echo"}:
                raise ValueError("human mode must be chat or echo")
            session["human_mode"] = mode
            return {"type": "human.updated", "mode": mode, "turn_epoch": epoch}
        if kind == "interrupt_talk":
            session["turn_epoch"] = epoch + 1
            session["is_speaking"] = False
            session["queue"] = []
            return {
                "type": "interrupt.ack",
                "turn_epoch": session["turn_epoch"],
                "cancelled": True,
                "idle_restored_ms": PACING_MS,
            }
        if kind == "is_speaking":
            if "speaking" not in message:
                raise ValueError("is_speaking requires speaking boolean")
            session["is_speaking"] = bool(message["speaking"])
            return {
                "type": "is_speaking.ack",
                "is_speaking": session["is_speaking"],
                "turn_epoch": epoch,
            }
        if kind == "action":
            action = " ".join(str(message.get("action") or "").split())[:100]
            if not action:
                raise ValueError("action cannot be empty")
            session["pending_action"] = {
                "action": action,
                "turn_epoch": epoch,
                "status": "pending_on_screen_approval",
            }
            entry = {
                "type": "action",
                "action": action,
                "turn_epoch": epoch,
                "approval": "on_screen_required",
            }
            session["queue"].append(entry)
            return {
                "type": "action.pending_approval",
                "action": action,
                "turn_epoch": epoch,
                "requires_on_screen_approval": True,
            }
        # chat channel
        text = " ".join(str(message.get("text") or "").split())[:2000]
        if not text:
            raise ValueError("chat text cannot be empty")
        if session["human_mode"] == "echo":
            reply = f"Echo: {text}"
        elif self.llm is not None:
            try:
                reply = self.llm.complete([ChatMessage(role="user", content=text)])
            except LLMError as exc:
                return {"type": "chat.error", "detail": str(exc)[:200], "turn_epoch": epoch}
        else:
            reply = f"Media gateway received: {text}"
        event = {
            "type": "chat.reply",
            "text": reply[:4000],
            "turn_epoch": epoch,
            "persona_id": session["persona_id"],
        }
        session["queue"].append(event)
        return event

    def switch_persona(self, session_id: str, persona_id: str) -> dict[str, Any]:
        session = self._require(session_id)
        clean = " ".join(persona_id.split())[:80]
        if not clean:
            raise ValueError("persona_id is required")
        session["persona_id"] = clean
        session["turn_epoch"] = int(session["turn_epoch"]) + 1
        session["queue"] = []
        session["pending_action"] = None
        session["receiver_state"] = {"idle": False, "cached_idle": False}
        return {
            "session_id": session_id,
            "persona_id": clean,
            "turn_epoch": session["turn_epoch"],
            "receiver_reset": True,
            "queue_cleared": True,
        }

    def plan_audio(self, session_id: str, duration_ms: int) -> list[dict[str, Any]]:
        session = self._require(session_id)
        return self.pacer.plan(
            duration_ms,
            t0_ms=float(session.get("t0_ms", 0.0)),
            turn_epoch=int(session["turn_epoch"]),
        )

    def note_pli(self, session_id: str, request_time_ms: float) -> dict[str, Any]:
        session = self._require(session_id)
        return pli_keyframe_response(
            turn_epoch=int(session["turn_epoch"]), request_time_ms=request_time_ms
        )


def gateway_config() -> dict[str, Any]:
    return {
        "mode": "separate-media-process-contract",
        "fastapi_owns": ["auth", "persona", "agent"],
        "media_process_owns": ["peer_connection", "pacing", "datachannel"],
        "datachannels": list(DATA_CHANNELS),
        "codecs": dict(CODECS),
        "pacing_ms": PACING_MS,
        "t0": "one common t0 for audio/video release",
        "pli": "immediate IDR on RTCP PLI",
        "turn_epoch": "queue entries and interrupt events carry the turn epoch",
        "idle_gap_cap_ms": 8000,
        "engine_bundled": False,
        "note": (
            "Inject an answer engine into the media process; NullMediaEngine returns honest 503."
        ),
    }


def datachannel_event_count(gateway: MediaGateway, session_id: str) -> int:
    session = gateway._require(session_id)  # noqa: SLF001
    return len(session.get("queue", []))


def datachannel_json_preview(message: dict[str, Any]) -> str:
    return json.dumps(message, ensure_ascii=False)[:500]
