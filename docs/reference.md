# Reference

Configuration, CLI commands, public API groups and local layout. For the architecture story start
at [ARCHITECTURE.md](../ARCHITECTURE.md); for deep dives see
[subsystems/README.md](subsystems/README.md).

## Environment (`AVATAR_*`)

The API loads settings from environment variables or `.env` in the backend working directory
(`backend/src/avatar/config.py`). Full commented template: [.env.example](../.env.example).
Worker settings use the `AVATAR_WORKER_*` prefix; template: [worker/.env.example](../worker/.env.example).

| Variable | Default | What it controls |
| --- | --- | --- |
| `AVATAR_HOME` | `~/.avatar` | Single home directory for database, media, notes, renders, audit and feature stores. |
| `AVATAR_LLM_PROVIDER` | `mock` | `mock`, `openai`/`openai-compatible` or `ollama`. |
| `AVATAR_LLM_BASE_URL` / `_API_KEY` / `_MODEL` | empty | Provider endpoint, key (never commit) and model. |
| `AVATAR_LLM_TEMPERATURE` / `_TIMEOUT_SECONDS` | `0.7` / `60` | Sampling and HTTP timeout. |
| `AVATAR_ASSISTANT_RUNTIME` | `openjiuwen` | Assistant tool runtime; falls back to plain chat when unavailable. |
| `AVATAR_APPROVAL_TTL_SECONDS` | `600` | Lifetime of pending tool/action approvals. |
| `AVATAR_ALLOWED_TOOLS` | empty | Optional comma-separated extra allowlist. |
| `AVATAR_AUTO_MEMORY` / `AVATAR_MEMORY_PROPOSALS` | `true` / `true` | Auto-memory extraction and candidate mode. |
| `AVATAR_WORKER_URL` / `_TOKEN` / `_TIMEOUT_SECONDS` | empty / empty / `180` | Optional GPU worker connection. |
| `AVATAR_LIVE_VAD_THRESHOLD` | `220` | Live-call energy floor for speech detection. |
| `AVATAR_LIVE_SILENCE_MS` / `_MIN_SPEECH_MS` / `_MAX_UTTERANCE_MS` | `800` / `200` / `15000` | Live endpointing windows; every utterance keeps a 450 ms pre-roll. |
| `AVATAR_SWARM_URL` / `_TOKEN` / `_MODEL` / `_TIMEOUT_SECONDS` | empty | Optional read-only JiuwenSwarm bridge; never started or modified by Avatar. |
| `AVATAR_MCP_TIMEOUT_SECONDS` / `AVATAR_WEBHOOK_TIMEOUT_SECONDS` | `10` / `5` | Outbound connector/delivery timeouts. |
| `AVATAR_VISION_MODEL` / `_BASE_URL` / `_API_KEY` / `_TIMEOUT_SECONDS` | empty / `60` | One-shot vision model; empty model disables Look unless mock. |
| `AVATAR_REDACT_CLOUD` | `false` | Strip keys/tokens/card numbers before external LLM calls. |
| `AVATAR_MODERATION_ENABLED` / `_BLOCKLIST` | `true` / empty | Moderation gate and custom phrases. |
| `AVATAR_EGRESS_ALLOWLIST` | empty | Comma-separated host allowlist (`*.example.com` wildcard); empty allows configured targets. |
| `AVATAR_AUTH_MODE` / `_REGISTRATION_OPEN` / `_SESSION_TTL_HOURS` | `local` / `true` / `168` | Local account-free or hosted accounts. |
| `AVATAR_RATE_LIMIT_REQUESTS` / `_WINDOW_SECONDS` | `0` / `60` | Hosted per-IP API rate limit (0 disables). |
| `AVATAR_MAX_UPLOAD_BYTES` / `_MAX_AUDIO_UPLOAD_BYTES` | 8 MiB / 25 MiB | Upload caps. |
| `AVATAR_MAX_MESSAGE_CHARS` / `_CONTEXT_MESSAGES` | `8000` / `20` | Chat bounds and history window. |
| `AVATAR_FFMPEG_PATH` / `AVATAR_BRAND_FONT_PATH` | empty | Optional binary/font paths (auto-detected). |
| `AVATAR_AIGC_PRODUCER` | `Avatar self-hosted` | Producer name written into AIGC metadata. |
| `AVATAR_EMBEDDING_URL` / `_MODEL` / `_API_KEY` | empty / `qwen3-embedding:0.6b` | Optional local embeddings; empty keeps FTS5 only. |
| `AVATAR_WEB_DIST` | unset | Built web directory served by the API. |
| `AVATAR_CORS_ORIGINS` | local Vite origins | Studio CORS allowlist. |

