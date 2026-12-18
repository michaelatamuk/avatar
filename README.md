# Avatar

**A private, self-hosted embodied AI agent — a face, a voice, memory, and tools.**

Avatar lets you talk with an AI character that looks at you, listens, answers out loud with a
lip-synced face, remembers the relationship, and can act as a companion, coach, presenter, or
tool-using assistant. Pick a preset persona or bring your own photo and voice. Run it locally,
on your own GPU server, or embed it into an openJiuwen / JiuwenSwarm workflow.

> Status: **M1 in progress** (`v0.1.0-dev`). The persona/conversation core, web studio, provider
> interfaces, speech recognition and multilingual spoken replies are working. Voice cloning,
> GPU lip-sync video, WebRTC live calls and openJiuwen agent mode are next — see
> [`docs/roadmap.md`](docs/roadmap.md).

![Avatar studio showing the Nova companion persona in text chat with the offline mock provider](docs/assets/studio-foundation.png)

*Foundation studio: responsive night-studio UI, four persona modes, local chat and offline mock
provider. Voice, lip-sync and openJiuwen tools are the next milestones.*

## Why Avatar

Most "talking avatar" demos stop at a face that reads text. Most agent frameworks stop at a text
box. Avatar joins the two:

- **Embodied** — a face and a voice, not only a transcript.
- **Private by default** — local-first storage, no telemetry, no third-party cloud required.
  Bring your own model provider or run a local LLM through Ollama.
- **Yours** — preset personas or a custom persona with your own photo and (in the next milestone)
  your own voice, with explicit consent.
- **Useful, not just cute** — companion, language and conversation coach, presenter, and an
  assistant that can use tools through openJiuwen with human approval gates.
- **Self-hosted and embeddable** — a responsive web/PWA studio for desktop and mobile, plus an
  API and protocol that other surfaces can drive.

## What works today (M0 complete, M1 audio live)

- FastAPI backend with SQLite storage under `~/.avatar` (override with `AVATAR_HOME`).
- Persona library: four built-in templates, custom personas, custom photo upload.
- Memory notes per persona, conversations and message history.
- Pluggable LLM layer: deterministic offline `mock`, any OpenAI-compatible API, or Ollama.
- Responsive React studio with live text conversation, persona switcher and persona creation.
- **Voice replies** through a separate GPU worker: Qwen3-TTS (10 languages incl. English, Russian,
  Chinese; 9 preset voices — 4 male, 5 female) with automatic language detection, a voice selector
  for every persona, and a voice on/off toggle. Spoken replies are split into short chunks so the
  first words start quickly.
- **Voice input**: record in the browser (MediaRecorder), transcribe with faster-whisper
  (`large-v3`, auto language) and edit the transcript before sending.
- **Custom voice cloning**: upload a 10–20 s voice sample with explicit consent; the sample is
  transcribed locally, stored under the persona's media folder with its consent record, and used by
  Qwen3-TTS Base for spoken and video replies (`POST /api/personas/{id}/voice`,
  `DELETE /api/personas/{id}/voice`). The first clone request downloads/loads the Base model on the
  GPU worker.
- **Lip-synced video replies**: for a persona with a custom photo, a `▶ Video reply` action
  synthesizes speech and renders a talking-head MP4 with MuseTalk 1.5 on the GPU worker
  (`POST /api/personas/{id}/video`; about 13 s for a short reply with the persistent MuseTalk
  server, ~24 s with the per-request subprocess fallback). The persistent renderer
  (`deploy/avatar-musetalk-start.sh`) loads MuseTalk once and caches prepared faces by content hash;
  after playback the viewport cross-fades back to the original photo. Live WebRTC streaming and
  barge-in remain the last M1 slice.
- **Clear persona types** in the creator: Just talk, Practice & feedback, Get a task done,
  Speak or present — chosen as cards with plain-language descriptions.
- **Presenter studio**: for a persona with a photo, edit a script (seeded from the latest reply)
  or a rough brief, polish it into a short spoken script with the LLM (`✦ Polish with AI`,
  `POST /api/presenter/draft`), choose a voice and render a lip-synced MP4 with a download link;
  the same renderer also powers the per-message `▶ Video reply` action.
- **Persona editor**: edit an existing persona (name, tagline, type, language, voice, instructions),
  replace its photo, add/replace/remove a consented custom voice sample, manage memory notes
  (notes are always included in replies), or delete the persona — all from `Edit persona`.
- **Mode-aware starters**: the empty conversation shows suggestions tailored to the persona type.
- Video replies cross-fade back to the original photo after playback ends or errors.
- Public JSON API and generated OpenAPI docs at `/docs`.

### GPU worker (optional, required for voice)

```powershell
# On a machine with an NVIDIA GPU (worker/)
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[all]"
$env:AVATAR_WORKER_TOKEN = "choose-a-long-random-token"
.\.venv\Scripts\avatar-worker.exe serve --device cuda
# -> http://127.0.0.1:8793/health (token protected)
```

