<div align="center">
  <img src="docs/assets/banner-hero-v2.jpg" alt="Avatar — A face. A voice. A memory. Yours. On your machine. A warm, smiling portrait of the host mid-speech beside cards for remembering what matters, consent first, and staying in charge." width="100%" />
</div>

# Avatar

**Your own AI presence — with a face, a voice and a memory.**

Avatar is a private, self-hosted embodied AI agent: an AI persona you can talk with, listen to, and
watch speak. Pick a persona, give it a photo and a voice, and it answers out loud, shows up on
camera, remembers what matters, and can even get a small task done — on your machine, under your
rules.

<p align="center">
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-ff5d8f?labelColor=1b1825"></a>
  <img alt="Python 3.11 | 3.12 | 3.13" src="https://img.shields.io/badge/python-3.11%20%7C%203.12%20%7C%203.13-3776AB?labelColor=1b1825">
  <img alt="Self-hosted" src="https://img.shields.io/badge/self--hosted-your%20machine-1f8a70?labelColor=1b1825">
  <img alt="Local-first, no telemetry" src="https://img.shields.io/badge/local--first-no%20telemetry-0f766e?labelColor=1b1825">
  <a href="https://github.com/michaelatamuk/avatar"><img alt="GitHub: michaelatamuk/avatar" src="https://img.shields.io/badge/GitHub-michaelatamuk%2Favatar-24292f?logo=github&labelColor=1b1825"></a>
  <a href="docs/roadmap.md"><img alt="Docs: roadmap and guides" src="https://img.shields.io/badge/docs-roadmap%20%26%20guides-b72c62?labelColor=1b1825"></a>
</p>

<p align="center"><sub>v0.1.0-dev · active development · text, voice and lip-synced video work today · live two-way video calls are next</sub></p>

## What is Avatar

> Most AI assistants are a text box. Avatar gives the conversation a presence.

Talk by typing or with your microphone. Avatar answers in text and in a natural spoken voice — one
you pick from presets or clone from a short, consented sample. Add a photo, and the persona can
reply as a lip-synced talking-head video. It remembers the details you choose to share, and in
assistant mode it can use tools — asking for your approval before it saves anything.

It runs on a laptop with no GPU and no API key (an offline mock model lets you explore the whole
studio), scales up to a real language model and a GPU worker for voice and video, and keeps your
photos, voice samples and conversations in `~/.avatar` on your own hardware. No telemetry, no
hidden cloud.

## What you can do with it

Four personas ship in the box, each with its own style, prompt and starter suggestions. Pick one of
four plain-language types when you create a persona — or start from a built-in:

| Persona type | Built in | What it's for | Working today |
|---|---|---|---|
| **Just talk** | **Nova**, warm daily companion | Everyday conversation, thinking out loud, a companion that remembers what matters. | Text chat, memory notes, spoken replies, microphone input, lip-synced video replies. |
| **Practice & feedback** | **Vera**, practice and honest feedback | Rehearse a language, an interview or a hard conversation and get specific, kind feedback. | The same voice and video tools, with a coaching style and practice-focused starters. |
| **Get a task done** | **Atlas**, focused help with tasks | Plan, explain or draft — and, with tools enabled, let the assistant act. | Chat and voice; with openJiuwen and a real model: safe time lookup, plus save-a-note gated by **Approve** / **Decline**. |
| **Speak or present** | **Lyra**, speeches and video scripts | Turn a rough idea into a short spoken script or a talking-head video to share. | Chat; **Presenter studio** to polish a script with AI, render a lip-synced MP4, preview and download it (needs a photo and a GPU worker). |

Or make someone new: choose a type, add a name, tagline and personality, upload a photo (JPEG, PNG
or WebP up to 8 MB) and optionally a 10–20 second voice sample. The empty chat adapts its
suggestions to the persona's type.

## Highlights

- **Voices worth listening to.** Nine preset voices — male and female — across ten languages
  (English, Russian, Chinese, Spanish, French, German, Italian, Japanese, Korean and Portuguese).
  Replies are spoken in short chunks that begin playing as soon as the first chunk is ready, and a
  single toggle turns voice on or off.
- **A voice of your own.** Upload 10–20 seconds of clear speech and, with explicit consent, clone
  it for both spoken and video replies. The sample is transcribed locally, stored with its consent
  record, and can be replaced or removed whenever you like.
- **Talk instead of typing.** Record a message in the browser, get an automatic transcript in any
  of the supported languages, edit it if you like, and send.
- **A face that speaks.** Personas without a photo use an original animated illustrated companion
  face (blink, gaze drift, talking mouth, mood-driven brows and cheeks). Give a persona a photo
  and press **▶ Video reply**: Avatar writes the
  speech and renders a lip-synced MP4. With the persistent MuseTalk renderer a short reply takes
  about 7 seconds on our H100 NVL (see [benchmarks](docs/benchmarks.md)); when playback ends or
  fails, the view cross-fades back to the persona's photo.
