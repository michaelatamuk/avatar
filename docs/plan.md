# Avatar — consolidated product, research and engineering plan

> Status: living document · Last consolidated: 2026-12-19
> Sources: internal product decisions, three research passes on open-source avatar agents
> (deep architecture, companion/agent UX, commercial & China market) and one open-source landscape
> survey. This file merges every actionable suggestion from those reports with our existing
> roadmap. Priorities: **P0** next/must, **P1** should, **P2** later. Effort: **S** days,
> **M** 1–2 weeks, **L** multi-week. `[x]` already done, `[ ]` open.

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

- [ ] **A1 · P0 · M — WebRTC media gateway as a separate process.** FastAPI keeps auth/persona/agent;
  a media worker owns the PeerConnection and pacing. `POST /offer` → SDP + session id; DataChannel
  `chat`, `human` (`chat`/`echo`), `interrupt_talk`, `is_speaking`, `action`. H.264
  constrained-baseline + Opus (VP8 optional) + TURN (`ice_public_ip`, TURN on 8443); one common
  `t0` for audio/video release; independent 20 ms Opus packets; immediate IDR on RTCP PLI; tag
  queue items with a turn `epoch`. Avoid grouped audio, unstable pacing, capped idle gaps, stale
  receiver state across cached-idle switches.
- [ ] **A2 · P0 · M — Turn-taking and barge-in.** Server Silero VAD (32 ms frames, target 0.3 s
  pre-roll, 0.2 s stop window, 30 s utterance cap) + Smart Turn v3.2 ONNX on CPU; raise VAD
  confidence 0.70→0.85 while speaking + 0.3 s echo tail; ignore pure backchannels; honor stop words;
  prefer content-gated interruption when echo cancellation is imperfect. On barge-in cancel
  agent/TTS/render queues, advance epoch, restore idle within one frame; persist only the heard
  assistant prefix + `[Interrupted by user]`. Target p50 < 1.2 s from user-stop to avatar speech,
  publish p50/p95.
- [ ] **A3 · P0 · M/L — Audio-first call UX.** Default push-to-talk; optional hands-free barge-in;
  text fallback; explicit listening/thinking/speaking states; on-screen approvals (never spoken
  approval). Post-call transcript, summary and memory proposals; tasks can continue in text.
- [ ] **A4 · P0 · M — Streaming lip-sync and idle.** Extend the persistent MuseTalk server to accept
  PCM chunks and emit frame batches; emit partial frames only when measured FPS ≥ 1.15× target,
  otherwise wait for a clause. Bake per-avatar idle loops at zero GPU cost using the same
  canvas/bbox as speaking frames; if running live silence, use low-level shaped noise (zeros are
  out-of-distribution for wav2vec2 and cause phantom mouthing). One worker = one live session; pool
  workers and return explicit queued/`busy` state instead of oversubscribing VRAM.
- [ ] **A5 · P1 · M — “Look at this” scoped screen/photo share.** One screenshot/photo per request
  by default (not continuous capture), persistent red indicator, auto-stop on stop-share, local
  OCR/VLM first; no cross-app capture or cloud upload without consent.
- [ ] **A6 · P1 · M — Meeting companion.** Mic + system audio, consent banner, live captions,
  summary, action items; P2: calendar-invited Zoom/Meet/Teams bot with allowlist + recording
  notice; browser-source scene and OBS/virtual-camera guide first.
- [ ] **A7 · P1 · M — Virtual camera / OBS presence.** Guide + helpers to feed Avatar into Zoom,
  Teams, Discord via OBS virtual camera; visible AI label and spoken disclosure; meeting identity
  flows.
- [ ] **A8 · P1 · M — Streaming TTS / faster first response.** Investigate lower-latency TTS paths
  (FlashHead is video; Qwen3-TTS streaming API not in current Python package; chunked playback
  already helps), optional CosyVoice/other multilingual voices for Chinese; benchmark on H100.
