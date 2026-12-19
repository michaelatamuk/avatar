# Architecture

> **Presentation walkthrough:** for the full architecture story — an 11-slide visual deck (two
> user-facing slides first, then nine technical steps), Mermaid diagrams, deployment ports and a
> verified inventory of every non-Avatar component and model (local and external) — read
> **[docs/architecture.md](docs/architecture.md)**. This page is the short map with subsystem links.

Avatar is a **living studio for one persona with a face, a voice, a memory and four jobs**:
Practice, Present, Ask and Talk. A browser studio and a small set of public pages talk to one
FastAPI control plane; the control plane owns personas, conversations, memory, knowledge, trust
rules and presenter workflows, while optional GPU processes handle speech synthesis, speech
recognition and lip-sync. Everything durable lives in one directory, `~/.avatar`, and optional
model endpoints, connectors and helpers activate only when you configure them.

Each part has a short guide with code links, flow diagrams and failure modes in
[docs/subsystems](docs/subsystems/README.md). Configuration and CLI commands are in
[docs/reference.md](docs/reference.md).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture/00-what-avatar-does-dark.svg">
    <img alt="Step 1 — Avatar at a glance: you choose or create an AI character with a face, a voice, a memory and rules you set, then use it for Practice, Present, Ask and Talk; your Library keeps clips, chats, answers, notes and reminders; everything you make is saved in your studio" src="docs/assets/architecture/00-what-avatar-does.svg" width="100%">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture/02-system-overview-dark.svg">
    <img alt="Step 3 — System overview: the React studio and public pages call the FastAPI control plane on 127.0.0.1:8787; SQLite, media and the audit log live under ~/.avatar; the optional GPU worker, MuseTalk renderer and model endpoints sit on the edge" src="docs/assets/architecture/02-system-overview.svg" width="100%">
  </picture>
</p>

## The parts

| Part | Where | What it does |
| --- | --- | --- |
| **Web Studio** | `web/` (React 18 + Vite + TypeScript) | The PWA used on desktop and mobile: Living Stage Home, Persona atelier, Practice, Present, Ask, Talk & Play, Library, Settings sections, Labs & API and sharing surfaces. Small public surfaces live beside it: `/share`, `/embed`, `/verify`, `/kiosk`, `/overlay`, `/puppet`, `/traces`, `/accessibility`. |
| **FastAPI control plane** | `backend/src/avatar/` (Python 3.11+) | App factory, middleware, Pydantic schemas, SQLite models and 337 API operations grouped by domain. It serves `web/dist` when built, exposes SSE and WebSocket endpoints and keeps all state in memory or on disk under `AVATAR_HOME`. |
| **Conversation engine** | `backend/src/avatar/services/chat.py`, `llm.py`, `memory.py`, `knowledge.py`, `coach.py`, `openjiuwen_agent.py`, `temporal_facts.py` | Assembles prompts from persona, mode, language, memories, summaries, knowledge excerpts and wellbeing addenda; calls the configured provider; extracts candidate memories; runs the optional openJiuwen ReActAgent with approval interrupts. |
| **Media and presenter services** | `services/voice.py`, `presenter.py`, `presenter_export.py`, `streaming_tts.py`, `streaming_lipsync.py`, `media_gateway.py`, `avatar_engines.py`, `whep_lane.py`, `obs_control.py` | Proxies speech to the optional worker, runs the live-call session loop, queues Presenter renders, embeds labels/watermarks/metadata and owns the additive WebRTC, realtime, WHEP and OBS contracts. |
| **Trust and safety services** | `services/moderation.py`, `wellness_policy.py`, `guardrails.py`, `injection_guard.py`, `policy.py`, `audit.py`, `provenance.py`, `aigc.py`, `compliance.py`, `wellbeing.py`, `child_safety.py`, `estate.py` | Screens input and spoken output, enforces approval-gated actions, records consent, produces AI labels and verifiable provenance, and keeps a hash-chained audit log. |
| **Local data plane** | `~/.avatar` (`AVATAR_HOME`) | SQLite database (`avatar.db`, 27 tables, WAL mode), media, notes, renders, backups, the audit log and signing key, plus small JSON roots owned by individual features. Backup and restore snapshot it as one checksummed ZIP. |
| **Optional GPU worker** | `worker/` (Python 3.11+) | Separate token-protected process on `127.0.0.1:8793` exposing `/health`, `/v1/voices`, `/v1/tts`, `/v1/stt` and `/v1/lipsync`. It wraps faster-whisper for STT and Qwen3-TTS for presets and consented cloning. |
| **Optional persistent lip-sync** | `deploy/musetalk_server.py` on `127.0.0.1:8794` | Loads MuseTalk once, caches prepared faces by content hash and renders talking-head MP4 bytes; the worker uses it when `AVATAR_WORKER_MUSETALK_SERVER_URL` is set and falls back to a subprocess otherwise. |
| **Installable shells and clients** | `shells/tauri`, `shells/capacitor`, webhooks, MCP, AG-UI, device bridge | Tauri 2 and Capacitor scaffolds reuse the PWA; webhooks, MCP connectors, AG-UI SSE, LAN device pairing and the realtime-shaped adapter connect external tools and hardware. |