- **Mood in the delivery, not in the text.** Replies carry a hidden emotion/gesture side-channel
  (`emotion`, `intensity`, `gesture`, `pause`) that is stripped before display or speech: it tunes
  the voice style, adds a short beat before speaking, tints the presence glow, plays small gestures
  and drives idle blink/gaze — neutral by default, and never shown as raw tags in the transcript.
- **A live call you can interrupt.** Press **◉ Live call** to talk hands-free: your voice streams
  to Avatar, its reply is spoken back with live captions, and starting to talk while it thinks or
  speaks cancels the turn (barge-in). Each finished turn is saved to the conversation; interrupted
  turns leave no trace. **Check setup** preflights WebSocket latency, microphone and audio output
  first; on iPhone/iPad after switching apps, a **Tap to reconnect audio** banner restores the
  audio pipeline, and the screen wake lock keeps the call awake.
- **Presenter studio.** Start from the latest reply or a rough brief, rewrite it into a short
  speakable script with **✦ Polish with AI** in seven styles, **draft it from a public URL, a
  PDF/PPTX upload, or pasted notes**, **translate/dub it into 19 languages with an optional
  glossary**, **transcribe an audio or video recording into the script** with the local speech
  recognizer, **proofread and translate the script segment by segment** (edit each segment,
  translate with the glossary, preview a single segment inline, then apply it back),
  download SRT/VTT subtitles, render, preview and download the MP4 — or check a
  **Preview 3s** clip of the first few words with the chosen framing and captions first, or queue
  single clips and batches for background rendering. Choose **Original / 16:9 wide / 9:16 vertical**
  framing (cropped on the worker in the same pass as the AI label), optionally **burn captions
  into the video**, save scripts with their
  style/language to a per-persona **Saved scripts** library, load them back later, and **Retry**
  failed renders while finished files are published atomically. A **Brand kit** panel can stamp
  an accent bar with your brand name and tagline onto new renders, previews and poster
  thumbnails (the AI-generated content label always stays visible). Ready clips show a JPEG
  **thumbnail** and offer per-clip **SRT/VTT subtitles**, and **Export pack (.zip)** bundles every
  ready clip with its thumbnail, both subtitle formats, signed provenance manifests and a
  manifest into one download.
- **Practice & feedback.** Five coach scenarios (café order, directions, job interview, hard
  conversation, pitch) stay in role, then give a rubric scorecard with quotes from what you said
  and a progress history.
- **MCP connectors, managed on screen.** Add remote MCP servers (Streamable HTTP) from the studio
  **MCP** button. Connectors start disabled and untrusted; health checks discover tools, you pick
  the allowlist, per-tool scope and whether approval is needed. Untrusted or approval-flagged
  tools pause for an on-screen **Approve once / Decline** card before running — never a voice
  approval — and audit records only tool metadata, argument hashes and result sizes.
- **Local knowledge documents (opt-in).** Upload TXT, Markdown, PDF or PPTX files to a persona
  and tick **Use these documents when … replies**: chunked and indexed on your machine with
  SQLite FTS5 (no embedding service required); point `AVATAR_EMBEDDING_URL` at a local
  OpenAI-compatible or Ollama endpoint (e.g. `qwen3-embedding:0.6b`) to add hybrid semantic
  retrieval, with automatic FTS-only fallback. Retrieved excerpts are cited by file name,
  screened for prompt injection, never sent to visitor embeds, and removed per document or
  through the Privacy **Knowledge documents** forget scope.
- **Memoir Studio, reminiscence and story packs.** `GET /api/memoir/prompts` rotates a year of
  weekly interviewer prompts; `POST /api/memoir/sessions` keeps the real recording, transcript,
  photos and consent vault (`synthetic_answers_consent` off by default, executor/next-of-kin rules
  with confirmed authority). Export a memoir book as Markdown, HTML, JSON, PDF or an audiobook
  `.zip` (recordings, photos, playlist, book) and play the real recording unless explicit
  synthetic-answer consent is on. Care-home **reminiscence sessions** are staff-facilitated, reject
  camera recording, keep usage stats only by default and return a staff handoff card; transcript
  retention is an explicit staff opt-in. **Drama pack** endpoints plan batch 9:16 hook → turn →
  reveal episodes with baked AI labels (anti-fraud drill, museum teaser, language micro-drama),
  and `/api/presenter/overlay-scene` plus the transparent `/overlay` page give an OBS
  virtual-camera scene and labelled lower-third (see `docs/guides/obs-virtual-camera.md`).