- [ ] **A9 · P2 · M — Proactive presence and notifications.** Opt-in check-ins/daily recap/diary,
  quiet hours, no guilt/streak pressure; desktop-pet/menubar/notification presence later.

### B. Agent, tools, approvals and audit

- [ ] **B1 · P0 · S/M — Durable approvals and audit.** Persist pending approvals across API
  restarts (currently in-memory per process), idempotent resume, expiry/timeout = deny, scoped
  allow-once/session/always/deny, re-prompt after idle or every few rounds, hash-chained audit log
  storing tool, argument hash, spoken summary, policy result, approver, timestamp. Decisions only
  through Avatar host API, never via a model tool call.
- [ ] **B2 · P0 · S — Approval card upgrade.** Show tool, target, payload/diff, consequence and
  expiry; support Decline, Edit arguments and interrupt; voice only summarizes, approval stays on
  screen.
- [ ] **B3 · P1 · M — Risk tiers and policy engine.** Read-only auto; reversible writes ask once per
  scope; external sends, spending, deletion, posting, meetings, checkout always ask; allow-list
  tools/domains; egress kill switch; prompt-injection checks on tool output/vision/RAG text.
- [ ] **B4 · P1 · M — openJiuwen reuse.** Use openJiuwen MCP client (stdio/SSE/HTTP), LongTermMemory
  (vector retrieve/delete), retrieval (Chroma/Milvus, hybrid/graph/rerank), approval hooks with
  title/reason/deadline, MCP elicitation; avoid building duplicate RAG where possible.
- [ ] **B5 · P1 · M/L — Tool bridge and more tools.** Expose Avatar actions `avatar.say`,
  `avatar.show_asset`, `avatar.render_video`, `avatar.remember_candidate`, `avatar.start_call`;
  add calendar, email, tasks, notes, browser and meetings tools with risk tiers and receipts.
- [ ] **B6 · P1 · M — Foreground/background agent split.** ReActAgent stays the brain, decoupled
  from media; long tools run in durable background service; short spoken acknowledgement; task
  events carry monotonic `seq` for reconnect replay; completion injected as a new turn; durable
  task centre (reminders, briefings, renders, memory cleanup) with cancel/status and per-channel
  opt-in.
- [ ] **B7 · P1 · M — MCP connector manager.** Allowlist, per-tool scopes, local-first defaults,
  approval for untrusted servers, tool status/health.
- [ ] **B8 · P2 · L — Isolated browser automation.** Playwright via openJiuwen with isolated
  profile, live view, pause/takeover, domain allowlist, commitment approvals, screenshot evidence.
- [ ] **B9 · P2 · M — Interactive training/LMS/webhooks.** Chapters, quizzes, branching,
  SCORM/xAPI, webhooks, MCP/n8n, white-label kiosk.

### C. Memory, knowledge and personalisation

- [ ] **C1 · P1 · M — Memory screen with provenance.** Every fact shows source quote, timestamp,
  pin/edit/delete, auto-capture on/off; separate global user profile from per-persona memory;
  “what do you know about me?” always shows sources. Existing manual notes + auto-memory are the
  base.
- [ ] **C2 · P1 · M — Candidate facts with Accept/Edit/Forget.** Auto-extraction proposes facts;
  user accepts/edits/forgets before they become durable (our current auto-save can evolve to
  proposal mode / optional auto-save toggle).
- [ ] **C3 · P1 · M — Rolling summary on context overflow** (~one LLM call per ~30 turns, like
  ai-avatar-system) plus kept recent turns; avoid unbounded history.
- [ ] **C4 · P1 · M — Local embedding RAG (opt-in).** SQLite transcripts/settings/audit; local
  embedder (e.g. Ollama BGE-M3) + openJiuwen LongTermMemory/Chroma; working context, pinned
  profile facts, episodic summaries, opt-in document RAG with citations and deletion.
