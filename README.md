<p align="center">
  <img src="docs/assets/banner-hero-v7.png" alt="Avatar — The Living Studio" width="100%" />
</p>

<h1 align="center">Avatar</h1>

<p align="center"><b>Your character studio: a face, a voice, a memory — and a photo that starts talking.</b></p>

<p align="center">
  <a href="#core-avatar">Core Avatar</a> ·
  <a href="#avatar-studios">Studios</a> ·
  <a href="#utilities">Utilities</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#optional-helpers">Helpers</a> ·
  <a href="#docs">Docs</a>
</p>

Open Avatar and you land on one simple thing: **upload a photo → type one line → get a lip-sync
talking clip** in about a minute. No setup, no script editor, no sidebar.

That is the core of the product: characters with a face, a voice, a memory and a personality —
talking clips, spoken chat and video replies. Around that core sit **Avatar Studios**, separate
workflows that reuse the same engine (voice, storage, AI labels, rendering) but are their own
tools, plus a few **utilities** in the same sidebar.

<p align="center">
  <img src="docs/assets/readme/02-photo-clip-form.jpg" alt="Upload a photo, type one line, pick a voice — press Create my clip" width="49%" />
  <img src="docs/assets/readme/talking-clip-demo.gif" alt="The talking clip: your photo speaks with lip-sync" width="49%" />
</p>

<p align="center"><i>Photo + one line in — a lip-sync talking clip out.
<a href="docs/assets/video-reply-demo.mp4">Download the MP4</a>.</i></p>

## Core Avatar

The character core — a face, a voice and a memory you can see and hear.

| # | Scenario | What you get |
| --- | --- | --- |
| 1 | **Photo Clip** | Upload a photo, type one line, pick a man / woman voice and frame — get a captioned, AI-labelled lip-sync clip to download or share |
| 2 | **Talk & Play** | Chat in text with automatic voice replies, turn a reply into a talking head video, or press **Voice chat** for a live spoken call with memory |
| 3 | **Personas & Casting Room** | Start from a template or build from scratch: photo, look, preset or consented cloned voice, memory and enabled jobs |
| 4 | **Present** | Turn a script into a captioned talking head video with templates, translations, 16:9 and 9:16 variants, Shows, projects and exports with signed provenance |

<p align="center">
  <picture>
    <source media="(max-width: 700px)" srcset="docs/assets/architecture/avatar-architecture-mobile.svg">
    <img src="docs/assets/architecture/avatar-architecture.svg" alt="Avatar architecture: Studio → Avatar API control plane on this machine → ~/.avatar; Core Avatar (Photo Clip, Talk & Play, Personas, Present); Studios & utilities (Practice, Ask, Studios, Library); Trust & egress gate, Local data, Agent & external integrations (openJiuwen ReActAgent 0.1.22, JiuwenSwarm, MCP connectors, signed webhooks, public web fetch); Speech models on this computer (faster-whisper large-v3 speech → text, Qwen3-TTS CustomVoice / Base clone text → speech); Lip-sync video (MuseTalk 1.5 + ffmpeg); LLM & embeddings built-in or on this computer (MockLLM mock-echo, Ollama qwen3:8b / qwen2.5:7b, llama.cpp qwen3-8b-instruct, embeddings qwen3-embedding:0.6b); Cloud APIs with consent (DeepSeek deepseek-v4-flash, Qwen/DashScope qwen-plus, OpenAI gpt-4o-mini, OpenRouter, vLLM, vision AVATAR_VISION_MODEL)" width="100%" />
  </picture>
</p>

<p align="center">
  <img src="docs/assets/readme/04-home.jpg" alt="Studio Home with the active persona and job cards" width="49%" />
  <img src="docs/assets/readme/07-present-studio.jpg" alt="Present studio: Turn a script into a talking head video" width="49%" />
</p>

### The first minute

1. Open the studio — just a photo picker, one line to say and **Create my clip**.
2. The clip renders with the photo as a new persona (**My clip star**); the result page has
   **Download MP4**, **Share clip**, **Download SRT/VTT** subtitles, **Verify provenance** and a
   **Your voice** block to remake the clip in your own voice.
3. A ranked **Try next** shelf then appears with ten distinct next things — add your voice, Talk &
   Play, a bedtime story, Practice, Ask, Memoir, Docent, Care, another clip, Settings/Labs. The
   full studio Home keeps every tool one click away.

### How the core works

- **Face:** a photo on camera; the optional MuseTalk renderer creates lip-synced video replies and
  Present talking head videos.
- **Voice:** the optional GPU worker runs faster-whisper STT and Qwen3-TTS — ten languages, nine
  preset voices and consented local voice cloning (first clip or reply may take longer while the
  model loads; replies are cached for instant replay).
- **Memory:** explicit notes, accepted proposals, conversation summary and a memory drawer per
  persona.
- **Trust:** AI-generated labels, watermarks, AIGC metadata and signed provenance on generated
  media; approval cards for tools and actions; a public verify page checks exports. Real recordings
  and synthetic media are always labelled separately.

## Avatar Studios

Separate tools that run on the same engine. They are not the character core, but they live on the
**Studios** shelf and reuse Avatar's voice, storage and AI labelling.