- **Outcome metrics, wellness guardrail wiring, child-safety dashboard, estate
  controls and accessibility statement.** `POST/GET /api/outcomes/*` records and
  summarizes pre/post skill gains, next-item correctness, time-to-competency,
  retention, rater reliability and unaided transfer (`docs/guides/outcomes.md`).
  The wellness claim policy is wired into chat replies (blocked claims replaced
  with a safe refusal) and spoken output moderation (`docs/guides/wellness-policy.md`).
  Child-mode policy, guardian dashboard and child face/voice clone guard live at
  `/api/child-safety/*` (`docs/guides/child-safety.md`). Memoir estate settings
  and access evaluation cover incapacity/death triggers, posthumous playback rules
  and real-recording vs generated-in-style labels (`docs/guides/estate.md`).
  `/accessibility` and `/api/accessibility/conformance` publish the WCAG 2.2 AA /
  EN 301 549 partial-conformance statement (`docs/accessibility.md`).
- **WebRTC gateway contract, streaming lip-sync, desktop/mobile shells, human-puppet
  mode and wellness claim policy.** The WebRTC media-gateway contract (`/api/webrtc/offer`,
  DataChannel `chat`/`human`/`interrupt_talk`/`is_speaking`/`action`, 20 ms pacing,
  immediate PLI keyframes, turn epochs, `docs/guides/webrtc-gateway.md`) keeps auth/persona/
  agent in FastAPI and exposes a standalone media-process app with injectable engine.
  Streaming lip-sync helpers (`/api/live/lipsync/*`, `docs/guides/streaming-lipsync.md`)
  gate partial frames at 1.15x target FPS, pool workers with explicit busy state and
  provide same-canvas idle specs plus shaped-noise PCM for silence. Desktop and mobile
  shells (`shells/tauri`, `shells/capacitor`, `/api/shells/config`,
  `docs/guides/desktop-mobile-shells.md`) scaffold Tauri 2 and Capacitor around the PWA.
  Human-puppet VTuber mode (`/api/puppet/*`, `/puppet`, `docs/guides/human-puppet.md`)
  drives local webcam motion tracking, hotkeys and chat-triggered actions while the
  creator speaks in their own voice. The health/wellness claim policy
  (`/api/wellness/policy`, `/api/wellness/claim-check`, `docs/guides/wellness-policy.md`)
  bans diagnosis/dosage/cure/OTP claims, enforces "wellness not therapy" scope, returns
  crisis/988 escalation resources and supports state-law gating via
  `AVATAR_WELLNESS_ALLOWED_STATES`.
- **Turn-taking, browser policy, MCP sandbox, kiosk/WeChat and media-engine option.**
  The turn controller (`services/turn_taking.py`, `/api/live/turn-taking/config`,
  `/api/live/turn-metrics`) implements 32 ms frames, 300 ms pre-roll, 200 ms stop
  window, 30 s cap, raised speaking/echo-tail threshold, barge-in epochs,
  backchannel filtering and `[Interrupted by user]` transcripts, publishing
  stop-to-speech p50/p95 against the 1200 ms target. Isolated browser sessions
  (`/api/browser/*`) enforce domain allowlists, one-time live-view tokens,
  pause/human takeover, on-screen commitment approvals and screenshot evidence
  (`docs/guides/browser-automation.md`). Untrusted MCP servers/code tools are
  governed by a sandbox policy (`/api/mcp/sandbox/*`) with per-session limits,
  plain-Windows stdio allowlists and short-lived HMAC approvals
  (`docs/guides/mcp-sandbox.md`). QR/PWA kiosk flows (`/api/kiosk/*`, `/kiosk`)
  and a disabled-by-default, legal-gated WeChat login bridge are documented in
  `docs/guides/kiosk-and-wechat.md`. The WebRTC media-engine option
  (`/api/webrtc/media-engine`, `docs/guides/media-engine.md`) tracks the beta
  native option, OpenH264 caveat, jitter-buffer/pacing quality scoring and keeps
  the Python fallback default.
- **TURN credentials, realtime adapter, WHEP lanes, OBS control and pluggable engines.**
  Short-lived HMAC TURN credentials (`POST /api/webrtc/turn-credentials`) and a
  connectivity preflight (`/api/webrtc/preflight`, `/api/webrtc/connectivity-check`)
  recommend TURN/TLS on 443 without shipping static secrets
  (`docs/guides/webrtc-turn.md`). The realtime-shaped adapter (`/api/realtime/*`)
  accepts `session.update`, `conversation.item.create` and `response.create` and
  emits text deltas plus optional local WAV audio deltas
  (`docs/guides/realtime-adapter.md`). Read-only WHEP playback lanes
  (`/api/presenter/whep/*`) give watch-only share/kiosk/overlay URLs and a relay
  path YAML snippet (`docs/guides/whep-lane.md`). OBS WebSocket controls
  (`/api/presenter/obs/*`) plus WHIP ingest config (`/api/presenter/whip/config`)
  connect only over WebSocket/WHIP (`docs/guides/obs-websocket-whip.md`). The
  pluggable avatar-engine registry (`/api/presenter/avatar-engines`) keeps MuseTalk
  default, offers an optional external HTTP adapter with honest fallback and
  reserves an unbundled offline Presenter slot (`docs/guides/avatar-engines.md`).
