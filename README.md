<p align="center">
  <img src="docs/assets/banner-hero-v7.png" alt="Avatar — The Living Studio. Play with your own AI character: give it a face, a voice, a memory and a personality, then chat, call, make clips — and put it to work for practice, presenting and answers." width="100%" />
</p>

<h1 align="center">Avatar</h1>

<p align="center"><b>A character you can play with — and put to work.</b></p>

<p align="center">
  <a href="#start-with-fun">Start with fun</a> ·
  <a href="#then-put-your-persona-to-work">Jobs</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="docs/architecture.md">Architecture walkthrough</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#docs">Docs</a>
</p>

Avatar gives you your own AI character: a face, a voice, a memory and a personality you shape.
Hang out with it first — chat, take a live call, hear it answer, make silly or serious talking-head
clips, cast a storybook narrator or a family interviewer. Then, when you actually have something to
get done, hand your character a job: rehearse an interview, produce a course clip or ask questions
from your own documents. Same character the whole time, fun first.

## Start with fun

- **Talk & Play.** Chat with your persona by text or voice, start a live call with barge-in, and
  watch lip-synced video replies play on stage. Memories you choose keep the conversation going.
- **Cast a character.** Open the Casting Room and start from a fun template — Companion, Storybook
  narrator, Family interviewer, Venue docent — or pick a working role like Speaking coach, Course
  presenter or Document guide. Give it a photo, a voice, a look and its own style, or start from
  scratch.
- **Make a talking clip.** Type a line or choose a scene, pick a voice, and render a captioned
  talking-head clip with your persona on camera. Share it, download it in MP4 or verify where it
  came from.
- **Fill your Library.** Every chat, clip, answer, note, share, reminder and receipt lands in one
  archive, ready to replay, reuse or share.

<p align="center">
  <img src="docs/assets/living-stage/home.png" alt="Avatar Home: Say hi to your persona, Play with Nova, Nova on a lit stage, a Continue card for Story time with Milo, a Play with your persona row (Talk & Play, Cast a new character, Make a talking clip) and a When you want to get things done row (Practice, Present, Ask)" width="100%" />
</p>

<p align="center">
  <img src="docs/assets/living-stage/talk-play.png" alt="Talk & Play: Nova on stage with a fun conversation about Milo the lighthouse cat, Hear it / Make a video reply / Remember actions, conversation starter chips, live call button and Hold to speak composer" width="100%" />
</p>

<p align="center">
  <img src="docs/assets/living-stage/casting-room.png" alt="The Casting Room: Who do you want to bring to life? Fun templates first — Companion, Storybook narrator, Family interviewer, Venue docent — then Speaking coach, Course presenter, Document guide and Start from scratch" width="49%" />
  <img src="docs/assets/video-reply-demo.gif" alt="A short lip-synced video reply: a persona photo speaks with synchronized lips and facial motion" width="49%" />
</p>

*Talk & Play keeps the fun up front: chat by text or voice, start a live call, hear replies read
aloud, save memories, and turn any reply into a video. The animated clip is a real lip-synced video
reply rendered from a persona photo and synthesized voice by the optional GPU worker and MuseTalk
renderer — the same pipeline powers Present. [Download the MP4](docs/assets/video-reply-demo.mp4).*

## Then put your persona to work

| Job | On stage | What you walk away with |
| --- | --- | --- |
| **Talk** | Nova · Companion | An ongoing conversation that remembers what you choose, speaks replies aloud, takes optional microphone input and places transcripts in the draft for review. |
| **Practice** | Vera · Speaking coach | Rehearse an interview, pitch, lesson or hard conversation and get specific, kind feedback with quoted evidence and a next drill. |
| **Present** | Lyra · Presenter | A labelled, captioned, exportable talking-head clip with signed provenance — or a saved script ready to render when your GPU helper is online. |
| **Ask** | Atlas · Document guide | Grounded answers from your own TXT, Markdown, PDF and PPTX files, with citations you can check, notes and approval-gated reminders. |

