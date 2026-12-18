"""Optional openJiuwen ReActAgent runtime for assistant-mode personas.

Keeps openJiuwen imports lazy so the rest of Avatar works without the optional ``agent`` extra.
Every conversation turn runs on one dedicated asyncio loop so interrupt/resume uses the same agent
instance and event loop, as required by the openJiuwen runtime.
"""

from __future__ import annotations

import asyncio
import hashlib
import importlib.util
import threading
import time
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings
from avatar.services.audit import AuditLog

TOOLS_PROMPT = (
    "You have two tools. get_current_time returns the current local date and time and is safe. "
    "save_note saves a short note to the user's local Avatar notes folder; it requires the "
    "user's explicit approval in their Avatar console. When a tool call is interrupted for "
    "approval, stop and wait; never claim a note was saved unless the tool result confirms it. "
    "Use tools only when they help; otherwise answer normally."
)


class AgentError(RuntimeError):
    """User-safe error from the openJiuwen assistant runtime."""


@dataclass(frozen=True)
class PendingAction:
    tool_name: str
    summary: str
    interrupt_kind: str = "confirm"
    expires_at: datetime | None = None


@dataclass(frozen=True)
class AgentTurnResult:
    kind: str
    text: str
    pending_action: PendingAction | None = None


@dataclass
class _PendingRun:
    agent: Any
    resume_keys: list[str] = field(default_factory=list)
    conversation_id: str = ""
    tool_name: str = "tool"
    expires_at: float = 0.0


def _extract_interrupts(result: dict[str, Any]) -> list[tuple[str, Any]]:
    ids = list(result.get("interrupt_ids") or [])
    states = list(result.get("state") or [])
    interrupts: list[tuple[str, Any]] = []
    for index, item in enumerate(states):
        payload = getattr(item, "payload", None)
        value = getattr(payload, "value", None)
        payload_id = getattr(payload, "id", None)
        key = ids[index] if index < len(ids) else str(payload_id or "")
        if key:
            interrupts.append((str(key), value))
    if not interrupts:
        for interrupt_id in ids:
            interrupts.append((str(interrupt_id), None))
    return interrupts


def _extract_answer_text(result: dict[str, Any]) -> str:
    output = result.get("output")
    if output is None:
        return ""
    if isinstance(output, str):
        return output
    if isinstance(output, dict):
        for key in ("content", "text", "answer", "output"):
            value = output.get(key)
            if isinstance(value, str):
                return value
        return str(output)
    content = getattr(output, "content", None)
    if isinstance(content, str):
        return content
    return str(output)


def _action_summary(tool_name: str) -> str:
    if tool_name == "save_note":
        return "Save a note to the local Avatar notes folder"
    if tool_name == "get_current_time":
        return "Read the current local time"
    return f"Run {tool_name}"