- [ ] **C5 · P1 · S — “Remember this” control in chat** and post-call memory proposals; preview
  before save; delete clears DB, vectors, summaries, backups and exports.
- [ ] **C6 · P1 · S — Redact before cloud calls** (secrets/PII) for user-controlled privacy.
- [ ] **C7 · P2 · M — Knowledge packs/templates** for Presenter/assistant, not v1 companion memory.

### D. Creator, personas, coach and Presenter

- [ ] **D1 · P1 · S/M — Persona studio polish.** Photo crop/validation, in-browser voice recording
  flow with consent, live persona preview, script/style starter packs with rubrics.
- [ ] **D2 · P1 · M — Coach packs and scorecards.** Scenario cards (language role-play, interview,
  hard conversation), role/rubric, post-session scorecard with evidence quotes and next drill;
  progress history.
- [ ] **D3 · P1 · M — Presenter Studio 2.0.** Presets/brand kit, 16:9/9:16, burned-in or SRT/VTT
  captions, 3-second preview, saved scripts/history, retry, batch/queue renders over persistent
  MuseTalk server, sequential job queue, staging→atomic publish, AI label baked into pre-encode
  frames + MP4 metadata/C2PA.
- [ ] **D4 · P1 · M/L — Input-to-video.** PDF/PPTX/URL → outline → scenes → slides/B-roll with
  presenter inset; browser recording with cursor highlight/avatar corner.
- [ ] **D5 · P2 · L — Dubbing room.** Transcribe → glossary translation → voice + lip-sync,
  segment proofreading/re-render; 120–175 language feature bar from HeyGen/Synthesia/Akool.
- [ ] **D6 · P1 · S — Persona share/import cards.** Export/import persona configs (photos/voices
  excluded by default), memory backups, transcripts, captioned MP4/SRT with provenance/revocable
  licence.
- [ ] **D7 · P1 · M — Emotion/gesture side-channel.** LLM emits `{text, emotion, intensity, gesture,
  pause}` stripped before TTS; map to voice style, expressions, small gestures, idle blink/gaze
  states; default neutral. Voice design/emotion controls later.
- [ ] **D8 · P1 · S/M — Guided first run.** 3-minute path: mode → persona → photo/voice consent →
  mic/camera test → first win; keepable 60-second demo; clone-free presets available.
- [ ] **D9 · P1 · S — Conversation recordings/export.** Text, transcript, audio/video replies and
  summary export; Presenter SRT/VTT.

### E. Distribution, embed, share, mobile and packaging

- [ ] **E1 · P1 · M/L — Visitor channels and embed.** Immutable channel snapshot with editable
  branding; token rotation, domain/CIDR allowlist, concurrency cap, per-IP rate limit; public
  config without prompts/keys. `<avatar-stage>` web component + JS/React SDK: `mount/connect/ask/
  say/interrupt/mic`, events `state`, `subtitle`, `tool`; page abilities via DataChannel
  `tool_call`/`tool_result` with optional approval per ability.
- [ ] **E2 · P1 · M — Share links.** Read-only video/chat page with password, expiry, view limit,
  OG card, AI label, download; unlisted default; scoped API tokens.
- [ ] **E3 · P1 · M — PWA / mobile polish.** Installable Studio (manifest/icons), safe-area layout,
  background reconnect, offline shell, queued renders, phone capture via QR; Electron desktop pet
  later.
- [ ] **E4 · P1 · S — Exports pack.** Vertical video, SRT/VTT, thumbnails, batch export.
- [ ] **E5 · P1 · S — Local analytics (opt-in).** Views, completion, CTA clicks, call minutes,
  drop-off, top questions; CSV; zero telemetry by default.
- [ ] **E6 · P2 · M/L — White-label kiosk / interactive training / SCORM/xAPI / webhooks / n8n.**
- [ ] **E7 · P2 · M — OBS/virtual-camera guide and overlay scene.**

