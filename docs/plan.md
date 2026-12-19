# Avatar — consolidated product, research and engineering plan

> **Clean-room note:** this is a research and planning document. References to other projects and
> products are for transparent comparison and requirements inspiration only — no third-party code,
> UI, assets, prompts or text were copied into Avatar. See
> [`decisions/0002-clean-room-and-licensing.md`](decisions/0002-clean-room-and-licensing.md) and
> [`positioning.md`](positioning.md).
>
> Status: living document · Last consolidated: 2026-12-19
> Sources: internal product decisions and **seven research reports in three waves** — wave 1:
> open-source avatar landscape survey; wave 2: deep architecture dive, companion/agent UX, commercial
> & China market; wave 3: vertical apps & novel use cases, protocols/tooling/integrations, and
> design/accessibility/trust UX. This file merges every actionable suggestion from those reports with
> our existing roadmap.
> Priorities: **P0** next/must, **P1** should, **P2** later. Effort: **S** days, **M** 1–2 weeks,
> **L** multi-week. `[x]` already done, `[ ]` open. Sections 5b and 5c hold the wave-3 additions.

## 1. What Avatar is today

Private, self-hosted embodied AI agent: local web studio, four persona types (Just talk, Practice &
feedback, Get a task done, Speak or present), custom personas with photo upload, 9 Qwen3 preset
voices (male/female, 10 languages), consented voice cloning (Qwen3 Base), chunked spoken replies,
browser microphone → faster-whisper STT, MuseTalk 1.5 lip-synced video replies through a persistent
renderer (~13 s per short reply), MuseTalk return-to-photo cross-fade, Presenter studio with AI
script polish and MP4 download, persona editor with memory notes, background auto-memory for
companion/coach, saved-notes viewer, and openJiuwen `ReActAgent` assistant mode with
`get_current_time` (safe) and approval-gated `save_note` (Approve/Decline card).

Milestone snapshot: **M0 100% · M1 ~90% · M2 ~60% · M3 ~35% · M4 ~25%** (≈60% overall).
Full description: [`architecture.md`](architecture.md) · running status: [`roadmap.md`](roadmap.md)
· security: [`security.md`](security.md) · openJiuwen: [`integrations/openjiuwen.md`](integrations/openjiuwen.md).

## 2. Research references (what to study)

