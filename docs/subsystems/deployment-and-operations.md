# Deployment and operations

Avatar has three honest deployment shapes: a solo laptop with text chat and no GPU, a private GPU
host that adds voice and video, and a public demo behind a reverse proxy and access control. All
three run the same API and the same `~/.avatar` layout.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/architecture/10-deployment-dark.svg">
    <img alt="Step 11 deployment topology and ports: default local install with avatar serve on 8787, optional worker on 8793, MuseTalk on 8794, Ollama on 11434 and llama.cpp on 8080; Docker Compose avatar and gpu-profile worker services; service and port table" src="../assets/architecture/10-deployment.svg" width="100%">
  </picture>
</p>

## Processes and ports

| Process | Port | Started by | Notes |
| --- | --- | --- | --- |
| Studio static assets | `5173` dev / `8787` prod | `npm run dev` / API `--web-dist` | Production API serves `web/dist`; dev Vite proxies to API. |
| Avatar API | `127.0.0.1:8787` | `avatar serve` or `deploy/avatar-api-start.sh` | Loopback by default; reverse proxy for HTTPS/auth. |
| GPU worker | `127.0.0.1:8793` | `avatar-worker serve` or `deploy/avatar-worker-start.sh` | Token protected; optional. |
| Persistent lip-sync | `127.0.0.1:8794` | `deploy/avatar-musetalk-start.sh` | MuseTalk model + face cache; optional. |
| Reverse proxy | `443`/custom | operator (e.g. Caddy/nginx) | TLS termination, optional Basic Auth/accounts, public route allowlist. |
| Optional services | operator | - | TURN relay, WHEP relay, OBS WebSocket, external HTTP avatar engine, realtime provider. |

Avatar never starts, restarts or modifies the separately managed JiuwenSwarm service.

## Configuration groups (`AVATAR_*`)

Settings are Pydantic settings loaded from environment or `.env` (see `.env.example` and
[reference.md](../reference.md) for the full table).

- **Core** — `AVATAR_HOME`, `AVATAR_LLM_PROVIDER` (`mock|openai|ollama`), base URL/key/model,
  temperature, timeout, `AVATAR_WEB_DIST`, CORS origins.
- **Assistant** — `ASSISTANT_RUNTIME`, `APPROVAL_TTL_SECONDS`, `ALLOWED_TOOLS`, `AUTO_MEMORY`,
  `MEMORY_PROPOSALS`.
- **Media** — `WORKER_URL`, `WORKER_TOKEN`, `WORKER_TIMEOUT_SECONDS`, live VAD thresholds,
  `FFMPEG_PATH`, `BRAND_FONT_PATH`, `AIGC_PRODUCER`, embedding endpoint/model/key.
- **Safety & hosted** — `AUTH_MODE`, `REGISTRATION_OPEN`, `SESSION_TTL_HOURS`,
  `RATE_LIMIT_REQUESTS`, `RATE_LIMIT_WINDOW_SECONDS`, `REDACT_CLOUD`, `MODERATION_ENABLED`,
  `MODERATION_BLOCKLIST`, `EGRESS_ALLOWLIST`, upload/message limits.
- **Optional services** — `SWARM_URL/TOKEN/MODEL`, `VISION_*`, `MCP_TIMEOUT_SECONDS`,
  `WEBHOOK_TIMEOUT_SECONDS`, `AVATAR_TURN_URLS/SECRET/TTL`, `AVATAR_SANDBOX_*`,
  `AVATAR_AVATAR_ENGINE_URL/TOKEN`, `AVATAR_WRTC_BINARY`, `AVATAR_WHEP_*`, `AVATAR_WECHAT_*`,
  `AVATAR_WELLNESS_ALLOWED_STATES`.

## Reverse proxy and public routes

In a hosted deployment the proxy terminates TLS and optionally performs Basic Auth or forwards to
the account mode. The following paths may bypass Basic Auth because they use their own scoped
tokens or are intentionally public pages:

`/embed.js`, `/embed/*`, `/api/embed/*`, `/share/*`, `/api/share/*`, `/verify`, `/verify/*`,
`/api/verify`, `/assets/*`, `/favicon.svg`, `/manifest.webmanifest`, `/apple-touch-icon.png`,
`/icon-192.png`, `/icon-512.png`, `/sw.js`.

Studio routes, `/api/*` (except embed/share/verify/public POSTs), `/kiosk`, `/overlay`, `/puppet`,
`/traces`, `/accessibility` stay behind the normal login policy. Upload limits, per-IP rate limits
and embed channel limits are enforced by the API as well.

## Deployment shapes

1. **Solo local** — Python 3.11+, Node 20+; `avatar serve` + `npm run dev` or built `web/dist`.
   Default offline mock LLM or local Ollama; no GPU needed; data stays in `~/.avatar`.
2. **Private GPU host** — API + built studio behind HTTPS/auth; worker + persistent MuseTalk on
   the same or private network; optional external engine adapter; `doctor` checks VRAM readiness.
3. **Docker Compose** — `docker compose up -d --build` starts the API (port bound to
   `127.0.0.1:8787`, volume `avatar-data:/data`); `--profile gpu` adds the worker container.
   Copy `.env.example` to `.env` first; put a reverse proxy in front for TLS.

Desktop/mobile shells live in `shells/tauri` and `shells/capacitor` and reuse the PWA. They are
scaffolds: builds, signing keys, updater public key and OS webview testing remain operator tasks;
`GET /api/shells/config` reports honest `build_verified: false`.

## Operations and diagnostics

- **Health** — `GET /api/health` (liveness/provider), `GET /api/health/ready` (database, home,
  disk: 200/503).
- **Doctor** — `avatar doctor [--json] [--no-probe]` or `GET /api/system/doctor` checks writable
  storage, disk, SQLite, LLM/egress config, auth/rate-limit settings, worker/worker models,
  optional JiuwenSwarm reachability and `nvidia-smi` VRAM preflight.
- **Audit** — `GET /api/audit/verify`, `/api/audit/export`, `/api/audit/events`, `/api/audit?event=`.
- **Backup/restore** — `avatar backup [--output]`, `avatar restore --from ... [--force]`.
- **Observability** — opt-in turn spans at `/traces` (`/api/traces/*`) with p50/p95 per pipeline
  stage and OTLP/JSON export; live stop-to-speech metrics at `/api/live/turn-metrics`; local
  outcome metrics at `/api/outcomes/*`; benchmarks in `docs/benchmarks.md`.
- **Benchmarks** — `scripts/benchmark.py` measures first-audio, TTS, lip-sync and end-to-end
  latencies against a running instance; latest numbers are in `docs/benchmarks-latest.md`.
- **Originality guard** — `scripts/check_originality.py` scans shipped surfaces for peer names.
- **SBOM** — `scripts/generate_sbom.py` builds a dependency inventory when packaging releases.

## Release checklist

1. Backend: `ruff check .`, `mypy src`, `pytest`.
2. Worker: `pytest`, `ruff`, `mypy` in `worker/`.
3. Web: `npm test`, `npm run build` (runs `tsc --noEmit`).
4. Originality guard: `python scripts/check_originality.py`.
5. `avatar doctor` on the target host; smoke-test `/api/health`, `/api/health/ready`, studio, a
   text turn, optional voice and `/verify`.
6. `avatar backup` before upgrades; restore path tested on a non-production home.
