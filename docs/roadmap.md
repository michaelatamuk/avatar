# Roadmap

Avatar follows one core with honest milestones: every step is usable on its own, and features that
need GPUs or external services stay optional with explicit unavailable states. The full
research-backed backlog lives in [`plan.md`](plan.md); architecture details live in
[`ARCHITECTURE.md`](../ARCHITECTURE.md) and [`subsystems/`](subsystems/README.md).

## M0 — Foundation (v0.1.0, done)

Public repository structure, FastAPI app factory, SQLite storage, `AVATAR_*` configuration,
persona CRUD with built-in templates, memory notes, conversations and messages, provider layer
(`mock`, OpenAI-compatible, Ollama), responsive React studio, tests/lint/typing and CI.

## M1 — Voice and face (v0.1.0, done)

Token-protected GPU worker (`/health`, `/v1/voices`, `/v1/tts`, `/v1/stt`, `/v1/lipsync`),
faster-whisper STT, Qwen3-TTS presets across ten languages and consented zero-shot clone, browser
chunked speech with prefetch, mic recording, persistent MuseTalk renderer with face cache, video
replies, Presenter studio and live calls over WebSocket PCM with energy endpointing and barge-in.

## M2 — Creator and modes (v0.1.0, done)

Four plain-language modes (companion, coach, assistant, presenter) with built-in Nova, Vera, Atlas
and Lyra, persona editor and importer, memory candidates with provenance, knowledge upload with
FTS5 and optional hybrid embeddings, coach scenarios and scorecards, Presenter drafting/styles,
shares, embeds, webhooks, PWA/offline shell, hosted account mode and rate limits.

## M3 — openJiuwen agent mode (v0.1.0, done)

Assistant mode uses openJiuwen `ReActAgent` on a dedicated loop with safe tools, durable approval
records, approval interrupts and resume, editable note arguments, notes/tasks panels and the
hash-chained audit log. The separately managed JiuwenSwarm service is observed read-only and never
started or modified.

## M4 — Public release (v0.1.0, done)

Docker/compose and Windows installer, deployment scripts, doctor/readiness checks, benchmarks,
SBOM generator, originality guard, accessibility statement, security docs and public demo behind
a reverse proxy and access control.

## Post-0.1 backlog (141 items checked, 0 open)

All items in [`plan.md`](plan.md) are checked and evidence-backed. Since the first release they
added, among others: consent vault and provenance kit (labels, watermark, signed manifest, GB
45438-2025 Annex E AIGC metadata, `/verify`), Presenter previews/segments/translation/brand kit/
export packs, live-call streaming TTS and turn-taking metrics, the WebRTC media-gateway contract
and TURN credential helpers, realtime-shaped adapter, WHEP lanes, OBS WebSocket/WHIP and overlay
scene, pluggable avatar engines with fallback, turn spans and local viewer, device bridge, curator
docent, China vertical packs, Memoir Studio, parent-voice storybook, reminiscence companion,
role-play, tabletop, drama pack, human-puppet page, outcome metrics, child-safety dashboard,
estate controls, wellness claim policy and accessibility conformance page.

Some items are delivered as local service/API contracts with explicit operator steps rather than
bundled runtimes: native WebRTC media-engine binary, TURN relay, WHEP relay, OBS process,
WeChat OAuth callback, Playwright browser runtime, Tauri/Capacitor builds and external ONNX turn
models. These caveats are recorded in the [CHANGELOG](../CHANGELOG.md) and each guide in
[`guides/`](guides/).

## Next: Studio redesign 2026

The next product slice is the GUI/IA overhaul described in full in
[`design/studio-redesign-2026.md`](design/studio-redesign-2026.md): outcome-first Home,
routed Practice / Present / Ask / Studios / Library, persona workspace separated from mode,
Daylight Studio visual language, trust UX at point of decision and Labs & API backstage.
The saved plan includes the critique, audiences, hero journeys, wireframes, migration map,
phased roadmap, metrics and copy rules. The granular execution checklist — slice IDs, exit
gates and traceability to the 36 roadmap epics - is in
[`design/studio-redesign-2026-execution.md`](design/studio-redesign-2026-execution.md).

## Non-goals and boundaries

- Avatar does not operate or modify a separately managed JiuwenSwarm service.
- No telemetry, no hidden cloud calls and no bundled third-party media binaries or model weights
  beyond those explicitly listed in `THIRD_PARTY_NOTICES.md`.
- Synthetic outputs stay labelled; consequential actions always require on-screen human approval.
