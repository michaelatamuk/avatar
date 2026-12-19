# Conversation engine

The conversation engine turns one user message into one grounded, safety-checked assistant reply,
then optionally remembers, speaks or renders it. It lives in `backend/src/avatar/services/` and is
orchestrated by the message endpoints in `api.py`.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/architecture/03-local-turn-dark.svg">
    <img alt="Step 4 local-only request path: Studio posts a message, middleware passes it, the conversation engine builds the prompt, the built-in demo provider returns deterministic text, checks and SQLite persistence run, and ChatResponse returns to the Studio" src="../assets/architecture/03-local-turn.svg" width="100%">
  </picture>
</p>

## Personas and four modes

A `Persona` is just data: name, tagline, mode, language, system prompt, voice id, optional photo
and optional custom voice sample. Four built-in templates ship in `presets.py`:

| Mode | Built-in | Style | What it adds |
| --- | --- | --- | --- |
| `companion` | Nova | Warm everyday presence | Memory notes, auto-memory candidates, simple chat starters, Real talk switch. |
| `coach` | Vera | Practice and honest feedback | Scenario cards, rubric scorecards, coach session history, learning exercises. |
| `assistant` | Atlas | Focused task help | openJiuwen ReActAgent tools, approval interrupts, notes and reminders when the optional runtime and a real model are available. |
| `presenter` | Lyra | Spoken scripts and video | Presenter studio: drafting, styles, script segments, preview, render queue and export. |

`modes.py` owns the mode metadata, system-prompt addenda and starter suggestions. A persona can
override its prompt and language; `auto` language mirrors the user's language.

## Context assembly

`services/chat.py::send_message()` composes the provider request in this order:

1. Persona system prompt and mode addendum.
2. Language instruction (auto-mirror or fixed).
3. Pinned persona memories (explicit notes are always included).
4. Conversation summary when the history grew long (`maybe_summarize`).
5. Knowledge excerpts chosen with FTS5 or hybrid retrieval, with file-name citations and
   injection screening.
6. Recent conversation turns (`AVATAR_CONTEXT_MESSAGES`, default 20).
7. Any per-turn addenda: crisis support prompt, Real talk, wellbeing (minor mode, clear speech),
   coach scenario prompt, or an explicit extra addendum.

`protect_for_provider()` applies optional cloud redaction (API keys, tokens and card numbers) only
on the copy leaving for an external provider; the local transcript is unchanged. The provider
returns text plus optional side-channel directives (`emotion`, `gesture`, `intensity`, `pause`)
which `sidechannel.py` validates and strips before storage.

## Providers

`LLMProvider` is a tiny protocol with `name`, `model`, `is_mock` and `complete(messages)`:

- **`mock`** (`MockLLM`) - deterministic offline echo used by tests and the first-run demo; no key
  and no network.
- **`openai` / `openai-compatible`** - any OpenAI-compatible HTTP endpoint (base URL, API key,
  model, temperature, timeout). Egress allowlist and redaction apply before the request.
- **`ollama`** - local Ollama's OpenAI-compatible endpoint, for example
  `http://127.0.0.1:11434/v1`.

When no provider is configured, the Studio still works in mock mode. Provider failures return a
clear 400/502 error or fall back honestly; the transcript is never silently invented.

## Memory

Memory has two layers:

- **Explicit notes** - added/edited/deleted in the Persona editor; always injected into the prompt.
- **Proposed facts** - for companion/coach with a real provider and `AVATAR_AUTO_MEMORY=true`, a
  background task extracts up to two durable facts after a normal (non-crisis, non-mock) exchange.
  With `memory_proposals=true` (default) they appear as candidates with source quotes; the user
  accepts, edits-then-accepts or forgets them. Accepted memories keep provenance
  (`MemoryProvenance`) and can be listed, searched and deleted like explicit notes.

Memory extraction is skipped on crisis turns, mock providers, approval-pending turns and
assistant/presenter modes.

## Knowledge and retrieval

`services/knowledge.py` ingests uploaded TXT, Markdown, PDF and PPTX files for a persona.
`doc_extract.py` extracts text safely; `injection_guard.py` screens chunks and document text for
prompt-injection patterns before they can enter a prompt.

- Chunks are stored in `KnowledgeChunk` and indexed with SQLite FTS5 (no extra service needed).
- Optional local embeddings (`AVATAR_EMBEDDING_URL` pointing at an OpenAI-compatible or Ollama
  `/embeddings` endpoint) add hybrid retrieval; `GET /api/knowledge/status` reports the mode and
  retrieval can be `hybrid`, `semantic` or `fts`.
