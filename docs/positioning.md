# What is original about Avatar — and what is shared category practice

> Research/positioning document. It cites peer projects and products for honest comparison; see
> [`decisions/0002-clean-room-and-licensing.md`](decisions/0002-clean-room-and-licensing.md) and
> [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) for the clean-room and licensing policy.
> All names are used for identification only; Avatar is not affiliated with or endorsed by them.

## 1. Shared category practice (we do not claim these as inventions)

Talking-avatar and voice-agent products — open source and commercial — commonly include:

- a photo or video plus speech synthesis and lip-sync to produce a talking-head reply;
- microphone input with speech recognition, and chunked text-to-speech playback;
- a chat transcript with memory or context summaries;
- a studio/editor for writing scripts and exporting presenter videos;
- real-time calls using WebRTC/WebSocket transports, turn-taking and barge-in (Avatar's current
  interactive lane is WebSocket PCM with server endpointing and barge-in; WebRTC gateway, TURN,
  realtime, WHEP and OBS pieces are additive contracts documented in `ARCHITECTURE.md`);
- share links, embeds/widgets and presenter presets;
- tool/agent integrations where consequential actions ask for human approval;
- dark "studio" interfaces with waveforms, status pills and persona sidebars;
- cloud APIs, per-minute pricing or self-hosted GPU workers.

If someone says "this is another talking-avatar product", that is an accurate description of the
category. Category patterns are table stakes; Avatar does not claim to have invented them.

### What Avatar is not

Avatar is **not a dictation, voice-input-method or speech-to-text product**. Speech recognition is
only an optional way to ask a persona something inside the Studio, live call or Presenter import.
The core object is an embodied persona that answers with a face, voice, memory, approval-gated
actions and Presenter media; input is deliberately secondary to the reply. See the wordmark,
overview diagram and messaging rules in `README.md` and `ARCHITECTURE.md`.

## 2. Avatar's own combination and original work

Avatar's identity is a **private, self-hosted, consent-conscious embodied agent studio** built
around openJiuwen and a deliberately night-studio visual language. Concrete original elements in
this repository:

- **Product framing:** four plain-language modes — *Just talk*, *Practice & feedback*, *Get a
  task done*, *Speak or present* — each with its own UI suggestions, prompts, coach scenarios or
  presenter workflow, and a consistent AI/self-hosted transparency badge.
- **openJiuwen ReActAgent integration** with a dedicated asyncio loop, `get_current_time` and
  approval-gated `save_note` via `ConfirmInterruptRail`, durable approval records that survive API
  restarts, user-editable arguments, server-side risk tiers/allowlist, expiry, and a hash-chained
  audit log with a studio viewer.
- **Coach mode scenario packs** (five original scenarios with rubrics, opening lines and
  deterministic fallbacks) plus LLM scorecards with evidence quotes and progress history.
- **Presenter studio:** script styles, "Polish with AI" drafting, persistent MuseTalk renderer,
  sequential background render queue with batch support, SRT/VTT export and read-only share links.
- **Memory UX:** per-persona memory notes with automatic extraction for companion/coach modes,
  editable in the persona editor, and a local-first storage layout under `~/.avatar`.
- **Local-first architecture and operations:** loopback API, separate GPU worker, persistent
  MuseTalk server with subprocess fallback, live-call WebSocket mode with server VAD/barge-in,
  Docker Compose/Windows installer, optional account mode and rate limiting for hosted instances.
- **Design, copy and assets:** the "night studio" palette and layout, the current hero banner
  concept ("A Room of Your Own") and its custom-built raster/SVG assets, built-in personas
  (Nova, Vera, Atlas, Lyra) with original prompts, all UI copy and documentation.
- **Research-backed roadmap:** `docs/plan.md` transparently synthesises findings from public
  projects, products and standards into a prioritised plan with licensing and consent constraints.
- **Trust & safety posture:** explicit voice-cloning consent, on-screen-only approvals, AI labels,
  local audit chain, consent-aware deletion, and a clean-room/licensing policy enforced in CI.

## 3. How Avatar differs from the projects studied

| Peer group | What is common | Avatar's difference |
|---|---|---|
| Open-source realtime avatar servers (Mynah, CyberVerse, ai-avatar-system, OpenAvatarChat, LiveTalking, OpenTalking, SparkLive) | WebRTC/streaming media workers, ASR/TTS/lip-sync pipelines, turn-taking | Python/FastAPI + React studio, local-first single-box deployment, four user-facing modes, openJiuwen tool approvals, persistent MuseTalk queue and coach/presenter workflows; the WebRTC media gateway is a planned slice (plan A1/A2), not copied code |
| Higher-fidelity talking-head engines (FlashHead, LiveAvatar, EchoMimicV3, Ditto, OmniAvatar) | Research-grade streaming/offline avatar models | Avatar integrates engines as optional plugins; default is MuseTalk with honest capability reporting and documented weight-license caveats |
| Commercial avatar platforms (HeyGen, Synthesia, D-ID, Tavus, Runway, Hedra, Akool, Colossyan, Elai, Captions, Anam, Simli, LemonSlice) | Presets, presenter videos, translation/dubbing, real-time APIs, embeds | Self-hosted by default, no telemetry, no per-minute meter, local SQLite/media, consent-first voice cloning, open source; many commercial features (dubbing, input-to-video, widgets) are prioritised in `docs/plan.md` rather than claimed today |
| AI companion apps and VTuber/Live2D projects (Open-LLM-VTuber, AIRI, Amica, Replika, Character.AI, Talkie) | Memory, persona role-play, expressive 2D/3D avatars, desktop pets | Photorealistic lip-synced video from the user's own consented photo/voice, built-in coach/assistant/presenter modes, openJiuwen tool approvals and audit trail; companion memory stays editable and local |
| Chinese digital-human and consumer AI platforms | Live-commerce clones, dialects, kiosks, compliance labelling | Bilingual docs, open code, local-first deployment, provenance/consent roadmap (plan F6/F9/F10) rather than a hosted cloud service |

Avatar's intended wedge is not "more features than a cloud avatar vendor"; it is **a trustworthy,
inspectable, local-first avat​ar agent you can run yourself, integrate with your own tools, and
audit**.

## 4. How we keep it that way

- Every shipped surface is checked by `scripts/check_originality.py` (no peer/competitor names in
  README, UI, code or shipped docs).
- `THIRD_PARTY_NOTICES.md` inventories libraries, engines, weights and assets.
- `docs/decisions/0002-clean-room-and-licensing.md` is the review gate for every new slice.
- We use package-managed dependencies rather than copy-pasted code, and prefer original
  implementations even when a permissive license would allow reuse.
- Product claims are verified against tests/benchmarks before release.