- **Streaming TTS, turn traces, device bridge, docent pack and China packs.**
  `POST /api/tts/stream` returns sentence-chunked WAV audio as NDJSON so the first
  short chunk can play before the rest is synthesized. Opt-in turn spans
  (`GET/PUT /api/traces/settings`, `POST /api/traces/turns`, OTLP JSON at
  `/api/traces/otlp`) feed a local viewer at `/traces` with p50/p95 per pipeline
  stage. The **local companion-device bridge** pairs plush robots and ESP32
  speakers with one-time tokens, offline-local replies, a pet diary, slow-growing
  personality and guardian limits for daily messages, quiet hours and blocked words
  (`docs/guides/device-bridge.md`). The **Curator Docent Pack** answers only from
  curator-approved corpus items with staff-visible citations, fictional-character
  and AI labels, top visitor questions report and an ATRS-style transparency record
  (`docs/guides/docent-pack.md`). Vertical China packs cover tourism audio guide,
  vocational training and community elder care with CN AI labels, spoken notice and
  prohibition checklists (`/api/china-packs`).
- **Meeting presence, storybook, roleplay, tabletop and temporal facts.**
  `GET /api/presenter/meeting-presets` and `/api/presenter/meeting-kit` add labelled meeting
  identities, spoken AI disclosure and an OBS Virtual Camera kit for Zoom, Teams, Discord and
  Meet (`docs/guides/meeting-presence.md`). **Parent-voice storybook** stores a consented
  parent voice sample with an exact consent statement, builds themed stories with banned-word
  and value checks, narrates them locally with word-highlight timings, illustrates an abstract
  child avatar (never a cloned child face) and exports HTML with karaoke highlighting, PDF or a
  ZIP pack. **Multi-persona roleplay** supports two or three role cards per session (buying
  committee, family mediation, shift handover) with optional shared slide/demo notes and
  `postMessage`-style screen-aware prompts; **tabletop mode** adds local dice notation, shared
  inventory, campaign notes and NPC presets with no per-line cloud calls. **Temporal facts
  (opt-in)** store cited facts with `valid_from`/`valid_to`, automatic supersession and
  `as-of` queries for "what changed / when did I say".
- **Voice QA and prosody guard.** `POST /api/voice/qa` measures a PCM WAV clip (duration, RMS/peak,
  clipping, noise floor, SNR, silence, speaking rate, normalization gain, RTF and first-audio
  targets) with a heuristic MOS estimate, and flags pleading, crying, guilt-coded or coercive
  phrasing; `POST /api/voice/style-check` rejects those speaking styles before synthesis.
- **Marked, signed exports.** Every rendered clip carries a burned-in **AI-generated content**
  badge, a spread-spectrum audio watermark and a signed provenance manifest embedded in an MP4
  metadata box (C2PA-shaped assertions included). MP4, PNG and WAV exports also carry the
  **GB 45438-2025 Annex E `AIGC` metadata label** (`Label`, producer, content ID, integrity
  code; producer configurable via `AVATAR_AIGC_PRODUCER`), and Presenter thumbnails are
  available as PNG with that label (`?format=png`). Upload an Avatar MP4, PNG or WAV to the
  public **`/verify`** page to check the manifest signature, media hash, AIGC metadata or
  registered watermark token; Presenter cards also offer a **Manifest** download. An optional
  **CN export profile** (Wellbeing panel) adds the GB 45438-2025 spoken notice before new renders
  and a 2-second opening-frame banner on top of the persistent label, watermark and metadata.
- **Wellbeing settings.** Use the **Wellbeing** panel for **minor mode** (disables companion-mode
  chat, companion personas and voice cloning; adds age-appropriate guidance), a gentle session
  time-limit reminder and **quiet hours** that hide reminder banners and pause break prompts.
  Replies always respect AI identity and avoid guilt, exclusivity, streaks or claims of feelings
  and professional expertise. Guardian and emergency contacts can be stored locally with an
  under-14 guardian-consent note, and the voice-clone consent statement is bilingual
  (English + 简体中文, including “never used to train models”).
- **Guardrails before a voice speaks.** Severe text categories and an optional custom phrase
  blocklist are checked before TTS, embed speech, live-call audio and Presenter/video renders;
  blocked live-call replies stay as text with a notice, and audit events store only category,
  length and hash. Uploading a portrait that closely matches another persona's photo shows a
  dismissible likeness-permission warning.