The jobs flow into one another: a practice answer becomes a clip script, a document answer becomes
a drill or a clip, and every finished clip can be shared or verified. One persona keeps the same
face, voice and memory across all four.

<p align="center">
  <img src="docs/assets/living-stage/persona.png" alt="Persona atelier for Vera · Speaking coach with stage portrait, memories and documents counts, job doorways and tabs" width="49%" />
  <img src="docs/assets/living-stage/practice.png" alt="Practice rehearsal room home with Vera on stage and coloured scene cards for Job interview, Presentation, Hard conversation and Language practice" width="49%" />
</p>

<p align="center">
  <img src="docs/assets/living-stage/practice-room.png" alt="Practice room with Vera on stage, Today’s focus, transcript and glowing Hold to speak orb" width="49%" />
  <img src="docs/assets/living-stage/present.png" alt="Present home with Lyra on stage, template scenes and recent clips" width="49%" />
</p>

<p align="center">
  <img src="docs/assets/living-stage/present-studio.png" alt="Present studio: three-step Script → Presenter → Preview and render workspace with script, timing, Translate & dub and live persona preview" width="49%" />
  <img src="docs/assets/living-stage/ask.png" alt="Ask reading room: Atlas on stage, a thread answering What does the course cover? with an inline citation and sources block, and your documents panel" width="49%" />
</p>

<p align="center">
  <img src="docs/assets/living-stage/library.png" alt="Library archive with a ready clip and tabs for Clips, Chats, Answers, Notes, Shares, Reminders and Receipts" width="49%" />
  <img src="docs/assets/living-stage/library-notes.png" alt="Library Notes tab listing saved notes such as Milo the lighthouse cat story idea and a course intro draft" width="49%" />
</p>

<p align="center">
  <img src="docs/assets/living-stage/settings.png" alt="Settings: Your studio, your way with Models & device showing the connected language model and voice helper destinations" width="49%" />
  <img src="docs/assets/living-stage/labs.png" alt="Labs and API workbench with MCP connectors, developer, streaming and Play & host sections" width="49%" />
</p>

## One character, every stage

- **Face.** Start with a starter persona or add a photo. With the optional MuseTalk renderer, the
  photo plus synthesized speech becomes a lip-synced video reply or a Presenter render. Generated
  media carries a visible AI label, an audio watermark, AIGC metadata and a signed provenance
  manifest.
- **Voice.** The optional GPU worker runs faster-whisper for speech recognition and Qwen3-TTS for
  speech synthesis: ten languages, nine preset voices and consented zero-shot voice cloning.
  Replies stream in chunks with prefetch; live calls use WebSocket PCM with server-side
  endpointing and barge-in. Type or hold to speak — the reply is the show.
- **Memory.** Choose what the persona remembers. Memories can be explicit notes or proposals you
  accept, edit or forget; older turns roll into a compact summary; local documents are retrieved
  with citations; notes and reminders stay in your studio. An optional local embedding endpoint
  adds vector search without requiring a vector database.
- **Rules.** Persona prompt and language shape the reply. Voice consent is recorded and revocable.
  Tools, MCP calls, browser commitments and device actions wait for on-screen approval. Safety
  screening protects retrieved knowledge, vision descriptions and tool output; moderation and a
  wellness claim policy run before speech and video; outputs carry AI labels and verifiable
  provenance.

## Made for you — whatever you do

Avatar is for you, not a job title. If you want a character to talk to, a voice to play with,
something to rehearse, a video to publish or answers from your own files, start there. The jobs
above are things you can do with your persona — not a box you need to fit into.

- Start from a template or build your character from scratch.
- Type or hold to speak; a microphone is optional.
- Everything you make lives together in one studio folder — personas, conversations, documents,
  voice samples, renders, notes and receipts — ready to back up or move.
- Developers and tinkerers can open **Labs & API** for local models, MCP connectors, webhooks,
  embeds and public pages.