- Retrieved excerpts carry file-name citations, are truncated and deduplicated, and never reach
  visitor embeds or public channels.

## Coach, learning and outcomes

- `services/coach.py` defines original practice scenarios (café order, directions, job interview,
  hard conversation, pitch, scam rehearsal, message verification, research interview) with role
  prompts, opening lines and rubrics. Feedback returns a scorecard with evidence quotes and is
  stored as a `CoachSession`.
- `services/learning.py` adds pronunciation comparison against an expected text, read-along
  feedback, a local mastery map with prerequisite levels, and warm-up briefs.
- `services/outcomes.py` records pre/post assessment, next-item correctness, time-to-competency,
  retention, rater reliability and unaided/aided transfer, then summarizes them.
- `POST /api/coach/visual-assist` uses the configured vision model with explicit consent, stores
  nothing, and screens the returned description as untrusted text before reuse.

## Assistant tools and approvals

Assistant mode uses `services/openjiuwen_agent.py` when the optional `agent` extra (`openjiuwen`)
is installed and the LLM is not mock. `OpenJiuwenManager` runs a `ReActAgent` on a dedicated
asyncio loop with a small safe toolset (`get_current_time`, read-only note search, and
approval-gated `save_note`, note deletion and reminder creation).

- Consequential calls interrupt with a `ConfirmInterruptRail`; the API persists an
  `ApprovalRecord` with summary, risk tier, arguments, expiry and status.
- The Studio shows an approval card. **Approve** resumes the same agent instance, optionally with
  edited note text; **Decline** drops the tool call. Voice or chat text can never approve.
- Pending approvals survive API restarts and expire after `AVATAR_APPROVAL_TTL_SECONDS`.
- Every decision records an audit event in the hash-chained log.
- The optional `swarm_bridge.py` observes a separately managed JiuwenSwarm service read-only and
  never starts, restarts or modifies it.

## Temporal facts, journal and realtime adapter

- `services/temporal_facts.py` is opt-in per instance (disabled by default). It stores cited facts
  with `valid_from`/`valid_to`, supersedes the previous active fact for the same
  persona+subject+attribute and answers "what changed / when did I say" queries, including as-of
  dates. Values are never written to audit logs.
- `services/journal.py` stores text or transcribed voice check-ins as local journal markdown notes
  and returns a daily recap.
- `services/realtime_adapter.py` exposes an in-memory realtime-shaped session store over
  `/api/realtime/sessions`: `session.update`, `conversation.item.create`, `response.create` and
  `response.cancel` produce text deltas and optional local WAV audio deltas through the same LLM
  and voice provider. It is additive; the Studio uses normal HTTP/WebSocket endpoints.

## Failure behaviour

| Situation | Result |
| --- | --- |
| No model key | Offline mock provider; Studio fully explorable. |
| Provider error | Clear API error; transcript and existing memory untouched. |
| Worker offline | Text reply still saved; voice/video endpoints return 503/hide controls. |
| Blocked claim or moderation hit | Safe refusal or spoken-output block; audit stores category and hash only. |
| Crisis cue | Support card shown, tools and memory extraction skipped for that turn. |
| Tool approval pending | Turn pauses; no assistant speech until resolved. |

## Job-aware workspaces and capabilities (December 2026)

- Personas expose `role_label`, `purpose`, `enabled_jobs` (practice, present, ask, talk, tools)
  and `tools_enabled`; when a persona has no explicit job list, defaults derive from its legacy
  `mode` (companion -> talk + practice presets, coach -> practice + talk, assistant -> ask + talk
  + tools, presenter -> present + talk).
- `POST /api/conversations/{id}/messages` accepts an optional `workspace` (`practice`, `present`,
  `ask`, `talk`, `tools`). The capability resolver maps it to the matching mode addendum, checks
  the persona has that job, and selects the openJiuwen ReActAgent path for Ask/Tools workspaces
  when the Tools capability, agent runtime and real model are ready. Requests without a workspace
  keep the legacy mode mapping.
- Coach sessions require the Practice capability (any legacy mode works once enabled); Presenter
  endpoints accept any persona with Present capability and keep the presenter prompt guidance.
- `GET /api/persona-templates` returns the curated starter catalog with role labels, purposes,
  default jobs, voices, looks, starter prompts and built-in examples.