Additional optional integrations are configured through their own environment variables and default
to disabled/unconfigured:

- **TURN** - `AVATAR_TURN_URLS`, `AVATAR_TURN_SECRET`, `AVATAR_TURN_TTL_SECONDS` (60-3600),
  `AVATAR_TURN_REALM`.
- **Avatar engines** - `AVATAR_AVATAR_ENGINE_URL`, `AVATAR_AVATAR_ENGINE_TOKEN`,
  `AVATAR_AVATAR_ENGINE_TIMEOUT`.
- **Media engine** - `AVATAR_WRTC_BINARY`.
- **MCP sandbox** - `AVATAR_SANDBOX_CONTAINER_GATEWAY_URL`, `AVATAR_SANDBOX_MICROVM_URL`.
- **WeChat bridge** - `AVATAR_WECHAT_APP_ID`, `AVATAR_WECHAT_APP_SECRET`,
  `AVATAR_WECHAT_REDIRECT_URI`, `AVATAR_WECHAT_MINI_APP_ID`, `AVATAR_WECHAT_LEGAL_CONFIRMED=1`.
- **Wellness state gate** - `AVATAR_WELLNESS_ALLOWED_STATES` (comma-separated two-letter codes).

## CLI

```bash
avatar serve [--host 127.0.0.1] [--port 8787] [--home PATH] [--web-dist PATH] [--log-level info]
avatar doctor [--json] [--no-probe]
avatar backup [--output PATH] [--home PATH]
avatar restore --from backup.zip [--home PATH] [--force]
avatar version
```

Worker: `avatar-worker serve [--device cuda|cpu]` (see `worker/src/avatar_worker/cli.py`).
Deployment scripts: `deploy/avatar-api-start.sh`, `deploy/avatar-worker-start.sh`,
`deploy/avatar-musetalk-start.sh`, `deploy/setup-musetalk.sh`.

## API map

The live OpenAPI document is `/api/openapi.json` (Swagger UI at `/docs`). 324 routes are grouped:

