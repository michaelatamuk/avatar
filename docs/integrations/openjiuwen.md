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
  - `search_notes` — safe, read-only; case-insensitive multi-term search across local notes in
    `~/.avatar/notes/`, returning the newest matching file names and short excerpts (1–10 results);
    never needs approval.
  - `save_note` — reversible local write (`risk=confirm`); writes a markdown note to
    `~/.avatar/notes/`; approval required, note text editable before approving.
  - `delete_note` — irreversible local deletion (`risk=dangerous`); deletes one
    `note-*.md` file after explicit approval (file names are validated; traversal is rejected and
    the handler refuses paths outside the notes directory).
  - `set_reminder` — local task-centre reminder (`risk=confirm`, approval required, not editable);
    takes `text` (≤300 chars) and `minutes` (1–10080, default 30), stores a scheduled
    `background_tasks` row linked to the conversation/persona; the studio task scheduler marks it
    due and surfaces a dismissible banner.
  - All five tools are filtered by `AVATAR_ALLOWED_TOOLS` (default: all five); the approval rail is
    registered with every policy whose `approval_required` is true (`save_note`, `delete_note`,
    `set_reminder`). Tool outputs pass through the prompt-injection guard before returning to the
    model.
- **Interrupt/resume**
  - On an interrupt the API stores the pending agent + resume keys keyed by conversation id and
    returns `pending_action: {tool_name, summary, interrupt_kind, risk, arguments, editable_fields,
    expires_at}` in the chat response.
  - `POST /api/conversations/{id}/approvals` with `{approved: bool, arguments?: object}` resumes
    with `InteractiveInput` (`{"approved": ..., "feedback": ..., "new_args": ...}`). Approved runs
    execute the tool and return the final answer; declined runs skip the tool and return the
    model's honest answer. Edited arguments are validated server-side and only fields declared
    editable by policy (currently `note` for `save_note`) can be changed; a custom confirmation
    rail passes the edited arguments to the tool via `ApproveResult(new_args=...)`.
  - Avatar never auto-approves. Every pending request is also persisted in the `approval_records`
    table with its tool arguments, risk tier, expiry and status. If the API restarts while an
    approval is pending (and it has not expired), approving it executes the policy-checked tool
    directly from the durable record and writes the confirmation message; expired or already
    resolved records are rejected. Audit events record `approval_requested`,
    `approval_arguments_edited`, `approval_resolved` (with `recovered`/`edited` flags),
    `approval_expired` and `tool_executed` (file name, characters, content SHA-256 — never note
    text) in the hash-chained `~/.avatar/audit.jsonl`.
  - **Policy / risk tiers:** `get_current_time` and `search_notes` are `safe` (read-only, no
    approval); `save_note` and `set_reminder` are `confirm` (reversible local writes, approval
    required; note text editable); `delete_note` is `dangerous` (irreversible local deletion,
    always requires approval, not editable). Tool names are filtered by `AVATAR_ALLOWED_TOOLS`
    (comma-separated allowlist, default all built-ins); unknown tools are denied. Approval TTL is
    `AVATAR_APPROVAL_TTL_SECONDS` (default 600 s). Durable recovery after an API restart also
    supports approved `delete_note` and `set_reminder`.
- **Studio UI**
  - Assistant messages with a pending action render an **Approval required** card showing the
    tool, risk badge, summary, expiry time and (for `save_note`) an editable note field with
    explicit **Approve** / **Decline** buttons; decisions are never taken by voice.
  - `capabilities.tools` in `/api/meta` reflects whether the real agent runtime is active.
  - The **Audit** modal (`GET /api/audit?limit=...`) shows the newest audit entries with event,
    timestamp, metadata and hash prefix.
  - Saved notes are reviewable/deletable from the **Notes** panel (`GET /api/notes`,
    `DELETE /api/notes/{id}`), backed by `~/.avatar/notes`.
- **Tests/verification**
  - `tests/test_openjiuwen_agent.py` drives the real `ReActAgent` + rails with a scripted model
    (approve → note written, decline → no file, safe tool without approval); CI runs it in the
    `openjiuwen-contract` job.
  - Verified live with DeepSeek on the H100 server: time question answered via `get_current_time`;
    save-note request paused for approval; approving wrote the note and returned confirmation.

## Implemented: JiuwenSwarm bridge (opt-in, separate service)

Avatar can connect to an **already running** JiuwenSwarm service without starting, restarting or
modifying it. The bridge is disabled unless the operator sets `AVATAR_SWARM_URL`:

```dotenv
AVATAR_SWARM_URL=http://127.0.0.1:18000   # JiuwenSwarm HTTP API base (no trailing /api/v1)
AVATAR_SWARM_TOKEN=                        # optional bearer token
AVATAR_SWARM_MODEL=default                 # forwarded as "model"
AVATAR_SWARM_TIMEOUT_SECONDS=120
```

Endpoints:

- `GET /api/swarm/status` → `{configured, reachable, url, detail}`. Probes
  `GET {AVATAR_SWARM_URL}/api/v1/health` with a short timeout. Never raises; unreachable services
  are reported as `reachable: false`.
- `POST /api/swarm/chat` with `{message, system_prompt?, session_id?}` → forwards to
  `POST {AVATAR_SWARM_URL}/api/v1/chat/completions` as an OpenAI-compatible, non-streaming chat
  completion (`Authorization: Bearer …` when a token is set) and returns
  `{reply, session_id, source: "jiuwenswarm"}`. Failures map to HTTP 502 with a safe detail.

**Approval and safety contract**

- The bridge is one-way for actions: it forwards a text turn and returns a reply. It does **not**
  grant Avatar tools to JiuwenSwarm, does not auto-approve anything and does not let JiuwenSwarm
  approve Avatar's own actions. Any consequential Avatar tool (`save_note`, future tools) still
  requires an explicit on-screen approval in Avatar's own studio, enforced by Avatar's API.
- JiuwenSwarm-side approvals (if the remote service asks for them) remain the remote service's
  responsibility; Avatar's bridge does not synthesize approval payloads.
- Each forwarded turn records a metadata-only `swarm_forwarded` event in Avatar's audit log
  (`session_id`, reply character count) — never the message or reply text.
- The bridge is intended for operator-controlled JiuwenSwarm instances; it is not a general
  internet proxy. `AVATAR_SWARM_URL` is environment-only (never user-supplied), and the endpoints
  are protected by the same account/rate-limit middleware as the rest of `/api`.

**Tests:** `tests/test_swarm_bridge.py` covers disabled-by-default behaviour, health + chat
forwarding with a mock transport, payload/authorization headers, audit event, and
unreachable/empty-reply error handling.

**Future stages (tracked in `docs/plan.md`):** observe session history for richer task-status
cards, and start/monitor long-running assistant tasks through a versioned gateway contract with
Avatar-side notifications.

## Contract tests

Integration tests are skipped automatically when `openjiuwen` is not installed and use the real
runtime with a scripted model in CI, so no fake runtime claims are made.
