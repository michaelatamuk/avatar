<p align="center">
  <img src="docs/assets/banner-hero-v4.jpg" alt="Avatar — your own AI presence on your machine. A face, a voice, a memory, consent-first voice and human-approved actions." width="100%" />
</p>

<h1 align="center">Avatar</h1>

<p align="center"><b>Your own AI presence — a face, a voice and a memory, on your machine.</b></p>

<p align="center">
  <a href="ARCHITECTURE.md">Architecture</a> ·
  <a href="docs/subsystems/README.md">Subsystem guides</a> ·
  <a href="docs/reference.md">Reference</a> ·
  <a href="docs/guides/README.md">Feature guides</a>
</p>

Avatar is a private, self-hosted **answering persona** with a face, a voice and a memory. Pick or
create a persona, give it a photo and a voice, and it replies to you — by text, in speech, as a
lip-synced talking head or as a Presenter video — while keeping what you choose to remember and
pausing for your on-screen approval before it uses tools.

Avatar is **not a dictation or speech-to-text app**: the microphone is just an optional way to ask.
The product is the reply you can hear, watch and keep — backed by local memory, your documents and
approval-gated tools.

It starts as a text studio on a laptop with no GPU and no API key, using a built-in offline mock
model. Add a real model, an optional GPU helper for spoken replies and lip-synced video, or the
openJiuwen agent runtime when you want more. Your personas, voice samples, conversations, memory,
renders and audit trail stay in `~/.avatar`; cloud models and external services are opt-in.

**Who it is for.** Avatar is for privacy-minded creators, coaches and tinkerers who want their own
AI presence on their own hardware — and are comfortable running a local app, Docker or a small GPU
worker. It is not a hosted SaaS, not a one-click consumer app, and not an enterprise call-centre
platform. Teams, venues and vertical packs build on the same self-hosted core.

## Demo

![Avatar studio showing the host persona, a spoken reply in progress, voice picker, Presenter studio, Notes and the self-hosted demo badge](docs/assets/studio-demo.jpg)

*The night studio: choose a persona, talk by text or microphone, hear chunked spoken replies, open
Presenter studio, review memory notes and keep the host on your own machine.*

<p align="center">
  <img src="docs/assets/video-reply-demo.gif" alt="A short lip-synced video reply: the host speaks with synchronized lips and facial motion" width="66%" />
</p>

*A **Video reply** rendered from the persona's photo and a synthesized voice — the same renderer
powers Presenter studio. [Download the MP4](docs/assets/video-reply-demo.mp4).*

## Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture/architecture-overview-dark.svg">
    <img alt="Avatar overview: you choose a persona and ask by text or voice; Avatar Studio on your computer answers with a face, voice, memory, practice, tasks and talking videos; replies you can hear, watch and keep; your private folder stays in ~/.avatar; a GPU helper and an online AI model are optional; consent, on-screen approval and AI labels are built in" src="docs/assets/architecture/architecture-overview.svg" width="100%">
  </picture>
</p>

- **Studio and public pages.** One responsive React PWA covers desktop and mobile, plus small public
  pages for shares, embeds, verification, kiosks, OBS overlays and the human-puppet mode. Tauri 2
  and Capacitor scaffolds reuse the same PWA when you want installable shells.
- **FastAPI control plane.** One loopback-bound API owns auth modes, personas, conversations,
  knowledge, Presenter jobs, trust rules and integrations, serving the built studio when present.
- **Service layer.** Conversation and context assembly, memory and retrieval, coaching, media and
  voice proxies, Presenter rendering, provenance, audit, backup and vertical packs each live in a
  focused service module with typed schemas.
- **Optional GPU worker.** Speech recognition (faster-whisper), speech synthesis (Qwen3-TTS presets
  and consented cloning) and lip-sync (MuseTalk, persistent or subprocess) run in a separate
  token-protected process. Without it, text chat still works.
- **Local data plane.** SQLite, media, notes, renders, audit and feature stores live under
  `~/.avatar`. Only services you configure — model provider, vision, webhooks, MCP tools, relays —
  receive a request, subject to an egress allowlist and optional cloud redaction.

[ARCHITECTURE.md](ARCHITECTURE.md) maps each part to code and follows one message through the
system. Deep dives with diagrams are in [docs/subsystems](docs/subsystems/README.md).

## Quick start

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

Open **http://127.0.0.1:5173**, pick Nova and say hello. Out of the box the built-in offline demo
model answers, so you can explore without a key or network connection; the studio labels it
clearly and explains how to connect a real model.

Prefer one URL? Build the studio once with `npm run build` in `web/`, then start the backend with
`avatar.exe serve --web-dist ..\web\dist` and open http://127.0.0.1:8787.

### Which parts do I need?

