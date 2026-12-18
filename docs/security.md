# Security, privacy and safety

Avatar works with faces, voices and conversations, so security and consent are product features,
not afterthoughts.

## Principles

- **Local-first by default.** Storage lives in `~/.avatar` (`AVATAR_HOME`). No telemetry, analytics
  or hidden outbound requests. The only outbound request in the foundation milestone is the LLM
  call to the provider the user explicitly configures.
- **No secrets in the repository.** Provider keys are read from environment variables or `.env`
  (git-ignored). Logs never echo keys or full provider error bodies.
- **Explicit consent for biometric-adjacent data.** Uploading a custom photo is user-initiated.
  Voice cloning requires an explicit consent checkbox before upload; the sample is transcribed
  locally and stored with a consent timestamp (`voice_meta.json`) under the persona's media folder,
  and can be removed with one click (`DELETE /api/personas/{id}/voice`). No cloning of third-party
  voices without permission. Deleting a persona removes its photos, voice samples and metadata.
- **Memory control.** Companion/coach auto-memory extracts at most two durable facts per exchange,
  deduplicates them, caps at 40 per persona, skips mock providers and can be disabled with
  `AVATAR_AUTO_MEMORY=false`; every item is visible, editable and deletable in the persona editor.
- **Approval-gated tool writes.** The openJiuwen assistant never writes notes without an explicit
  on-screen Approve; decisions are not accepted by voice, and pending actions are not auto-approved.
  Notes are stored as plain markdown in `~/.avatar/notes` and can be deleted from the Notes panel.
- **Honest labelling.** Presenter outputs and public demos must be labelled as AI-generated where
  required (e.g. China AIGC labelling rules, EU AI Act transparency).
- **User stays in control of actions.** In assistant mode (M3), consequential tool calls require
  human approval; no auto-approval for live runs. Avatar never approves on the user's behalf.

## Foundation milestone controls

- Loopback-only default bind (`127.0.0.1:8787`).
- SQL injection safe via SQLAlchemy ORM parameterization.
- Upload validation: image content type + extension allow-list, 8 MiB limit, generated safe file
  names, files stored outside the web root.
- URL ids are server-generated UUIDs; unknown ids return 404.
- Request schemas bound field lengths (name 60, prompt 4000, message 8000 chars).
- CORS limited to local dev origins; configure explicitly for deployments.
- No external fonts, scripts or images in the studio; strict CSP compatible.

## Planned controls for hosted/voice milestones

- Reverse proxy HTTPS + access control; per-session auth and rate limits.
- CSRF/origin checks on state-changing endpoints.
- GPU worker on a private interface, queue timeouts, max concurrency, upload quotas.
- Consent records and one-click deletion for photo/voice artifacts and memories.
- Tool sandbox with allow-listed commands/domains and signed audit log.

## Reporting

Please open a private security advisory on GitHub rather than a public issue.
