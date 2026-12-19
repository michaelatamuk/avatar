# Avatar security review & threat model (v0.1.0)

Review date: **2026-12-19** · Scope: backend API, web studio, worker proxy, share pages, auth
modes, local storage, and the deployment used for the public demo. This is a self-review by the
project maintainers, not an independent third-party audit. File security issues privately per
[`SECURITY.md`](../SECURITY.md).

## 1. Assets and trust boundaries

| Asset | Where | Notes |
|---|---|---|
| Persona photos, voice samples, cloned voices | `~/.avatar/media/personas/<id>/` | biometric-adjacent; explicit consent required for voice |
| Conversations, memories, notes, coach scorecards, render jobs | `~/.avatar/avatar.db`, `~/.avatar/notes/`, `~/.avatar/renders/` | local SQLite / files |
| Approval records & audit log | `avatar.db` (`approval_records`), `~/.avatar/audit.jsonl` | hash-chained; contains metadata + hashes, not note text |
| LLM / worker / swarm tokens | git-ignored `.env`, `backend/.env`, `worker/.env` | never committed |
| Accounts & sessions (hosted mode) | `users`, `user_sessions` tables | PBKDF2-SHA256 120k iterations, HttpOnly cookie |
| GPU worker port (8793) | loopback / container network | optional shared token `X-Avatar-Token` |
| Public demo | Caddy + Cloudflare quick tunnel | temporary Basic Auth in front of the studio |

Trust boundaries: browser ↔ API (HTTPS via reverse proxy), API ↔ worker (loopback or private
network), API ↔ external LLM (only when the host explicitly configures a provider), API ↔
JiuwenSwarm (optional, separately operated; Avatar never starts/restarts/modifies it).

## 2. Threat model and controls

| Threat | Control | Status |
|---|---|---|
| Unauthorized access to a hosted studio | `AVATAR_AUTH_MODE=accounts` login/register with HttpOnly, SameSite=Lax, Secure (behind HTTPS) cookie sessions; first account is owner; registration can be closed; local mode stays account-free | Implemented |
| Public demo exposure | HTTPS + Basic Auth in front of Caddy; AI badge/label; temporary credentials to be rotated | Implemented (rotate credentials) |
| Brute force / abuse | Per-IP sliding-window rate limiter for `/api` (`AVATAR_RATE_LIMIT_REQUESTS`, `/api/health` exempt); upload/message size limits; live-call max utterance cap; presenter batch capped at 10; sequential render queue | Implemented, enable on demo |
| AI agent performs consequential actions without consent | Human approval required for `save_note`; decisions only via on-screen API, never by voice or model tool call; editable arguments validated server-side; approval TTL (`AVATAR_APPROVAL_TTL_SECONDS`); allowlist (`AVATAR_ALLOWED_TOOLS`); risk tiers; durable records survive API restarts; expired/duplicate approvals rejected | Implemented |
| Tampering with audit trail | Append-only JSONL with SHA-256 hash chain; `AuditLog.verify()` detects edits; note text never logged (content hash + metadata only) | Implemented |
| Prompt injection through tool output / future RAG or vision | No untrusted browsing/RAG tools yet; tools limited to safe time + approval-gated `save_note`; plan B13 adds Prompt Guard/LlamaFirewall on tool/RAG/OCR text | Partial — future work tracked in plan |
| Malicious file upload (path traversal, polyglot, HTML/SVG script) | Typed JPEG/PNG/WebP photo allowlist, audio allowlist, size caps, content-based extension mapping, rejects empty files; client crop re-encodes photo to JPEG; stored paths verified with `resolve().is_relative_to(media_root)` | Implemented |
| Stored XSS via names/messages/notes/share pages | React escapes all rendered text (no `dangerouslySetInnerHTML`); share pages render plain text through React; subtitle download is `text/plain`/`text/vtt` attachment | Implemented |
| Share-link leakage | 192-bit random token; optional PBKDF2 password; expiry; max views; revoke; read-only pages with explicit "AI-generated content" label; shares cascade-deleted with the resource | Implemented |
| SSRF | Worker URL, swarm URL and LLM endpoint come only from operator environment variables (never user input); browser never fetches arbitrary server URLs; future MCP/browser tools need allowlists (plan B7/B8) | Implemented for current surface |
| Secrets in repo | `.env*` ignored (except `.env.example`), worker/backend env files git-ignored, README/deploy scripts contain no secrets; tokens read from env | Implemented |
| Credentials in transit | Public demo behind HTTPS tunnel; cookies marked Secure when forwarded proto is HTTPS | Implemented |
| CSRF on cookie auth | SameSite=Lax cookies + JSON-only APIs with CORS limited to localhost dev origins; add explicit CSRF token if cross-site embedding is ever supported | Partial — revisit with embeds |
| Resource exhaustion / GPU oversubscription | Single sequential Presenter render queue; one persistent MuseTalk renderer with an internal lock; request limits; live-call VAD caps; worker token auth; rate limiter | Implemented |
| Sensitive data at rest | SQLite/media stored unencrypted under `~/.avatar`; rely on OS disk encryption; plan F8 adds app-level encryption for photos/voice | Accepted risk (documented) |
| Privacy / exfiltration | No telemetry; speech models local to worker; LLM is self-hosted or operator-configured external API (demo uses DeepSeek API for text); no hidden cloud calls | Implemented |
| Malicious or compromised JiuwenSwarm bridge | Opt-in (`AVATAR_SWARM_URL` empty by default); only forwards chat and logs a metadata event; does not grant Avatar tools or auto-approve anything | Implemented |
| Dependency supply chain | Runtime Python deps + production npm deps audited; CI runs tests/lint/type checks on Python 3.11–3.13 and Node 22 | See §3 |

