# Avatar v0.1.0 — release notes

**Release date:** 2026-12-19 · **License:** Apache-2.0 · **Tag:** `v0.1.0`

Avatar is a private, self-hosted embodied AI agent studio: a persona with a face, a voice, a
memory and tools that ask before they act. v0.1.0 closes the first five milestones (M0–M4) and is
the first complete public release.

## Highlights

- **Night studio web app** (React + Vite, installable PWA): personas, chat, voice, video replies,
  presenter studio, coach scenarios, notes, audit log, share pages and a live-call modal.
- **Voice & face:** Qwen3-TTS (9 preset voices, 10 languages) + consented voice cloning,
  faster-whisper `large-v3` STT, MuseTalk 1.5 lip-synced video replies through a persistent
  renderer with a subprocess fallback. Benchmarks on H100 NVL: video reply p50 **6.9 s**, STT p50
  **0.27–0.66 s**, whole-sentence TTS p50 **4.5–5.8 s** ([docs/benchmarks.md](benchmarks.md)).
- **Live call with barge-in:** WebSocket PCM16 16 kHz audio, server energy VAD, spoken replies
  with live captions, and interruption of thinking/speaking turns. Interrupted turns leave no
  trace in history.
- **Four modes:** *Just talk* (companion with automatic memory extraction), *Practice & feedback*
  (five coach scenarios with evidence-quoted scorecards and progress history), *Get a task done*
  (openJiuwen ReActAgent tools with on-screen approvals, durable approval records, risk tiers,
  editable arguments, expiry and a hash-chained audit log) and *Speak or present* (Presenter
  studio with AI polish in seven styles, SRT/VTT subtitles, batch/queue renders and share links).
- **Sharing & export:** read-only share links with optional password, expiry, view limit and
  revocation, AI-generated labels; conversation export as Markdown, TXT or JSON.
- **Persona studio:** photo validation with in-browser square crop, in-browser voice recording,
  voice preview, preset/custom voice selection, memory editor.
- **Self-hosting & hosted mode:** Dockerfile, Dockerfile.worker, docker-compose (`gpu` profile),
  Windows `install.ps1`, PyPI wheel (`avatar-runtime`), static web bundle; optional accounts with
  PBKDF2 sessions and per-IP rate limiting for hosted instances while local mode stays
  account-free.
- **Optional JiuwenSwarm bridge:** forward text turns to a separately running JiuwenSwarm service
  without modifying it; read-only for actions, audit-logged.
- **Docs & trust:** README hero ("A Room of Your Own", real lip-synced speaking frame),
  architecture, security/threat model, benchmarks, positioning & originality statement,
  third-party notices, clean-room policy and CI originality guard.

## Quick start

```bash
git clone https://github.com/michaelatamuk/avatar.git && cd avatar
# Windows: .\install.ps1
cd backend && python -m venv .venv
.venv/Scripts/python -m pip install -e ".[dev]"     # macOS/Linux: .venv/bin/python
.venv/Scripts/avatar serve --web-dist ../web/dist   # after `npm ci && npm run build` in web/
# or: docker compose up -d --build
```

Open `http://127.0.0.1:8787`. Text chat works with the offline mock provider immediately.

## Security notes

- Do not expose the studio directly to the internet. Use HTTPS and either a reverse proxy with
  access control or `AVATAR_AUTH_MODE=accounts` with `AVATAR_RATE_LIMIT_REQUESTS` enabled.
- Rotate the temporary demo Basic Auth and SSH credentials before sharing the demo widely.
- Data at rest (`~/.avatar`) is unencrypted by default; enable full-disk encryption. Third-party
  model weights and binaries have separate licenses — read
  [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) and
  [docs/security-review.md](security-review.md).

## Known follow-ups

WebRTC media gateway with TURN/ICE, streaming lip-sync frames and idle motion, richer JiuwenSwarm
session monitoring, dev-only pytest upgrade (`>=9.0.3`), upstream fixes for transitive
`filelock`/`orjson` advisories in the optional agent stack, and the full research backlog in
[docs/plan.md](plan.md).

## Originality

Avatar's code, UI, copy, prompts and artwork are original work under Apache-2.0. We reviewed many
public projects and products during research; none of their code, UI, assets, prompts or text were
copied — see [docs/decisions/0002-clean-room-and-licensing.md](decisions/0002-clean-room-and-licensing.md)
and [docs/positioning.md](positioning.md).
