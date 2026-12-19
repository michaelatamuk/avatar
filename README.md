<p align="center">
  <img src="docs/assets/banner-hero-v3.jpg" alt="Avatar - a presence that stays yours. A face. A voice. A memory. Yours — on your machine." width="100%" />
</p>

<h1 align="center">Avatar</h1>

<p align="center"><b>A private, self-hosted embodied AI studio — with a face, a voice and a memory that stay yours.</b></p>

<p align="center">
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-ff5d8f?labelColor=1b1825"></a>
  <img alt="Python 3.11 | 3.12 | 3.13" src="https://img.shields.io/badge/python-3.11%20%7C%203.12%20%7C%203.13-3776AB?labelColor=1b1825">
  <img alt="Self-hosted" src="https://img.shields.io/badge/self--hosted-your%20machine-1f8a70?labelColor=1b1825">
  <img alt="Local-first, no telemetry" src="https://img.shields.io/badge/local--first-no%20telemetry-0f766e?labelColor=1b1825">
  <a href="ARCHITECTURE.md"><img alt="Architecture docs" src="https://img.shields.io/badge/docs-architecture-b72c62?labelColor=1b1825"></a>
</p>

Avatar gives a conversation a presence. Pick a persona, give it a photo and a voice, and it answers
by text or speech, shows up as a lip-synced talking head, remembers what you choose to share, and
can use tools — pausing for your on-screen approval before it changes anything.

It starts as a text studio on a laptop with no GPU and no API key (a built-in offline mock model
lets you explore everything). Add a real model, an optional GPU worker for speech and lip-sync, or
the openJiuwen agent runtime when you want more. Everything durable lives in `~/.avatar` on your
machine: no telemetry, no hidden cloud, and honest fallbacks when a component is absent.

## Demo

![Avatar studio showing the host persona, a spoken reply in progress, voice picker, Presenter studio, Notes and the self-hosted demo badge](docs/assets/studio-demo.jpg)

*The night studio: choose a persona, talk by text or microphone, hear chunked spoken replies, open
Presenter studio, review memory notes and keep the host on your own machine.*

<p align="center">
  <img src="docs/assets/video-reply-demo.gif" alt="A short lip-synced video reply: the host speaks with synchronized lips and facial motion" width="68%" />
</p>

*A **Video reply** rendered from the persona's photo and a synthesized voice — the same renderer
powers Presenter studio. [Download the MP4](docs/assets/video-reply-demo.mp4).*

## Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture/architecture-overview-dark.svg">
    <img alt="Avatar architecture: endpoints and shells talk to a FastAPI control plane and service layer; data stays in ~/.avatar and only opt-in egress leaves the machine" src="docs/assets/architecture/architecture-overview.svg" width="100%">
  </picture>
</p>

- **Endpoints and shells.** One responsive React PWA serves desktop and mobile, plus small public
  pages (`/share`, `/embed`, `/verify`, `/kiosk`, `/overlay`, `/puppet`, `/traces`,
  `/accessibility`). Tauri 2 and Capacitor scaffolds reuse the same PWA when you want installable
  shells.
- **FastAPI control plane.** One loopback-bound API owns auth modes, personas, conversations,
  knowledge, presenter jobs, trust rules and integrations, serving the built studio when present.
- **Service layer.** Conversation and context assembly, memory and knowledge retrieval, coach and
  learning, media and voice proxies, Presenter rendering, provenance, audit, backup and vertical
  packs each live in a focused service module with typed schemas.
- **Optional GPU worker.** Speech recognition (faster-whisper), speech synthesis (Qwen3-TTS
  presets and consented cloning) and lip-sync (MuseTalk, persistent or subprocess) run in a
  separate token-protected process. Without it, text chat still works.
- **Local data plane and opt-in egress.** SQLite, media, notes, renders, audit and feature stores
  live under `~/.avatar`. Only services you explicitly configure — model provider, vision, webhooks,
  MCP tools, relays — receive a request; an egress allowlist and optional cloud redaction apply.

