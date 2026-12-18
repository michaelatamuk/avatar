# openJiuwen and JiuwenSwarm integration

Avatar uses the real openJiuwen runtime for its **assistant** mode while staying useful without it
as a companion, coach or presenter. The package is an optional backend extra:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -e ".[agent]"
```

`openjiuwen` imports are lazy: the rest of Avatar runs normally without the extra installed.
If `openjiuwen` is unavailable, or the LLM provider is `mock`, assistant personas fall back to the
plain chat pipeline instead of pretending to run tools.

## Implemented: agent adapter and approvals

- `avatar.services.openjiuwen_agent.OpenJiuwenManager` runs every agent turn on one dedicated
  asyncio loop (a background thread) so `ReActAgent` interrupt/resume uses the same agent instance
  and event loop. `Runner.start()` is called once on that loop.
- **Tools**
  - `get_current_time` — safe, read-only; returns local time/timezone; never needs approval.
  - `save_note` — consequential local write; writes a markdown note to `~/.avatar/notes/`.
    `ConfirmInterruptRail(tool_names=["save_note"])` pauses the run before the tool executes.
- **Interrupt/resume**
  - On an interrupt the API stores the pending agent + resume keys keyed by conversation id and
    returns `pending_action: {tool_name, summary, interrupt_kind}` in the chat response.
  - `POST /api/conversations/{id}/approvals` with `{approved: bool}` resumes with
    `InteractiveInput` (`{"approved": ..., "feedback": ...}`). Approved runs execute the tool and
    return the final answer; declined runs skip the tool and return the model's honest answer.
  - Avatar never auto-approves. Pending approvals live in memory for the API process lifetime; if
    the API restarts they are dropped and the user can ask again.
- **Studio UI**
  - Assistant messages with a pending action render an **Approval required** card showing the tool
    and summary with explicit **Approve** / **Decline** buttons; decisions are never taken by voice.
  - `capabilities.tools` in `/api/meta` reflects whether the real agent runtime is active.
  - Saved notes are reviewable/deletable from the **Notes** panel (`GET /api/notes`,
    `DELETE /api/notes/{id}`), backed by `~/.avatar/notes`.
- **Tests/verification**
  - `tests/test_openjiuwen_agent.py` drives the real `ReActAgent` + rails with a scripted model
    (approve → note written, decline → no file, safe tool without approval); CI runs it in the
    `openjiuwen-contract` job.
  - Verified live with DeepSeek on the H100 server: time question answered via `get_current_time`;
    save-note request paused for approval; approving wrote the note and returned confirmation.

## Planned: JiuwenSwarm bridge

- First stage: read-only session observation from `history.jsonl`, tolerant of truncation/rewrites.
- Second stage: start/monitor assistant tasks through a stable gateway contract, with approvals
  shown in Avatar and decisions enforced by JiuwenSwarm.

## Contract tests

Integration tests are skipped automatically when `openjiuwen` is not installed and use the real
runtime with a scripted model in CI, so no fake runtime claims are made.