- **Guided first run.** A four-step tour opens once on a fresh browser — pick a persona/mode,
  review photo and voice-consent basics, optionally test mic/camera permissions (nothing is
  recorded) and send a starter prompt for a first reply. Replay it any time from **Tour** in the
  header.
- **Signed webhooks and OpenAPI 3.1.** Subscribe external workflows to `chat.reply`,
  `render.completed`, `reminder.due` and `share.viewed`; deliveries are CloudEvents 1.0 envelopes
  signed with Standard Webhooks-style HMAC headers, retried once on 5xx/network errors, logged
  locally and SSRF-guarded. The machine-readable API description lives at `/api/openapi.json`.
- **Presenter queue summary.** `GET /api/presenter/jobs/summary` returns job counts by status.
- **Doctor API.** `GET /api/system/doctor` returns the local `avatar doctor` report as JSON.
- **Health probes.** `GET /api/health` is a liveness check; `GET /api/health/ready` verifies the
  database, a writable home directory and free disk space for orchestrators (200 / 503).
- **Message API.** `GET /api/conversations/{id}/messages` lists all messages and
  `GET /api/conversations/{id}/messages/{message_id}` reads one.
- **Conversation summary.** `GET /api/conversations/{id}/summary` reads the rolling summary.
- **Conversation rename.** `PATCH /api/conversations/{id}` with `{title}` renames a chat
  (normalized, 120 chars, audited).
- **Webhooks API.** `GET /api/webhooks/{id}` reads one endpoint (secret excluded).
- **Channels API.** `GET /api/channels/{id}` reads one visitor channel configuration.
- **Presenter scripts API.** `GET /api/presenter/scripts/{id}` reads one saved script.
- **Shares API.** `GET /api/shares/{id}` reads one share link (metadata only, no secrets).
- **Tasks API.** `GET /api/tasks/{id}` reads one task-centre item, `PATCH /api/tasks/{id}` renames it; list, create, acknowledge
  and delete are available under `/api/tasks`.
- **Knowledge API.** `GET /api/personas/{id}/knowledge/{document_id}` reads one document.
- **Memories API.** `GET /api/personas/{id}/memories/{memory_id}` reads one memory with
  provenance; `DELETE /api/personas/{id}/memories/{memory_id}` deletes a single memory.
- **Notes API.** `POST /api/notes` creates a saved note, `GET /api/notes?q=` lists them (optional keyword filter), `GET /api/notes/{id}` reads one, `PUT /api/notes/{id}` updates it and
  `DELETE /api/notes/{id}` removes it (strict `note-*.md` filenames only).
- **Conversation search.** `GET /api/conversations/search?q=?` finds past messages across
  conversations and returns snippets with conversation and persona ids.
- **Audit counts.** `GET /api/audit/events` returns per-event counts and the total.
- **Audit filter.** `GET /api/audit?event=memory_added&limit=20` filters the local audit log
  by event name while keeping newest-first ordering.
- **Audit trail.** The local hash-chained audit log can be verified at `GET /api/audit/verify`
  and downloaded in full (or filtered by `?event=`) as JSON Lines at `GET /api/audit/export`.
- **Backup and restore.** `avatar backup [--output backup.zip]` snapshots the local database,
  audit log, notes, media and settings into one verified ZIP; `avatar restore --from backup.zip`
  validates every checksum and keeps an existing home aside (`--force`) instead of overwriting it.
- **Integrations.** Signed webhooks with retries and the OpenAPI description live at
  `/api/openapi.json`; an **AG-UI 1.0-compatible SSE bridge** at `POST /api/agui` maps one chat
  turn to `RUN_STARTED → TEXT_MESSAGE_* → RUN_FINISHED` events for external agent UIs.
- **Local analytics you switch on (zero telemetry by default).** The **Analytics** panel counts
  share-page views, embed opens and visitor questions plus live-call minutes, shows top
  questions and per-persona totals, exports CSV and clears all local events. Off by default;
  nothing leaves the machine.
- **Share, export and embed.** Export any conversation as a complete ZIP pack (Markdown, TXT,
  JSON, SRT + WebVTT subtitles, summary, any recorded replies and a manifest), or download
  Markdown, TXT, JSON or subtitle files individually. Create
  read-only share links for conversations or rendered clips with optional password, expiry, view
  limit and revoke — every page carries an **AI-generated content** label. Create **visitor
  channels** and drop `<avatar-stage token="…">` on any website: a text-only, origin-restricted
  chat widget that never exposes prompts, keys or memory, with optional IP/CIDR allowlist,
  per-IP rate limit, concurrency cap and one-click token rotation.
