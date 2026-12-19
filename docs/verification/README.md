# Verification

How Avatar is checked before and after changes. The architecture maps are in
[ARCHITECTURE.md](../../ARCHITECTURE.md) and [docs/subsystems](../subsystems/README.md).

## Automated checks

| Layer | Command | What it proves |
| --- | --- | --- |
| Backend unit/API | `cd backend && pytest` | 290+ tests: API contracts, safety policies, storage, media stubs, plan progress guard and feature slices. |
| Backend lint/types | `cd backend && ruff check . && mypy src` | Style, imports, typing with `disallow_untyped_defs`. |
| Worker | `cd worker && pytest && ruff check . && mypy src` | Engine adapters, worker API, lipsync validation, config. |
| Web | `cd web && npm test && npm run build` | Vitest formatting/speech tests, TypeScript check and production bundle. |
| Originality | `python scripts/check_originality.py` | Peer product names never appear on shipped surfaces; research citations stay in allowlisted docs. |
| Plan guard | `pytest tests/test_plan_progress.py` | Completed backlog items are backed by shipped files and evidence. |

## Contract tests for optional media

Optional pieces cannot assume hardware is present in CI, so they are tested behind explicit
contracts:

- `media_gateway.py` uses a fake answer engine for offer/DataChannel/pacing/PLI tests; the
  standalone app returns 503 without an engine.
- `voice_qa.py`, `streaming_tts.py`, `turn_taking.py`, `streaming_lipsync.py` and `avatar_engines.py`
  use deterministic WAV fixtures, fake HTTP clients and fake sockets.
- `obs_control.py` tests use a scripted WebSocket transport for challenge/salt auth, scenes and
  failures.
- `sandbox.py`, `browser_automation.py`, `kiosk.py` and `wechat_bridge.py` test policy, limits,
  approval tokens, state expiry and legal gating without launching external runtimes.

## Live checks on a deployed instance

After deploying an API or web change, verify from the operator machine (or Playwright):

1. `GET /api/health` and `GET /api/health/ready` return `ok` / 200.
2. Studio loads with the new bundle hash; a text turn returns a reply; mobile viewport shows a
   full-width composer field and icon tools.
3. Voice path (when worker is configured): `POST /api/tts` returns WAV; browser plays it and
   **Play reply** works; live call streams PCM frames and returns captions.
4. Presenter path (when photo + worker are configured): preview/render completes, `/api/verify`
   accepts the output, AIGC metadata and manifest verify.
5. New feature endpoints answer a smoke request; test records are removed afterwards from the
   home directory or via their delete endpoints.
6. Audit log still verifies (`GET /api/audit/verify`).

## Benchmarks and latency

- `scripts/benchmark.py` records health, TTS, lipsync and end-to-end timings for a running
  instance; numbers live in [docs/benchmarks.md](../benchmarks.md) and
  [docs/benchmarks-latest.md](../benchmarks-latest.md).
- Live call publishes stop-to-speech p50/p95 at `/api/live/turn-metrics` against the 1.2 s target.
- Opt-in turn spans (`/api/traces/turns`) show per-stage durations and gaps from capture to audio
  out; `/traces` is a local viewer and `/api/traces/otlp` exports OTLP JSON.

## Known limits

- OS webview builds (Tauri/Capacitor), Playwright browser execution, OBS/relay processes and TURN
  servers are operator-provided and were not run as part of the default test suite.
- Accessibility conformance is locally reviewed, not independently certified.
- Some backlog items are implemented at the service/API contract level with explicit caveats in
  CHANGELOG and subsystem guides; those caveats are part of the verification record.

## Measurement plan (local-only, opt-in)

**Weekly Completed Outcomes (WCO)** is reviewed from data that never leaves the studio:

- **Source:** local insights are off by default; when the operator enables them, events are
  stored in the local SQLite database (`analytics` service) and exported with `Export CSV` in
  Settings -> Local insights. No telemetry, remote logging or third-party analytics is sent.
- **Outcomes counted per week:** completed Practice sessions with feedback, Presenter clips
  rendered ready, Ask answers with at least one source, Talk conversations with an accepted
  memory (or audio reply), and shared links/embeds opened.
- **Review ritual:** once a week the operator opens Settings -> Local insights (30-day view),
  records counts in their own notes, and marks one thing to keep, change or retire. Nothing is
  uploaded by Avatar.
- **Privacy check:** clearing local events (`Clear local events`) removes every stored event; the
  Settings page explains the off default, and no other product analytics exist in the codebase.
