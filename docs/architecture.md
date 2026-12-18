# Avatar architecture

## Goals

1. One engine for four user-facing modes: **companion**, **coach**, **assistant**, **presenter**.
2. One responsive studio for desktop and mobile (PWA first, installable shells later).
3. Local-first privacy with optional GPU acceleration on the user's own server.
4. Real integration with openJiuwen agents and JiuwenSwarm, with human approval gates.
5. Public, well-tested, self-hostable Apache-2.0 codebase.

## System overview

```
┌─────────────────────────────────────────────────────────────────────┐
│  Client: React + Vite PWA (desktop browser, mobile browser)        │
│  Studio: stage, transcript, persona switcher, creator, settings     │
└───────────────┬───────────────────────────────┬─────────────────────┘
                │ HTTPS + JSON / WebSocket      │ WebRTC (M1)
                ▼                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│  API: FastAPI (avatar.app:create_app)                               │
│  - /api/health, /api/meta, /api/personas, /api/conversations ...    │
│  - optional static hosting of web/dist                              │
│  - local auth / reverse-proxy auth for public deployments           │
└───────┬───────────────────┬─────────────────────┬───────────────────┘
        │                   │                     │
        ▼                   ▼                     ▼
┌──────────────┐   ┌──────────────────┐   ┌──────────────────────────┐
│ SQLite +     │   │ Agent core       │   │ GPU worker (separate     │
│ media files  │   │ - modes/templates│   │ service, optional)       │
│ ~/.avatar    │   │ - memory notes   │   │ - STT: faster-whisper    │
│              │   │ - context builder│   │ - TTS/voice: Qwen3-TTS   │
│              │   │ - LLM providers  │   │   presets + voice clone  │
│              │   │ - openJiuwen     │   │ - lip-sync: MuseTalk     │
│              │   │   ReActAgent     │   │   (persistent server)    │
└──────────────┘   └──────────────────┘   └──────────────────────────┘
```

The GPU worker is deliberately a separate process/service: the API can run anywhere (including a
laptop without a GPU), while heavy rendering runs on a machine with an NVIDIA GPU (our H100 NVL
server in development). When no worker is configured, Avatar falls back to text chat and still
images; features degrade honestly instead of pretending.

## Backend modules

| Module | Responsibility |
|---|---|
| `avatar.config` | `Settings` via `AVATAR_*` env vars; home directory, provider config, limits |
| `avatar.db` | SQLite engine, WAL, foreign keys; session factory |
| `avatar.models` | Persona, Memory, Conversation, Message |
| `avatar.schemas` | Pydantic request/response contracts |
| `avatar.modes` | Mode definitions and system-prompt addenda |
| `avatar.services.llm` | `LLMProvider` protocol; `MockLLM`, `OpenAICompatibleLLM` |
| `avatar.services.chat` | Context builder (persona + memories + recent turns), send-message flow |
| `avatar.services.media` | Safe persona photo + consented voice sample storage and validation |
| `avatar.services.voice` | Proxies `/api/voice/status`, `/api/voices`, `/api/tts`, `/api/stt`, `/api/personas/{id}/video` to the worker |
| `avatar.services.openjiuwen_agent` | Optional real openJiuwen ReActAgent manager, tools, interrupts/approvals on a dedicated loop |
| `avatar.services.memory` | Background auto-extraction of durable companion/coach facts from exchanges |
| `avatar.api` | HTTP endpoints (personas, photos, voices, memories, chat, approvals, notes, video, presenter) |
| `avatar.app` | App factory, CORS, startup seeding, optional SPA static hosting |
| `avatar.cli` | `avatar serve`, `avatar version` |

### Data model

- **Persona** — id, name, tagline, mode, language, system prompt, voice id, optional photo path.
- **Memory** — explicit facts associated with a persona, injected into future context.
- **Conversation** — belongs to a persona; title, mode, timestamps.
- **Message** — role (`user`/`assistant`/`system`), content, timestamps, future media paths.

### Context building

For each user message Avatar composes:

1. Persona system prompt.
2. Mode addendum (e.g. coach feedback style, presenter concision).
3. Language instruction (`auto` mirrors the user's language; otherwise the persona language).
4. Persona memories as a short bulleted context block.
5. Last 20 messages of the conversation.

The provider receives this list and returns a single assistant reply. For companion/coach modes
with a real provider, a background task asks the provider for up to two durable facts and stores
new, deduplicated memories; mock providers and assistant/presenter modes skip extraction.

Assistant-mode personas with the optional openJiuwen extra and a real provider bypass the plain
provider path and run a real `ReActAgent` with tools and approvals (see below).

## Voice & face pipeline (implemented)

1. Client records a browser audio clip (MediaRecorder) and uploads it to `/api/stt`; the worker
   decodes WebM/Opus via PyAV and transcribes with faster-whisper `large-v3` on GPU.
2. Browser speech replies are split into short chunks (sentence/clause-aware) and prefetched;
   TTS uses Qwen3-TTS CustomVoice on the GPU worker (`/v1/tts`), with 10 languages and 9 preset
   voices, or Qwen3-TTS Base voice clone when the persona has a consented sample (`reference_audio`
   + `reference_text`).
3. Lip-synced video replies call the persistent MuseTalk 1.5 server (`deploy/musetalk_server.py`),
   which loads models once, caches prepared faces by content hash and returns MP4 bytes; the API
   returns `/api/personas/{id}/video`. Presenter studio and per-message video replies share it.
4. The worker keeps the subprocess MuseTalk path as a fallback when no server URL is configured.

All GPU components sit behind interfaces so they can be swapped or run remotely without changing
the product API. Real-time WebRTC streaming with barge-in is the next voice/face slice.

## openJiuwen integration (implemented assistant mode; JiuwenSwarm bridge planned)

- **Agent backend**: `avatar.services.openjiuwen_agent.OpenJiuwenManager` uses
  `openjiuwen.core.single_agent.ReActAgent` with `ConfirmInterruptRail` for `save_note`; safe
  `get_current_time` runs directly. A dedicated asyncio loop lets interrupt/resume reuse the same
  agent instance. Pending approval state is returned to the UI and resumed via
  `POST /api/conversations/{id}/approvals`; Avatar never auto-approves.
- **Notes**: approved `save_note` runs write markdown files under `~/.avatar/notes`, listed and
  deletable through `/api/notes`.
- **JiuwenSwarm**: a read-only session bridge (history.jsonl observation) is planned; write/action
  integration will require explicit approvals and a stable gateway contract.
- Contract tests in `backend/tests/test_openjiuwen_agent.py` run the real runtime with a scripted
  model in the `openjiuwen-contract` CI job; live DeepSeek verification is recorded in the roadmap.

## Deployment modes

1. **Solo local** — API + web on `127.0.0.1`, SQLite in `~/.avatar`; optional local Ollama.
2. **GPU server** — API and web behind HTTPS/auth; GPU worker on the same host or a private worker
   on our H100 NVL machine; media never sent to third parties.
3. **Public demo** — reverse proxy with HTTPS and access control, rate limits, upload limits,
   no secrets in repo, explicit AI-generated labeling.

## Design system

The studio uses a dark "night studio" palette (graphite, ivory, rose accent, mint secondary)
chosen to be distinct from earlier projects and from generic AI-purple gradients. All UI fonts are
system fonts; no external assets are loaded, which keeps CSP strict and the app fully offline-capable.