| Setup | Extra install | What you get |
| --- | --- | --- |
| **Text studio** | none (Python + Node) | Personas, chat, memory, knowledge, Presenter drafting, shares; mock or a configured model. |
| **+ Voice** | GPU worker (`worker/`, NVIDIA GPU) | Spoken replies, live voice calls, optional microphone input, nine preset voices, consented zero-shot clone. |
| **+ Video & Presenter** | MuseTalk renderer (`deploy/setup-musetalk.sh`) | Lip-synced video replies, Presenter previews, renders, subtitles, verified exports. |
| **+ Assistant tools** | `pip install -e ".[agent]"` + real model | openJiuwen ReActAgent tools with on-screen approval cards (time, notes, reminders). |
| **Everything in Docker** | Docker Compose | API + studio on `127.0.0.1:8787`; optional GPU worker profile. |

### Connect a real model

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

### Add voice (optional GPU worker)

On the GPU machine, from `worker/`:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[all]"
$env:AVATAR_WORKER_TOKEN = "choose-a-long-random-token"
.\.venv\Scripts\avatar-worker.exe serve --device cuda
# health check: http://127.0.0.1:8793/health (token protected)
```

Point the backend at it with the same token and restart the backend:

```powershell
$env:AVATAR_WORKER_URL   = "http://127.0.0.1:8793"
$env:AVATAR_WORKER_TOKEN = "same-token"
```

The first request downloads the speech models; set `AVATAR_WORKER_PRELOAD=1` in `worker/.env` to
load them at startup. Every worker option is in [`worker/.env.example`](worker/.env.example).

### Add lip-synced video and Presenter studio (optional)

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

### Turn on assistant tools (optional)

Tools in "Get a task done" mode need the optional openJiuwen runtime and a real model (not mock):

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -e ".[agent]"
```

Configure the model as above, restart, and open Atlas. Ask for the current time, or say "Save a
note: buy milk and call mom" — Avatar pauses at an approval card until you choose **Approve** or
**Decline**.

### Docker Compose

