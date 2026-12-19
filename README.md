<p align="center">
  <img src="docs/assets/banner-hero-v7.png" alt="Avatar — The Living Studio" width="100%" />
</p>

<h1 align="center">Avatar</h1>

<p align="center"><b>One studio with a dozen apps inside — start with your photo, get a talking clip, then keep exploring.</b></p>

<p align="center">
  <a href="#what-you-can-do">What you can do</a> ·
  <a href="#the-first-minute">First minute</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#optional-helpers">Helpers</a> ·
  <a href="#docs">Docs</a>
</p>

Open the studio and you land on one simple thing: **upload a photo → type one line → get a lip-sync
talking clip** in about a minute. No setup, no script editor, no sidebar. After that first clip, the
studio opens up into the scenarios below — each one is deep enough to feel like its own app, and
they all share the same personas, face, voice and memory.

## What you can do

| # | Scenario | What you do | What you get |
| --- | --- | --- | --- |
| 1 | **Photo Clip** — `/present/quick` | Upload a photo, type one line, pick a voice (man / woman) and frame | A captioned, AI-labelled lip-sync clip — download MP4 or share a read-only link |
| 2 | **Talk & Play** — `/talk` | Chat with your persona, auto-play replies in its voice, turn a reply into a video, or open **Voice chat** for a live spoken call | Ongoing conversation with memory, spoken replies, video replies and real-time voice calls |
| 3 | **Personas & Casting Room** — `/personas/new` | Start from a template or build from scratch: photo, look, preset or cloned voice with consent, memory, enabled jobs | Your own character with one face, voice and memory across every scenario |
| 4 | **Practice** — `/practice` | Pick an interview, presentation, hard conversation or language goal; rehearse, then get scored feedback | Specific feedback with quoted evidence, a practice plan, next drill, confidence check-in and reflection |
| 5 | **Present** — `/present` | Choose a template, write or import a script, pick presenter and frame, preview 3 seconds | Captioned talking-head clips with translations, variants (16:9 + 9:16), Shows, clip projects, SRT/VTT and provenanced exports |
| 6 | **Ask** — `/ask` | Upload TXT, Markdown, PDF or PPTX files and ask questions | Grounded answers with clickable citations, source panel, suggested questions, notes and reminders; clear “general knowledge” fallback when documents don’t cover it |
| 7 | **Memoir Studio** — `/studios/memoir` | Answer a weekly prompt by recording or typing, add photos and captions, order chapters | A memoir book with real recordings, family read-only chapter links, audiobook/PDF/HTML/ZIP export and a legacy settings wizard |
| 8 | **Storybook Studio** — `/studios/storybook` | Reuse a saved voice or add a parent voice, pick a theme, name and value | Illustrated bedtime stories narrated with word highlighting, exportable as HTML/PDF/ZIP; child faces and voices are never cloned |
| 9 | **Curator Docent** — `/studios/docent` | Add and approve venue notes, preview visitor answers, build the entry kit | Answers only from curator-approved notes with sources and a permanent AI-docent label; QR poster, table tent, NFC payload, visitor kiosk and coverage report |
| 10 | **Care sessions** — `/studios/care` | Staff-facilitated reminiscence: choose a theme, photo or song, add handoff notes | A calm session with camera always off, usage stats only by default and a handoff card for the next carer |
| 11 | **Library** — `/library` | Browse everything you made: clips, chats, notes, reminders, shares, receipts | One archive to replay, reuse, share, revoke or back up |
| 12 | **Settings & Labs** — `/settings`, `/labs` | Models & device, data & privacy, compliance, channels, sharing, security & audit, MCP connectors, webhooks, embeds, streaming/device lanes | A studio tuned to the models and helpers you actually run, with honest Available / Needs helper / Contract only statuses |

### The first minute

1. Open `/` — just a photo picker, one line to say and **Create my clip**.
2. The clip renders with the photo as a new persona (**My clip star**); the result page has
   **Download MP4**, **Share clip**, subtitles, provenance and **Turn into video** in chat.
3. A ranked **Try next** shelf then appears with ten distinct next things — add your voice, Talk &
   Play, Storybook, Practice, Ask, Memoir, Docent, Care, another clip, Settings/Labs. Every card
   leads somewhere different, and the full studio (`/home`) keeps every tool one click away.

### One persona across all of it

- **Face:** a photo on camera; optional MuseTalk renderer creates lip-synced video replies and
  Present renders.
- **Voice:** optional GPU worker with faster-whisper STT and Qwen3-TTS — ten languages, nine preset
  voices and consented local voice cloning (browser recordings are converted to WAV automatically;
  first clip or reply may take longer while the model loads).
- **Memory:** explicit notes, accepted proposals, conversation summary, grounded document answers
  and a memory drawer per persona.
- **Trust:** AI-generated labels, watermarks, AIGC metadata and signed provenance on generated
  media; approval cards for tools and actions; `/verify` checks exports. Real recordings and
  synthetic media are always labelled separately.
- **Interfaces:** desktop + mobile responsive studio, installable PWA, public share pages,
  `<avatar-stage>` embeds, `/kiosk` and `/docent/{pack_id}`, `/overlay`, `/verify`.

## Quick start

Text studio runs on **Python 3.11+** and **Node.js 20+** — no GPU and no API key required (a built-in
demo model replies offline).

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
| **Text studio** | Python + Node only | Personas, Talk & Play, Practice, Present scripts, Ask, Memoir, Storybook text, Docent, Care, Library, Settings/Labs; demo model or your configured model |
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

Avatar is a local-first studio: everything you create lives in the studio folder on your machine,
and nothing is shared unless you create a link, embed or channel yourself.
