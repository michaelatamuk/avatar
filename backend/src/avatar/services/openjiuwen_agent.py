"""Optional openJiuwen ReActAgent runtime for assistant-mode personas.

Keeps openJiuwen imports lazy so the rest of Avatar works without the optional ``agent`` extra.
Every conversation turn runs on one dedicated asyncio loop so interrupt/resume uses the same agent
instance and event loop, as required by the openJiuwen runtime.
"""

from __future__ import annotations

import asyncio
import hashlib
import importlib.util
import json
import threading
import time
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session, sessionmaker

from avatar.config import Settings
from avatar.models import Conversation
from avatar.services.audit import AuditLog
from avatar.services.injection_guard import guard_tool_payload
from avatar.services.policy import (
    NOTE_FILE_PATTERN,
    TOOL_POLICIES,
    PolicyError,
    allowed_tool_names,
    tool_policy,
    validate_tool_arguments,
)
from avatar.services.tasks import create_reminder_task, reminder_due_at

TOOLS_PROMPT = (
    "You have five tools. get_current_time returns the current local date and time and is safe. "
    "search_notes searches the user's local Avatar notes folder (read-only, safe) and returns "
    "matching snippets. save_note saves a short note to the local notes folder; it requires the "
    "user's explicit approval in their Avatar console. delete_note permanently deletes a local "
    "note and always requires the user's explicit approval. set_reminder schedules a local "
    "reminder that appears in the user's Avatar studio after the given number of minutes; it "
    "requires the user's explicit approval. When a tool call is interrupted for approval, stop "
    "and wait; never claim a note was saved, deleted or a reminder set unless the tool result "
    "confirms it. Use tools only when they help; otherwise answer normally."
)


class AgentError(RuntimeError):
    """User-safe error from the openJiuwen assistant runtime."""


@dataclass(frozen=True)
class PendingAction:
    tool_name: str
    summary: str
    interrupt_kind: str = "confirm"
    expires_at: datetime | None = None
    arguments: dict[str, Any] = field(default_factory=dict)
    risk: str = "confirm"
    editable_fields: tuple[str, ...] = field(default_factory=tuple)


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
    arguments: dict[str, Any] = field(default_factory=dict)

    def editable_arguments(self, new_args: dict[str, Any] | None) -> dict[str, Any] | None:
        """Merge user edits into the pending tool arguments, restricted to editable fields."""
        if not new_args:
            return None
        try:
            policy = tool_policy(self.tool_name)
        except PolicyError as exc:
            raise AgentError(str(exc)) from exc
        merged = dict(self.arguments)
        for key, value in new_args.items():
            if key not in policy.editable_fields:
                raise AgentError(f"Argument {key!r} cannot be edited for {self.tool_name}")
            merged[key] = value
        try:
            return validate_tool_arguments(self.tool_name, merged)
        except PolicyError as exc:
            raise AgentError(str(exc)) from exc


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