```bash
cp .env.example .env                         # fill in LLM and worker settings first
docker compose up -d --build                 # text studio on 127.0.0.1:8787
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

## What is in the box

Four built-in personas cover four plain-language modes — or create your own with a name, type,
prompt, photo and optional consented voice sample.

| Mode | Built in | What it is for | Working today |
| --- | --- | --- | --- |
| **Just talk** | Nova | Everyday conversation, thinking out loud, remembering what matters. | Text chat, memory notes and proposals, spoken replies, microphone input, live calls, lip-synced video replies. |
| **Practice & feedback** | Vera | Rehearse a language, interview or hard conversation and get specific, kind feedback. | Coach scenarios, rubric scorecards, pronunciation and read-along feedback, mastery map, warm-up briefs, outcome metrics. |
| **Get a task done** | Atlas | Plan, explain or draft — and, with tools, act safely. | openJiuwen ReActAgent tools: time, notes, reminders; every write/delete waits for on-screen approval. |
| **Speak or present** | Lyra | Turn an idea into a spoken script, a talking-head video or a presentation clip. | Presenter studio drafting, proofreading, preview, render queue, subtitles, brand kit, exports, verified provenance. |

On `main` today:

- **Voice and face** — ten languages, nine preset voices, consented zero-shot clone, chunked browser
  playback with prefetch, **Play reply** on every message, optional streaming TTS, live WebSocket
  PCM calls with barge-in, persistent MuseTalk renderer. See
  [voice-and-media](docs/subsystems/voice-and-media.md).
- **Presenter and verified media** — script drafting/styles, segment editing and translation,
  3-second previews, 16:9 / 9:16 framing, captions, brand kit, render queue, thumbnails, SRT/VTT,
  ZIP export packs, visible AI label, audio watermark, signed provenance manifest and
  GB 45438-2025 Annex E AIGC metadata; `/verify` checks MP4, PNG and WAV files. See
  [presenter-and-provenance](docs/subsystems/presenter-and-provenance.md).
- **Memory, knowledge and learning** — explicit notes, proposed memories with Accept / Edit /
  Forget, summaries, local knowledge documents with FTS5 and optional hybrid embeddings, citations
  and injection screening, coach scorecards, journal check-ins, opt-in temporal facts. See
  [conversation-engine](docs/subsystems/conversation-engine.md).
- **Tools with a human brake** — openJiuwen assistant tools, MCP connectors with allowlists and
  approval cards, tasks and reminders, sandbox policy for untrusted MCP/code tools, browser
  automation policy, device bridge guardian limits.
- **Trust and data controls** — explicit voice consent, minor mode and child-safety rules, wellness
  claim policy, crisis support cards, forget-by-scope with receipts, local data archive, checksummed
  backup/restore, hash-chained audit log and egress allowlist. See
  [trust-and-safety](docs/subsystems/trust-and-safety.md) and [docs/security.md](docs/security.md).
- **Share, embed and integrate** — read-only shares, visitor channels and `<avatar-stage>` widget,
  signed webhooks, AG-UI SSE bridge, MCP, device bridge, kiosk and QR/NFC entry, OBS
  overlay/WebSocket/WHIP, read-only WHEP lanes, realtime-shaped adapter. See
  [integrations-and-packs](docs/subsystems/integrations-and-packs.md).
- **Vertical packs** — Memoir Studio, parent-voice storybook, reminiscence companion, multi-persona
  role-play, tabletop GM/NPC, short-form drama, curator docent, China vertical packs, human-puppet
  page and outcome metrics. See [docs/guides](docs/guides/README.md).
- **Phones and installable shells** — installable PWA with offline app shell, responsive mobile
  composer, reduced-motion and Calm mode support, plus Tauri 2 and Capacitor scaffolds.

**Not bundled — operator setup required:** a native WebRTC media-engine binary, a TURN relay, a
WHEP relay, OBS itself, the WeChat OAuth callback exchange, the Playwright browser runtime, external
ONNX turn models and signed Tauri/Capacitor builds. Each works as a tested contract or scaffold
with honest unavailable states; the default local studio never depends on them. Details are in the
[CHANGELOG](CHANGELOG.md) and [docs/guides](docs/guides/README.md).

## Privacy & consent

Avatar works with faces and voices, so privacy and control are built into the product:

- **Your data lives in `~/.avatar`.** Personas, conversations, memories, photos, voice samples,
  renders and feature stores are local; the core works offline with the demo model and no account.
  Cloud models and external services receive a request only when you configure them.
- **Consent before cloning.** A voice sample requires explicit bilingual consent and can be
  replaced, revoked or deleted at any time. Child face/voice cloning is prohibited; under-14 use
  requires stored guardian consent.
- **You approve actions.** Tools, MCP calls, browser commitments and device actions never run
  silently or inherit approval from voice; approvals expire and are audited.
- **Straight about AI.** Generated clips, share pages, kiosks, overlays and embeds carry visible AI
  labels; a China profile adds a spoken notice and opening banner.
- **Wellbeing by design.** Real talk switch, break reminders, quiet hours, daily limits, clear
  speech mode, crisis support cards and a wellness claim policy that blocks diagnosis, dosage, cure
  and OTP requests.
- **Forget with a receipt.** Delete each data scope separately with confirmation and a downloadable
  receipt; archive or back up everything locally; restore backups with checksum validation.
- **"Look" never keeps images.** One-shot images require consent, are sent once to the configured
  vision model, never written to disk or database, and are screened before reuse.

More in [docs/security.md](docs/security.md), [docs/subsystems/trust-and-safety.md](docs/subsystems/trust-and-safety.md)
and [SECURITY.md](SECURITY.md).

## Docs

- [Architecture map](ARCHITECTURE.md) · [Subsystem guides](docs/subsystems/README.md) · [Reference](docs/reference.md) · [Verification](docs/verification/README.md) · [Studio redesign 2026 plan](docs/design/studio-redesign-2026.md) · [Slice checklist](docs/design/studio-redesign-2026-execution.md)
- [Feature guides](docs/guides/README.md) · [Integrations: embed & `<avatar-stage>`](docs/integrations/embed.md), [webhooks](docs/integrations/webhooks.md), [openJiuwen & JiuwenSwarm](docs/integrations/openjiuwen.md), [persona cards](docs/integrations/persona-cards.md)
- [Plan](docs/plan.md) · [Roadmap](docs/roadmap.md) · [Changelog](CHANGELOG.md) · [v0.1.0 release notes](docs/release-notes-v0.1.0.md)
- [Security, privacy & safety](docs/security.md) · [Security review & threat model](docs/security-review.md) · [Accessibility statement](docs/accessibility.md) · [Security policy](SECURITY.md)
- [Benchmarks](docs/benchmarks.md) · [Latest benchmark](docs/benchmarks-latest.md) · [Positioning & originality](docs/positioning.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Clean-room & licensing decision](docs/decisions/0002-clean-room-and-licensing.md)
- [Configuration template](.env.example) · [Worker configuration](worker/.env.example) · [Dockerfile](Dockerfile) · [docker-compose.yml](docker-compose.yml) · [Windows installer](install.ps1) · [Benchmark script](scripts/benchmark.py) · [SBOM generator](scripts/generate_sbom.py) · [Originality guard](scripts/check_originality.py)
- Deploy scripts: [MuseTalk setup](deploy/setup-musetalk.sh) · [persistent renderer](deploy/avatar-musetalk-start.sh) · [worker start](deploy/avatar-worker-start.sh) · [API start](deploy/avatar-api-start.sh)

## Status and roadmap

Avatar **v0.1.0** is the first complete release: M0 Foundation, M1 Voice & Face, M2 Creator &
Modes, M3 openJiuwen agent mode and M4 Public Release are done. The research-backed backlog in
[docs/plan.md](docs/plan.md) has **141 checked items and 0 open**; history and slice notes are in
[CHANGELOG.md](CHANGELOG.md) and [docs/roadmap.md](docs/roadmap.md).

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

The backend suite includes API, safety, storage, media contracts, plan-progress guard and slice
regression tests. See [docs/verification/README.md](docs/verification/README.md) for the live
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
