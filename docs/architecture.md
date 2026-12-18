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
│              │   │ - context builder│   │ - TTS/voice: Chatterbox  │
│              │   │ - LLM providers  │   │   (multilingual)         │
│              │   │ - openJiuwen     │   │ - lip-sync: MuseTalk     │
│              │   │   agent adapter  │   │ - WebRTC media worker    │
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
| `avatar.services.media` | Safe persona photo storage and validation |
| `avatar.api` | HTTP endpoints |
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

The provider receives this list and returns a single assistant reply. Tool calling and approvals are
added in M3 through the openJiuwen adapter; the provider protocol stays the same.

## Planned voice & face pipeline (M1)

1. Client captures microphone audio; sends via WebSocket/WebRTC.
2. STT (faster-whisper; optional FunASR for Chinese) produces text.
3. Agent core generates a reply, streamed by sentence.
4. TTS (Chatterbox Multilingual for en/ru/zh and more; optional CosyVoice for Chinese) synthesizes
   audio with a preset or consented cloned voice.
5. GPU worker animates the persona photo with MuseTalk (real-time) and streams audio+video over
   WebRTC; barge-in cancels the current turn.
6. Optional async presenter mode renders MP4 files instead of streaming.

All GPU components sit behind interfaces so they can be swapped or run remotely without changing
the product API.

## openJiuwen integration (M3)

- **Agent backend**: optional `OpenJiuwenAgentProvider` using `openjiuwen.core.single_agent.ReActAgent`
  with rails for tool calls and interrupts (`ConfirmInterruptRail`, `AskUserRail`). Interrupts map
  to Avatar approval cards; decisions stay with the user.
- **JiuwenSwarm**: bridge to observe or participate in JiuwenSwarm sessions. The first version is a
  read-only session bridge; write/action integration requires explicit approvals and a stable
  gateway contract.
- Verified runtime facts from the earlier spike live in the archived project; the new adapter will
  be re-tested against the installed openJiuwen version in CI with a contract test.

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