## Inside the studio

- **Practice** — goal cards, a seven-session plan, a rehearsal room with Hold to speak or type,
  inline feedback after a few turns, and a Curtain call review with criteria trends and next drill.
- **Present** — template scenes, a three-step Script → Presenter → Preview & render studio with
  autosaved drafts, script and segment translation with a glossary, per-segment previews, 3-second
  previews, render queue and retries, clip result pages with MP4/thumbnail/SRT/VTT downloads,
  export packs, sharing, provenance verification and clip projects.
- **Ask** — a reading room with threads, a documents rail, grounded answers with inline citation
  chips and a Sources block, Read aloud, Save as note, Turn into clip script and a clearly marked
  Ask-without-documents mode.
- **Talk & Play** — the lounge at `/talk`: the active persona on stage with chat, conversation
  starters, recent chats, spoken replies, optional hold-to-speak input, live calls with barge-in,
  lip-synced video replies, Remember and the memory drawer. Legacy `/chat` deep links still open the
  full capability console.
- **Personas** — a Persona atelier (Overview, Look & voice, Memory, Knowledge, Settings) with
  "What can this persona help with?" toggles for Practice, Present, Ask, Talk and Tools, the Casting
  Room for new personas from starter templates, and the shared "Who's helping?" picker.
- **Library** — Clips, Chats, Answers, Notes, Shares, Reminders and Receipts in one archive.
- **Settings** — Care (including working Real talk and Calm defaults), Household, Models & device,
  Data & privacy, Publishing & compliance, Sharing and visitor channels (create, copy snippet,
  rotate token), Account, Install app, Security & audit, Local insights and About.
- **Labs & API** — MCP connectors, developer contracts, streaming and device lanes, Play & host,
  and experimental local tools with honest Available / Needs helper / Contract only cards.
- **Control plane and media:** 337 API operations across 27 SQLite tables, local or accounts auth,
  SSE and WebSocket endpoints, public pages (`/kiosk`, `/overlay`, `/puppet`, `/traces`,
  `/accessibility`), the optional voice worker (faster-whisper STT, Qwen3-TTS) and MuseTalk 1.5
  lip-sync renderer with ffmpeg post-processing, labels, watermarks, provenance and `/verify`.
- **Integrations:** read-only shares, visitor channels and `<avatar-stage>` embeds, signed
  webhooks, AG-UI SSE bridge, MCP connectors with approvals and sandbox policy, kiosk sessions,
  OBS overlay and OBS WebSocket/WHIP controls, read-only WHEP lanes, device bridge, schema and
  persona imports/exports, and optional openJiuwen assistant tools.

## Add GPU superpowers when you want them

Text chat, documents, personas and the full studio run on **Python 3.11+** and **Node.js 20+**
alone. Plug in optional helpers for live speech, lip-synced video and streaming:

- the local voice worker for faster-whisper STT and Qwen3-TTS speech (nine preset voices, ten
  languages, consented voice cloning);
- the MuseTalk 1.5 lip-sync renderer (persistent server on port 8794 or subprocess) with ffmpeg
  post-processing;
- a native WebRTC media engine and TURN relay for remote live calls;
- a WHEP/HLS relay, OBS controls and a browser runtime for streaming and automation contracts;
- the WeChat OAuth callback exchange, signed Tauri/Capacitor builds and China packs.

Each helper is detected automatically and shown as Available, Needs helper or Contract only, so
you always know what is ready before you click. See [docs/guides/README.md](docs/guides/README.md)
for setup.

## Roadmap

- **Vertical Studios.** Memoir, Storybook and Docent have backend services, storage and API
  endpoints and are being shaped into first-class Studio views; tabletop, roleplay, drama,
  reminiscence and China packs are available today through the API/Labs path.
- **Open Studio polish.** Motion, voice and narrative refinements across the new views, followed by
  deeper Practice analytics and richer Present project workflows.

## Quick start