### F. Trust, safety, consent, provenance and compliance

- [x] Voice consent checkbox, consent timestamp metadata, local transcription, delete/reset voice;
  auto-memory toggle `AVATAR_AUTO_MEMORY=false`; approval-gated `save_note`; local-first storage.
- [ ] **F1 · P0 · S/M — Consent vault and revocation.** Subject, scope, expiry, evidence hash;
  versioned/recorded live consent studio (camera challenge/QR handoff); enforce at clone/render;
  revocation deletes samples, cloned voices, prepared-face cache, idle/gesture bakes and
  policy-selected renders; age gate and “this is me” attestation; block public figures/minors.
- [ ] **F2 · P0 · S/M — Provenance kit.** Visible “AI-generated” badge, persistent in-call AI badge,
  first-turn spoken disclosure, end-card, burned-in pre-encode mark, MP4 metadata manifest
  (provider, model, content ID, consent ID), optional C2PA/watermarking, enforced on all exports.
- [ ] **F3 · P0 · S — In-call transparency and easy exit.** Stop by button/voice/keyword; no
  pressure to continue.
- [ ] **F4 · P1 · M — Moderation and guardrails.** Moderate text before TTS; policy-check tool
  arguments; RAG/vision prompt-injection filtering; egress kill switch; NSFW/violence/public-figure
  blocks; upload duplicate-likeness warning.
- [ ] **F5 · P1 · M — Wellbeing and minors.** Companion/voice cloning/open-ended chat 18+ default
  where appropriate; minor mode (companion off, time limits, guardian notice/consent under 14);
  localized crisis phrases/helplines; break/quiet-hour reminders; no claims of feelings/sentience/
  professional expertise; no guilt/exclusivity/streaks; “forget me” deletes DB/vectors/summaries/
  backups/exports.
- [ ] **F6 · P1 · M — China compliance pack.** Bilingual consent, visible + implicit AI labels
  (content type, provider, content ID) that cannot be removed/forged, six-month logs, deletion
  report, separate consent for face/voice edits, anthropomorphic interactive service measures
  (age/guardian/emergency contact, crisis intervention, two-hour reminders, easy exit, data copy/
  delete, separate training consent, security assessment/filing, live real-name/virtual-avatar
  registration).
- [ ] **F7 · P1 · S — Audit/tamper evidence.** Hash-chained local audit log of tool calls,
  approvals, memory writes/deletes, renders and outbound data, linked to artifacts.
- [ ] **F8 · P1 · S — Data hygiene.** Encryption at rest for photos/voice where feasible, no
  training on user data by default, retention/cleanup, preview-before-save; export/delete report.

### G. Operations, self-hosting and packaging

- [ ] **G1 · P1 · M — One-command self-hosting.** Docker Compose profiles mock/CPU/GPU/TURN; Windows,
  WSL2 and Linux docs; model packs/VRAM preflight; `doctor` command; backup/restore/upgrade docs.
- [ ] **G2 · P1 · M — Packaging.** PyPI wheel, static web bundle, Windows installer script, Docker
  images, SBOM/licence audit; PWA first, Electron later.
- [ ] **G3 · P1 · S — Mock avatar/voice mode** so WebRTC/permissions can be tested without GPU model
  weights (OpenTalking/other project example).
- [ ] **G4 · P1 · S — Latency and quality benchmarks.** Publish p50/p95 for first audio, first
  lip-synced frame, interrupt latency, video render time on H100; stage-timing schema + metrics.
- [ ] **G5 · P1 · M — Hosted-mode auth/accounts.** Rate limits, upload quotas, session auth, CSRF/
  origin checks; local mode stays account-free; SSO/audit/retention for team/enterprise tier later.
- [ ] **G6 · P2 · M — Billing/credits optional layer?** Avatar positioning: unlimited local
  renders, no per-minute meter; paid support/onboarding/templates/enterprise features instead.

