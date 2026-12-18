# Changelog

All notable changes to Avatar are documented here. The format follows Keep a Changelog and the
project uses Semantic Versioning.

## [0.1.0-dev] — 2026-12-19

### Added

- Foundation milestone for the new Avatar product: private, self-hosted embodied AI agents.
- FastAPI backend with SQLite storage, settings via `AVATAR_*`, and `avatar serve` CLI.
- Persona library with four built-in modes (companion, coach, assistant, presenter), custom
  personas, memory notes, conversations, messages, and safe custom photo uploads.
- Provider layer: deterministic offline `mock`, OpenAI-compatible endpoints, and Ollama.
- Responsive React studio with a new night-studio visual identity, persona switcher, chat,
  persona creation modal, and mobile layout.
- Apache-2.0 license, architecture/roadmap/security docs, foundation ADR, tests and CI.

### Added in M1 audio slice

- Separate GPU worker (`worker/`) with token-protected FastAPI service, health/voices/TTS/STT
  endpoints, lazy model loading and serialized GPU access.
- Speech recognition with faster-whisper `large-v3` on GPU; direct PyAV decoding for browser
  WebM/Opus uploads; auto language detection.
- Speech synthesis with Qwen3-TTS CustomVoice (`1.7B`, 10 languages, 9 preset voices);
  Chatterbox was evaluated and dropped after poor Russian/Chinese output.
- API proxy endpoints `/api/voice/status`, `/api/tts`, `/api/stt`; `/api/meta` voice capabilities.
- Studio: spoken replies with Voice on/off toggle, speaking status, mic recording and transcript
  editing; mock/real provider and mobile layout preserved.
- Deployment scripts `deploy/avatar-worker-start.sh` and `deploy/avatar-api-start.sh` with CUDA
  library path setup; public demo behind Basic Auth on the H100 server.
- Worker tests and CI job; end-to-end verification in English, Russian and Chinese.
- Optional model preload at worker startup (`AVATAR_WORKER_PRELOAD=1`).
- MuseTalk 1.5 lip-sync integration: `deploy/setup-musetalk.sh`, worker `POST /v1/lipsync`,
  API `POST /api/personas/{id}/video`, and studio `Video reply` playback for personas with a
  custom photo (verified end-to-end on the H100 server, ~20–25 s per short reply). Playback now
  returns to the persona photo when finished or on error.
- Consented voice cloning: `POST/DELETE /api/personas/{id}/voice`, local STT transcription of the
  sample, consent metadata, Qwen3-TTS Base voice clone in worker `/v1/tts` via `reference_audio` +
  `reference_text`, used by TTS and video replies. Verified end-to-end in Russian.
- Voice selector for presets: worker `/v1/voices` (9 Qwen3 voices, male and female) proxied as
  `GET /api/voices`; selectable in the persona creator and studio header; per-persona `voice_id`
  used for TTS and video.
- Chunked speech playlist with prefetch and honest `Synthesizing voice…` / `Speaking…` states;
  fixes long silence on long LLM replies and keeps the composer responsive while speaking.
- User-facing persona type cards (Just talk, Practice & feedback, Get a task done, Speak or
  present) replacing internal mode names in the creator.
- Presenter studio modal: edit a script (seeded from the latest reply), pick a preset voice, render
  a lip-synced MP4 on the GPU worker, preview it and download the file.
- Hosted UI badge now reads "Self-hosted demo" on public hosts and "Local studio" only on
  localhost/127.0.0.1, with a tooltip explaining where data lives.
- Persona editor modal: edit name/tagline/mode/language/instructions/voice, replace photo,
  add/replace/remove custom voice sample, manage memory notes (list/add/delete), delete persona
  with inline confirmation.
- Mode-aware empty-conversation suggestions for companion, coach, assistant and presenter.
- Video replies now cross-fade back to the original photo (360 ms) instead of jumping.
- Presenter AI polish: `POST /api/presenter/draft` rewrites a brief or rough script into 2–5
  speakable sentences using the configured LLM; `✦ Polish with AI` button in Presenter studio.
- Persistent MuseTalk 1.5 renderer server (`deploy/musetalk_server.py`,
  `deploy/avatar-musetalk-start.sh`): models load once at startup, faces are prepared/cached by
  SHA-256, renders are serialized. Worker calls it via `AVATAR_WORKER_MUSETALK_SERVER_URL` (with
  subprocess fallback). Live H100 measurement: short video reply ~13 s (down from ~24 s).
- openJiuwen assistant mode wired in: real `ReActAgent` with `get_current_time` and `save_note`
  tools, `ConfirmInterruptRail` approval flow, dedicated asyncio loop, `/approvals` API and studio
  Approve/Decline card. Optional `agent` extra (`pip install -e ".[agent]"`); scripted real-runtime
  tests + `openjiuwen-contract` CI job. Verified live with DeepSeek; approval required and honoured.
- Saved notes viewer modal in the studio (`Notes` button, `GET /api/notes`, `DELETE /api/notes/{id}`)
  with safe filename validation; assistant starter prompts now include tool examples.
- Approval hardening: configurable TTL (`AVATAR_APPROVAL_TTL_SECONDS`, default 600 s) with
  expiry error and `expires_at` in the approval card; hash-chained append-only audit log
  (`~/.avatar/audit.jsonl`, `AuditLog.verify()`, `GET /api/audit`) recording approval request,
  resolution, expiry and executed tool metadata (no note content); AI badge in the presence footer;
  tests cover hash-chain tamper detection and approval expiry.
- Automatic companion/coach memory extraction (`backend/src/avatar/services/memory.py`): after a real
  LLM reply, a background task extracts up to 2 durable facts, dedupes them against existing
  memories, caps at 40 per persona, and stores them for review/edit/delete in the persona editor.
  Skips mock providers, assistant/presenter modes and `AVATAR_AUTO_MEMORY=false`; never blocks or
  breaks chat. Tests cover parsing, extraction, dedupe and mode gating.
- README rewritten user-first with a new night-studio hero banner, presentation diagram and real
  persona-studio screenshot; architecture/integration docs refreshed for Qwen3-TTS, MuseTalk server,
  openJiuwen agent mode and consent-based cloning.
- `Edit persona` modal, memory notes management, mode-aware starters and per-mode suggestion
  cards; `/api/voices` preset list for male/female voice selection.

### Not yet implemented

- Streaming/chunked TTS, preload/warmup, voice cloning with consent, GPU lip-sync and WebRTC
  live calls (rest of M1).
- Automatic memory extraction, coach scenarios and presenter export (M2).
- openJiuwen agent adapter and JiuwenSwarm bridge (M3).
- Packaging and final public release (M4).