| Area | Prefix | Guide |
| --- | --- | --- |
| Health, meta, capabilities, providers | `/api/health`, `/api/meta`, `/api/capabilities`, `/api/providers/presets`, `/api/system/doctor` | [api-server.md](subsystems/api-server.md) |
| Auth | `/api/auth/*` | [api-server.md](subsystems/api-server.md) |
| Personas, voice, likeness | `/api/personas/*`, `/api/voices`, `/api/voice/status` | [web-studio.md](subsystems/web-studio.md), [voice-and-media.md](subsystems/voice-and-media.md) |
| Conversations, chat, look, approvals, live | `/api/conversations/*`, `/api/conversations/{id}/live` (WS) | [conversation-engine.md](subsystems/conversation-engine.md) |
| Knowledge, memories | `/api/personas/{id}/knowledge/*`, `/api/personas/{id}/memories*` | [conversation-engine.md](subsystems/conversation-engine.md) |
| Coach, learning, outcomes | `/api/coach/*`, `/api/outcomes/*` | [conversation-engine.md](subsystems/conversation-engine.md) |
| Presenter, media exports | `/api/presenter/*`, `/api/presenter/export` | [presenter-and-provenance.md](subsystems/presenter-and-provenance.md) |
| Provenance, verification | `/api/presenter/jobs/{id}/provenance`, `/api/verify` | [presenter-and-provenance.md](subsystems/presenter-and-provenance.md) |
| Shares, channels, embed | `/api/shares/*`, `/api/channels/*`, `/api/embed/*` | [integrations-and-packs.md](subsystems/integrations-and-packs.md) |
| MCP, sandbox, AG-UI | `/api/mcp/*`, `/api/agui` | [integrations-and-packs.md](subsystems/integrations-and-packs.md) |
| Realtime, WebRTC contract, TURN, media engine | `/api/realtime/*`, `/api/webrtc/*` | [voice-and-media.md](subsystems/voice-and-media.md) |
| Live lipsync / turn taking | `/api/live/*` | [voice-and-media.md](subsystems/voice-and-media.md) |
| OBS, WHEP, overlay scene, meeting kit | `/api/presenter/obs/*`, `/api/presenter/whep/*`, `/api/presenter/overlay-scene`, `/api/presenter/meeting-kit` | [integrations-and-packs.md](subsystems/integrations-and-packs.md) |
| Memoir, storybook, estate | `/api/memoir/*`, `/api/storybook/*` | [integrations-and-packs.md](subsystems/integrations-and-packs.md) |
| Reminiscence, roleplay, tabletop, drama, docent, China packs | `/api/reminiscence/*`, `/api/roleplay/*`, `/api/tabletop/*`, `/api/presenter/drama/*`, `/api/docent/*`, `/api/china-packs/*` | [integrations-and-packs.md](subsystems/integrations-and-packs.md) |
| Devices, kiosk, WeChat, puppet | `/api/devices/*`, `/api/kiosk/*`, `/api/wechat/*`, `/api/puppet/*` | [integrations-and-packs.md](subsystems/integrations-and-packs.md) |
| Browser automation policy | `/api/browser/*` | [integrations-and-packs.md](subsystems/integrations-and-packs.md) |
| Trust, wellbeing, compliance, child safety | `/api/wellness/*`, `/api/wellbeing/*`, `/api/compliance/*`, `/api/child-safety/*`, `/api/audit/*`, `/api/data/*` | [trust-and-safety.md](subsystems/trust-and-safety.md) |
| Journal, temporal facts, notes, tasks | `/api/journal/*`, `/api/temporal-facts/*`, `/api/notes/*`, `/api/tasks/*` | [conversation-engine.md](subsystems/conversation-engine.md) |
| Traces, analytics, webhooks, backup | `/api/traces/*`, `/api/analytics/*`, `/api/webhooks/*` | [deployment-and-operations.md](subsystems/deployment-and-operations.md), [integrations-and-packs.md](subsystems/integrations-and-packs.md) |

Public HTML/API routes outside `/api`: `/embed.js`, `/embed/{token}`, `/share/{token}`,
`/api/embed/*`, `/api/share/*`, `/api/verify`, `/verify`, `/overlay`, `/kiosk`, `/puppet`,
`/traces`, `/accessibility`, `/health` assets (`/assets/*`, `/manifest.webmanifest`, `/sw.js`,
icons).

## Local layout

`~/.avatar/` holds `avatar.db`, `media/`, `notes/`, `renders/`, `audit.jsonl`, `provenance.key`,
`brand_kit.json`, `compliance.json` and per-feature JSON roots (`memoir/`, `storybook/`,
`reminiscence/`, `roleplay/`, `tabletop/`, `temporal_facts/`, `traces/`, `turn_taking/`,
`devices/`, `kiosk/`, `puppet/`, `docent/`, `sandbox/`, `browser_sessions/`, `whep/`, `obs/`,
`avatar_engines/`, `media_engine/`, `outcomes/`). See
[data-and-storage.md](subsystems/data-and-storage.md).

## Scripts

- `scripts/check_originality.py` - originality/peer-name guard over shipped files.
- `scripts/benchmark.py` - latency benchmark against a running API/worker.
- `scripts/generate_sbom.py` - dependency inventory generator.
- `web/` - `npm run dev`, `npm run build`, `npm test`; `backend/` and `worker/` use pytest, ruff,
  mypy.