## How a text turn flows

1. **Compose and send.** The Studio sends a validated message to `POST /api/conversations/{id}/messages`.
   Middleware applies the configured auth mode (local account-free by default, optional accounts or
   a reverse-proxy login), rate limits and CORS/origin rules.
2. **Assemble context.** `services/chat.py` builds the provider request from the persona prompt,
   the mode addendum (companion, coach, assistant or presenter), language rule, pinned memories,
   conversation summary, recent turns, knowledge excerpts with citations, and any crisis,
   wellbeing or real-talk addenda. Assistant personas can instead run the openJiuwen ReActAgent.
3. **Call the model.** `LLMProvider` routes to deterministic offline `mock`, an OpenAI-compatible
   HTTP endpoint or Ollama. Egress allowlist and optional cloud redaction apply before anything
   leaves the process.
4. **Check the output.** Moderation and the health/wellness claim policy run before speech or
   video synthesis; blocked claims are replaced with a safe refusal and audited by category and
   hash, never with the original text.
5. **Persist and present.** User and assistant messages are stored in SQLite; optional memory
   extraction proposes candidates for Accept / Edit / Forget; replies return with emotion and
   gesture metadata and may be spoken in chunks, rendered as a lip-synced video or drafted into
   Presenter studio.
6. **Approve consequential actions.** When an assistant tool wants to write, delete or schedule
   something, the turn pauses with an on-screen approval card. Approve or Decline is required;
   the approval expires, survives restarts and is recorded in the audit log.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture/03-local-turn-dark.svg">
    <img alt="Step 4 — Local-only request path: edge guards, context build, offline demo provider, output safety, storage in SQLite and the response back to the browser" src="docs/assets/architecture/03-local-turn.svg" width="100%">
  </picture>
</p>

## How voice, video and live calls flow

Text chat is always available on a laptop with no GPU. Voice and face add optional processes:

- **Speech in.** The browser records audio and sends it to `POST /api/stt`; the worker decodes it
  and transcribes with faster-whisper. Voice replies are synthesized by Qwen3-TTS with nine presets
  across ten languages, or zero-shot cloned from a consented sample.
- **Speech out.** Replies are split into short chunks and played as soon as the first chunk is
  ready. `POST /api/tts/stream` exposes the same idea as an NDJSON stream of WAV chunks. Browser
  audio is unlocked inside the tap gesture so mobile browsers allow delayed playback.
- **Video replies and Presenter.** `POST /api/personas/{id}/video` and Presenter jobs render a
  photo plus speech through MuseTalk into an MP4. Both share the persistent renderer, face cache,
  burned AI label, audio watermark, AIGC metadata and provenance manifest.
- **Live calls.** `WS /api/conversations/{id}/live` streams PCM16 16 kHz frames from the browser,
  runs energy-based endpointing and barge-in in the API, calls STT → model → safety → TTS and
  streams reply events back. Barge-in cancels the current turn, advances the turn epoch and keeps
  the heard prefix with `[Interrupted by user]`.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture/06-voice-live-dark.svg">
    <img alt="Step 7 — Voice, speech, video replies and live calls: Studio and API call the optional GPU worker for STT and TTS and MuseTalk for lip-sync; outputs carry AI labels and provenance; live calls use WebSocket PCM with barge-in" src="docs/assets/architecture/06-voice-live.svg" width="100%">
  </picture>
</p>

The WebRTC media gateway, realtime-shaped adapter, WHEP playback lanes and OBS WebSocket/WHIP
controls are additive contracts alongside the interactive WebSocket PCM lane; each reports its
status as Available, Needs helper or Contract only.

## Rules the design keeps

- **Local first, opt-in egress.** Storage defaults to `~/.avatar`. There is no telemetry. Outbound
  calls happen only to a configured provider, worker or integration; an egress allowlist can act as
  a kill switch and cloud redaction can strip keys and card numbers.
- **One home, additive storage.** Relational state lives in SQLite with WAL and additive light
  migrations; feature-owned JSON stores live in their own subdirectories. Backups snapshot both
  with checksums.