class OpenJiuwenManager:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._loop = asyncio.new_event_loop()
        self._thread = threading.Thread(
            target=self._loop.run_forever, name="avatar-openjiuwen", daemon=True
        )
        self._thread.start()
        self._runner_started = False
        self._pending: dict[str, _PendingRun] = {}
        self._pending_lock = threading.Lock()
        self.audit = AuditLog(settings.home)

    @property
    def available(self) -> bool:
        return importlib.util.find_spec("openjiuwen") is not None

    def _submit(self, coro: Any, timeout: float = 180.0) -> Any:
        future = asyncio.run_coroutine_threadsafe(coro, self._loop)
        try:
            return future.result(timeout=timeout)
        except TimeoutError as exc:
            future.cancel()
            raise AgentError("Agent turn timed out") from exc

    def _notes_dir(self) -> Path:
        directory = self._settings.home / "notes"
        directory.mkdir(parents=True, exist_ok=True)
        return directory

    def _write_note(self, note: str) -> dict[str, Any]:
        text = note[:2000].strip()
        if not text:
            return {"success": False, "error": "Note cannot be empty"}
        path = (
            self._notes_dir()
            / f"note-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}.md"
        )
        path.write_text(text + "\n", encoding="utf-8")
        self.audit.record(
            "tool_executed",
            tool="save_note",
            file=path.name,
            characters=len(text),
            content_sha256=hashlib.sha256(text.encode("utf-8")).hexdigest(),
        )
        return {"success": True, "file": path.name, "characters": len(text)}

    async def _ensure_runner_started(self) -> None:
        if self._runner_started:
            return
        from openjiuwen.core.runner import Runner

        await Runner.start()
        self._runner_started = True

    async def _build_agent(self, persona_name: str, system_prompt: str, run_suffix: str) -> Any:
        from openjiuwen.core.foundation.tool import Tool, ToolCard
        from openjiuwen.core.runner import Runner
        from openjiuwen.core.single_agent.agents.react_agent import ReActAgent, ReActAgentConfig
        from openjiuwen.core.single_agent.schema.agent_card import AgentCard
        from openjiuwen.harness.rails.interrupt import ConfirmInterruptRail

        manager = self

        class GetCurrentTimeTool(Tool):
            def __init__(self) -> None:
                super().__init__(
                    ToolCard(
                        id=f"get_current_time_{run_suffix}"[:80],
                        name="get_current_time",
                        description=("Return the current local date and time. Safe and read-only."),
                        input_params={"type": "object", "properties": {}, "required": []},
                    )
                )

            async def invoke(
                self, inputs: Any, session: Any = None, **kwargs: Any
            ) -> dict[str, Any]:
                now = datetime.now().astimezone()
                return {
                    "success": True,
                    "local_time": now.isoformat(timespec="seconds"),
                    "timezone": now.tzname() or "local",
                }

            async def stream(self, inputs: Any, **kwargs: Any) -> Any:
                yield await self.invoke(inputs, **kwargs)

        class SaveNoteTool(Tool):
            def __init__(self) -> None:
                super().__init__(
                    ToolCard(
                        id=f"save_note_{run_suffix}"[:80],
                        name="save_note",
                        description=(
                            "Save a short note to the local Avatar notes folder. Requires "
                            "explicit user approval before it runs."
                        ),
                        input_params={
                            "type": "object",
                            "properties": {
                                "note": {
                                    "type": "string",
                                    "description": "Short note text to save.",
                                }
                            },
                            "required": ["note"],
                        },
                    )
                )

            async def invoke(
                self, inputs: Any, session: Any = None, **kwargs: Any
            ) -> dict[str, Any]:
                note = inputs.get("note", "") if isinstance(inputs, dict) else str(inputs)
                return manager._write_note(str(note))

            async def stream(self, inputs: Any, **kwargs: Any) -> Any:
                yield await self.invoke(inputs, **kwargs)

        agent = ReActAgent(
            card=AgentCard(
                id=f"avatar-{run_suffix}"[:64],
                name=f"Avatar assistant {persona_name}"[:64],
            )
        )
        config = ReActAgentConfig()
        base_url = self._settings.llm_base_url.strip()
        model_name = self._settings.llm_model.strip()
        api_key = self._settings.llm_api_key.strip()
        if not base_url or not model_name or not api_key:
            raise AgentError(
                "The openJiuwen assistant needs an OpenAI-compatible LLM configuration"
            )
        config.configure_model_client(
            provider="OpenAI",
            api_key=api_key,
            api_base=base_url,
            model_name=model_name,
            verify_ssl=True,
        )
        config.configure_prompt_template([{"role": "system", "content": system_prompt}])
        config.configure_max_iterations(6)
        agent.configure(config)
        for tool in (GetCurrentTimeTool(), SaveNoteTool()):
            Runner.resource_mgr.add_tool(tool)
            agent.ability_manager.add(tool.card)
        await agent.register_rail(ConfirmInterruptRail(tool_names=["save_note"]))
        return agent

    def _handle_result(
        self, conversation_id: str, agent: Any, result: dict[str, Any]
    ) -> AgentTurnResult:
        if result.get("result_type") == "interrupt":
            interrupts = _extract_interrupts(result)
            tool_name = "tool"
            kind = "confirm"
            for _key, value in interrupts:
                candidate = str(getattr(value, "tool_name", "") or "")
                if candidate:
                    tool_name = candidate
                interrupt_kind = str(getattr(value, "interrupt_kind", "") or "")
                if interrupt_kind:
                    kind = interrupt_kind
            expires_at_epoch = time.time() + max(0, self._settings.approval_ttl_seconds)
            expires_at = datetime.fromtimestamp(expires_at_epoch, UTC)
            with self._pending_lock:
                self._pending[conversation_id] = _PendingRun(
                    agent=agent,
                    resume_keys=[key for key, _ in interrupts],
                    conversation_id=conversation_id,
                    tool_name=tool_name,
                    expires_at=expires_at_epoch,
                )
            self.audit.record(
                "approval_requested",
                conversation_id=conversation_id,
                tool_name=tool_name,
                interrupt_kind=kind,
            )
            action = PendingAction(
                tool_name=tool_name,
                summary=_action_summary(tool_name),
                interrupt_kind=kind,
                expires_at=expires_at,
            )
            text = (
                f"Approval needed before I can run {tool_name}: {action.summary}. "
                "Use Approve or Decline in your Avatar console."
            )
            return AgentTurnResult(kind="approval", text=text, pending_action=action)
        text = _extract_answer_text(result).strip() or "Done."
        return AgentTurnResult(kind="answer", text=text)

    async def _run_turn(
        self,
        conversation_id: str,
        prompt: str,
        persona_name: str,
        system_prompt: str,
    ) -> AgentTurnResult:
        await self._ensure_runner_started()
        from openjiuwen.core.runner import Runner

        run_suffix = uuid.uuid4().hex[:16]
        agent = await self._build_agent(persona_name, system_prompt, run_suffix)
        result = await Runner.run_agent(
            agent=agent,
            inputs={"query": prompt, "conversation_id": conversation_id},
        )
        return self._handle_result(conversation_id, agent, result)

    async def _resume(self, pending: _PendingRun, approved: bool) -> AgentTurnResult:
        await self._ensure_runner_started()
        from openjiuwen.core.runner import Runner
        from openjiuwen.core.session import InteractiveInput

        interactive = InteractiveInput()
        payload = {
            "approved": approved,
            "feedback": "" if approved else "Declined in the Avatar console.",
        }
        for key in pending.resume_keys:
            interactive.update(key, payload)
        result = await Runner.run_agent(
            agent=pending.agent,
            inputs={"query": interactive, "conversation_id": pending.conversation_id},
        )
        return self._handle_result(pending.conversation_id, pending.agent, result)

    def run_turn(
        self,
        conversation_id: str,
        prompt: str,
        persona_name: str,
        system_prompt: str,
    ) -> AgentTurnResult:
        if not self.available:
            raise AgentError("openJiuwen runtime is not installed")
        try:
            return self._submit(
                self._run_turn(conversation_id, prompt, persona_name, system_prompt)
            )
        except AgentError:
            raise
        except Exception as exc:
            raise AgentError(f"Agent run failed ({exc.__class__.__name__})") from exc

    def resolve(self, conversation_id: str, approved: bool) -> AgentTurnResult:
        with self._pending_lock:
            pending = self._pending.pop(conversation_id, None)
        if pending is None:
            raise AgentError("No pending approval for this conversation")
        if time.time() > pending.expires_at:
            self.audit.record(
                "approval_expired",
                conversation_id=conversation_id,
                tool_name=pending.tool_name,
            )
            raise AgentError("Approval request expired; please ask the assistant again")
        self.audit.record(
            "approval_resolved",
            conversation_id=conversation_id,
            tool_name=pending.tool_name,
            approved=approved,
        )
        try:
            return self._submit(self._resume(pending, approved))
        except AgentError:
            raise
        except Exception as exc:
            raise AgentError(f"Agent resume failed ({exc.__class__.__name__})") from exc