Text chat works with **Python 3.11+** and **Node.js 20+**, no GPU and no API key. Commands below use
PowerShell on Windows; on macOS or Linux create the virtual environment with `python -m venv .venv`,
activate it with `source .venv/bin/activate`, and use `pip install`.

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

Open **http://127.0.0.1:5173** and say hi to Nova or pick a job. Out of the box the built-in
offline demo model answers, so you can explore without a key or network connection; the Studio
labels it as a demo and explains how to connect a real model.

Prefer one URL? Build the studio once with `npm run build` in `web/`, then from `backend/` start
the backend with `.\.venv\Scripts\avatar.exe serve --web-dist ..\web\dist` and open
http://127.0.0.1:8787.

On Windows you can also run `.\install.ps1` from the repository root: it creates `backend/.venv`,
installs the backend, installs and builds the web studio, creates `.env` from `.env.example` if
missing, and prints the start command. Pass `-NoWeb` for API-only or `-Force` to recreate the
backend virtual environment.

### Which parts do I need?

| Setup | Extra install | What you get |
| --- | --- | --- |
| **Text studio** | None beyond Python and Node | Personas, chat, memory, knowledge, Presenter script drafting, shares; built-in demo model or a configured model. |
| **+ Voice** | GPU worker in `worker/` (NVIDIA GPU recommended) | Spoken replies, live calls, optional microphone input, nine preset voices across ten languages, consented zero-shot clone. |
| **+ Video and Present** | MuseTalk renderer (`deploy/setup-musetalk.sh`, separate Python 3.10 environment, about 5.5 GB weights) | Lip-synced video replies, Presenter previews and renders, subtitles, brand kit, verified exports. |
| **+ Assistant tools** | Backend `agent` extra (`pip install -e ".[agent]"`) and a configured OpenAI-compatible model | openJiuwen ReActAgent tools with on-screen approval cards (time, notes, reminders). |
| **Everything in Docker** | Docker Compose | API and built studio on `127.0.0.1:8787`; optional GPU worker profile. |

### Connect a real model

Copy [`.env.example`](.env.example) to `.env` in the working directory you launch the backend from
(for example `backend/.env` when you run `avatar.exe serve` from `backend/`), or set environment
variables in that terminal, and restart the backend after changes. Any OpenAI-compatible endpoint
or local Ollama model works; ready-made presets also appear in Models & device.

```powershell
# OpenAI, DeepSeek, Qwen, OpenRouter, vLLM or any OpenAI-compatible endpoint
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

The first speech request downloads the faster-whisper and Qwen3-TTS models; set
`AVATAR_WORKER_PRELOAD=1` in `worker/.env` to load them at startup. Every worker option is in
[`worker/.env.example`](worker/.env.example). Text chat works on its own; add the worker when you
want spoken replies, live calls and voice cloning.

### Add lip-synced video and Present

Lip-synced video uses MuseTalk in its own Python 3.10 environment, separate from the worker. On the
GPU machine, from the repository root:

```bash
bash deploy/setup-musetalk.sh             # installs MuseTalk and downloads weights (about 5.5 GB)
bash deploy/avatar-musetalk-start.sh      # persistent renderer on 127.0.0.1:8794
```

Add `AVATAR_WORKER_MUSETALK_SERVER_URL=http://127.0.0.1:8794` (and optionally
`AVATAR_WORKER_MUSETALK_DIR`) to `worker/.env` and restart the worker. The persistent renderer loads
the model once and caches prepared faces, avoiding a reload on every render. The worker falls back
to a subprocess render when no persistent server URL is set.

`deploy/avatar-worker-start.sh` and `deploy/avatar-api-start.sh` wrap the worker and backend for
Linux hosts, including serving the built studio from the backend.

### Turn on assistant tools (optional)