- **An assistant with a human brake.** "Get a task done" personas run on the openJiuwen ReActAgent.
  They can check the current time, search your local notes (read-only, safe), propose saving a
  note, propose deleting a note, or propose a local reminder (**Tasks**). Nothing is saved,
  deleted or scheduled until you press **Approve**, and **Decline** drops it; deletions are marked
  **high risk** and always need approval. You can edit the note text before approving, approvals
  expire and survive API restarts, and every decision is recorded in a hash-chained **Audit** log.
  Saved notes live in `~/.avatar/notes` and can be reviewed or deleted from **Notes**; due
  reminders appear as a dismissible banner in the studio.
- **Made for phones too.** Avatar is an installable PWA with a manifest, generated icons and an
  offline app shell: install it from the browser, keep your draft while offline, and pick up where
  you left off. Hosted instances can switch on optional accounts (`AVATAR_AUTH_MODE=accounts`) and
  rate limiting; local mode stays account-free.
- **Edit persona, shape the relationship.** Rename a persona, change its type, language, voice or
  instructions, swap its photo, update its voice sample, and curate memory notes — notes you add
  are always included when the persona replies. For companions and coaches, durable facts from
  chats appear as **proposed memories** in the persona studio: nothing is saved until you press
  **Accept**, **Edit** then accept, or **Forget**; accepted facts keep their source quote and are
  part of the same editable, deletable memory list.
- **Text-only? Still useful.** Without a GPU worker, Avatar is a clean private chat studio with
  four personas, memory notes and your choice of model. Voice, video and Presenter features stay
  off instead of pretending.

## See it in action

![Avatar studio showing the host persona Michael with a face, a spoken reply in progress, voice picker, Presenter studio, Notes and the Self-hosted demo badge](docs/assets/studio-demo.jpg)

*The night studio with a real face and a live spoken reply: pick a voice, edit the persona, open
Presenter studio or Notes, and watch the state move from Synthesizing voice… to Speaking….*

<p align="center">
  <img src="docs/assets/video-reply-demo.gif" alt="A short lip-synced video reply: the host Michael speaks the greeting with synchronized lips and facial motion" width="72%" />
</p>

*A **Video reply** rendered by MuseTalk from the persona's photo and a Qwen3-TTS voice — the same
renderer powers Presenter studio. [Download the MP4](docs/assets/video-reply-demo.mp4).* 

<p align="center">
  <img src="docs/assets/persona-studio.jpg" alt="Create a persona dialog with photo upload, a voice sample field and consent checkbox, name and language fields, and four persona type cards: Just talk, Practice &amp; feedback, Get a task done, and Speak or present." width="82%" />
</p>

*Create someone new in a minute: a photo, an optional voice sample with consent, and four
plain-language persona types. Instructions are optional — no prompt engineering required.*

![How a reply comes together: talk or type, a persona replies using memory and approved tools, the answer is spoken aloud with a preset or cloned voice, and it can appear as a lip-synced video or a presenter MP4](docs/assets/reply-pipeline.svg)

*A reply can stay in text or go all the way to speech, a lip-synced video or a downloadable
presenter clip — whichever parts of the stack you have running.*

## Quickstart

A hosted demo runs behind Basic Auth on the project's GPU server. The steps below give you the same
studio on your own machine.

### 1. Run the studio on your laptop

Text chat works with no GPU and no API key. You need **Python 3.11+** and **Node.js 20+**.
Commands are shown for PowerShell on Windows; on macOS or Linux use the equivalent
`python -m venv .venv`, `source .venv/bin/activate`, and `pip install` commands.

```powershell
git clone https://github.com/michaelatamuk/avatar.git
cd avatar

# Terminal 1 — backend (from the repo root)
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\avatar.exe serve          # http://127.0.0.1:8787  (API reference at /docs)

# Terminal 2 — web studio (from the repo root)
cd web
npm install
npm run dev                               # http://127.0.0.1:5173
```

Open **http://127.0.0.1:5173**, pick Nova and say hello. Out of the box a deterministic offline
mock model answers, so you can explore the studio without a key or a network connection.

Prefer a single URL? Build the studio once with `npm run build` in `web/`, then start the backend
with `avatar.exe serve --web-dist ..\web\dist` and open http://127.0.0.1:8787.

### 2. Connect a real model

Copy [`.env.example`](.env.example) to `backend/.env` (or set environment variables) and point
Avatar at any OpenAI-compatible API or a local Ollama model. Restart the backend after changing
environment variables.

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

Speech recognition, speech synthesis and lip-sync run in a separate worker on a machine with an
NVIDIA GPU. On that machine, from `worker/`:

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
load them when the worker starts instead. Every option is listed in
[`worker/.env.example`](worker/.env.example).

### 4. Add lip-synced video and Presenter studio (optional)

Lip-synced video uses MuseTalk 1.5 in its own Python 3.10 environment, separate from the worker.
On the GPU machine, from the repo root:

```bash
bash deploy/setup-musetalk.sh             # installs MuseTalk and its weights (~5.5 GB, not in the repo)
bash deploy/avatar-musetalk-start.sh      # persistent renderer on 127.0.0.1:8794
```