- **Human approval for consequential actions.** Tools, MCP calls, browser commitments, device
  guardrails, MCP sandbox executions and embedded channels never inherit approval from voice or
  from another turn.
- **Safety before speech and before labels.** Prompt-injection screening protects retrieved
  knowledge and vision text; moderation and the wellness claim policy run before TTS, video and
  Presenter renders; crisis cues surface support resources and never trigger tools or memory.
- **Evidence travels with outputs.** Generated media carries a visible AI label, an audio
  watermark, AIGC metadata (GB 45438-2025 Annex E), a signed provenance manifest and a public
  `/verify` checker; a China profile adds a spoken notice and opening banner.
- **Fail soft, say so.** Missing worker, model key, GPU, OBS, relay or TURN relay produces a
  clean text experience or a 503/unavailable status. Nothing silently fabricates capability.
- **Separate processes for separate resources.** The API stays light and loopback-bound; GPU work
  lives in the worker and persistent lip-sync server; the media gateway contract, shells and
  adapters are optional and injected.
- **Original and clean-room.** All code, copy and assets are original; peer names never appear on
  shipped surfaces and third-party components are attributed in `THIRD_PARTY_NOTICES.md`.

## Repository map

| Path | Contents |
| --- | --- |
| `backend/src/avatar/` | App factory (`app.py`), route table (`api.py`), settings, models, schemas, SQLite helpers and the `services/` modules. |
| `backend/tests/` | 290+ backend tests covering API contracts, safety, media, storage, plan progress and regression slices. |
| `worker/` | GPU worker app, engines (STT/TTS/lipsync), schemas and tests. |
| `web/` | React studio, modal components, CSS, PWA manifest/service worker, unit tests and `dist/` build. |
| `shells/` | Tauri 2 desktop and Capacitor mobile scaffolds that reuse the PWA. |
| `docs/` | Architecture maps, subsystem guides, integration guides, decisions, security, benchmarks, accessibility, plan and roadmap. |
| `deploy/` | Start scripts for API, worker, persistent MuseTalk renderer and setup helper. |
| `scripts/` | Benchmark, SBOM generator and originality guard. |
| `Dockerfile`, `Dockerfile.worker`, `docker-compose.yml`, `install.ps1` | Container, compose and Windows packaging helpers. |

## Subsystem guides

| Guide | What it explains |
| --- | --- |
| [Web Studio](docs/subsystems/web-studio.md) | PWA structure, screens, state flows, mobile composer, accessibility, build and tests. |
| [API server](docs/subsystems/api-server.md) | App factory, middleware, route domains, schemas, SPA hosting and operational endpoints. |
| [Conversation engine](docs/subsystems/conversation-engine.md) | Modes, context assembly, providers, memory, knowledge, coach, approvals and temporal facts. |
| [Voice and media](docs/subsystems/voice-and-media.md) | Worker boundaries, STT/TTS/lipsync, streaming TTS, live calls, barge-in, WebRTC/realtime/WHEP/OBS contracts. |
| [Presenter and provenance](docs/subsystems/presenter-and-provenance.md) | Presenter queue, scripts, exports, labels, watermarks, AIGC metadata, manifests and verification. |
| [Trust and safety](docs/subsystems/trust-and-safety.md) | Guardrails, approvals, consent, wellbeing, child safety, estate rules, privacy, audit and egress. |
| [Data and storage](docs/subsystems/data-and-storage.md) | SQLite tables, local file layout, atomic JSON stores, backup/restore and forget receipts. |
| [Integrations and packs](docs/subsystems/integrations-and-packs.md) | Channels, shares, webhooks, MCP/sandbox, AG-UI, devices, kiosk, WeChat gate, OBS/WHEP and vertical packs. |
| [Deployment and operations](docs/subsystems/deployment-and-operations.md) | Topologies, ports, environment groups, reverse proxy, shells, diagnostics and benchmarks. |

## Verification

- Backend: pytest (API, services, safety and plan guards), ruff, mypy; worker has its own tests,
  lint and typing job.
- Frontend: Vitest and `tsc --noEmit` plus Vite build.
- Originality guard: `scripts/check_originality.py` blocks peer names on shipped surfaces.
- Live verification: Playwright checks the studio, mobile composer, live call preflight and public
  pages; deployment smoke tests hit the public endpoints without leaving test data behind.
- Benchmarks and probe output live in [docs/benchmarks.md](docs/benchmarks.md),
  [docs/benchmarks-latest.md](docs/benchmarks-latest.md) and [docs/verification](docs/verification/README.md).
