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
  <img src="docs/assets/video-reply-demo.gif" alt="A photo turns into a lip-synced talking clip" width="56%" />
  <img src="docs/assets/readme/03-clip-result.jpg" alt="Clip result: the photo talks, with AI label, downloads and Try next" width="42%" />
</p>

<p align="center"><i>The wow part: one photo and one line in — a lip-sync talking clip out.
<a href="docs/assets/video-reply-demo.mp4">Download the MP4</a>.</i></p>

<p align="center">
  <img src="docs/assets/readme/01-start.jpg" alt="Avatar start screen: upload a photo" width="49%" />
  <img src="docs/assets/readme/02-photo-clip-form.jpg" alt="Type one line and pick a voice" width="49%" />
</p>

<p align="center"><i>Making the clip takes three taps: upload a photo, type one line, press Create my clip.</i></p>

## Core Avatar

These are what "Avatar" means: a character you can see and hear.

| # | Scenario | How to start | What you get |
| --- | --- | --- | --- |
| 1 | **Photo Clip** | Start on the first screen, or **Create → Photo clip** | Upload a photo, type one line, pick a man / woman voice and frame — get a captioned, AI-labelled lip-sync clip to download or share |
| 2 | **Talk & Play** | **Talk & Play** in the sidebar | Chat in text with automatic voice replies, turn a reply into a video, or press **Voice chat** for a live spoken call with memory |
| 3 | **Personas & Casting Room** | **Cast a new character** | Build a character from a template or scratch: photo, look, preset or consented cloned voice, memory and enabled jobs |
| 4 | **Present** | **Present** in the sidebar | Turn a script into a captioned talking-head clip with templates, translations, variants (16:9 + 9:16), Shows, projects and provenanced exports |

<p align="center">
  <img src="docs/assets/readme/04-home.jpg" alt="Studio Home with the active persona and job cards" width="49%" />
  <img src="docs/assets/readme/05-talk.jpg" alt="Talk & Play text chat with voice replies" width="49%" />
</p>

<p align="center">
  <img src="docs/assets/readme/07-present-studio.jpg" alt="Present studio: script, presenter and preview steps" width="98%" />
</p>

### The first minute

1. Open the studio — just a photo picker, one line to say and **Create my clip**.
2. The clip renders with the photo as a new persona (**My clip star**); the result page has
   **Download MP4**, **Share clip**, subtitles, provenance and **Turn into video** in chat.
3. A ranked **Try next** shelf then appears with ten distinct next things — add your voice, Talk &
   Play, a bedtime story, Practice, Ask, Memoir, Docent, Care, another clip, Settings/Labs. The
   full studio Home keeps every tool one click away.

### How the core works

- **Face:** a photo on camera; the optional MuseTalk renderer creates lip-synced video replies and
  Present renders.
- **Voice:** the optional GPU worker runs faster-whisper STT and Qwen3-TTS — ten languages, nine
  preset voices and consented local voice cloning (first clip or reply may take longer while the
  model loads; replies are cached for instant replay).
- **Memory:** explicit notes, accepted proposals, conversation summary and a memory drawer per
  persona.
- **Trust:** AI-generated labels, watermarks, AIGC metadata and signed provenance on generated
  media; approval cards for tools and actions; a public verify page checks exports. Real recordings
  and synthetic media are always labelled separately.

## Avatar Studios

Separate workflows that run on the same engine. They are not "Avatar" itself, but they live on the
**Studios** shelf and reuse its voice, storage and AI labelling.

| # | Studio | How to start | What you get |
| --- | --- | --- | --- |
| 5 | **Practice** | **Practice** in the sidebar | Rehearse an interview, presentation, hard conversation or language goal and get scored feedback with a practice plan, next drill and reflection |
| 6 | **Storybook Studio** | **Studios → Storybook Studio** | Reuse a saved voice or add a parent voice, create a themed bedtime story, listen with word highlighting and export it; child faces and voices are never cloned |
| 7 | **Curator Docent** | **Studios → Curator Docent** | Approve venue notes, preview visitor answers, build a QR poster / table tent / NFC kit, run the visitor kiosk and review coverage and transparency |
| 8 | **Care sessions** | **Studios → Care sessions** | Run a staff-facilitated reminiscence session with camera always off, usage stats only by default and a handoff card for the next carer |
| 9 | **Memoir Studio** | **Studios → Memoir Studio** | Answer a weekly prompt by recording or typing, add photos and captions, order chapters, share a read-only family link, export the book and configure legacy settings |

<p align="center">
  <img src="docs/assets/readme/09-studios.jpg" alt="Studios shelf with Memoir, Storybook, Docent and Care sessions" width="49%" />
  <img src="docs/assets/readme/06-practice.jpg" alt="Practice home with rehearsal goals" width="49%" />
</p>

<p align="center">
  <img src="docs/assets/readme/10-storybook.jpg" alt="Storybook Studio: add a parent voice, create a story" width="49%" />
  <img src="docs/assets/readme/11-docent.jpg" alt="Curator Docent desk with corpus, preview and entry kit" width="49%" />
</p>

## Utilities

Supporting tools in the same studio — useful on their own, but not character features.

| # | Utility | How to start | What it does |
| --- | --- | --- | --- |
| 10 | **Ask** | **Ask** in the sidebar | Upload TXT, Markdown, PDF or PPTX files and get grounded answers with clickable citations, sources, suggested questions, notes and reminders |
| 11 | **Library** | **Library** in the sidebar | Browse everything you made — clips, chats, notes, reminders, shares and receipts — to replay, reuse, share, revoke or back up |
| 12 | **Settings & Labs** | **Settings** or **Labs & API** in the sidebar | Tune models, privacy, compliance, channels and security; connect MCP tools, webhooks, embeds and streaming helpers with honest Available / Needs helper / Contract only statuses |

<p align="center">
  <img src="docs/assets/readme/08-ask.jpg" alt="Ask reading room with documents and grounded answers" width="98%" />
</p>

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
