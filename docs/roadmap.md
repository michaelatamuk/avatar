# Avatar roadmap

> The full prioritized backlog merged from all research agents lives in
> [`docs/plan.md`](plan.md). Originality and clean-room rules are in
> [`decisions/0002-clean-room-and-licensing.md`](decisions/0002-clean-room-and-licensing.md) and
> [`positioning.md`](positioning.md).

The user asked for **everything**: all four modes, all audiences, desktop and mobile, custom photos
and voices, openJiuwen integration, public open source, and production-quality engineering. The
strategy is a single core with honest milestones so every step is usable. v0.1.0 closes M0–M4 for
the first release; deeper ideas continue in `docs/plan.md`.

## M0 — Foundation (done)

- [x] Public repository structure, docs, security policy, Apache-2.0 license.
- [x] FastAPI app factory, SQLite storage, settings via `AVATAR_*`.
- [x] Persona CRUD, built-in persona templates, custom photo upload.
- [x] Memory notes, conversations, messages, context builder.
- [x] Provider layer: offline `mock`, OpenAI-compatible, Ollama.
- [x] Responsive React studio: stage, chat, persona switching, persona creation.
- [x] Unit/API tests, lint, typing, CI workflow.

## M1 — Voice and face (done in v0.1.0)

- [x] GPU worker service with health/capabilities endpoint and token auth (loopback).
- [x] faster-whisper STT (`large-v3`, auto language, GPU) with browser WebM/Opus decoding.
- [x] Qwen3-TTS CustomVoice TTS with 10 languages and 9 preset voices (selected after comparing
  local TTS engines for Russian and Chinese quality).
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
- [x] Video reply returns to the original photo when playback ends or errors (smooth cross-fade).
- [x] User-facing persona type cards (Just talk, Practice & feedback, Get a task done,
  Speak or present) with plain-language descriptions.
- [x] Presenter studio: editable script seeded from the latest reply, voice selection, MP4 render,
  preview and download for personas with a photo; **✦ Polish with AI** drafting (`POST
  /api/presenter/draft`) with seven script styles.
- [x] Persona editor modal: edit fields/mode/voice, replace photo, add/replace/remove custom
  voice, manage memory notes (list/add/delete), delete persona with confirmation.
- [x] Mode-aware quick-start suggestions and coach scenario cards in an empty conversation.
- [x] Persistent MuseTalk renderer (`deploy/musetalk_server.py` + `deploy/avatar-musetalk-start.sh`):
  models load once, prepared faces cached by content hash; worker uses it when
  `AVATAR_WORKER_MUSETALK_SERVER_URL` is set, with subprocess fallback otherwise.
- [x] Latency work: chunked browser TTS with prefetch and audio-first live-call playback;
  `scripts/benchmark.py` + [`docs/benchmarks.md`](benchmarks.md) on H100 NVL. Streaming MuseTalk
  frames and WebRTC video are tracked as A1/A4 in `docs/plan.md`.
- [x] Live call mode with barge-in: WebSocket PCM16 16 kHz streaming, server energy VAD, barge-in
  cancels thinking/speaking turns, interrupted turns are not persisted, live captions, mute and
  end-call controls (`/api/conversations/{id}/live`). A full WebRTC media gateway with TURN/ICE is
  the next transport step in `docs/plan.md` A1/A2.
- [x] More presenter options: batch/queue renders (`/api/presenter/jobs`, `/batch`), SRT/VTT
  subtitle export, preset script styles and read-only share links for clips.

## M2 — Creator and modes (done in v0.1.0)

- [x] Persona editor modal and **Persona Studio polish**: client-side photo validation and square
  crop, in-browser voice recording, voice preview, preset voice picker, memory management.
- [x] Companion/coach automatic memory: background LLM extraction of up to 2 durable user facts per
  exchange, deduped, capped per persona, editable/deletable; skipped for mock,
  assistant/presenter and `AVATAR_AUTO_MEMORY=false`.
