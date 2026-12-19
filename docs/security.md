# Security, privacy and safety

Avatar works with faces, voices, memories and tools, so security and consent are product features.
The implemented controls map one-to-one to [subsystems/trust-and-safety.md](subsystems/trust-and-safety.md);
the threat model is in [security-review.md](security-review.md).

## Principles

- **Local-first by default.** Storage lives in `~/.avatar` (`AVATAR_HOME`). There is no telemetry,
  no analytics and no hidden outbound request. Only the provider or integration the operator
  configures receives data; an egress allowlist and optional cloud redaction apply.
- **No secrets in the repository.** Provider keys come from environment variables or a git-ignored
  `.env`; they are never written to the database or echoed in logs or audit events.
- **Explicit consent for biometric-adjacent data.** Voice cloning requires a bilingual explicit
  consent statement stored with the sample (`ConsentRecord` + `voice_meta.json`); samples can be
  replaced, revoked or deleted. Child face/voice cloning is prohibited and under-14 use requires
  stored guardian consent. Likeness warnings appear for near-duplicate portraits.
- **The user approves actions.** openJiuwen tools, MCP connectors, browser commitments, sandbox
  executions and device actions pause for an on-screen approval; voice or chat text never approves.
  Approvals expire, survive restarts and are audited.
- **Straight about AI.** Generated media carries visible labels, audio watermarking, signed
  provenance manifests and GB 45438-2025 Annex E AIGC metadata; public pages, kiosks, overlays and
  embeds are labelled; a China export profile adds a spoken notice and opening banner.
- **Safety before speech.** Prompt-injection screening protects retrieved knowledge and vision text;
  moderation and the wellness claim policy gate TTS, video, Presenter renders and live calls; crisis
  cues show support resources and skip tools and auto-memory.
- **User stays in control of data.** Forget-by-scope deletes selected data with a downloadable
  receipt and audit event; data archive excludes keys, tokens, password hashes and signing keys;
  backup/restore validates checksums and keeps existing homes aside.

## Implemented controls

- Loopback-only default bind (`127.0.0.1:8787`), optional account mode (`AVATAR_AUTH_MODE=accounts`)
  with session cookies, and reverse-proxy access control for hosted deployments.
- Optional per-IP sliding-window rate limit on `/api`; embed channel origin allowlists, CIDR
  allowlists, per-IP limits and concurrency caps; token rotation.
- Upload validation by content type/extension and size (8 MiB images, 25 MiB audio), generated safe
  file names outside the web root; Pydantic length bounds on all request schemas.
- SQLAlchemy ORM parameterization; server-generated IDs; unknown IDs return 404.
- CSP-friendly studio with no external fonts, scripts or images.
- Hash-chained audit log (`audit.jsonl`) with `/api/audit/verify`, JSONL export, event counts and
  Studio viewer; audit stores metadata/categories/hashes, not secrets or raw blocked text.
- `avatar doctor` and `GET /api/health/ready` check storage, disk, database, provider configuration,
  egress/auth settings, worker/model readiness and GPU/VRAM.
- Clean-room policy and originality guard block peer names on shipped surfaces; third-party
  components are inventoried in `THIRD_PARTY_NOTICES.md`.

## Reporting

Please open a private security advisory on GitHub rather than a public issue.