Assistant tools in the assistant persona (Atlas) use the optional openJiuwen runtime, the `agent`
extra, and a configured OpenAI-compatible model with base URL, model and API key:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -e ".[agent]"
```

Configure the model as above, restart the backend, and open Atlas. Ask for the current time, or ask
it to save a note or set a reminder — Avatar pauses at an approval card until you choose **Approve**
or **Decline**. openJiuwen lives in the backend virtual environment (`openjiuwen>=0.1.21,<0.2`;
verified `0.1.22` in `backend/.venv`); plain chat stays available through the standard pipeline
whenever you prefer it.

### Docker Compose

```bash
cp .env.example .env                         # fill in LLM and worker settings first
docker compose up -d --build                 # text studio on 127.0.0.1:8787
docker compose --profile gpu up -d --build   # also start the optional GPU worker
```

The API and studio bind to `127.0.0.1:8787`; put a TLS reverse proxy in front for hosted use. The
MuseTalk renderer stays a separate setup step on the GPU host.

### Check your setup

```powershell
.\backend\.venv\Scripts\avatar.exe doctor          # human-readable checks
.\backend\.venv\Scripts\avatar.exe doctor --json   # machine-readable report
.\backend\.venv\Scripts\avatar.exe doctor --no-probe
```

The check covers writable storage, disk space, SQLite, model configuration, egress allowlist,
hosted auth and rate-limit settings, worker health and model readiness, optional JiuwenSwarm
reachability, and GPU/VRAM readiness. The same report is at `GET /api/system/doctor`.

## Architecture

The architecture deck is an **11-slide SVG sequence** in viewing order: two user-facing slides
first, then nine technical slides.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture/00-what-avatar-does-dark.svg">
    <img alt="Step 1 — Avatar at a glance: you choose or create an AI character with a face, a voice, a memory and rules you set, then use it for Practice, Present, Ask and Talk; your Library keeps clips, chats, answers, notes and reminders; everything you make is saved in your studio" src="docs/assets/architecture/00-what-avatar-does.svg" width="100%">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture/01-user-journeys-dark.svg">
    <img alt="Step 2 — User journeys: set up your persona from a template, then run the Practice, Present, Ask and Talk workflows from first step to result" src="docs/assets/architecture/01-user-journeys.svg" width="100%">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture/02-system-overview-dark.svg">
    <img alt="Step 3 — System overview: the React studio and public pages call the FastAPI control plane on 127.0.0.1:8787; SQLite, media and the audit log live under ~/.avatar; the optional GPU worker, MuseTalk renderer and model endpoints sit on the edge" src="docs/assets/architecture/02-system-overview.svg" width="100%">
  </picture>
</p>

The remaining steps go deeper: local turn → model path → agent tools → voice and live calls →
Present and rendering → knowledge and retrieval → trust and egress → deployment topology. One
loopback FastAPI control plane sits beside a React PWA, local SQLite and media storage, and
optional helpers you switch on when you want them:

- **Studio and public pages:** one responsive React PWA plus focused public pages for shares,
  embeds, verification, kiosks, OBS overlays and other server-rendered surfaces.
- **FastAPI control plane:** one loopback-bound API owns auth modes, personas, conversations,
  knowledge, presenter jobs, trust rules and integrations, and serves the built studio.
- **Service layer:** chat and context assembly, memory, retrieval, coaching, media and voice
  proxies, presenter rendering, provenance, audit, backup and vertical packs.
- **Optional GPU processes:** the voice worker (faster-whisper STT, Qwen3-TTS presets and
  consented clone) and MuseTalk lip-sync (persistent server or subprocess), both token- or
  loopback-protected and separable from the text studio.
- **Data plane:** SQLite with WAL and a full-text index, media, notes, renders, audit log and
  feature stores under `~/.avatar`.
- **Model and integration edges:** an OpenAI-compatible LLM (local or cloud), one-shot vision,
  optional embeddings, MCP connectors, the external JiuwenSwarm bridge, webhooks, embeds and
  public pages — each opt-in.

Read the **[architecture walkthrough](docs/architecture.md)** for all eleven steps with deck index,
standalone captions, Mermaid diagrams and the exhaustive inventory of every non-Avatar component
and model. [ARCHITECTURE.md](ARCHITECTURE.md) is the short map with subsystem links.

## Docs

- [Architecture walkthrough](docs/architecture.md) · [Subsystem guides](docs/subsystems/README.md) · [Reference](docs/reference.md) · [Verification](docs/verification/README.md)
- [The Open Studio design](docs/design/studio-redesign-2026.md) · [Execution checklist](docs/design/studio-redesign-2026-execution.md) · [Design index](docs/design/README.md)
- [Feature guides](docs/guides/README.md) · [Integrations: embed and widget](docs/integrations/embed.md), [webhooks](docs/integrations/webhooks.md), [openJiuwen and JiuwenSwarm](docs/integrations/openjiuwen.md), [persona cards](docs/integrations/persona-cards.md)
- [Security and privacy](docs/security.md) · [Security review and threat model](docs/security-review.md) · [Accessibility](docs/accessibility.md) · [Security policy](SECURITY.md)
- [Roadmap](docs/roadmap.md) · [Changelog](CHANGELOG.md) · [v0.1.0 release notes](docs/release-notes-v0.1.0.md) · [December 2026 release notes](docs/release-notes-2026-12.md) · [Metrics review](docs/design/metrics-review-2026-12.md) · [Plan](docs/plan.md)
- [Benchmarks](docs/benchmarks.md) · [Latest benchmark](docs/benchmarks-latest.md) · [Positioning and originality](docs/positioning.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Clean-room and licensing decision](docs/decisions/0002-clean-room-and-licensing.md)
- [Configuration template](.env.example) · [Worker configuration](worker/.env.example) · [Dockerfile](Dockerfile) · [Docker Compose](docker-compose.yml) · [Windows installer](install.ps1) · [Benchmark script](scripts/benchmark.py) · [SBOM generator](scripts/generate_sbom.py) · [Originality guard](scripts/check_originality.py)
- Deploy scripts: [MuseTalk setup](deploy/setup-musetalk.sh) · [persistent renderer](deploy/avatar-musetalk-start.sh) · [worker start](deploy/avatar-worker-start.sh) · [API start](deploy/avatar-api-start.sh)

## Yours to keep

- **One folder holds your studio.** Personas, conversations, memories, documents, photos, voice
  samples, renders, notes and audit receipts live under `~/.avatar` (or `AVATAR_HOME`); backup and
  restore work on that folder as one checksummed archive.
- **Instant offline demo.** The built-in demo model answers with no key, no account, no GPU and no
  network connection; connect any OpenAI-compatible endpoint (local Ollama/llama.cpp or cloud) when
  you want your own model.
- **You choose every destination.** Outbound requests go only to services you configure, with a
  host-level egress allowlist, optional secret redaction and metadata-only egress receipts.
- **Consent, approval and honest labels.** Voice cloning needs explicit consent and is revocable;
  tools and connectors pause for on-screen approval; generated media carries visible AI labels,
  watermarks and verifiable provenance; local insights are off by default and stay in SQLite.

Read more in [docs/security.md](docs/security.md),
[docs/subsystems/trust-and-safety.md](docs/subsystems/trust-and-safety.md) and
[docs/architecture.md](docs/architecture.md).

## Development and tests

```powershell
# Backend (from backend/, using backend\.venv)
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m mypy src

# Worker (from worker/, after creating its venv and installing ".[dev,all]")
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m mypy src

# Web (from web/)
npm test                      # Vitest unit and component tests
npm run build                 # tsc --noEmit && vite build
npm run test:e2e              # Playwright + axe checks; install the Playwright browser runtime first

# Originality guard (from the repo root)
.\backend\.venv\Scripts\python.exe scripts\check_originality.py
```

The backend suite includes API, safety, storage, media contract and plan-progress checks. See
[docs/verification/README.md](docs/verification/README.md) for the live verification checklist and
contract test details.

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