| Project / product | Why it matters |
|---|---|
| [honwee/mynah](https://github.com/honwee/mynah) (Apache-2.0, ~353★) | Go WebRTC core + Python workers, turn FSM, 0.40–0.72 s first lip-synced audio on MuseTalk/4090, visitor channels, consent-gated training, widget WIP. Inspect `internal/session/turn.go`, `state.go`, `internal/mediaenc/gate.go`, `internal/rtc/peer.go`, `workers/turn/server.py`, `web/sdk/src/mynah.js`, `docs/compliance.md`. |
| [Lynpoint/CyberVerse](https://github.com/Lynpoint/CyberVerse) (GPL-3.0, ~2.2k★) | Full-duplex WebRTC digital-human agent, PersonaAgent + async SubAgents, RAG/tools, TURN/`ice_public_ip`, A/V-sync postmortem in CHANGELOG, task events with `seq`. GPL: re-implement patterns only, never copy code. |
| [PunithVT/ai-avatar-system](https://github.com/PunithVT/ai-avatar-system) (MIT, ~609★) | Closest twin: persistent MuseTalk, barge-in, Silero VAD + Smart Turn, progressive lip-sync, rolling summary memory, auth/Postgres. Inspect `backend/app/services/turn_taking.py`, `webrtc.py`, `websocket.py`. |
| [datascale-ai/opentalking](https://github.com/datascale-ai/opentalking) (Apache-2.0, ~3.5k★) | FastAPI + workers + Redis bus, mock/no-GPU mode, pluggable engines, LightRAG KB, drop-oldest queues with metrics. |
| [HumanAIGC-Engineering/OpenAvatarChat](https://github.com/HumanAIGC-Engineering/OpenAvatarChat) (Apache-2.0, ~4.0k★) | Modular ASR/LLM/TTS/avatar handlers, duplex VAD, OpenClaw agent mode, pending confirmations, proactive triggers, compaction, write-behind memory. |
| [lipku/LiveTalking](https://github.com/lipku/LiveTalking) (Apache-2.0, ~12k★) | Streaming transports (WebRTC/RTMP/virtual camera), barge-in, action scheduling, idle/action cycles via `audiotype`, session admin. |
| [Enntity/sparklive](https://github.com/Enntity/sparklive) (Apache-2.0, ~75★) | Single-box studio: FlashHead 25 fps, voice registers, filmed idle clips, WebRTC H.264/Opus, `<spark-live>` SDK, agent/media split. Young project; no auth by default. |
| [openspline/openspline](https://github.com/openspline/openspline) (MIT, ~493★) | Avatar SDK/players, versioned protocol fixtures, epoch + played-ack playback, typed capacity errors. |
| [Soul-AILab/SoulX-FlashHead](https://github.com/Soul-AILab/SoulX-FlashHead) (code Apache-2.0, ~1.3k★) | 1.3B streaming full-head engine: 96 FPS Lite or 3 concurrent 25+ FPS sessions on one RTX 4090; Pro 30.6 FPS on 5090. Check weight licences (Lite pack may be research-only). |
| [Alibaba-Quark/LiveAvatar](https://github.com/Alibaba-Quark/LiveAvatar) (Apache-2.0, ~2.6k★) | 14B high-fidelity streaming/offline; 48–80 GB VRAM, multi-GPU; fits offline Presenter tier, not live calls. |
| [Open-LLM-VTuber](https://github.com/Open-LLM-VTuber) (MIT backend, ~15.3k★) | Live2D companion, echo-safe interruption, emotion expressions, proactive speech, screen/camera vision, transparent desktop-pet mode, heard-prefix barge-in. |
| [moeru-ai/airi](https://github.com/moeru-ai/airi) (MIT, ~52.4k★) | Live2D/VRM companion, real-time voice, PWA/mobile/desktop packaging, WebGPU, multi-channel co-presence. |
| [semperai/amica](https://github.com/semperai/amica) (MIT code, ~1.6k★) | VRM companion, emotion engine driving blendshapes/voice, camera vision, character import/export. |
| [LiveTalking / MegaTTS / CosyVoice / Qwen3-TTS] | Speech stack reference; our worker uses Qwen3-TTS CustomVoice + Base and faster-whisper `large-v3`. |
| [MuseTalk](https://github.com/TMElyralab/MuseTalk) (MIT, ~7.3k★) | Current lip-sync engine; persistent server already integrated. |
| [EchoMimicV3](https://github.com/antgroup/echomimic_v3) (Apache-2.0), [Ditto](https://github.com/antgroup/ditto-talkinghead) (Apache-2.0), [OmniAvatar](https://github.com/Omni-Avatar/OmniAvatar) (Apache-2.0), [FantasyTalking](https://github.com/Fantasy-AMAP/fantasy-talking), [Linly-Talker](https://github.com/Kedreamix/Linly-Talker) (MIT), [Duix/HeyGem](https://github.com/duixcom/Duix-Avatar) (restrictive licence) | Alternative offline/streaming engines and video-clone approaches; licence check before adoption. |
| Commercial: HeyGen + LiveAvatar, Synthesia, D-ID, Tavus, Runway Characters, Hedra, Akool, Colossyan, Elai, Captions/Mirage, Anam, Simli, LemonSlice | Feature/UX/pricing bar: presets, translation/dubbing, real-time call APIs, embeds/widgets, consent/verification, meeting bots, self-hosted enterprise SKUs. |
| China: 硅基智能/硅语, 腾讯智影, 百度曦灵, 讯飞智作, 魔珐有言, 商汤如影, 京东言犀, 火山引擎, 小冰, 即梦/剪映/可灵; companion apps 星野/猫箱/筑梦岛/Character.AI/Talkie/Replika; AI pets Moflin/BubblePal/Fuzozo | Live-commerce & 2D/3D digital humans, dialects, on-prem appliances, QR/kiosk flows, memory-driven companion retention and child-safety lessons. |

## 3. Consolidated backlog

### A. Realtime calls, streaming and presence

- [x] **A1 · P0 · M — WebRTC media gateway as a separate process.** FastAPI keeps auth/persona/agent;
  a media worker owns the PeerConnection and pacing. `POST /offer` → SDP + session id; DataChannel
  `chat`, `human` (`chat`/`echo`), `interrupt_talk`, `is_speaking`, `action`. H.264
  constrained-baseline + Opus (VP8 optional) + TURN (`ice_public_ip`, TURN on 8443); one common
  `t0` for audio/video release; independent 20 ms Opus packets; immediate IDR on RTCP PLI; tag
  queue items with a turn `epoch`. Avoid grouped audio, unstable pacing, capped idle gaps, stale
  receiver state across cached-idle switches.
- [x] **A2 · P0 · M — Turn-taking and barge-in.** Server Silero VAD (32 ms frames, target 0.3 s
  pre-roll, 0.2 s stop window, 30 s utterance cap) + Smart Turn v3.2 ONNX on CPU; raise VAD
  confidence 0.70→0.85 while speaking + 0.3 s echo tail; ignore pure backchannels; honor stop words;
  prefer content-gated interruption when echo cancellation is imperfect. On barge-in cancel
  agent/TTS/render queues, advance epoch, restore idle within one frame; persist only the heard
  assistant prefix + `[Interrupted by user]`. Target p50 < 1.2 s from user-stop to avatar speech,
  publish p50/p95.
- [x] **A3 · P0 · M/L — Audio-first call UX.** Default push-to-talk; optional hands-free barge-in;
  text fallback; explicit listening/thinking/speaking states; on-screen approvals (never spoken
  approval). Post-call transcript, summary and memory proposals; tasks can continue in text.
- [x] **A4 · P0 · M — Streaming lip-sync and idle.** Extend the persistent MuseTalk server to accept
  PCM chunks and emit frame batches; emit partial frames only when measured FPS ≥ 1.15× target,
  otherwise wait for a clause. Bake per-avatar idle loops at zero GPU cost using the same
  canvas/bbox as speaking frames; if running live silence, use low-level shaped noise (zeros are
  out-of-distribution for wav2vec2 and cause phantom mouthing). One worker = one live session; pool
  workers and return explicit queued/`busy` state instead of oversubscribing VRAM.
- [x] **A5 · P1 · M — “Look at this” scoped screen/photo share.** One screenshot/photo per request
  by default (not continuous capture), persistent red indicator, auto-stop on stop-share, local
  OCR/VLM first; no cross-app capture or cloud upload without consent.
- [x] **A6 · P1 · M — Meeting companion.** Mic + system audio, consent banner, live captions,
  summary, action items; P2: calendar-invited Zoom/Meet/Teams bot with allowlist + recording
  notice; browser-source scene and OBS/virtual-camera guide first.
- [x] **A7 · P1 · M — Virtual camera / OBS presence.** Guide + helpers to feed Avatar into Zoom,
  Teams, Discord via OBS virtual camera; visible AI label and spoken disclosure; meeting identity
  flows.
- [x] **A8 · P1 · M — Streaming TTS / faster first response.** Investigate lower-latency TTS paths
  (FlashHead is video; Qwen3-TTS streaming API not in current Python package; chunked playback
  already helps), optional CosyVoice/other multilingual voices for Chinese; benchmark on H100.
- [x] **A9 · P2 · M — Proactive presence and notifications.** Opt-in check-ins/daily recap/diary,
  quiet hours, no guilt/streak pressure; desktop-pet/menubar/notification presence later.

### B. Agent, tools, approvals and audit

- [x] **B1 · P0 · S/M — Durable approvals and audit.** Persist pending approvals across API
  restarts (currently in-memory per process), idempotent resume, expiry/timeout = deny, scoped
  allow-once/session/always/deny, re-prompt after idle or every few rounds, hash-chained audit log
  storing tool, argument hash, spoken summary, policy result, approver, timestamp. Decisions only
  through Avatar host API, never via a model tool call.
- [x] **B2 · P0 · S — Approval card upgrade.** Show tool, target, payload/diff, consequence and
  expiry; support Decline, Edit arguments and interrupt; voice only summarizes, approval stays on
  screen.
- [x] **B3 · P1 · M — Risk tiers and policy engine.** Read-only auto; reversible writes ask once per
  scope; external sends, spending, deletion, posting, meetings, checkout always ask; allow-list
  tools/domains; egress kill switch; prompt-injection checks on tool output/vision/RAG text.
- [x] **B4 · P1 · M — openJiuwen reuse.** Use openJiuwen MCP client (stdio/SSE/HTTP), LongTermMemory
  (vector retrieve/delete), retrieval (Chroma/Milvus, hybrid/graph/rerank), approval hooks with
  title/reason/deadline, MCP elicitation; avoid building duplicate RAG where possible.
- [x] **B5 · P1 · M/L — Tool bridge and more tools.** Expose Avatar actions `avatar.say`,
  `avatar.show_asset`, `avatar.render_video`, `avatar.remember_candidate`, `avatar.start_call`;
  add calendar, email, tasks, notes, browser and meetings tools with risk tiers and receipts.
- [x] **B6 · P1 · M — Foreground/background agent split.** ReActAgent stays the brain, decoupled
  from media; long tools run in durable background service; short spoken acknowledgement; task
  events carry monotonic `seq` for reconnect replay; completion injected as a new turn; durable
  task centre (reminders, briefings, renders, memory cleanup) with cancel/status and per-channel
  opt-in.
- [x] **B7 · P1 · M — MCP connector manager.** Allowlist, per-tool scopes, local-first defaults,
  approval for untrusted servers, tool status/health.
- [x] **B8 · P2 · L — Isolated browser automation.** Playwright via openJiuwen with isolated
  profile, live view, pause/takeover, domain allowlist, commitment approvals, screenshot evidence.
- [x] **B9 · P2 · M — Interactive training/LMS/webhooks.** Chapters, quizzes, branching,
  SCORM/xAPI, webhooks, MCP/n8n, white-label kiosk.

### C. Memory, knowledge and personalisation

- [x] **C1 · P1 · M — Memory screen with provenance.** Every fact shows source quote, timestamp,
  pin/edit/delete, auto-capture on/off; separate global user profile from per-persona memory;
  “what do you know about me?” always shows sources. Existing manual notes + auto-memory are the
  base.
- [x] **C2 · P1 · M — Candidate facts with Accept/Edit/Forget.** Auto-extraction proposes facts;
  user accepts/edits/forgets before they become durable (our current auto-save can evolve to
  proposal mode / optional auto-save toggle).
- [x] **C3 · P1 · M — Rolling summary on context overflow** (~one LLM call per ~30 turns, like
  ai-avatar-system) plus kept recent turns; avoid unbounded history.
- [x] **C4 · P1 · M — Local embedding RAG (opt-in).** SQLite transcripts/settings/audit; local
  embedder (e.g. Ollama BGE-M3) + openJiuwen LongTermMemory/Chroma; working context, pinned
  profile facts, episodic summaries, opt-in document RAG with citations and deletion.
- [x] **C5 · P1 · S — “Remember this” control in chat** and post-call memory proposals; preview
  before save; delete clears DB, vectors, summaries, backups and exports.
- [x] **C6 · P1 · S — Redact before cloud calls** (secrets/PII) for user-controlled privacy.
- [x] **C7 · P2 · M — Knowledge packs/templates** for Presenter/assistant, not v1 companion memory.

### D. Creator, personas, coach and Presenter

- [x] **D1 · P1 · S/M — Persona studio polish.** Photo crop/validation, in-browser voice recording
  flow with consent, live persona preview, script/style starter packs with rubrics.
- [x] **D2 · P1 · M — Coach packs and scorecards.** Scenario cards (language role-play, interview,
  hard conversation), role/rubric, post-session scorecard with evidence quotes and next drill;
  progress history.
- [x] **D3 · P1 · M — Presenter Studio 2.0.** Presets/brand kit, 16:9/9:16, burned-in or SRT/VTT
  captions, 3-second preview, saved scripts/history, retry, batch/queue renders over persistent
  MuseTalk server, sequential job queue, staging→atomic publish, AI label baked into pre-encode
  frames + MP4 metadata/C2PA.
- [x] **D4 · P1 · M/L — Input-to-video.** PDF/PPTX/URL → outline → scenes → slides/B-roll with
  presenter inset; browser recording with cursor highlight/avatar corner.
- [x] **D5 · P2 · L — Dubbing room.** Transcribe → glossary translation → voice + lip-sync,
  segment proofreading/re-render; 120–175 language feature bar from HeyGen/Synthesia/Akool.
- [x] **D6 · P1 · S — Persona share/import cards.** Export/import persona configs (photos/voices
  excluded by default), memory backups, transcripts, captioned MP4/SRT with provenance/revocable
  licence.
- [x] **D7 · P1 · M — Emotion/gesture side-channel.** LLM emits `{text, emotion, intensity, gesture,
  pause}` stripped before TTS; map to voice style, expressions, small gestures, idle blink/gaze
  states; default neutral. Voice design/emotion controls later.
- [x] **D8 · P1 · S/M — Guided first run.** 3-minute path: mode → persona → photo/voice consent →
  mic/camera test → first win; keepable 60-second demo; clone-free presets available.
- [x] **D9 · P1 · S — Conversation recordings/export.** Text, transcript, audio/video replies and
  summary export; Presenter SRT/VTT.

### E. Distribution, embed, share, mobile and packaging

- [x] **E1 · P1 · M/L — Visitor channels and embed.** Immutable channel snapshot with editable
  branding; token rotation, domain/CIDR allowlist, concurrency cap, per-IP rate limit; public
  config without prompts/keys. `<avatar-stage>` web component + JS/React SDK: `mount/connect/ask/
  say/interrupt/mic`, events `state`, `subtitle`, `tool`; page abilities via DataChannel
  `tool_call`/`tool_result` with optional approval per ability.
- [x] **E2 · P1 · M — Share links.** Read-only video/chat page with password, expiry, view limit,
  OG card, AI label, download; unlisted default; scoped API tokens.
- [x] **E3 · P1 · M — PWA / mobile polish.** Installable Studio (manifest/icons), safe-area layout,
  background reconnect, offline shell, queued renders, phone capture via QR; Electron desktop pet
  later.
- [x] **E4 · P1 · S — Exports pack.** Vertical video, SRT/VTT, thumbnails, batch export.
- [x] **E5 · P1 · S — Local analytics (opt-in).** Views, completion, CTA clicks, call minutes,
  drop-off, top questions; CSV; zero telemetry by default.
- [x] **E6 · P2 · M/L — White-label kiosk / interactive training / SCORM/xAPI / webhooks / n8n.**
- [x] **E7 · P2 · M — OBS/virtual-camera guide and overlay scene.**

### F. Trust, safety, consent, provenance and compliance

- [x] Voice consent checkbox, consent timestamp metadata, local transcription, delete/reset voice;
  auto-memory toggle `AVATAR_AUTO_MEMORY=false`; approval-gated `save_note`; local-first storage.
- [x] **F1 · P0 · S/M — Consent vault and revocation.** Subject, scope, expiry, evidence hash;
  versioned/recorded live consent studio (camera challenge/QR handoff); enforce at clone/render;
  revocation deletes samples, cloned voices, prepared-face cache, idle/gesture bakes and
  policy-selected renders; age gate and “this is me” attestation; block public figures/minors.
- [x] **F2 · P0 · S/M — Provenance kit.** Visible “AI-generated” badge, persistent in-call AI badge,
  first-turn spoken disclosure, end-card, burned-in pre-encode mark, MP4 metadata manifest
  (provider, model, content ID, consent ID), optional C2PA/watermarking, enforced on all exports.
- [x] **F3 · P0 · S — In-call transparency and easy exit.** Stop by button/voice/keyword; no
  pressure to continue.
- [x] **F4 · P1 · M — Moderation and guardrails.** Moderate text before TTS; policy-check tool
  arguments; RAG/vision prompt-injection filtering; egress kill switch; NSFW/violence/public-figure
  blocks; upload duplicate-likeness warning.
- [x] **F5 · P1 · M — Wellbeing and minors.** Companion/voice cloning/open-ended chat 18+ default
  where appropriate; minor mode (companion off, time limits, guardian notice/consent under 14);
  localized crisis phrases/helplines; break/quiet-hour reminders; no claims of feelings/sentience/
  professional expertise; no guilt/exclusivity/streaks; “forget me” deletes DB/vectors/summaries/
  backups/exports.
- [x] **F6 · P1 · M — China compliance pack.** Bilingual consent, visible + implicit AI labels
  (content type, provider, content ID) that cannot be removed/forged, six-month logs, deletion
  report, separate consent for face/voice edits, anthropomorphic interactive service measures
  (age/guardian/emergency contact, crisis intervention, two-hour reminders, easy exit, data copy/
  delete, separate training consent, security assessment/filing, live real-name/virtual-avatar
  registration).
- [x] **F7 · P1 · S — Audit/tamper evidence.** Hash-chained local audit log of tool calls,
  approvals, memory writes/deletes, renders and outbound data, linked to artifacts.
- [x] **F8 · P1 · S — Data hygiene.** Encryption at rest for photos/voice where feasible, no
  training on user data by default, retention/cleanup, preview-before-save; export/delete report.

### G. Operations, self-hosting and packaging

- [x] **G1 · P1 · M — One-command self-hosting.** Docker Compose profiles mock/CPU/GPU/TURN; Windows,
  WSL2 and Linux docs; model packs/VRAM preflight; `doctor` command; backup/restore/upgrade docs.
- [x] **G2 · P1 · M — Packaging.** PyPI wheel, static web bundle, Windows installer script, Docker
  images, SBOM/licence audit; PWA first, Electron later.
- [x] **G3 · P1 · S — Mock avatar/voice mode** so WebRTC/permissions can be tested without GPU model
  weights (OpenTalking/other project example).
- [x] **G4 · P1 · S — Latency and quality benchmarks.** Publish p50/p95 for first audio, first
  lip-synced frame, interrupt latency, video render time on H100; stage-timing schema + metrics.
- [x] **G5 · P1 · M — Hosted-mode auth/accounts.** Rate limits, upload quotas, session auth, CSRF/
  origin checks; local mode stays account-free; SSO/audit/retention for team/enterprise tier later.
- [x] **G6 · P2 · M — Billing/credits optional layer?** Avatar positioning: unlimited local
  renders, no per-minute meter; paid support/onboarding/templates/enterprise features instead.

### H. Avatar rendering engines and quality R&D

- [x] **H1 · P1 · M/L — Pluggable avatar engines.** Add optional FlashHead (live quality path),
  evaluate EchoMimicV3/Ditto/OmniAvatar (offline/Presenter), optional LiveAvatar adapter for
  offline high-fidelity Presenter only; keep MuseTalk default and honest fallbacks. Verify weight
  licences (FlashHead Lite pack, HDTF, InsightFace, LTX, face parsing/S3FD).
- [x] **H2 · P1 · M — Full-head / half-body compositor; idle motion** (blink, breathing, gaze drift,
  listening/thinking loops); same canvas/bbox between idle and speaking frames.
- [x] **H3 · P2 · M — Live2D/VRM option?** Evaluate lighter 2D/3D companion mode (Open-LLM-VTuber/
  AIRI/Amica patterns; Live2D sample licences separate).
- [x] **H4 · P1 · S — Voice design/emotion and multilingual quality tests** (Mandarin + Cantonese,
  Sichuanese, Northeastern, zh-en code-switch, Russian, English; WER/quality/latency).
- [x] **H5 · P1 · S — Synthetic portrait/demo pack** for README/demo and consent-free tests in
  addition to user-provided demo face.

### I. China market opportunities (beyond compliance)

- [x] **I1 · P2 · M — Mandarin/Cantonese/dialect voices** and zh-en code-switch evaluation.
- [x] **I2 · P2 · M — H5/PWA + QR kiosk flows**, WeChat login/mini-program bridge where legal and
  appropriate; offline intranet appliance with model packs for government, vocational education,
  tourism and elder care (“no data leaves the site” wins).
- [x] **I3 · P2 · M — Vertical China packs**: tourism audio guide/cultural site, vocational
  training, compliance/elder care; live-commerce clone workflow as a separate product track only
  after compliance review.
- [x] **I4 · P2 · M — Local deployment partners** / domestic model providers (Qwen/DeepSeek/etc.)
  with bilingual docs.

## 4. Prioritized execution order

### Phase 1 — P0 (make Avatar alive, safe and trustworthy)

1. **A1–A4, A12–A13**: WebRTC media gateway (aiortc/`wrtc` behind a transport interface, TURN/TLS
   on 443 + preflight tester) + Silero/Smart Turn turn-taking + barge-in + audio-first call mode +
   streaming MuseTalk/idle loops + iOS Safari audio-resilience module. Target p50 < 1.2 s stop→speech.
2. **B1–B2, G9**: durable approvals (expiry, idempotency, audit chain), richer approval card, and an
   automated regression suite (Inspect AI-style: approval expiry, never-voice-approve, injection
   corpus, heard-prefix truncation, forget-me, latency budgets) with optional OTel turn spans.
3. **F1–F3, F9–F10, J1–J4, J16–J22**: consent vault/revocation with teach-back consent, layered
   provenance (visible mark → audio watermark → C2PA metadata → “How this was made”), in-call AI
   badge/transparency, GB 45438-2025 export profile, streaming announcement protocol, keyboard/
   dialog completeness, live captions, low-stimulus mode, disclosure/deletion/crisis/“Real talk” UX.
4. **C1/C5, J8–J10, J19**: memory screen with provenance and deletion scopes, “remember this”,
   auto-capture toggle and safe forget; latency masking ladder; three-channel state machine;
   endpointing corpus test (en/zh/ru).
5. **A5, B3/B13/B14, F4, J13**: scoped screenshot/vision share, risk tiers, prompt-injection
   defence, egress policy proxy with receipts, moderation, realism ladder and calm-sensitive voice.
6. **I1/F6, J23–J25, J27**: China labelling/Order 21-compliance pack (per mode), dialect evaluation
   plan, wellbeing/minor-mode/overdependence UX, moderation transparency, mobile/PWA accessibility.

### Phase 2 — P1 (make Avatar useful, shareable and complete)

- **B3–B7**: risk-tier policies, openJiuwen MCP/LongTermMemory reuse, tool bridge, background task
  centre, MCP manager, browser automation (P2 after B3–B7).
- **D1–D4, D6–D9**: persona studio polish, coach packs/scorecards, Presenter 2.0 with captions/
  vertical/batch, input-to-video, share/import cards, emotion tags, guided first run, export pack.
- **E1–E5**: visitor channels + `<avatar-stage>` SDK, share links, PWA/mobile polish, present
  exports, opt-in local analytics.
- **F4–F8**: moderation/guardrails, wellbeing/minors, China compliance pack, audit log, data
  hygiene/encryption/retention.
- **G1–G5**: Compose profiles/doctor/VRAM preflight, packaging/SBOM, mock mode, latency benchmarks,
  hosted auth/limits.
- **H1–H2, H4**: pluggable engines/idle motion/full-head evaluation, multilingual/dialect testing.

### Phase 3 — P2 (scale and differentiation)

- **A9, A14–A15, B8–B9/B15, C10, D5, E6–E7, G6/G10, H3, I2–I4, J30**: meeting bot, dubbing room,
  interactive training/LMS/webhooks/kiosk, LiveAvatar Presenter tier, Live2D/VRM companion, China
  vertical packs/offline appliance, Tauri/Capacitor desktop & pet shell with streamer kit, advanced
  proactive presence, white-label/enterprise features.
- **Vertical packs (§5d)**: Legacy/Memoir Studio + estate rules, read-along/storybook, reminiscence
  care-home companion, local companion-device bridge, avatar-led survey/interview, multi-persona and
  screen-aware roleplay, short-form dialogue drama, tabletop RPG/NPC mode, human-puppet VTuber mode,
  voice-first check-in, visual assist, clear-speech elder mode.
- **Early P1/P0 footholds to start soon**: K3 “no-answer” Socratic gate + explain-back, M1–M2
  anti-fraud rehearsal/elder verification, N2 elder/clear-speech mode, O3 pre-call warm-up + coach
  debrief, P1 Curator Docent Pack, K1 Pronunciation Studio, L1 Legacy Studio.

## 5. Non-goals and constraints to keep

- **No telemetry, no hidden cloud, local-first defaults.** External LLM/TTS/ASR use only when
  explicitly configured.
- **No face swap, celebrity/public-figure presets, non-consensual upload flows, minors-targeted
  companionship, or deepfake/deceptive political content.**
- **Never auto-approve live runs.** Approvals are explicit on-screen decisions by the user; voice
  cannot approve.
- **Never copy GPL/AGPL/non-commercial code or weights blindly.** Prefer MIT/Apache components
  (openJiuwen, MuseTalk, Qwen3-TTS, faster-whisper, FastAPI, React); verify licences for FlashHead/
  LiveAvatar/MuseTalk weights, LivePortrait/InsightFace, Duix and Live2D assets. Publish SBOM.
- **Do not claim unverified capabilities.** Mock/fallback paths and capability status must be honest
  in UI and docs.
- **Wellness, minors and civic safety.** Wellness/coaching personas are “not therapy”, never diagnose
  or give medication/dosage advice; companion/voice-cloning defaults to 18+ with a minor mode guarded
  by guardian consent; no child face or voice cloning; anti-fraud drills never impersonate real police
  or banks, never collect OTPs, and are clearly labelled as practice.
- **Accessibility is release-blocking.** Studio, embed and kiosk target WCAG 2.2 AA (EN 301 549);
  accessibility defects that block a core task stop a release. AI signers are not certified
  interpreters for medical, legal or emergency use.

## 5b. Wave 3 additions — protocols, tooling, deployment and provenance

### Tools and standards to evaluate

| Tool / standard | Licence | Use |
|---|---|---|
| [LiveKit server](https://github.com/livekit/livekit) + [Agents](https://github.com/livekit/agents) | Apache-2.0 (turn-detector models separate) | Optional production SFU transport (rooms, SIP, embedded TURN on 443, mobile SDKs) behind a transport interface; not a hard dependency by default. |
| [Pipecat](https://github.com/pipecat-ai/pipecat) | BSD-2-Clause | Reference pipeline abstractions (frame processors, interruption, VAD, SmallWebRTC patterns). |
| [Python WebRTC `wrtc`](https://github.com/MarshalX/python-webrtc) / [aiortc](https://github.com/aiortc/aiortc) | BSD-3-Clause | `wrtc` (libwebrtc M152, aiortc-compat layer) vs pure-Python aiortc for the A1 media worker; note aiortc jitter-buffer/ICE limits. |
| [MediaMTX](https://github.com/bluenviron/mediamtx) + [WHIP RFC 9725](https://www.rfc-editor.org/info/rfc9725/) + WHEP (draft) | MIT | WHIP ingest for OBS/browser; WHEP read-only playback for share links, kiosks and OBS browser sources. |
| [MCP spec 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28) + MCP Apps | Spec open; SDKs MIT | Stateless Streamable HTTP, `server/discover`, `subscriptions/listen`, Tasks extension for long jobs, sampling deprecated; URL-mode + form-mode elicitation host-mediated. |
| [AG-UI 1.0](https://github.com/ag-ui-protocol/ag-ui) / [A2UI 1.0](https://github.com/a2ui-project/a2ui) / [A2A](https://github.com/a2aproject/A2A) | MIT / Apache-2.0 | AG-UI event bridge (lifecycle, tools, interrupts/resume, usage, attribution); A2UI allow-listed component catalog for cards; A2A agent card/endpoint for remote tasks. |
| [c2pa-rs](https://github.com/contentauth/c2pa-rs) / [c2patool](https://github.com/contentauth/c2patool) / [c2pa-python](https://github.com/contentauth/c2pa-python) / [c2pa-js](https://github.com/contentauth/c2pa-js) | MIT/Apache-2.0 | Signed Content Credentials in MP4/WAV/images + browser verification (WASM). |
| [AudioSeal](https://github.com/facebookresearch/audioseal) / [Perth](https://github.com/resemble-ai/Perth) | MIT | Robust in-audio watermarks surviving re-encode (AudioSeal weights MIT since 2024; Perth embeds in speech bands). |
| [openJiuwen agent-memory](https://github.com/openJiuwen-ai/agent-memory) + agent-core retrieval | Apache-2.0 | Evaluate JiuwenMemory/LongTermMemory (MCP server, Portal UI, SQLite/Markdown/Chroma/Milvus) as memory backend called through host API; agent-core hybrid+rerank. |
| [Docling](https://github.com/docling-project/docling) (+ MarkItDown; MinerU optional) | MIT (MinerU extra terms) | Local PDF/Office/HTML ingestion with layout, tables, OCR and page/bbox provenance; skip Marker (weights revenue-gated). |
| [sqlite-vec](https://github.com/asg017/sqlite-vec) + [Qwen3-Embedding](https://github.com/QwenLM/Qwen3-Embedding) / [BGE-M3](https://huggingface.co/BAAI/bge-m3) | MIT/Apache-2.0; Apache-2.0; MIT | Zero-service vector/FTS store; Qwen3-Embedding-0.6B default local embedder; BGE-M3 via FlagEmbedding/infinity for sparse+ColBERT hybrid (Ollama exposes dense only). |
| [Docker MCP Gateway](https://github.com/docker/mcp-gateway), microsandbox/e2b | MIT / Apache-2.0 | Container/microVM isolation for untrusted MCP servers and code tools. |
| [LlamaFirewall](https://github.com/meta-llama/PurpleLlama) / Prompt Guard 2 / Llama Guard 4 | MIT framework; Llama 4 Community weights | Prompt-injection defense on tool output/RAG/OCR; optional content moderation; note weights are not OSI. |
| [Inspect AI](https://github.com/UKGovernmentBEIS/inspect_ai) / OpenTelemetry spans | MIT | CI eval suite (approval expiry/idempotency, never-voice-approve, injection corpus, heard-prefix barge-in, forget-me completeness, latency budgets); local opt-in turn spans instead of heavy Langfuse/Phoenix defaults. |
| [Tauri 2](https://github.com/tauri-apps/tauri) + Capacitor | MIT/Apache-2.0 | Desktop/mobile shell for the PWA (smaller than Electron); test WKWebView/iOS Safari audio bugs. |
| [Speaches](https://github.com/Speaches-ai/speaches) / Kokoro / FastRTC / vLLM / SGLang / llama.cpp | MIT/Apache-2.0 (check phonemizer/GPL) | CPU/laptop fallback profile and local runtimes; avoid Piper GPL and TEN/Agora restricted licence. |
| [Syft](https://github.com/anchore/syft) / [Trivy](https://github.com/aquasecurity/trivy) / Grant | Apache-2.0 | SBOM (CycloneDX/SPDX), vulnerability scan and licence gate in CI; attach signed SBOM + model licence manifest to releases. |

### New backlog items (Wave 3)

- [x] **A10 · P1 · M — WHEP read-only playback lane** via MediaMTX for share links, kiosks, OBS browser source and watch-only viewers; keep interactive calls on the A1 gateway.
- [x] **A11 · P1 · M — `wrtc` media engine option** (libwebrtc M152) behind the A1 transport interface; track beta status, OpenH264 download/patent caveat and jitter-buffer/pacing quality; keep aiortc fallback.
- [x] **A12 · P0 · S — TURN/TLS on 443 + short-lived REST credentials + “can I connect?” preflight tester** (UDP/non-443 blocked in corporate/IoT Wi-Fi; 8443 often fails). Use coturn pinned images or LiveKit embedded TURN if adopted; never ship static TURN secrets.
- [x] **A13 · P0 · S — iOS Safari audio-resilience module**: handle `visibilitychange` and `AudioContext.state === "interrupted"`, recreate context/element on user tap (never blindly await `resume()`), wake-lock/keep-visible call mode, explicit “tap to reconnect audio” after app switch, acceptance tests for WebKit bugs (291892/281955/281566).
- [x] **A14 · P2 · M — WHIP ingest + OBS WebSocket scene control** for Presenter/meeting scenes; integrate OBS via WebSocket/WHIP only (GPL-2.0, never bundle).
- [x] **A15 · P2 · M — OpenAI-Realtime-shaped adapter** for cloud/self-hosted fallbacks (Qwen-Omni-Realtime via DashScope, Gemini Live, vLLM-Omni `/v1/realtime`) behind one event contract; local Qwen3-TTS remains default.
- [x] **B10 · P1 · M — AG-UI 1.0 event bridge** for Studio/task centre (run lifecycle, tool calls, interrupts/resume, token usage, subagent attribution) replacing bespoke event names; **A2UI 1.0 allow-listed catalog** for approval cards, scorecards and tool results (no arbitrary HTML).
- [x] **B11 · P1 · S — MCP 2026-07-28 readiness**: `server/discover`, stateless Streamable HTTP, `subscriptions/listen`, Tasks extension for long renders/background jobs, URL/form-mode elicitation host-mediated; do not build on sampling; pin revision compatible with openJiuwen SDK.
- [x] **B12 · P1 · S — OpenAPI 3.1 spec + generated TypeScript client + signed webhooks** (Standard Webhooks-style id/timestamp/signature, CloudEvents envelope) as foundation for `<avatar-stage>`, n8n, LMS and partners; **P2**: A2A agent card/endpoint for offloading Presenter renders/research to a local Avatar.
- [x] **B13 · P1 · S/M — prompt-injection defence**: Prompt Guard 2 / LlamaFirewall-style AlignmentCheck on tool output, RAG chunks and vision OCR before entering ReActAgent; optional Llama Guard 4 on GPU (note licence).
- [x] **B14 · P1 · M — local policy proxy with per-tool egress receipts** (domain allowlist, bytes out, redaction log) wired into the B1 audit chain; testable egress kill switch.
- [x] **B15 · P2 · M — sandbox untrusted MCP servers/code tools** with Docker MCP Gateway or microsandbox/e2b microVMs; per-session limits; plain-Windows stdio servers with allowlists otherwise.
- [x] **C8 · P1 · S/M — memory backend evaluation**: try openJiuwen `agent-memory`/JiuwenMemory MCP + Portal (host-API mediated, per-user/per-persona scope) before building more custom UI; default store `sqlite-vec` + FTS5 (single-file backup/verifiable deletion); Chroma optional local, Milvus only if already deployed.
- [x] **C9 · P1 · S/M — embedding tiering + local ingestion**: Qwen3-Embedding-0.6B default (Apache-2.0) via Ollama/llama.cpp; BGE-M3 via FlagEmbedding/infinity for sparse+ColBERT hybrid; Docling pipeline with page/bbox provenance, OCR and chunk hashes; MarkItDown cheap Office path.
- [x] **C10 · P2 · L — temporal facts via Graphiti** (Apache-2.0, opt-in) for “what changed / when did I say” with supersession and citations; not default.
- [x] **F9 · P0 · S/M — China GB 45438-2025 export profile**: AIGC metadata JSON (Annex E) embedded in MP4/PNG/WAV metadata; visible mark ≥5% of shortest side, opening frame ≥2 s for video; audio spoken notice or short-long/short-short rhythm; persistent interface label; six-month logs when explicit label is removed on request.
- [x] **F10 · P0 · M — layered export provenance kit**: visible/burned-in mark → Perth or AudioSeal audio watermark → C2PA manifest (c2pa-python/c2patool) with consent ID and audit hash → public verification page/scan endpoint (c2pa-web); C2PA alone is strippable, so watermark + manifest together. EU AI Act Art. 50 applies since 2 Aug 2026 (machine-readable marking + detection).
- [x] **F11 ? P1 ? S ? Health/wellness claim policy.** Banned diagnosis/dosage/cure/OTP terms, "wellness not therapy" scope, crisis/988 escalation with human handoff, no medication/dosage/OTP, configurable state-law gating via `AVATAR_WELLNESS_ALLOWED_STATES`, local audit without claim text.
- [x] **G7 · P1 · S — release SBOM + licence gate**: Syft CycloneDX/SPDX, Trivy, Anchore Grant in CI; attach signed SBOM and model licence manifest (weights separate from code; avoid Llama Guard/Prompt Guard Apache-only claims; NDI/OBS/TEN caveats).
- [x] **G8 · P1 · S/M — CPU/laptop fallback profile**: Speaches (OpenAI-compatible faster-whisper + Kokoro) or Kokoro-ONNX, Ollama/llama.cpp with `OLLAMA_NO_CLOUD=1`, FastRTC mock transport for WebRTC tests without GPU; watch GPL phonemizers/Piper.
- [x] **G9 · P1 · S — Inspect AI regression suite + OpenTelemetry turn spans** (capture → VAD → ASR → LLM → TTS → first frame → audio out) exported to a local opt-in viewer; optional Langfuse/Phoenix sinks only.
- [x] **G10 · P2 · M — Tauri 2 desktop + Capacitor mobile shell** reusing PWA, tray/global hotkey/desktop pet, signed auto-update; test each OS webview; iOS background audio deferred to native audio session.

### Sharpened decisions / gotchas

- **Transport default**: keep the self-hosted single-process gateway; evaluate `wrtc` for libwebrtc quality; adopt LiveKit only for multi-party rooms/SIP/mobile SDK product needs. WebSocket stays for control/text fallback; WebRTC for mic/avatar media; WHIP standards-track, WHEP draft (version-pin).
- **TURN**: TLS 443 for restrictive networks; pinned coturn or LiveKit embedded TURN; short-lived credentials.
- **iOS**: foreground call with wake-lock; explicit reconnect-audio UX after app switch; PWA is not a native background-call replacement.
- **MCP**: target 2026-07-28; expect openJiuwen SDK lag; host-mediated elicitation/approval only — model-initiated sampling/elicitation never auto-approves.
- **Memory**: start with JiuwenMemory/agent-memory + SQLite/sqlite-vec, not mem0/Letta/Zep servers by default.
- **China availability**: OpenAI/Gemini/Google hosted APIs unreliable on-prem; prefer DashScope Qwen-Omni-Realtime (cn-beijing) or self-hosted vLLM-Omni; offline packs via domestic HF/Hub/PyPI mirrors; avoid Docker Hub dependence; bilingual docs.
- **Provenance**: visible mark + metadata + robust audio watermark are mandatory on exports (not “optional”); C2PA alone is strippable.
- **Licences**: TTS/LLM/guard weights separate from code; check Qwen3-TTS/MuseTalk/FlashHead weights; OBS GPL-2.0 (integration only); Phoenix Elv2; Braintrust self-host enterprise-only.

## 5c. Wave 3 additions — accessibility, conversation feel and trust UX

### Standards and research to cite

- **WCAG 2.2 AA** ([TR/WCAG22](https://www.w3.org/TR/WCAG22/)): focus not obscured, dragging movements,
  24×24 px target size minimum, consistent help, redundant entry, accessible authentication. There is
  **no WCAG 2.3**; WCAG 3.0 is a Working Draft (10 Sep 2026) and cannot be used for conformance claims.
  Cognitive guidance: [W3C COGA](https://www.w3.org/TR/coga-usable/).
- **Screen readers + streaming**: token-by-token `aria-live`/`role=log` updates flood screen readers; the
  visible stream should be silent, with a pre-existing polite status region announcing start/end or
  sentence chunks and completed messages appended to `role=log` ([WCAG 4.1.3](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)).
- **Deaf/HoH**: caption usability depends on word importance and latency more than raw WER
  (Kafle & Huenerfauth ASSETS'17; ASSETS'26 delay penalties); users want caption control (Kawas et al.
  ASSETS'16); confidence styling distracts (Berke et al. ASSETS'17). Signing avatars are contested for
  interpreting; acceptable only for impersonal/rote content (Bragg ASSETS'19; Tran ASSETS'23).
  Atypical speech: baseline WER 3.4% typical vs 36.3% dysarthric Parkinson's (SAP, JSLHR 2024).
- **Turn-taking**: human gaps 0–200 ms (Stivers et al. PNAS 2009); fast path for short turns, filler only
  as signal (Google Duplex 2018); latency effects depend on user experience (Gnewuch ECIS'18; BISE 2022);
  justifying waits raises trust (CUI'24). Open detectors: Smart Turn v3.2 (BSD-2, 23 languages incl.
  zh/ru) and LiveKit Turn Detector (9.9% false cut-offs at 300 ms budget).
- **Lip-sync / realism**: ITU-R BT.1359 detectability ≈ +45/−125 ms, acceptability +90/−185 ms; sync can
  matter more than absolute delay (ITU-T P.1305). Realistic video-conference faces can reduce
  self-disclosure vs voice/abstract (Bailenson 2006); realistic-face effects small (Yee CHI'07).
- **Trust / memory**: disclosure reduces sales conversion (−79.7%, Luo et al. 2019) — design disclosure,
  never A/B-test it away. Chat deletion is assumed by users to erase memory but platforms decouple them
  (CHI'26 walkthrough/interviews/HAI'26) — deletion scopes must match mental models.
- **Wellbeing**: heavy voluntary chatbot use correlates with worse loneliness/dependence (Fang et al.
  2025, n=981); sycophancy is preferred yet reduces prosocial intentions (Cheng et al. Science 2026);
  companion harms include role-taking dependence and distress after changes (Laestadius 2024); FTC
  6(b) inquiry into companion chatbots (2025).
- **Regulatory dates**: EU AI Act Art. 50 in force **2 Aug 2026** (provider marking grace to 2 Dec 2026);
  China labelling rules + **GB 45438-2025** since **1 Sep 2025**; China anthropomorphic-interaction
  rules **Order 21 in force 15 Jul 2026** — scope is *continuous emotional interaction*
  (companion/coach style) and excludes pure work/knowledge/education assistants without it, so
  compliance applies per persona mode. California SB 243 since **1 Jan 2026** (follow-on "Adam's Law"
  reported for 2027 — confirm with counsel); UK OSA HEAA duties since 25 Jul 2025, self-declaration is
  not "highly effective" (Ofcom).

### New backlog items — J. Accessibility, conversation feel, trust UX

**Accessibility**

- [x] **J1 · P0 · S — Streaming announcement protocol**: silent visible stream + pre-existing `role=status`
  (start/end or sentence chunks) + completed messages appended to `role=log`; focus never moves; Stop
  keyboard-reachable; test NVDA/Chrome, VoiceOver/Safari+iOS, TalkBack.
- [x] **J2 · P0 · S — Keyboard/switch-complete call and approval UI**: `<dialog>`/alertdialog with focus
  return, no mouse-only hold-to-talk, 24 px targets (44 px for call controls), WCAG 2.4.11/2.5.7/2.5.8 checks.
- [x] **J3 · P0 · M — Live call captions**: toggleable, resizable, high-contrast, speaker-labelled,
  delta-free, key-term boosting from names/notes; “Repeat that”/“Slower” voice commands; measure WER,
  key-term accuracy and caption lag.
- [x] **J4 · P0 · S — Low-stimulus mode**: “Voice + text, avatar off”; never autoplay lip-sync in
  gallery/empty states; honor `prefers-reduced-motion`; no flashing/parallax.
- [x] **J5 · P1 · S — Presenter accessibility pack**: SRT/VTT + transcript, text description of on-screen
  slides/visuals (WCAG 1.2.3/1.2.5), caption CPS/line rules (BBC/Netflix style), alt thumbnails.
- [x] **J6 · P1 · S — Plain-language mode**: short-sentence replies, “Explain simply”, stepwise approval
  summaries; consent copy at plain-language level (≤ grade 8 / plain Chinese).
- [x] **J7 · P1 · M — Inclusive voice capture**: no-timeout hold-to-record, replay passphrase, upload
  samples, noise/dysarthria-tolerant fallback to type; “voice banking” framing.

**Conversation feel**

- [x] **J8 · P0 · M — Latency budget + honest masking ladder**: fast-path acknowledgement for greetings;
  staged progress (“Searching your notes…”) for tools; no fake “hmm” during long waits; publish TTFA p50/p95.
- [x] **J9 · P0 · S — Three-channel state machine**: text label + icon + `role=status` for
  listening/thinking/speaking/interrupted/queued; optional distinct earcons; never animation-only.
- [x] **J10 · P0 · M — Endpointing corpus test**: lists, numbers, self-corrections, mid-sentence pauses,
  “um”, en/zh/ru; plot false cut-off vs latency; ignore backchannels.
- [x] **J11 · P1 · M — A/V sync SLO**: |offset| within ±80 ms; reject beyond +45/−125 ms; audio streams
  while video renders; lip-sync regression via LSE-C/LSE-D + human ratings.
- [x] **J12 · P1 · S — Floor control**: “Let me finish” / interruption sensitivity setting; optional
  backchannels with off switch; captions pause cleanly on barge-in.

**Voice/avatar design**

- [x] **J13 · P1 · M — Realism ladder per persona**: photo lip-sync / still portrait + voice / text-only;
  calm neutral expression on sensitive topics; no auto-enhanced smiles on crisis/sad turns.
- [x] **J14 · P1 · S — Voice QA and anti-manipulation prosody**: MOS (ITU-T P.800), P.835, UTMOS/NISQA,
  loudness normalization; ban pleading/crying/guilt-coded styles; measure RTF and first-audio.
- [x] **J15 · P1 · S — “Gentle honesty” style**: persona instruction to disagree kindly, avoid sycophancy
  and “I need you” language; evaluated on a conflict/advice test set.

**Consent, provenance, transparency**

- [x] **J16 · P0 · S — Layered just-in-time cloning consent**: 3 screens (what we create → where it may
  appear → how to revoke), scope chips, default expiry, expandable detail, teach-back check; store
  versioned evidence hash.
- [x] **J17 · P0 · S — Disclosure placement test**: persistent badge + first-turn spoken line + persona
  role; no footer-only; verify unaided recall at 30 s and 5 min.
- [x] **J18 · P0 · M — “How this was made” panel** from badge/end-card: AI-generated, model, voice type
  (cloned/preset), edits, consent ID, C2PA manifest download; mark survives export/copy/share.
- [x] **J19 · P0 · S — Deletion mental-model UI**: separate “chat”, “memory”, “voice clone”, “renders”,
  “backups” scopes with counts, what stops working, and a post-delete receipt with dates.
- [x] **J20 · P1 · S — Bystander notice kit**: visitor-channel/meeting join banner, recording indicator,
  per-session consent receipt, 2-hour reminder for continuous companion use.

**Safety and wellbeing**

- [x] **J21 · P0 · M — Crisis flow**: warm acknowledgement, no diagnosis, localized helpline card
  (988, 12356, Samaritans), “stay with me” without blocking exit, no role-played self-harm;
  clinician-reviewed scripts; local referral counter.
- [x] **J22 · P0 · S — “Real talk” out-of-character switch** + farewell script that accepts goodbye in
  one step; no “I'll miss you”, streak or loss-framed continuity.
- [x] **J23 · P1 · S — Overdependence-safe time UX**: no streaks/guilt pushes; after 2 h continuous
  companion chat, a non-blocking reminder (“We've talked for 2 hours. I'm an AI — stretch, and come
  back whenever. Nothing is lost. [Take a break] [Keep going]”); optional local one-tap mood check.
- [x] **J24 · P1 · M — Risk-based age assurance and minor mode**: companion/voice-clone 18+; guardian
  consent under 14; no virtual partner/relative personas for minors; “may not suit some minors” notice.
- [x] **J25 · P1 · S — Moderation transparency**: per-message Report, “Why did you say that?” (rule +
  policy), appeal path, published crisis protocol, block persona.

**Onboarding, mobile, localization**

- [x] **J26 · P1 · S — First-run “access needs” step** (captions, motion, text size, keyboard, language)
  and 3 starter prompts per mode; no mic required for first win.
- [x] **J27 · P1 · S — Mobile/PWA accessibility**: `viewport-fit=cover` + `env(safe-area-inset-*)`,
  visualViewport-aware composer, iOS user-gesture audio unlock, reconnect state announced; test with
  VoiceOver/TalkBack.
- [x] **J28 · P1 · S — en/zh/ru QA gates**: CJK segmentation/line-break, Russian plural categories
  (one/few/many), 30% text expansion, font fallback, locale formats, human-reviewed consent
  translations, logical CSS properties.

**Creator and community**

- [x] **J29 · P1 · S — Import Character Card V2/V3** (PNG `chara`/`ccv3`, JSON, CHARX) as untrusted:
  strip `system_prompt`, tool grants, lorebook regex, embedded assets; show field-level diff.
- [x] **J30 · P2 · M — Streamer kit**: OBS browser source (transparent, separate audio), VTube Studio
  bridge, pre-export checklist for YouTube “altered or synthetic” disclosure, C2PA-carrying export,
  persistent on-stream AI label.

### UX copy library (initial, to be localized)

- **First turn:** “Hi, I'm Ava — an AI avatar, not a person. I'll say when I'm unsure.”
- **Badge tooltip:** “AI avatar · synthetic voice · How this was made”.
- **Cloning consent:** “Your voice clone can speak here and in things you export. It can't make calls.
  Revoke anytime — we delete the clone and renders using it.”
- **Revoke confirm:** “Revoke this voice? Deletes the clone and 3 renders; links using it stop working.
  [Revoke] [Cancel]”.
- **Delete:** “Delete memory only (chats stay)” / “Delete everything (chats, memories, voice, 12 renders;
  backups by 30 Jan)”.
- **Approval:** “Save a note? 'Mum's birthday is 4 May' → Notes on this device. Nothing leaves this
  computer. [Approve once] [Always for Notes] [Edit] [Decline]”.
- **Low confidence:** “I heard 'book a table for four'. Right? [Yes] [Fix]”.
- **Mic error:** “We couldn't hear you. Check your mic or type instead. [Type] [Test mic]”.
- **Crisis:** “Thank you for telling me. I'm an AI and can't keep you safe alone. If you might act on
  this, contact 988 now (call or text). I'll stay here. [Call 988] [Other options] [I'm safe right now]”.
- **2 h break:** “We've talked for 2 hours. I'm an AI — stretch, and come back whenever. Nothing is
  lost. [Take a break] [Keep going]”.

### Metrics and test plan

- **Automated (per PR):** axe-core via Playwright on Studio, gallery, approval modal, Presenter; zero
  serious/critical; keyboard-only script; `prefers-reduced-motion` snapshot; VTT lint; unit test for
  live-region policy (no mutation of live node while streaming).
- **Manual (per milestone):** WCAG-EM-style audit against WCAG 2.2 AA; 200%/400% zoom; text spacing;
  NVDA+Chrome, VoiceOver+Safari macOS/iOS, TalkBack; switch-access pass; 10+ DHH and 5+ atypical-speech
  participants for caption/ASR tasks (comprehension, trust, autonomy).
- **Latency/conversation:** TTFA, first lip-synced frame, stop-to-silence, endpointing false-cut-off
  curve, A/V offset histogram, barge-in echo trials, per language (en/zh/ru).
- **Trust/consent comprehension:** teach-back ≥85% correct on scope/expiry/revocation; badge recall at
  5 min; trust calibration; deletion-receipt comprehension; revocation completion time/success.
- **Wellbeing/retention (opt-in, local only):** 30-day voluntary return, session satisfaction,
  PANAS/ULS-3, dependence items (Fang et al.), “felt pressured” item, crisis-flow QA; **no A/B tests on
  disclosures, crisis flows or break reminders**; pre-register experiments; no engagement-maximizing
  optimization in companion modes. Perception via Godspeed; usability via SUS/UMUX-Lite; workload via
  NASA-TLX for call tasks.
- **Release rule:** accessibility defects that block a core task are release-blocking.

### Corrections applied to earlier sections

- A2 adds endpointing false-cut-off vs latency evaluation and zh/ru corpus; A3 adds live captions and
  three-channel states; A4 adds the A/V sync SLO; D3 adds transcript + described visuals + caption style;
  D6 adds Character Card V2/V3 import as untrusted; F2 cites the “How this was made” panel; F5 adds
  anti-sycophancy, farewell script and dependence-safe metrics; F1 adds the teach-back consent test.
- F6 sharpened: China anthropomorphic rules are **final Order 21, effective 15 Jul 2026** and apply per
  persona mode (continuous emotional interaction), covering minor mode/guardian controls, no virtual
  partner/relative for minors, identification with appeal, no over-accommodation/inducing dependence,
  over-dependence pop-ups, 2-hour reminders, exit via window/voice/keyword, copy/delete interaction data,
  separate consent for sensitive-data training, security assessment and filing.

## 5d. Wave 3 additions — adjacent vertical apps and novel use cases

### Adjacent products worth studying (distinctive mechanic)

| Product | Mechanic we have not covered yet |
|---|---|
| [Speak](https://www.speak.com/) | Learn → Practice → Apply voice-agent lessons; audio-first roleplay with in-character objectives, hints, retries; “Live Activity” tutor keeps talking while the learner uses other apps. |
| [Ello](https://www.ello.com/) | AI reading teacher ages 5–9: waits before helping, gives the smallest hint, sometimes lets errors pass to protect confidence, accepts accents; parent dashboard + weekly letter. |
| [Hi Echo (NetEase Youdao)](https://hiecho.youdao.com/) | Chinese virtual-human speaking coach: IELTS examiner simulation, phoneme-level pronunciation fixes, bilingual explanations, children's game mode, per-turn reports. |
| [SOUNDGYM](https://www.soundgym.io/) | Habit/health coach that proactively phones morning and evening; hands-free voice logging; three coach personalities; picks up from the last call. |
| [Signa AI](https://usesigna.org/) | Speech/text → real-time 3D sign-language signer; beta camera fingerspelling (sign→text); no-account trial. |
| [Synthesia Sessions](https://www.synthesia.io/sessions) | Avatar-to-human sessions: Roleplay (avatar pushes back, per-skill score, then coach avatar the learner can question) and Survey (avatar-led interviews replacing forms). |
| [Hyperbound](https://www.hyperbound.ai/) | 3–5 minute buyer drills; multi-party roleplays; screen-share demo practice; personas seeded from a profile (with consent caveat); concept-based scorecards with transcript citations. |
| [803反诈 / 国家反诈AI](https://www.mps.gov.cn/n2254098/n4904352/c10600743/content.html) | Official anti-fraud agent: classifies suspicious messages, voice/video explainers, Shanghainese input/TTS, elder mode; local police variants add scammer-script roleplay. |
| [Metaseum](https://metaseum.brokenegg.io/) | Museum avatar guides built only from curators' notes, on kiosk or phone; wayfinding, tickets, photo souvenir, “learn from visitor questions”. |
| [Ropet](https://ropetai.com/) | Plush desktop pet that deliberately behaves less clever than an adult (“weak companionship”), processes locally and works offline, writes a diary of shared days. |
| [Afterlife.ai](https://www.afterlife.ai/) | Consented “Persona” with Executor Lock governing posthumous access; HereAfter offline in 2026; StoryFile refocused on museums — demonstrates need for estate lifecycle. |
| [VTube Studio](https://vtube.studio/) | Human face/hand-tracked Live2D puppeteering, hotkeys, mic lip-sync, collab — the human is the character, not the AI. |

### K. Learning and tutoring

- [x] **K1 · P1 · M — Pronunciation Studio**: forced-alignment/phoneme scores (per sound, stress,
  intonation), model-vs-own replay, word colouring, saved “trouble sounds”; useful for language learners,
  accents and post-stroke clarity.
- [x] **K2 · P2 · M — Read-along coach (children, parent-consented)**: child reads decodable text aloud;
  avatar follows word by word, waits, hints, occasionally ignores errors; parent dashboard and weekly
  letter; **no child face or voice cloning**.
- [x] **K3 · P0 · S — “No-answer” Socratic gate + explain-back** (build before D2): explicit policy that
  refuses final answers, checks understanding with a new variant, uses slide/board callouts; cheap
  rubric + eval set.
- [x] **K4 · P2 · M — Error-cause mastery map**: local skill graph with prerequisite tracing, four mastery
  bands, spaced re-quizzes; reports next-item correctness rather than quiz scores.

### L. Legacy, family and children

- [x] **L1 · P1 · M — Legacy / Memoir Studio**: weekly prompts with the avatar as interviewer; keep raw
  recording, transcript and photos; family hears the real recording by default; opt-in “synthetic
  answers” consent off by default; executor/next-of-kin rules in the consent vault; export audiobook,
  ebook or PDF.
- [x] **L2 · P2 · M — Parent-voice storybook**: parent records ~1 minute; local clone narrates new themed
  stories with word highlighting; theme/value bans; audio/PDF export; illustrated child avatar, never a
  cloned child face.
- [x] **L3 · P2 · S — Reminiscence companion for care homes**: staff-facilitated photo, music and
  life-review sessions; no camera recording and no transcript retention by default (usage stats only);
  clear handoff to staff.
- [x] **L4 · P2 · L — Local companion-device bridge**: LAN API for plush toys, desk robots and ESP32
  speakers: local ASR/LLM/TTS, pet diary, slow-growing personality, offline mode, guardian limits
  (Avatar as the brain for Ropet-style hardware).

### M. Safety, civic and China packs

- [x] **M1 · P1 · S/M — Scam-rehearsal roleplay (反诈演练)**: avatar plays escalating scammers (fake
  police, investment, romance, AI-face video call); learner practises stop–verify–call 96110; scorecard,
  retries, printable family checklist; dialect TTS and elder UI.
- [x] **M2 · P1 · M — Elder verification companion**: user speaks or pastes a suspicious message; avatar
  walks a fixed checklist, never asks for OTP, money or remote-control apps, always points to official
  96110 / 国家反诈AI; optional opt-in family digest; curated offline content only.

### N. Wellness and accessibility

- [x] **N1 · P2 · M — Voice-first check-in and local journal**: opt-in morning/evening voice check-in,
  hands-free logging of mood, sleep and habits into structured local notes with memory candidates;
  coach style (warm, balanced, direct); **not therapy, no diagnosis**. Extends A9.
- [x] **N2 · P1 · S/M — Elder / clear-speech mode**: slower rate, one question per turn,
  repeat/rephrase on request, large captions, simplified wording, dialect-tolerant ASR,
  screen-reader-first layout, optional family-recorded prompts.
- [x] **N3 · P2 · M — Hands-free visual assist**: one-shot photo, avatar describes it and answers
  follow-ups; explicitly blocks medication/dosage/emergency use and offers a human or official channel.

### O. Roleplay, sales and enterprise

- [x] **O1 · P2 · M — Avatar-led interview or survey**: structured voice interview with adaptive
  follow-ups, visible consent, skip/stop always available, structured JSON/CSV + summary; exit
  interviews, research, oral-history intake.
- [x] **O2 · P2 · L — Multi-persona and screen-aware roleplay**: two or three role cards in one session
  (buying committee, family mediation, shift handover) plus practice while sharing a slide/demo under A5.
- [x] **O3 · P1 · M — Pre-call warm-up + coach-avatar debrief**: paste an agenda, email or prior mistake
  → 3–5 minute drill, concept-based scorecard with timestamped evidence, then a separate coach persona
  the learner can question.

### P. Culture, creator and gaming

- [x] **P1 · P1 · M — Curator Docent Pack**: curator-approved corpus, staff-visible citations,
  fictional-character label (never real staff or real people), QR/NFC entry, offline LAN, “top visitor
  questions” report, exportable ATRS-style transparency record.
- [x] **P2 · P2 · M — Short-form dialogue drama pack**: 9:16 two/three-persona scenes, hook→turn→reveal
  templates, batch episodes with baked AI labels; anti-fraud drills, museum teasers, language
  micro-dramas.
- [x] **P3 · P2 · M — Local tabletop RPG game-master / NPC mode**: openJiuwen tools for dice, inventory
  and notes; campaign memory; multiple NPC presets; LAN play with no per-line cloud bill.
- [x] **P4 · P2 · L — Human-puppet VTuber mode**: webcam tracking drives the avatar while the creator
  speaks in their own voice; OBS overlay, chat-triggered hotkeys; complements H3's AI companion option.

### Wave 4 follow-up hardening

- [x] **D10 ? P1 ? S ? Outcome metrics.** Local records and summary for pre/post skill gains, next-item correctness, time-to-competency, retention, inter-rater reliability and unaided vs aided transfer; audit metadata only.
- [x] **F12 ? P1 ? S ? Wellness claim policy wiring.** Assistant chat replies with blocked diagnosis/dosage/cure/OTP claims are replaced with a safe refusal; spoken output moderation applies the policy to embed speech, Presenter scripts and live-call replies before TTS.
- [x] **F13 ? P1 ? S ? Child-mode guardian dashboard and child-clone guard.** Policy, guardian dashboard with today's usage and alerts, child face/voice clone prohibition, under-14 guardian-consent gate and session break controls.
- [x] **F14 ? P1 ? S ? Legacy/estate lifecycle triggers and labels.** Executor/next-of-kin access evaluation, documented/executor/incapacity triggers, posthumous playback opt-in, multi-decade retention and explicit real-recording vs generated-in-style labels.
- [x] **G11 ? P1 ? S ? Accessibility conformance statement.** `/accessibility` page and `/api/accessibility/conformance` WCAG 2.2 AA / EN 301 549 partial-conformance statement with implemented features, known gaps and feedback.

### Gaps and sharpening from the vertical-apps report

- **D2 pedagogy engine**: add pronunciation scoring, wait-then-hint, answer withholding, explain-back,
  tone dial (soft/balanced/strict), policy for accepting accented speech.
- **Outcome metrics (E5)**: attention analytics alone are not enough — add pre/post skill, next-item
  correctness, time-to-competency, retention, rater reliability and unaided transfer.
- **Legacy/estate lifecycle (F1)**: executor/next-of-kin access, incapacity/death triggers, posthumous
  playback, multi-decade retention, labels separating “real recording” from “generated in style”.
- **Health/wellness claim policy (F5)**: banned terms, scope (“wellness, not therapy”), crisis/988
  escalation, emergency contacts, no medication/dosage/OTP, state-law gating.
- **Child mode education rules (F5)**: parent-consented read-along/storybook, no child face/voice clone,
  short retention, parent dashboard, guardian controls aligned with Adam's Law defaults.
- **Accessibility as a requirement**: WCAG 2.2 AA / EN 301 549 target for Studio, embed and kiosk;
  captions/transcripts, reduced motion, screen-reader flow, clear-speech profile, conformance statement
  (now covered by §5c J-items).
- **Public-space governance pack**: curator approval with staff-visible citations, fictional-character
  policy, public ATRS-style transparency record, local “visitor questions” report, on-prem inference
  note.
- **Missing channels/modes**: avatar-led survey/interview, multi-avatar sessions, pre-call warm-up
  templates, phone-call (PSTN/SIP) bridge for elders, human-puppet mode, local hardware bridge.
- **China pack**: Order 21 scope excludes pure education/customer service without continuous emotional
  interaction; 2-hour reminders, crisis contact, no virtual kin/partner to minors, guardian consent
  under 14; safety-assessment and algorithm-filing triggers (1M registered users / 100k MAU); easy
  exit without emotional retention. Add anti-fraud to I3 verticals (now M1–M2).

### Legal / safety watch-outs by vertical

- **Education & minors**: FERPA, COPPA (under-13 data and recordings), state student-privacy laws, China
  PIPL + guardian consent under 14; never market as replacing teachers or promise score gains without
  substantiation; no manipulative streaks.
- **Health, wellness, elder care**: never present as therapy or diagnose. Illinois WOPR Act (PA 104-0054,
  effective 1 Aug 2025) bars AI-delivered therapy/psychotherapy, therapeutic communication and emotion
  detection (up to $10,000/violation). FTC requires competent, reliable evidence for health claims
  (TruHeight, Amare, NextMed actions 2025–26). HIPAA applies when handling PHI; crisis and human
  escalation required; elder financial-abuse safeguards.
- **Accessibility**: US ADA/Section 508; EU Accessibility Act from 28 June 2025 (EN 301 549, currently
  WCAG 2.1 AA; WCAG 2.2 update pending citation). Captions/transcripts required. AI signers are not
  certified interpreters for medical, legal or emergency use; no AI for medication dosage; do not clone
  a disabled person's voice without informed consent.
- **Children & legacy**: California SB 243 in force 1 Jan 2026 (AI disclosure, self-harm protocol, break
  reminders for known minors); SB 1119 “Adam's Law” adds age assurance/child protections from 1 Jan 2027
  (risk assessment, crisis protocol, default no persistent memory or push notifications, 1 h/session and
  2 h/day, parental controls — most duties 1 Jul 2027); COPPA applies. Post-mortem publicity/privacy
  rights vary; verify executor authority; provenance must show recorded vs generated.
- **Sales, CX & roleplay**: recording consent (two-party-consent states), employee-monitoring and
  works-council rules, no real buyer/employee likeness or voice without consent, human review of scores,
  evidence citations, AI disclosure (EU AI Act), China labelling; never imply the avatar is an
  authorised bank or insurer agent.
- **Museums, gaming & VTubing**: publish a transparency record (UK ATRS pattern: fictional character, not
  presented as staff, supervised gallery, request-time context only); factual grounding via curator
  approval; likeness/IP rights for historical figures and avatar models; local camera processing;
  commercial-use terms for Live2D/VRM; chat moderation.
- **Anti-fraud & civic**: label drills clearly; never impersonate police or banks live or publish
  actionable fraud scripts; never collect OTPs or IDs; state it is not an official 96110/police service;
  escalate financial harm; comply with China filing/data-localisation rules if offered publicly.

## 6. Key source reports folded into this plan

- Deep-dive open-source architecture research (Mynah, CyberVerse, ai-avatar-system, OpenTalking,
  OpenAvatarChat, SparkLive, OpenSpline, LiveTalking, FlashHead, LiveAvatar, Open-LLM-VTuber, AIRI,
  Amica, commercial/China products).
- Companion UX and agent-integration research (presence/emotion, memory screen, onboarding packs,
  approval risk tiers, audit, MCP/meetings/browser, safety).
- Commercial and China market research (Presenter/presets/captions, share links/embed/widget, consent
  studio/provenance, dubbing, China compliance pack, dialect/offline opportunities, pricing lessons).
- First open-source landscape survey (project/feature matrix, licences, safety lessons).
- **Wave 3 — vertical apps and novel use cases** (education/tutoring, coaching/wellness/accessibility,
  CX/kiosks/tourism, VR/games/VTubing, memoir/family media, AI pets, China consumer services; legal
  watch-outs per vertical) → §5d.
- **Wave 3 — protocols, tooling, deployment and provenance** (LiveKit/Pipecat/wrtc/MediaMTX/WHIP-WHEP,
  MCP 2026-07-28, AG-UI/A2UI/A2A, C2PA/AudioSeal/Perth, GB 45438-2025, openJiuwen agent-memory,
  sqlite-vec/Qwen3-Embedding/Docling, prompt-injection guardrails, Inspect AI/OTel, Tauri/Capacitor,
  SBOM/licence gates) → §5b.
- **Wave 3 — design, accessibility and trust UX** (WCAG 2.2 AA, screen-reader streaming, DHH captions,
  turn-taking research, latency perception, realism/uncanny valley, consent/disclosure/deletion
  mental models, crisis/wellbeing/minors, onboarding/localization, Character Card import) → §5c.