## 3. Dependency audit (2026-12-19)

- **Python runtime dependencies** (`fastapi`, `uvicorn[standard]`, `sqlalchemy`, `pydantic`,
  `pydantic-settings`, `httpx`, `python-multipart`): `pip-audit -r` → **no known vulnerabilities**.
- **Full backend virtualenv** (including dev and optional `openjiuwen` agent extras):
  `pip-audit --path backend/.venv/Lib/site-packages` reports:
  - `pytest 8.4.2` — PYSEC-2026-1845 (fixed in 9.0.3) — **dev dependency only**, not installed in
    production runtime; bump `pytest>=9.0.3,<10` in the dev extra when upgrading CI.
  - `filelock 3.32.7` — multiple 2026 CVEs (fixed 4.3.0 / 4.2.12) — transitive via the optional
    agent/swarm stack; not a direct Avatar dependency. Upgrade or override when openJiuwen pins
    allow it, or isolate the agent extra in a separate venv.
  - `orjson 3.13.0` — PYSEC-2026-4403/4404/4405/4406 — transitive via the optional openJiuwen
    stack; track upstream fix / pin a patched release when released.
- **Web production dependencies** (`npm audit --omit=dev`): **0 vulnerabilities** (6 prod deps,
  203 total including dev).

## 4. Findings and recommended actions

| # | Severity | Finding | Recommendation |
|---|---|---|---|
| 1 | High (operational) | Demo Basic Auth password and SSH password were used during development and are known in chat history | Rotate both before sharing the demo widely; replace Basic Auth with `AVATAR_AUTH_MODE=accounts` or SSO |
| 2 | Medium | Demo instance currently runs with rate limiting disabled | Set `AVATAR_RATE_LIMIT_REQUESTS=120` (or similar) in `backend/.env` and restart API (done in deployment) |
| 3 | Medium | Dev/agent transitive Python packages have open advisories (`filelock`, `orjson`, `pytest`) | Upgrade `pytest` dev pin to `>=9.0.3`; track openJiuwen fixes for `filelock`/`orjson`; keep agent extra optional |
| 4 | Medium | Data at rest is unencrypted (photos, voice samples, transcripts) | Use full-disk encryption on self-hosted machines; plan F8 for app-level encryption; restrict `~/.avatar` permissions to the service user |
| 5 | Low | No explicit CSRF token for cookie mode | Acceptable for same-site JSON API with `SameSite=Lax`; add CSRF tokens before supporting cross-site embeds |
| 6 | Low | Cloudflare quick tunnel URL is ephemeral and Basic Auth is shared | Use a named tunnel or Caddy with real TLS + accounts mode for permanent hosting |
| 7 | Info | Approval/audit data covers approvals and `save_note` executions only | Extend audit hooks to every future consequential tool (plan B3/B5/F7) |

## 5. Verification performed

- Backend: 66 pytest tests including auth mode protections, rate limiting, share-link password/
  expiry/view-limit/revoke, live-call barge-in cancellation, durable approval after simulated API
  restart, argument editing, approval expiry, audit hash-chain tamper detection, upload validation,
  presenter queue/batch, coach scorecards and conversation export.
- Worker: 23 tests for STT/TTS/lipsync workers, token auth, input validation.
- Frontend: TypeScript build + 11 unit tests; manual Playwright smoke check of the public demo
  (new header controls, PWA manifest, registered service worker, zero console errors).
- CI workflow runs Python 3.11–3.13 lint/format/type/tests, real openJiuwen scripted approval
  contract, worker checks and web build/tests.