### H. Avatar rendering engines and quality R&D

- [ ] **H1 · P1 · M/L — Pluggable avatar engines.** Add optional FlashHead (live quality path),
  evaluate EchoMimicV3/Ditto/OmniAvatar (offline/Presenter), optional LiveAvatar adapter for
  offline high-fidelity Presenter only; keep MuseTalk default and honest fallbacks. Verify weight
  licences (FlashHead Lite pack, HDTF, InsightFace, LTX, face parsing/S3FD).
- [ ] **H2 · P1 · M — Full-head / half-body compositor; idle motion** (blink, breathing, gaze drift,
  listening/thinking loops); same canvas/bbox between idle and speaking frames.
- [ ] **H3 · P2 · M — Live2D/VRM option?** Evaluate lighter 2D/3D companion mode (Open-LLM-VTuber/
  AIRI/Amica patterns; Live2D sample licences separate).
- [ ] **H4 · P1 · S — Voice design/emotion and multilingual quality tests** (Mandarin + Cantonese,
  Sichuanese, Northeastern, zh-en code-switch, Russian, English; WER/quality/latency).
- [ ] **H5 · P1 · S — Synthetic portrait/demo pack** for README/demo and consent-free tests in
  addition to user-provided demo face.

### I. China market opportunities (beyond compliance)

- [ ] **I1 · P2 · M — Mandarin/Cantonese/dialect voices** and zh-en code-switch evaluation.
- [ ] **I2 · P2 · M — H5/PWA + QR kiosk flows**, WeChat login/mini-program bridge where legal and
  appropriate; offline intranet appliance with model packs for government, vocational education,
  tourism and elder care (“no data leaves the site” wins).
- [ ] **I3 · P2 · M — Vertical China packs**: tourism audio guide/cultural site, vocational
  training, compliance/elder care; live-commerce clone workflow as a separate product track only
  after compliance review.
- [ ] **I4 · P2 · M — Local deployment partners** / domestic model providers (Qwen/DeepSeek/etc.)
  with bilingual docs.

## 4. Prioritized execution order

### Phase 1 — P0 (make Avatar alive, safe and trustworthy)

1. **A1–A4**: WebRTC media gateway + Silero/Smart Turn turn-taking + barge-in + audio-first call
   mode + streaming MuseTalk/idle loops. Target p50 < 1.2 s stop→speech.
2. **B1–B2**: durable approvals, expiry/idempotent resume, audit hook, richer approval card.
3. **F1–F3**: consent vault/revocation, provenance kit (visible + metadata/C2PA), in-call AI badge
   and disclosure.
4. **C1/C5**: memory screen with provenance, “remember this”, auto-capture toggle and safe forget.
5. **A5-F4**: scoped screenshot/vision share, moderation/prompt-injection/egress guardrails.
6. **I1/F6** readiness: China labeling/consent/logging pack and dialect evaluation plan.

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

- Meeting bot, dubbing room, interactive training/LMS/webhooks/kiosk, LiveAvatar Presenter tier,
  Live2D/VRM companion, China vertical packs/offline appliance, Electron/desktop pet, advanced
  proactive presence, white-label/enterprise features.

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

## 6. Key source reports folded into this plan

- Deep-dive open-source architecture research (Mynah, CyberVerse, ai-avatar-system, OpenTalking,
  OpenAvatarChat, SparkLive, OpenSpline, LiveTalking, FlashHead, LiveAvatar, Open-LLM-VTuber, AIRI,
  Amica, commercial/China products).
- Companion UX and agent-integration research (presence/emotion, memory screen, onboarding packs,
  approval risk tiers, audit, MCP/meetings/browser, safety).
- Commercial and China market research (Presenter/presets/captions, share links/embed/widget, consent
  studio/provenance, dubbing, China compliance pack, dialect/offline opportunities, pricing lessons).
- First open-source landscape survey (project/feature matrix, licences, safety lessons).
