# Integrations and packs

Avatar ships several ways to meet users where they are — websites, share links, webhooks, MCP
tools, agent UIs, kiosks, devices, OBS and vertical packs — while keeping one invariant: external
surfaces get scoped access, never prompts, keys, memory or private knowledge.

## Website and visitor surfaces

- **Visitor channels & embed** (`services/channels.py`, `channel_limits.py`,
  `docs/integrations/embed.md`) — create a visitor channel, drop `<avatar-stage token="…">` on a
  site, or call `/api/embed/*`. The widget is text-only, origin-restricted, optional CIDR
  allowlisted, rate-limited per IP and concurrency capped; tokens can be rotated in one click.
  Visitor chats never expose prompts, keys, memories, private knowledge or tools.
- **Share links** (`services/shares.py`) — read-only conversation or rendered clip shares with
  optional password, expiry, view limit and revocation. Public `SharePage` and `/share/{token}`
  carry the AI-generated label.
- **Webhooks** (`services/webhooks.py`, `docs/integrations/webhooks.md`) — signed outbound
  deliveries for chat, share, render and reminder events, with retries, delivery logs and
  signature verification.
- **Kiosk & WeChat bridge** (`services/kiosk.py`, `wechat_bridge.py`,
  `docs/guides/kiosk-and-wechat.md`) — touch-friendly `/kiosk` sessions with QR/NFC entry payloads,
  six-digit pair codes, idle/max-duration expiry and heartbeat; WeChat login bridge is disabled by
  default and only builds a signed login URL after credentials and explicit legal confirmation.

## Tools, agents and devices

- **MCP connectors & sandbox** (`services/mcp.py`, `sandbox.py`, `docs/guides/mcp-sandbox.md`) —
  Streamable HTTP JSON-RPC connectors start disabled/untrusted; health checks discover tools; the
  operator allowlists tools, scopes and approval flags. Approval-flagged calls show an on-screen
  card. The sandbox policy adds per-session limits, container-gateway/microVM/Windows stdio
  backends, shell-metacharacter rejection and five-minute HMAC approval tokens.
- **AG-UI bridge** (`services/agui.py`) — `POST /api/agui` maps one chat turn to SSE events
  `RUN_STARTED → TEXT_MESSAGE_START/CONTENT/END → RUN_FINISHED` (or `RUN_ERROR`) and persists an
  "AG-UI session" conversation.
- **Realtime-shaped adapter** (`services/realtime_adapter.py`, `docs/guides/realtime-adapter.md`) —
  in-memory sessions with `session.update`, `conversation.item.create`, `response.create` and
  `response.cancel`, returning text deltas and optional local WAV audio deltas.
- **Device bridge** (`services/device_bridge.py`, `docs/guides/device-bridge.md`) — pair plush
  toys, desk robots or ESP32 speakers with a one-time token (hash stored); offline-local replies,
  pet diary, slow-growing stage/traits, guardian limits (daily cap, quiet hours, blocked words),
  optional local TTS audio and local ASR voice endpoint.
- **Browser automation policy** (`services/browser_automation.py`,
  `docs/guides/browser-automation.md`) — isolated per-session profiles, domain allowlists, private
  network/credential URL checks, live-view token, pause/human takeover, commitment approvals and
  screenshot evidence. Interactive execution needs the optional Playwright runtime; without it
  the API stays policy-only with honest unavailable errors.

## OBS, overlay and meeting presence

- `/overlay` — transparent mobile-friendly lower-third page with baked `AI-generated` label and
  `postMessage` updates for OBS browser sources.
- **Meeting presence kit** (`services/meeting_presence.py`, `docs/guides/meeting-presence.md`) —
  presets for Zoom, Teams, Discord and Google Meet with labelled display identity, spoken AI
  disclosure, OBS Virtual Camera steps and an importable overlay scene.
- **OBS WebSocket & WHIP** (`services/obs_control.py`, `docs/guides/obs-websocket-whip.md`) —
  optional v5 challenge/salt auth, probe, scene list/switch, virtual camera start/stop and WHIP
  output settings. OBS is never bundled; actions return honest 503/offline states.
- **WHEP read-only lane** (`services/whep_lane.py`, `docs/guides/whep-lane.md`) — watch-only lanes
  with one-time tokens, WHEP/HLS URLs, embed/obs/kiosk flags and a generated relay path YAML
  (never applied automatically). Interactive calls stay on the WebSocket gateway.

## Vertical packs

Each pack is a small, local-first service with HTTP endpoints and a guide in `docs/guides/`:

| Pack | Service | What it does |
| --- | --- | --- |
| **Memoir Studio** | `services/memoir.py`, `estate.py` | 52 weekly prompts, real recording/transcript/photo sessions, synthetic-consent off by default, executor/estate triggers, real-vs-generated labels, audiobook/PDF/ZIP exports. |
| **Parent-voice storybook** | `services/storybook.py` | Consented parent ~1-minute voice sample, themed stories, banned word/value filters, abstract child illustration (never a cloned child face), local narration with word-highlight timings, HTML/PDF/ZIP exports. |
| **Reminiscence companion** | `services/reminiscence.py` | Staff-facilitated care-home themes, camera recording rejected, usage stats only by default, optional transcript retention, staff handoff card. |
| **Multi-persona role-play** | `services/multi_roleplay.py` | Buying committee, family mediation, shift handover; two or three role cards per session, shared slide notes, turn log, rotation, debrief. |
| **Tabletop GM/NPC** | `services/tabletop.py` | Local dice notation, campaign store, shared inventory, notes and log, five NPC presets, no per-line cloud calls. |
| **Short-form drama** | `services/drama.py` | 9:16 hook→turn→reveal templates, batch episodes, baked AI labels, anti-fraud drill safety text, OTP/password topic rejection. |
| **Curator docent** | `services/docent.py` | Curator-approved corpus only, staff-visible citations, fictional-character label, top visitor questions report, ATRS-style transparency record, QR/NFC payloads. |
| **China vertical packs** | `services/china_packs.py` | Tourism audio guide, vocational training and elder-care pack plans with CN AI label/spoken notice, prohibited-claim checklists and offline LAN notes. |
| **Human-puppet VTuber** | `services/puppet_mode.py` | Local webcam motion-tracking `/puppet` page, hotkeys/chat-triggered actions, creator voice only, no AI voice. |
| **Voice QA & prosody** | `services/voice_qa.py` | WAV loudness/clipping/SNR/speaking-rate/RTF QA with heuristic MOS estimate, RTF/first-audio targets and banned pleading/crying/guilt/coercive styles. |
| **Temporal facts, journal, outcomes** | `temporal_facts.py`, `journal.py`, `outcomes.py` | Opt-in cited fact timeline with supersession; local journal check-ins and recap; pre/post skill gains, retention, rater reliability, transfer metrics. |

## Failure and privacy rules for integrations

- Public routes and embed tokens are scoped; anything requiring studio session remains protected.
- Optional integrations (OBS, WHEP relay, external MCP, TURN, WeChat, Playwright, browser engine)
  return honest unavailable status when not configured; none affects basic text chat.
- Token secrets are stored as hashes or server-side settings; list endpoints never echo them.
- Packs store data under their own `~/.avatar/<feature>/` directory and never send content out.