| # | Studio | What you get |
| --- | --- | --- |
| 5 | **Practice** | Rehearse for an interview, presentation, hard conversation or language goal and get scored feedback with a practice plan, next drill and reflection |
| 6 | **Storybook Studio** | Reuse a saved voice or add a parent voice, create a themed bedtime story, listen with word highlighting and export it as HTML, PDF or ZIP; child faces and voices are never cloned |
| 7 | **Curator Docent** | Approve venue notes, preview visitor answers, build a QR poster, table tent and NFC kit, open the visitor kiosk and review coverage and transparency |
| 8 | **Care sessions** | Run a staff-facilitated reminiscence session with the camera always off, usage stats only by default, and a handoff card for the next carer |
| 9 | **Memoir Studio** | Answer a weekly prompt by recording or typing, add photos and captions, order chapters, share a read-only family link, export the book and configure legacy settings |

<p align="center">
  <img src="docs/assets/readme/studio-practice-review.jpg" alt="Practice review: That was strong, 4.1 / 5, evidence quotes, confidence and reflection" width="49%" />
  <img src="docs/assets/readme/studio-storybook-player.jpg" alt="Storybook player: illustrated child avatar, narrated bedtime story with highlighted words and Download story" width="49%" />
</p>

<p align="center">
  <img src="docs/assets/readme/studio-docent-answer.jpg" alt="Curator Docent desk: an AI-labelled visitor answer with its curator-approved source" width="49%" />
  <img src="docs/assets/readme/studio-memoir-chapter.jpg" alt="Memoir chapter: real recording badge, audio player, transcript, photo caption and a read-only family link" width="49%" />
</p>

## Utilities

Supporting tools in the same studio — useful on their own, but not character features.

| # | Utility | What it does |
| --- | --- | --- |
| 10 | **Ask** | Upload TXT, Markdown, PDF or PPTX files and get grounded answers with clickable citations, sources, suggested questions, notes and reminders |
| 11 | **Library** | Browse everything you made — clips, chats, notes, reminders, shares and receipts — to replay, reuse, share, revoke or back up |
| 12 | **Settings & Labs** | Tune models, privacy, compliance, channels and security; connect MCP tools, webhooks, embeds and streaming helpers with honest Available / Needs helper / Contract only statuses |

### Shared interfaces

Desktop and mobile responsive studio, installable PWA, public share pages, embeddable stage widget,
visitor kiosk and docent pages, stream overlay and export verification.

## Quick start

The text studio runs on **Python 3.11+** and **Node.js 20+** — no GPU and no API key required (a
built-in demo model replies offline).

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

Open **http://127.0.0.1:5173** — the first screen is the photo → clip flow. To serve the built studio
from one URL instead:

```powershell
cd web; npm run build
cd ..\backend; .\.venv\Scripts\avatar.exe serve --web-dist ..\web\dist
# open http://127.0.0.1:8787
```

On Windows, `.\install.ps1` from the repo root creates the venv, installs backend and web, builds
the studio and prints the start command (`-NoWeb` for API-only, `-Force` to recreate the venv).

### Connect a real model

Copy [`.env.example`](.env.example) to `.env` in the folder you start the backend from (for example
`backend/.env`), or set environment variables in that terminal:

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

## Optional helpers

| Setup | Extra install | What it unlocks |
| --- | --- | --- |
| **Text studio** | Python + Node only | Core Avatar text chat, Present scripts, Practice, Ask, Memoir, Storybook text, Docent, Care, Library, Settings/Labs; demo model or your configured model |
| **+ Voice** | GPU worker (`worker/`, NVIDIA GPU recommended) | Spoken replies, live voice calls, preset voices, consented voice cloning, Storybook narration |
| **+ Video** | MuseTalk renderer (`deploy/setup-musetalk.sh`, ~5.5 GB weights) | Photo → lip-sync clips, Present previews/renders, chat video replies |
| **+ Assistant tools** | Backend `agent` extra + OpenAI-compatible model | openJiuwen ReActAgent tools with on-screen approval cards |
| **Everything in Docker** | Docker Compose | API + built studio on `127.0.0.1:8787`; optional GPU worker profile |

### Add voice (optional GPU worker)

On the GPU machine, from `worker/`:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[all]"
$env:AVATAR_WORKER_TOKEN = "choose-a-long-random-token"
.\.venv\Scripts\avatar-worker.exe serve --device cuda
# health check: http://127.0.0.1:8793/health (token protected)
```

See [docs/guides/README.md](docs/guides/README.md) for the video renderer setup, Docker, packaging
and the full guide index.

## Docs

- [docs/guides/README.md](docs/guides/README.md) — setup guides for every helper and feature.
- [docs/subsystems/studios.md](docs/subsystems/studios.md) — Memoir, Storybook, Docent and Care.
- [docs/subsystems/web-studio.md](docs/subsystems/web-studio.md) — the Living Studio shell, themes,
  bundle budget and accessibility.
- [docs/architecture.md](docs/architecture.md) — architecture walkthrough.
- [docs/design/studio-redesign-2026-execution.md](docs/design/studio-redesign-2026-execution.md) —
  the 255-slice redesign plan.

## Development

```powershell
# Backend tests
cd backend; .\.venv\Scripts\python.exe -m pytest

# Web unit tests and end-to-end flows
cd web; npm test; npm run test:e2e
```

Avatar is a local-first studio: everything you create lives in your studio folder on your machine,
and nothing is shared unless you create a link, embed or channel yourself.
