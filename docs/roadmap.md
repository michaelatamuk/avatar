# Avatar roadmap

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

## M1 — Voice and face

- [ ] GPU worker service with health/capabilities endpoint and queue.
- [ ] faster-whisper STT (streaming/chunked), multilingual (ru/en/zh).
- [ ] Chatterbox Multilingual TTS; voice preset catalog; optional CosyVoice adapter.
- [ ] Voice sample upload with explicit consent record; zero-shot voice cloning.
- [ ] MuseTalk lip-sync worker; real-time frame streaming.
- [ ] WebRTC live call with barge-in and graceful fallbacks.
- [ ] Latency and quality benchmarks on the H100 NVL server.

## M2 — Creator and modes

- [ ] Persona studio: photo cropping/validation, voice recording flow, persona preview.
- [ ] Companion memory: automatic fact extraction with review/forget controls.
- [ ] Coach scenarios: language practice, interview rehearsal, hard conversations, feedback.
- [ ] Presenter: script -> rendered MP4 with subtitles, download/share.
- [ ] Mobile PWA polish: install prompt, safe-area layout, background reconnect.
- [ ] Conversation recordings export.

## M3 — openJiuwen agent mode

- [ ] `OpenJiuwenAgentProvider` with ReActAgent, tools, Confirm/AskUser interrupts.
- [ ] Approval cards in the studio; decisions never auto-approved.
- [ ] JiuwenSwarm session bridge and documented integration contract.
- [ ] Tool sandbox and policy limits; audit log of actions.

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