- [x] **Coach scenarios:** five scenario packs (café order, directions, interview, hard
  conversation, pitch) with rubrics and starters; scorecards with evidence quotes and
  deterministic fallback (`POST /api/coach/conversations/{id}/feedback`); progress history
  (`GET /api/coach/sessions`, coach feedback modal).
- [x] Presenter studio with AI polish, MP4 render and download, script styles, subtitles/SRT/VTT,
  share links and batch/queue renders.
- [x] Mobile PWA polish: web manifest, icons, service worker offline shell, safe-area layout,
  install prompt and offline banner.
- [x] Conversation recordings export: Markdown, plain text and JSON (`GET
  /api/conversations/{id}/export?format=md|json|txt`).

## M3 — openJiuwen agent mode (done in v0.1.0)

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
- [x] Saved notes viewer (`Notes` button in the studio, `GET/DELETE /api/notes`) for notes created
  via approved `save_note` actions; tool-oriented starter prompts for assistant personas.
- [x] Approval expiry (`AVATAR_APPROVAL_TTL_SECONDS`, default 600 s), hash-chained local audit log
  (`~/.avatar/audit.jsonl`, `GET /api/audit`, `AuditLog.verify()`) for requested/resolved/expired
  approvals and executed tools, audit viewer modal; AI badge in the presence viewport.
- [x] **Durable approvals & tool policy:** `approval_records` persist pending requests across API
  restarts (approved records recover and execute policy-checked `save_note`), editable arguments
  before approval, risk tiers (`safe` / `confirm`), tool allowlist (`AVATAR_ALLOWED_TOOLS`).
- [x] **JiuwenSwarm bridge:** opt-in `/api/swarm/status` and `/api/swarm/chat` forwarding to a
  separately running JiuwenSwarm service (never started/restarted/modified by Avatar) with
  metadata-only audit events and a documented contract in `docs/integrations/openjiuwen.md`.
- [ ] Deeper JiuwenSwarm session observation / task monitoring and richer remote-approval UI
  (tracked in `docs/plan.md` B6).

## M4 — Public release (v0.1.0)

- [x] Auth/accounts for hosted mode (`AVATAR_AUTH_MODE=accounts`, PBKDF2-SHA256 sessions, HttpOnly
  cookies, owner bootstrap, registration switch); local mode stays account-free; login/register
  screen and sign-out in the studio.
- [x] Public demo deployment behind HTTPS and Basic Auth; AI badge/labels; per-IP rate limiting
  (`AVATAR_RATE_LIMIT_REQUESTS`, enabled on the demo) and `Retry-After` responses.
- [x] Packaging: multi-stage `Dockerfile` (API + web), `Dockerfile.worker`, `docker-compose.yml`
  (`gpu` profile), `install.ps1`, PyPI wheel `avatar-runtime` build, static web bundle.
- [x] Security review, threat model and dependency audit ([`docs/security-review.md`](security-review.md));
  clean-room/licensing policy, [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md),
  [`docs/positioning.md`](positioning.md) and `scripts/check_originality.py` CI guard.
- [x] Docs, README hero (`banner-hero-v2.jpg`), screenshots, benchmark results
  ([`docs/benchmarks.md`](benchmarks.md)), CHANGELOG and release `v0.1.0` tag.
- [ ] Next: the research-backed backlog in [`docs/plan.md`](plan.md) — realtime WebRTC turn-taking,
  consent vault & provenance/C2PA, memory screen with provenance, MCP/tool bridge, embeds/widgets,
  Presenter 2.0/dubbing, vertical packs, China compliance and more.

## Deliberate non-goals for v1

- Training our own foundation models.
- A marketplace or social network.
- Native iOS/Android binaries before the PWA is solid.
- Storing provider API keys or biometric data in the repository.
- Copying code, UI, assets or branding from other products; see decision 0002.