Then add `AVATAR_WORKER_MUSETALK_SERVER_URL=http://127.0.0.1:8794` (and optionally
`AVATAR_WORKER_MUSETALK_DIR`) to `worker/.env` and restart the worker. Because the persistent
renderer loads the model once, a short video reply takes about 13 seconds instead of roughly 24.

[`deploy/avatar-worker-start.sh`](deploy/avatar-worker-start.sh) and
[`deploy/avatar-api-start.sh`](deploy/avatar-api-start.sh) wrap the worker and backend for Linux
hosts, including serving the built studio from the backend. There is no Docker Compose file yet —
packaging is on the [roadmap](docs/roadmap.md).

### 5. Turn on assistant tools (optional)

Tools in the "Get a task done" mode need the optional openJiuwen runtime and a real
OpenAI-compatible model (not the mock). In `backend/`:

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[agent]"
```

Configure the model as in step 2, restart the backend, and open a conversation with Atlas. Ask for
the current time, or say "Save a note: buy milk and call mom" — Avatar pauses at an approval card
until you choose **Approve** or **Decline**.

## Check your setup

After configuring `.env` (or whenever something looks off), run the built-in doctor:

```powershell
.\backend\.venv\Scripts\avatar.exe doctor          # human-readable checks
.\backend\.venv\Scripts\avatar.exe doctor --json   # machine-readable report
.\backend\.venv\Scripts\avatar.exe doctor --no-probe  # skip network probes
```

It checks writable storage, free disk space and SQLite, LLM configuration and the egress
allowlist, hosted-mode auth/rate-limit settings, GPU worker health and model readiness (with the
worker token), optional JiuwenSwarm reachability, and runs an `nvidia-smi` VRAM preflight
(~10 GB recommended for voice, ~17 GB for voice + lip-sync). The same report is available from
`GET /api/doctor?probe=true|false`.

## Privacy & consent

Avatar works with faces and voices, so privacy is a product feature, not a setting buried in a
menu.

- **Your data stays home.** Personas, conversations, memory notes, photos, voice samples and
  rendered videos live in `~/.avatar` (or wherever you point `AVATAR_HOME`). No telemetry, no
  analytics, no hidden outbound requests — the only external call is to the model provider you
  configure, plus your own GPU worker.
- **Consent before cloning.** A custom voice sample is accepted only with an explicit "this is my
  voice or I have permission" confirmation. The consent record is stored with the sample, and you
  can replace, remove or delete it at any time. Please don't clone voices you don't own or have
  permission to use.
- **You approve actions.** Assistant tools that change something, such as saving a note, pause and
  ask. Avatar never approves on your behalf. Saved notes are easy to review and delete.
- **Keys stay out of the repo.** Provider keys come from environment variables or a git-ignored
  `.env`, are never written to the database, and are never echoed in logs.
- **Be straight about AI.** Lip-synced videos and cloned voices are AI-generated — label them where
  people might reasonably assume otherwise. Hosted deployments should sit behind HTTPS and access
  control.
- **Wellbeing by design.** Companion and coach chats have a **Real talk** switch for a plain,
  out-of-character reply with no role-play or pressure, and after two hours of continuous chat a
  gentle, non-blocking break reminder appears. Messages that explicitly mention self-harm surface a
  localized support card with crisis lines (988, Samaritans, 12356, 112) and never auto-extract
  memory or run tools on that turn. This is a supportive aid, not therapy or emergency care.
- **Optional cloud redaction.** Set `AVATAR_REDACT_CLOUD=true` to strip obvious API keys/tokens and
  payment-card numbers from the copy sent to an external model provider; your local transcript is
  unchanged.
- **Forget by scope, with a receipt.** The **Privacy** panel shows what is stored for a persona
  (conversations/messages, memories, voice sample + consent, rendered clips, share links) and lets
  you forget each scope separately with a two-step confirmation. Every deletion returns a
  timestamped, downloadable receipt and is recorded in the local audit log; revoking a voice clone
  also deletes clips rendered with it. Deleting the whole persona removes everything including its
  photo.
- **Data archive and deletion report.** The same panel offers a one-click ZIP copy of everything
  stored on this machine (personas, chats, memories and provenance, notes, tasks, knowledge
  documents, consents, channels/shares metadata, settings, audit log and persona media; API keys,
  tokens, password hashes and signing keys are excluded) and a JSON **deletion report** that lists
  deletion events and verifies the audit hash chain.
- **"Look at this" never keeps your images.** Attach one image with **Look** and tick explicit
  consent: the image is sent once to the configured vision model, never written to disk or the
  database, and the panel auto-clears after the reply. Without a vision model configured the
  button is hidden; the vision description is treated as untrusted text and prompt-injection
  screened before it reaches the persona. The same egress allowlist and receipts apply.

More in [docs/security.md](docs/security.md) and [SECURITY.md](SECURITY.md).

## What's next

Avatar **v0.1.0** is the first complete release: M0 Foundation, M1 Voice & Face, M2 Creator &
Modes, M3 openJiuwen agent mode and M4 Public Release are done. See the
[roadmap](docs/roadmap.md) and [CHANGELOG](CHANGELOG.md).

**Beyond v0.1.0**, the full research-backed backlog lives in [docs/plan.md](docs/plan.md). Highlights:

- **Real WebRTC media gateway** with TURN/TLS, streaming lip-sync frames and idle motion — live
  calls today use WebSocket PCM audio with server VAD and barge-in.
- **Consent vault & provenance kit** — layered AI marks, audio watermark, C2PA metadata,
  "How this was made" panel, and revocation that deletes clones and renders.
- **Memory you can inspect** — provenance quotes, candidate facts with Accept/Edit/Forget, and
  opt-in local RAG.
- **More agent reach** — risk-tier policies, MCP tools, background task centre, embeddable
  visitor channels and `<avatar-stage>` SDK.
- **Presenter 2.0 & dubbing**, coach packs, vertical packs (anti-fraud rehearsal, elder
  verification, pronunciation studio, museum docent) and China compliance / dialect support.

## Originality, licensing & clean-room

Avatar is an independent implementation in a crowded category. We do not claim to have invented
talking avatars, voice cloning, memory, presenter videos or tool approvals — those are shared
category patterns. What is original here is Avatar's combination and expression: the four-mode
local-first studio, openJiuwen approvals with a durable hash-chained audit trail, coach scorecards,
Presenter queue/styles/subtitles, our copy, our built-in personas (Nova, Vera, Atlas, Lyra) and our
night-studio design and hero artwork.

We do not copy code, UI, assets, prompts or text from other projects or products. Third-party
libraries and models keep their own licenses and are inventoried in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); the policy is recorded in
[decision 0002](docs/decisions/0002-clean-room-and-licensing.md), and CI runs a trademark/originality
guard over every shipped surface. See [docs/positioning.md](docs/positioning.md) for an honest
"shared practice vs. our own work" comparison.

## Documentation

- [Roadmap](docs/roadmap.md) · [Full research-based plan](docs/plan.md) · [Architecture](docs/architecture.md) · [Security, privacy and safety](docs/security.md) · [Security review & threat model](docs/security-review.md)
- [Benchmarks](docs/benchmarks.md) · [Positioning & originality](docs/positioning.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Clean-room & licensing decision](docs/decisions/0002-clean-room-and-licensing.md)
- [Foundation decisions](docs/decisions/0001-foundation.md) · [Companion face decision](docs/decisions/0003-companion-face.md) · [openJiuwen & JiuwenSwarm integration](docs/integrations/openjiuwen.md) · [Visitor channels & `<avatar-stage>` embed](docs/integrations/embed.md) · [Persona cards & Character Card import](docs/integrations/persona-cards.md) · [Signed webhooks](docs/integrations/webhooks.md) · [Changelog](CHANGELOG.md) · [Release notes v0.1.0](docs/release-notes-v0.1.0.md)
- [Contributing guide](CONTRIBUTING.md) · [Security policy](SECURITY.md) · [Configuration template](.env.example) · [Worker configuration](worker/.env.example)
- Packaging: [Dockerfile](Dockerfile) · [docker-compose.yml](docker-compose.yml) · [Windows installer](install.ps1) · [benchmark script](scripts/benchmark.py) · [SBOM generator](scripts/generate_sbom.py)
- GPU setup scripts: [MuseTalk setup](deploy/setup-musetalk.sh) · [persistent MuseTalk renderer](deploy/avatar-musetalk-start.sh) · [worker start](deploy/avatar-worker-start.sh) · [backend start](deploy/avatar-api-start.sh)
- Repository: [github.com/michaelatamuk/avatar](https://github.com/michaelatamuk/avatar) · API reference: `/docs` on your running backend

## Contributing

Avatar is open source and contributions are welcome — bug reports, docs, persona presets, voice
and video polish, or a new tool with a safe approval flow. Read [CONTRIBUTING.md](CONTRIBUTING.md)
first, and never commit secrets, `.env` files, personal photos, voice samples or generated media.
All contributions must follow the clean-room policy in
[docs/decisions/0002-clean-room-and-licensing.md](docs/decisions/0002-clean-room-and-licensing.md):
original code, assets and copy only, with third-party dependencies declared in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

Apache-2.0. See [LICENSE](LICENSE).

Avatar is an independent open-source project. Third-party models and components it runs — such as
Qwen3-TTS, faster-whisper, MuseTalk and openJiuwen — keep their own licenses.