[ARCHITECTURE.md](ARCHITECTURE.md) maps every part to code and follows one message through the
system. Deep dives with diagrams are in [docs/subsystems](docs/subsystems/README.md).

## Quick start

### 1. Run the studio on your laptop

Text chat works with **Python 3.11+** and **Node.js 20+**, no GPU and no API key. Commands below
use PowerShell on Windows; on macOS/Linux use `python -m venv .venv`, `source .venv/bin/activate`
and `pip install`.

```powershell
git clone https://github.com/michaelatamuk/avatar.git
cd avatar

# Terminal 1 — backend (from the repo root)
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\avatar.exe serve          # http://127.0.0.1:8787  (API docs at /docs)

# Terminal 2 — web studio (from the repo root)
cd web
npm install
npm run dev                               # http://127.0.0.1:5173
```

Open **http://127.0.0.1:5173**, pick Nova and say hello. Out of the box a deterministic offline
mock model answers, so you can explore without a key or a network connection.

Prefer one URL? Build the studio once with `npm run build` in `web/`, then start the backend with
`avatar.exe serve --web-dist ..\web\dist` and open http://127.0.0.1:8787.

### 2. Connect a real model

Copy [`.env.example`](.env.example) to `backend/.env` (or set environment variables) and restart
the backend after changes. Any OpenAI-compatible endpoint or local Ollama model works:

```powershell
# OpenAI, DeepSeek, Qwen, OpenRouter, vLLM, or any OpenAI-compatible endpoint
$env:AVATAR_LLM_PROVIDER = "openai"
$env:AVATAR_LLM_BASE_URL = "https://api.openai.com/v1"
$env:AVATAR_LLM_API_KEY  = "..."          # never commit this
$env:AVATAR_LLM_MODEL    = "gpt-4o-mini"

# ...or a local Ollama model
$env:AVATAR_LLM_PROVIDER = "ollama"
$env:AVATAR_LLM_BASE_URL = "http://127.0.0.1:11434/v1"
$env:AVATAR_LLM_MODEL    = "qwen2.5:7b"
```

### 3. Add voice (optional GPU worker)

Speech recognition and synthesis run in a separate worker on a machine with an NVIDIA GPU. On that
machine, from `worker/`:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[all]"
$env:AVATAR_WORKER_TOKEN = "choose-a-long-random-token"
.\.venv\Scripts\avatar-worker.exe serve --device cuda
# health check: http://127.0.0.1:8793/health (token protected)
```

Point the backend at it with the same token, then restart the backend:

```powershell
$env:AVATAR_WORKER_URL   = "http://127.0.0.1:8793"
$env:AVATAR_WORKER_TOKEN = "same-token"
```

The first request downloads the speech models; set `AVATAR_WORKER_PRELOAD=1` in `worker/.env` to
load them at startup. Every worker option is in [`worker/.env.example`](worker/.env.example).

### 4. Add lip-synced video and Presenter studio (optional)

Lip-synced video uses MuseTalk in its own Python 3.10 environment, separate from the worker. On the
GPU machine, from the repo root:

```bash
bash deploy/setup-musetalk.sh             # installs MuseTalk and weights (~5.5 GB, not in repo)
bash deploy/avatar-musetalk-start.sh      # persistent renderer on 127.0.0.1:8794
```

Add `AVATAR_WORKER_MUSETALK_SERVER_URL=http://127.0.0.1:8794` (and optionally
`AVATAR_WORKER_MUSETALK_DIR`) to `worker/.env` and restart the worker. The persistent renderer
loads the model once, cutting a short video reply from roughly 24 seconds to about 13.

`deploy/avatar-worker-start.sh` and `deploy/avatar-api-start.sh` wrap the worker and backend for
Linux hosts, including serving the built studio from the backend.

### 5. Turn on assistant tools (optional)