Point the API at it and restart the backend:

```powershell
$env:AVATAR_WORKER_URL = "http://127.0.0.1:8793"
$env:AVATAR_WORKER_TOKEN = "same-token"
```

Optional lip-sync rendering uses MuseTalk 1.5 in a separate Python 3.10 environment (its pinned
torch 2.0.1 + mmcv stack conflicts with the main worker stack). Install it with
[`deploy/setup-musetalk.sh`](deploy/setup-musetalk.sh), start the persistent renderer with
[`deploy/avatar-musetalk-start.sh`](deploy/avatar-musetalk-start.sh) (default `127.0.0.1:8794`), then
set `AVATAR_WORKER_MUSETALK_SERVER_URL=http://127.0.0.1:8794` (and optionally
`AVATAR_WORKER_MUSETALK_DIR`) in `worker/.env` (see [`worker/.env.example`](worker/.env.example)).
Without the server URL the worker falls back to spawning MuseTalk per request. Weights (~5.5 GB)
are downloaded during setup and are not stored in the repository.

On the current H100 NVL server this is deployed on loopback ports `8793` (worker) and `8787`
(API + studio), with the public demo behind reverse-proxy Basic Auth. Verified end-to-end:
English, Russian and Chinese speech synthesis + transcription round-trip, browser playback, and
MuseTalk lip-synced MP4 video replies. Cold start downloads the Qwen3-TTS CustomVoice and Whisper
large-v3 weights on first use; with `AVATAR_WORKER_PRELOAD=1` they load at worker start.

## Quickstart

Requirements: Python 3.11+, Node.js 20+.

```powershell
# Backend (from backend/)
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\avatar.exe serve
# -> http://127.0.0.1:8787  (API docs at /docs)

# Web studio (from web/, in another terminal)
npm install
npm run dev
# -> http://127.0.0.1:5173 (proxies /api to 127.0.0.1:8787)
```

To use a real model, copy `.env.example` to `.env` (or set environment variables) and choose a
provider:

```powershell
$env:AVATAR_LLM_PROVIDER = "openai"
$env:AVATAR_LLM_BASE_URL = "https://api.openai.com/v1"   # or any OpenAI-compatible endpoint
$env:AVATAR_LLM_API_KEY = "..."                           # never commit this
$env:AVATAR_LLM_MODEL   = "gpt-4o-mini"
```

Ollama works too:

```powershell
$env:AVATAR_LLM_PROVIDER = "ollama"
$env:AVATAR_LLM_BASE_URL = "http://127.0.0.1:11434/v1"
$env:AVATAR_LLM_MODEL   = "qwen2.5:7b"
```

## Architecture at a glance

```
Browser / mobile PWA  ──HTTP/JSON──▶  FastAPI  ──▶  Agent core (modes, memory, providers)
        │                                │
        │ WebRTC (next milestone)        ├──▶  LLM: mock | OpenAI-compatible | Ollama | openJiuwen
        ▼                                ├──▶  Speech: STT / TTS / voice clone (next)
   Avatar renderer  ◀──GPU worker────────┴──▶  Lip-sync / talking-head renderer (H100 server)
```

Full details: [`docs/architecture.md`](docs/architecture.md).
Decisions and user answers that shaped the plan: [`docs/decisions/0001-foundation.md`](docs/decisions/0001-foundation.md).

## Modes

| Mode | What it does | Status |
|---|---|---|
| Companion | Warm ongoing relationship with memory and personality | Chat core ready; voice next |
| Coach | Role-play and feedback for languages, interviews, hard conversations | Chat core ready; scenarios next |
| Assistant | Task-focused agent with tools, approvals and openJiuwen integration | Planned (M3) |
| Presenter | Script to lip-synced video message, exportable | Planned (M4) |

## Roadmap

See [`docs/roadmap.md`](docs/roadmap.md). Milestones:

- **M0 — Foundation** (this repo state): core API, personas, memory, chat, studio UI, CI.
- **M1 — Voice & face**: streaming STT/TTS, voice samples, MuseTalk GPU worker, WebRTC live call.
- **M2 — Creator & modes**: persona studio with custom photo/voice, coach scenarios, presenter export.
- **M3 — openJiuwen agent**: real tools, approval gates, JiuwenSwarm bridge.
- **M4 — Public release**: auth, public demo deployment, mobile polish, docs and packaging.

## Privacy and safety

Avatar handles biometric-adjacent data (photos, voice samples), so the defaults are strict:
local storage, explicit consent for custom voice, no telemetry, no hidden outbound requests, and
human approval before consequential tool actions. Read [`docs/security.md`](docs/security.md).

## License

Apache-2.0. See [`LICENSE`](LICENSE).