def _parse_tool_args(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return dict(raw)
    if isinstance(raw, str) and raw.strip():
        try:
            parsed = json.loads(raw)
        except ValueError:
            return {}
        return dict(parsed) if isinstance(parsed, dict) else {}
    return {}


class OpenJiuwenManager:
    def __init__(
        self,
        settings: Settings,
        session_factory: sessionmaker[Session] | None = None,
    ) -> None:
        self._settings = settings
        self._session_factory = session_factory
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

    def _search_notes(self, query: str, limit: int = 5) -> dict[str, Any]:
        """Read-only search across local notes; returns short excerpts around the first match."""
        terms = [term.casefold() for term in query.split() if term.strip()]
        if not terms:
            return {"success": False, "error": "Search query cannot be empty"}
        notes_dir = self._notes_dir()
        matches: list[dict[str, Any]] = []
        for path in sorted(
            notes_dir.glob("*.md"), key=lambda item: item.stat().st_mtime, reverse=True
        ):
            if not path.is_file() or not NOTE_FILE_PATTERN.match(path.name):
                continue
            try:
                content = path.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            folded = content.casefold()
            if not all(term in folded for term in terms):
                continue
            position = folded.find(terms[0])
            start = max(0, position - 60)
            excerpt = " ".join(content[start : start + 200].split())
            if start > 0:
                excerpt = "…" + excerpt
            matches.append({"file": path.name, "excerpt": excerpt})
            if len(matches) >= limit:
                break
        return {"success": True, "count": len(matches), "results": matches}

    def _delete_note(self, file_name: str) -> dict[str, Any]:
        """Delete one local note after explicit approval; refuses anything outside the notes dir."""
        if not NOTE_FILE_PATTERN.match(file_name):
            return {"success": False, "error": "Invalid note file name"}
        notes_dir = self._notes_dir().resolve()
        candidate = (notes_dir / file_name).resolve()
        if not candidate.is_relative_to(notes_dir) or not candidate.is_file():
            return {"success": False, "error": "Note not found"}
        try:
            candidate.unlink()
        except OSError as exc:
            return {"success": False, "error": f"Could not delete note ({exc.__class__.__name__})"}
        self.audit.record("tool_executed", tool="delete_note", file=file_name)
        return {"success": True, "file": file_name}

    def _create_reminder(
        self, conversation_id: str | None, text: str, minutes: float
    ) -> dict[str, Any]:
        if self._session_factory is None:
            return {"success": False, "error": "Task centre is not available"}
        session = self._session_factory()
        try:
            persona_id: str | None = None
            if conversation_id:
                conversation = session.get(Conversation, conversation_id)
                if conversation is not None:
                    persona_id = conversation.persona_id
            task = create_reminder_task(
                session,
                title=text,
                due_at=reminder_due_at(minutes),
                persona_id=persona_id,
                conversation_id=conversation_id or None,
            )
            session.commit()
            session.refresh(task)
            due_iso = task.due_at.isoformat(timespec="seconds")
            self.audit.record(
                "task_created",
                task_id=task.id,
                kind="reminder",
                persona_id=persona_id,
                due_at=due_iso,
            )
            return {"success": True, "task_id": task.id, "title": task.title, "due_at": due_iso}
        finally:
            session.close()

    def guard_tool_output(self, tool_name: str, payload: dict[str, Any]) -> dict[str, Any]:
        """Scan tool output for prompt-injection patterns and wrap flagged text as untrusted."""
        return guard_tool_payload(tool_name, payload, self.audit)

    async def _ensure_runner_started(self) -> None:
        if self._runner_started:
            return
        from openjiuwen.core.runner import Runner

        await Runner.start()
        self._runner_started = True

    async def _build_agent(
        self, persona_name: str, system_prompt: str, run_suffix: str, conversation_id: str
    ) -> Any:
        from openjiuwen.core.foundation.tool import Tool, ToolCard
        from openjiuwen.core.runner import Runner
        from openjiuwen.core.single_agent.agents.react_agent import ReActAgent, ReActAgentConfig
        from openjiuwen.core.single_agent.schema.agent_card import AgentCard
        from openjiuwen.harness.rails.interrupt.confirm_rail import ConfirmInterruptRail

        manager = self

        class AvatarConfirmRail(ConfirmInterruptRail):
            """Confirmation rail that also accepts user-edited arguments for editable fields."""

            async def resolve_interrupt(
                self,
                ctx: Any,
                tool_call: Any,
                user_input: Any,
                auto_confirm_config: dict[str, bool] | None = None,
            ) -> Any:
                if (
                    isinstance(user_input, dict)
                    and user_input.get("approved")
                    and isinstance(user_input.get("new_args"), dict)
                    and tool_call is not None
                ):
                    try:
                        clean = validate_tool_arguments(
                            str(tool_call.name), dict(user_input["new_args"])
                        )
                    except (PolicyError, TypeError, ValueError):
                        clean = None
                    if clean is not None:
                        return self.approve(new_args=json.dumps(clean))
                return await super().resolve_interrupt(
                    ctx, tool_call, user_input, auto_confirm_config
                )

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
                return manager.guard_tool_output(
                    "get_current_time",
                    {
                        "success": True,
                        "local_time": now.isoformat(timespec="seconds"),
                        "timezone": now.tzname() or "local",
                    },
                )

            async def stream(self, inputs: Any, **kwargs: Any) -> Any:
                yield await self.invoke(inputs, **kwargs)

        class SearchNotesTool(Tool):
            def __init__(self) -> None:
                super().__init__(
                    ToolCard(
                        id=f"search_notes_{run_suffix}"[:80],
                        name="search_notes",
                        description=(
                            "Search the local Avatar notes folder and return matching snippets. "
                            "Safe and read-only."
                        ),
                        input_params={
                            "type": "object",
                            "properties": {
                                "query": {"type": "string", "description": "Words to search for."},
                                "limit": {
                                    "type": "integer",
                                    "description": "Maximum results (1-10).",
                                },
                            },
                            "required": ["query"],
                        },
                    )
                )

            async def invoke(
                self, inputs: Any, session: Any = None, **kwargs: Any
            ) -> dict[str, Any]:
                raw = inputs if isinstance(inputs, dict) else {}
                query = str(raw.get("query", ""))
                raw_limit = raw.get("limit", 5)
                try:
                    limit = max(1, min(10, int(raw_limit)))
                except (TypeError, ValueError):
                    limit = 5
                return manager.guard_tool_output(
                    "search_notes", manager._search_notes(query, limit)
                )

            async def stream(self, inputs: Any, **kwargs: Any) -> Any:
                yield await self.invoke(inputs, **kwargs)

        class DeleteNoteTool(Tool):
            def __init__(self) -> None:
                super().__init__(
                    ToolCard(
                        id=f"delete_note_{run_suffix}"[:80],
                        name="delete_note",
                        description=(
                            "Permanently delete a local note by file name. Requires the user's "
                            "explicit approval before it runs."
                        ),
                        input_params={
                            "type": "object",
                            "properties": {
                                "file": {
                                    "type": "string",
                                    "description": "Note file name (note-*.md).",
                                }
                            },
                            "required": ["file"],
                        },
                    )
                )

            async def invoke(
                self, inputs: Any, session: Any = None, **kwargs: Any
            ) -> dict[str, Any]:
                file_name = inputs.get("file", "") if isinstance(inputs, dict) else str(inputs)
                return manager.guard_tool_output(
                    "delete_note", manager._delete_note(str(file_name))
                )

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
                return manager.guard_tool_output("save_note", manager._write_note(str(note)))

            async def stream(self, inputs: Any, **kwargs: Any) -> Any:
                yield await self.invoke(inputs, **kwargs)

        class SetReminderTool(Tool):
            def __init__(self) -> None:
                super().__init__(
                    ToolCard(
                        id=f"set_reminder_{run_suffix}"[:80],
                        name="set_reminder",
                        description=(
                            "Schedule a local reminder that will appear in the user's Avatar "
                            "studio. Requires explicit user approval before it runs."
                        ),
                        input_params={
                            "type": "object",
                            "properties": {
                                "text": {
                                    "type": "string",
                                    "description": "What to remind the user about (max 300 chars).",
                                },
                                "minutes": {
                                    "type": "number",
                                    "description": "Minutes from now (0–10080, default 30).",
                                },
                            },
                            "required": ["text"],
                        },
                    )
                )

            async def invoke(
                self, inputs: Any, session: Any = None, **kwargs: Any
            ) -> dict[str, Any]:
                raw = inputs if isinstance(inputs, dict) else {}
                text = str(raw.get("text", ""))
                raw_minutes = raw.get("minutes", 30)
                try:
                    minutes = (
                        float(raw_minutes) if isinstance(raw_minutes, (int, float, str)) else 30.0
                    )
                except ValueError:
                    minutes = 30.0
                return manager.guard_tool_output(
                    "set_reminder",
                    manager._create_reminder(conversation_id, text, minutes),
                )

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
        allowed = allowed_tool_names(self._settings.allowed_tools)
        factories: dict[str, Any] = {
            "get_current_time": GetCurrentTimeTool,
            "search_notes": SearchNotesTool,
            "save_note": SaveNoteTool,
            "delete_note": DeleteNoteTool,
            "set_reminder": SetReminderTool,
        }
        for name, factory in factories.items():
            if name not in allowed:
                continue
            tool = factory()
            Runner.resource_mgr.add_tool(tool)
            agent.ability_manager.add(tool.card)
        approval_tools = [name for name in allowed if TOOL_POLICIES[name].approval_required]
        await agent.register_rail(AvatarConfirmRail(tool_names=approval_tools))
        return agent

    def _handle_result(
        self, conversation_id: str, agent: Any, result: dict[str, Any]
    ) -> AgentTurnResult:
        if result.get("result_type") == "interrupt":
            interrupts = _extract_interrupts(result)
            tool_name = "tool"
            kind = "confirm"
            raw_args: Any = None
            for _key, value in interrupts:
                candidate = str(getattr(value, "tool_name", "") or "")
                if candidate:
                    tool_name = candidate
                interrupt_kind = str(getattr(value, "interrupt_kind", "") or "")
                if interrupt_kind:
                    kind = interrupt_kind
                candidate_args = getattr(value, "tool_args", None)
                if candidate_args is not None:
                    raw_args = candidate_args
            arguments = _parse_tool_args(raw_args)
            try:
                policy = tool_policy(tool_name, allowed_tool_names(self._settings.allowed_tools))
                arguments = validate_tool_arguments(tool_name, arguments)
            except PolicyError as exc:
                raise AgentError(str(exc)) from exc
            expires_at_epoch = time.time() + max(0, self._settings.approval_ttl_seconds)
            expires_at = datetime.fromtimestamp(expires_at_epoch, UTC)
            with self._pending_lock:
                self._pending[conversation_id] = _PendingRun(
                    agent=agent,
                    resume_keys=[key for key, _ in interrupts],
                    conversation_id=conversation_id,
                    tool_name=tool_name,
                    expires_at=expires_at_epoch,
                    arguments=arguments,
                )
            self.audit.record(
                "approval_requested",
                conversation_id=conversation_id,
                tool_name=tool_name,
                risk=policy.risk,
                interrupt_kind=kind,
                args_sha256=hashlib.sha256(
                    json.dumps(arguments, sort_keys=True).encode("utf-8")
                ).hexdigest(),
            )
            action = PendingAction(
                tool_name=tool_name,
                summary=policy.summary,
                interrupt_kind=kind,
                expires_at=expires_at,
                arguments=arguments,
                risk=policy.risk,
                editable_fields=policy.editable_fields,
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
        agent = await self._build_agent(persona_name, system_prompt, run_suffix, conversation_id)
        result = await Runner.run_agent(
            agent=agent,
            inputs={"query": prompt, "conversation_id": conversation_id},
        )
        return self._handle_result(conversation_id, agent, result)

    async def _resume(
        self,
        pending: _PendingRun,
        approved: bool,
        arguments: dict[str, Any] | None = None,
    ) -> AgentTurnResult:
        await self._ensure_runner_started()
        from openjiuwen.core.runner import Runner
        from openjiuwen.core.session import InteractiveInput

        interactive = InteractiveInput()
        payload: dict[str, Any] = {
            "approved": approved,
            "feedback": "" if approved else "Declined in the Avatar console.",
        }
        if approved and arguments is not None:
            payload["new_args"] = arguments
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

    def has_pending(self, conversation_id: str) -> bool:
        with self._pending_lock:
            return conversation_id in self._pending

    def execute_recovered_tool(
        self,
        tool_name: str,
        arguments: dict[str, Any],
        conversation_id: str | None = None,
    ) -> dict[str, Any]:
        """Run an approved tool after an API restart when the in-memory agent is gone."""
        try:
            policy = tool_policy(tool_name, allowed_tool_names(self._settings.allowed_tools))
            if not policy.approval_required:
                raise PolicyError(f"Tool {tool_name!r} does not use approvals")
            clean = validate_tool_arguments(tool_name, arguments)
        except PolicyError as exc:
            raise AgentError(str(exc)) from exc
        if tool_name == "save_note":
            return self._write_note(str(clean["note"]))
        if tool_name == "delete_note":
            return self._delete_note(str(clean["file"]))
        if tool_name == "set_reminder":
            raw_minutes = clean.get("minutes", 30)
            minutes = float(raw_minutes) if isinstance(raw_minutes, (int, float)) else 30.0
            return self._create_reminder(conversation_id, str(clean["text"]), minutes)
        raise AgentError(f"Tool {tool_name!r} cannot be recovered after a restart")

    def resolve(
        self,
        conversation_id: str,
        approved: bool,
        new_args: dict[str, Any] | None = None,
    ) -> AgentTurnResult:
        with self._pending_lock:
            pending = self._pending.get(conversation_id)
        if pending is None:
            raise AgentError("No pending approval for this conversation")
        if time.time() > pending.expires_at:
            with self._pending_lock:
                self._pending.pop(conversation_id, None)
            self.audit.record(
                "approval_expired",
                conversation_id=conversation_id,
                tool_name=pending.tool_name,
            )
            raise AgentError("Approval request expired; please ask the assistant again")
        edited: dict[str, Any] | None = None
        if approved and new_args is not None:
            edited = pending.editable_arguments(new_args)  # raises AgentError when not editable
        with self._pending_lock:
            self._pending.pop(conversation_id, None)
        if edited is not None:
            self.audit.record(
                "approval_arguments_edited",
                conversation_id=conversation_id,
                tool_name=pending.tool_name,
            )
            self.audit.record(
                "approval_resolved",
                conversation_id=conversation_id,
                tool_name=pending.tool_name,
                approved=True,
                edited=edited != pending.arguments,
            )
        else:
            self.audit.record(
                "approval_resolved",
                conversation_id=conversation_id,
                tool_name=pending.tool_name,
                approved=approved,
            )
        try:
            return self._submit(self._resume(pending, approved, edited))
        except AgentError:
            raise
        except Exception as exc:
            raise AgentError(f"Agent resume failed ({exc.__class__.__name__})") from exc
