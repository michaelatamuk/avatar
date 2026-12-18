# Avatar roadmap

> The full prioritized backlog merged from all research agents (open-source architecture deep dive,
> companion/agent UX, commercial & China market, landscape survey) lives in
> [`docs/plan.md`](plan.md).

The user asked for **everything**: all four modes, all audiences, desktop and mobile, custom photos
and voices, openJiuwen integration, public open source, and production-quality engineering. The
strategy is a single core with honest milestones so every step is usable.

## M0 — Foundation (current)

- [x] Public repository structure, docs, security policy, Apache-2.0 license.
- [x] FastAPI app factory, SQLite storage, settings via `AVATAR_*`.
- [x] Persona CRUD, built-in persona templates, custom photo upload.
- [x] Memory notes, conversations, messages, context builder.
- [x] Provider layer: offline `mock`, OpenAI-compatible, Ollama.
- [x] Responsive React studio: stage, chat, persona switching, persona creation.
- [x] Unit/API tests, lint, typing, CI workflow.

## M1 — Voice and face (in progress)

- [x] GPU worker service with health/capabilities endpoint and token auth (loopback).
- [x] faster-whisper STT (`large-v3`, auto language, GPU) with browser WebM/Opus decoding.
- [x] Qwen3-TTS CustomVoice TTS with 10 languages and 9 preset voices (chosen over retired
  Chatterbox which had poor Russian/Chinese quality).
- [x] Browser voice UX: spoken replies, voice on/off toggle, mic recording → transcript.
- [x] API voice proxy endpoints and voice status/capabilities; tests and CI job for worker.
- [x] Deployed public demo behind Basic Auth on the H100 server; EN/RU/ZH verified end-to-end.
- [x] Optional model preload/warmup at worker startup (`AVATAR_WORKER_PRELOAD=1`).
- [x] MuseTalk 1.5 setup script, worker `/v1/lipsync` endpoint and API `/api/personas/{id}/video`
  with browser `Video reply` playback (photo + text → talking-head MP4).
- [x] Chunked browser speech playback with prefetch, honest Synthesizing/Speaking status and
  short first chunks to cut time-to-first-audio.
- [x] Voice sample upload with explicit consent record and local transcription; zero-shot voice
  cloning via Qwen3-TTS Base for spoken and video replies; delete-voice endpoint; consent checkbox
  in the creator.
- [x] Per-persona voice selector (9 Qwen3 preset voices: 4 male, 5 female) in the creator and
  studio header; `GET /api/voices` proxy; preset voice used for TTS and video replies.
- [x] Video reply returns to the original photo when playback ends or errors.
- [x] User-facing persona type cards (Just talk, Practice & feedback, Get a task done,
  Speak or present) with plain-language descriptions.
- [x] Presenter studio: editable script seeded from the latest reply, voice selection, MP4 render,
  preview and download for personas with a photo.
- [x] Persona editor modal: edit fields/mode/voice, replace photo, add/replace/remove custom
  voice, manage memory notes (list/add/delete), delete persona with confirmation.
- [x] Mode-aware quick-start suggestions in an empty conversation.
- [x] Smooth cross-fade from video reply back to the original photo when playback ends or errors.
- [x] Persistent MuseTalk renderer (`deploy/musetalk_server.py` + `deploy/avatar-musetalk-start.sh`):
  models load once, prepared faces cached by content hash; short video reply dropped from ~24 s
  to ~13 s. Worker uses it when `AVATAR_WORKER_MUSETALK_SERVER_URL` is set, with subprocess
  fallback otherwise; tested via unit MockTransport and live on the H100 server.
- [ ] Further latency work: streamed MuseTalk frames/WebRTC video, faster TTS chunking.
- [ ] WebRTC live call with barge-in and latency/quality benchmarks on the H100 NVL server.
- [x] Presenter AI polish: `POST /api/presenter/draft` gives the presenter LLM a brief or rough
  script and returns a short, speakable script; wired into Presenter studio with `✦ Polish with AI`.
- [ ] More presenter options: batch/queue renders, subtitle export, preset script styles.

## M2 — Creator and modes

- [x] Persona editor modal: edit fields/mode/voice, replace photo, add/replace/remove custom voice,
  manage memory notes (list/add/delete), delete persona with confirmation.
- [x] Companion/coach automatic memory: background LLM extraction of up to 2 durable user facts per
  exchange, deduped, capped per persona, with edit/delete in the persona editor; skipped for mock
  providers, assistant/presenter modes and when `AVATAR_AUTO_MEMORY=false`.
- [x] Mode-aware starters and Presenter studio with AI script polish, MP4 render and download.
- [ ] Persona studio polish: photo cropping/validation, in-browser voice recording flow, preview.
- [ ] Coach scenarios: deeper language practice, interview rehearsal, hard conversations with
  rubric and progress history.
- [ ] Presenter: subtitles/SRT, share links, batch renders.
- [ ] Mobile PWA polish: install prompt, safe-area layout, background reconnect.
- [ ] Conversation recordings export.

## M3 — openJiuwen agent mode

- [x] Real openJiuwen `ReActAgent` runtime for assistant-mode personas (optional `agent` extra,
  lazy imports, dedicated asyncio loop for safe interrupt/resume).
- [x] Tools `get_current_time` (safe, no approval) and `save_note` (approval required via
  `ConfirmInterruptRail`) storing markdown notes under `~/.avatar/notes`.
- [x] Scripted real-runtime approval tests (approve → note written, decline → no file, safe tool)
  and CI job `openjiuwen-contract`.
- [x] Studio approval card with explicit Approve / Decline buttons; decisions are never
  auto-approved; API `POST /api/conversations/{id}/approvals`; `capabilities.tools` in `/api/meta`.
- [x] Verified live with DeepSeek on the H100 server: time question answered via tool; note save
  paused for approval, approve wrote the note, no auto-approval.
- [ ] JiuwenSwarm session bridge and documented integration contract.
- [x] Saved notes viewer (`Notes` button in the studio, `GET/DELETE /api/notes`) for notes created
  via approved `save_note` actions; tool-oriented starter prompts for assistant personas.
- [x] Approval expiry (`AVATAR_APPROVAL_TTL_SECONDS`, default 600 s), hash-chained local audit log
  (`~/.avatar/audit.jsonl`, `GET /api/audit`, `AuditLog.verify()`) for requested/resolved/expired
  approvals and executed tools; AI badge in the presence viewport.
- [ ] Tool sandbox/policy expansion, persistent pending approvals across API restarts, audit log UI,
  editable arguments/risk tiers.

## M4 — Public release

- [ ] Auth/accounts for hosted mode; local mode stays account-free.
- [ ] Public demo deployment behind HTTPS and auth; rate limits and content labeling.
- [ ] Packaging: Docker Compose, Windows installer script, PyPI wheel, web static bundle.
- [ ] Security review, threat model, dependency audit.
- [ ] Docs, screenshots, demo scripts, release `v0.1.0`.

## Deliberate non-goals for v1

- Training our own foundation models.
- A marketplace or social network.
- Native iOS/Android binaries before the PWA is solid.
- Storing provider API keys or biometric data in the repository.