Tools in "Get a task done" mode need the optional openJiuwen runtime and a real model (not mock):

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -e ".[agent]"
```

Configure the model as in step 2, restart, and open Atlas. Ask for the current time, or say "Save a
note: buy milk and call mom" — Avatar pauses at an approval card until you choose **Approve** or
**Decline**.

### 6. Docker Compose (alternative)

```bash
cp .env.example .env        # fill in LLM and worker settings first
docker compose up -d --build            # text studio on 127.0.0.1:8787
docker compose --profile gpu up -d --build   # also start the optional GPU worker
```

The API and studio bind to `127.0.0.1:8787`; put a TLS reverse proxy in front for hosted use.

### Check your setup

```powershell
.\backend\.venv\Scripts\avatar.exe doctor          # human-readable checks
.\backend\.venv\Scripts\avatar.exe doctor --json   # machine-readable report
.\backend\.venv\Scripts\avatar.exe doctor --no-probe
```

It checks writable storage, disk space, SQLite, model configuration, egress allowlist, hosted auth
and rate-limit settings, worker health and model readiness, optional JiuwenSwarm reachability and
GPU/VRAM readiness. The same report is at `GET /api/system/doctor`.

## What you can do with it

Four built-in personas cover four plain-language modes — or create your own with a name, type,
prompt, photo and optional consented voice sample.

| Mode | Built in | What it is for | Working today |
| --- | --- | --- | --- |
| **Just talk** | Nova | Everyday conversation, thinking out loud, remembering what matters. | Text chat, memory notes and proposals, spoken replies, microphone input, live calls, lip-synced video replies. |
| **Practice & feedback** | Vera | Rehearse a language, interview or hard conversation and get specific, kind feedback. | Coach scenarios, rubric scorecards, pronunciation and read-along feedback, mastery map, warm-up briefs, outcome metrics. |
| **Get a task done** | Atlas | Plan, explain or draft — and, with tools, act safely. | openJiuwen ReActAgent tools: time, notes, reminders; every write/delete waits for on-screen approval. |
| **Speak or present** | Lyra | Turn an idea into a spoken script, a talking-head video or a presentation clip. | Presenter studio drafting, proofreading, preview, render queue, subtitles, brand kit, exports, verified provenance. |

**Highlights by area:**

- **Voice and face.** Ten languages, nine preset voices, consented zero-shot voice cloning,
  chunked browser playback with prefetch, **Play reply** on every message, optional NDJSON
  streaming TTS, live WebSocket PCM calls with barge-in, and an optional persistent MuseTalk
  renderer with face caching. See [voice-and-media](docs/subsystems/voice-and-media.md).
- **Presenter and verified media.** AI script drafting, styles, segment editing/translation,
  3-second previews and full segments, 16:9 / 9:16 framing, burned captions, brand kit, render
  queue and retry, thumbnails, SRT/VTT, ZIP export packs. Every output carries a visible AI label,
  audio watermark, signed provenance manifest and GB 45438-2025 Annex E AIGC metadata; `/verify`
  checks MP4, PNG and WAV files. See [presenter-and-provenance](docs/subsystems/presenter-and-provenance.md).
- **Memory, knowledge and learning.** Explicit memory notes, proposed memories with Accept / Edit
  / Forget, conversation summaries, local knowledge documents with FTS5 and optional hybrid
  embeddings, citations and injection screening, coach scorecards, daily journal check-ins and
  opt-in temporal facts with supersession. See [conversation-engine](docs/subsystems/conversation-engine.md).
- **Tools with a human brake.** openJiuwen assistant tools, MCP connectors with allowlists and
  approval cards, tasks and reminders, a sandbox policy for untrusted MCP/code tools, and a
  browser-automation policy with isolated profiles and on-screen commitment approvals.
- **Trust, consent and privacy.** Explicit voice consent, minor mode and child-safety rules, a
  wellness claim policy, crisis support cards, forget-by-scope with receipts, encrypted-friendly
  local data archive, checksummed backup/restore, hash-chained audit log and egress controls. See
  [trust-and-safety](docs/subsystems/trust-and-safety.md) and [docs/security.md](docs/security.md).
- **Share, embed and integrate.** Read-only conversation/clip shares with password, expiry and
  limits; visitor channels and `<avatar-stage>` widget with origin/CIDR/rate controls; signed
  webhooks; AG-UI SSE bridge; MCP; device bridge for plush toys/robots/ESP32; kiosk and QR/NFC
  entry; OBS overlay/WebSocket/WHIP and read-only WHEP lanes; realtime-shaped adapter.
- **Vertical packs.** Memoir Studio, parent-voice storybook, reminiscence companion, multi-persona
  role-play, tabletop GM/NPC, short-form drama, curator docent, China vertical packs, human-puppet
  VTuber page and outcome metrics. Each is documented in [docs/guides](docs/guides/).
- **Made for phones and installable shells.** Installable PWA with offline app shell, responsive
  mobile composer with icon tools and a safe-area layout, reduced-motion and Calm mode support,
  plus Tauri 2 and Capacitor scaffolds that reuse the PWA.

## Privacy & consent

Avatar works with faces and voices, so privacy and consent are product features, not buried
settings.

- **Your data stays home.** Personas, conversations, memories, photos, voice samples, renders and
  feature stores live in `~/.avatar` (`AVATAR_HOME`). No telemetry, no analytics and no hidden
  outbound requests; only services you configure receive data.
- **Consent before cloning.** A voice sample is accepted only with explicit bilingual consent; the
  consent record and sample can be replaced, revoked or deleted at any time. Child face/voice
  cloning is prohibited; under-14 use requires stored guardian consent.
- **You approve actions.** Tools, MCP calls, browser commitments and device actions never run
  silently or inherit approval from voice. Approvals expire and are audited.
- **Be straight about AI.** Generated clips, shared pages, kiosks, overlays and embeds carry visible
  AI labels; a China profile adds a spoken notice and opening banner. Hosted deployments should sit
  behind HTTPS and access control.
- **Wellbeing by design.** Real talk switch, break reminders, quiet hours, daily limits, clear
  speech mode, crisis support cards with local resources, and a wellness claim policy that blocks
  diagnosis, dosage, cure and OTP requests.
- **Forget with a receipt.** Forget each data scope separately with two-step confirmation and a
  downloadable receipt; archive everything locally excluding keys/tokens; restore backups safely.
- **"Look" never keeps images.** One-shot images require consent, are sent once to the configured
  vision model, never written to disk or database, and are injection-screened before reuse.

More in [docs/security.md](docs/security.md), [docs/subsystems/trust-and-safety.md](docs/subsystems/trust-and-safety.md)
and [SECURITY.md](SECURITY.md).

## Status and roadmap

Avatar **v0.1.0** is the first complete release: M0 Foundation, M1 Voice & Face, M2 Creator &
Modes, M3 openJiuwen agent mode and M4 Public Release are done. The research-backed backlog in
[docs/plan.md](docs/plan.md) has **141 checked items and 0 open**; history and slice notes are in
[CHANGELOG.md](CHANGELOG.md) and [docs/roadmap.md](docs/roadmap.md).

Some backlog items land as tested service/API contracts with explicit operator steps (for example
WebRTC media engine binary, TURN relay, WHEP relay, OBS, WeChat bridge, Playwright runtime,
Tauri/Capacitor builds). Those caveats are recorded in the relevant guides and in
[CHANGELOG.md](CHANGELOG.md); the default local studio never depends on them.

## Docs

- [Architecture map](ARCHITECTURE.md) · [Subsystem guides](docs/subsystems/README.md) · [Reference](docs/reference.md) · [Verification](docs/verification/README.md)
- [Plan](docs/plan.md) · [Roadmap](docs/roadmap.md) · [Changelog](CHANGELOG.md) · [v0.1.0 release notes](docs/release-notes-v0.1.0.md)
- [Security, privacy & safety](docs/security.md) · [Security review & threat model](docs/security-review.md) · [Accessibility statement](docs/accessibility.md) · [Security policy](SECURITY.md)
- [Benchmarks](docs/benchmarks.md) · [Latest benchmark](docs/benchmarks-latest.md) · [Positioning & originality](docs/positioning.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Clean-room & licensing decision](docs/decisions/0002-clean-room-and-licensing.md)
- **Feature guides:** [Turn-taking](docs/guides/turn-taking.md) · [WebRTC gateway](docs/guides/webrtc-gateway.md) · [Streaming lip-sync](docs/guides/streaming-lipsync.md) · [TURN & preflight](docs/guides/webrtc-turn.md) · [Realtime adapter](docs/guides/realtime-adapter.md) · [WHEP lanes](docs/guides/whep-lane.md) · [OBS & WHIP](docs/guides/obs-websocket-whip.md) · [OBS virtual camera](docs/guides/obs-virtual-camera.md) · [Meeting presence](docs/guides/meeting-presence.md) · [Avatar engines](docs/guides/avatar-engines.md) · [Media engine](docs/guides/media-engine.md) · [Device bridge](docs/guides/device-bridge.md) · [Docent pack](docs/guides/docent-pack.md) · [Kiosk & WeChat](docs/guides/kiosk-and-wechat.md) · [Browser automation](docs/guides/browser-automation.md) · [MCP sandbox](docs/guides/mcp-sandbox.md) · [Human puppet](docs/guides/human-puppet.md) · [Wellness policy](docs/guides/wellness-policy.md) · [Outcome metrics](docs/guides/outcomes.md) · [Estate controls](docs/guides/estate.md) · [Child safety](docs/guides/child-safety.md) · [Desktop & mobile shells](docs/guides/desktop-mobile-shells.md)
- **Integrations:** [Visitor channels & `<avatar-stage>`](docs/integrations/embed.md) · [Signed webhooks](docs/integrations/webhooks.md) · [openJiuwen & JiuwenSwarm](docs/integrations/openjiuwen.md) · [Persona cards](docs/integrations/persona-cards.md)
- **Config & packaging:** [Configuration template](.env.example) · [Worker configuration](worker/.env.example) · [Dockerfile](Dockerfile) · [docker-compose.yml](docker-compose.yml) · [Windows installer](install.ps1) · [Benchmark script](scripts/benchmark.py) · [SBOM generator](scripts/generate_sbom.py) · [Originality guard](scripts/check_originality.py)
- **Deploy scripts:** [MuseTalk setup](deploy/setup-musetalk.sh) · [Persistent renderer](deploy/avatar-musetalk-start.sh) · [Worker start](deploy/avatar-worker-start.sh) · [API start](deploy/avatar-api-start.sh)
- **Contributing:** [Contributing guide](CONTRIBUTING.md) · [Foundation decisions](docs/decisions/0001-foundation.md) · [Companion face decision](docs/decisions/0003-companion-face.md)

## Development and tests

```bash
# Backend (from backend/)
pytest -q
ruff check .
mypy src

# Worker (from worker/)
pytest -q
ruff check .
mypy src

# Web (from web/)
npm test
npm run build                 # tsc --noEmit && vite build

# Originality guard (from repo root)
python scripts/check_originality.py
```

The backend test suite includes API, safety, storage, media contracts, plan-progress guard and
slice regression tests. See [docs/verification/README.md](docs/verification/README.md) for the live
verification checklist and contract test details.

## Contributing

Avatar is open source and contributions are welcome — bug reports, docs, persona presets, voice and
video polish, or a new tool with a safe approval flow. Read [CONTRIBUTING.md](CONTRIBUTING.md)
first, and never commit secrets, `.env` files, personal photos, voice samples or generated media.
All contributions follow the clean-room policy in
[docs/decisions/0002-clean-room-and-licensing.md](docs/decisions/0002-clean-room-and-licensing.md):
original code, assets and copy only, with third-party dependencies declared in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

Apache-2.0. See [LICENSE](LICENSE). Third-party models and components Avatar can run — such as
Qwen3-TTS, faster-whisper, MuseTalk and openJiuwen — keep their own licenses and are inventoried in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
