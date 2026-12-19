# Avatar architecture — The Open Studio

**How to read this document.** This is the presentation-ready architecture walkthrough for Avatar:
one private, self-hosted studio where a persona with a face, voice, memory and rules helps a person
practise, present, ask their own documents and talk. Read it in the numbered order below. Each step
opens with a figure or table, explains the request path in plain language and ends with a one-
paragraph takeaway. The exhaustive, verified component and model inventory follows in Appendix A
for the Q&A after the walkthrough.

- **Verified** on 19 December 2026 against `backend/pyproject.toml`, `worker/pyproject.toml`,
  `web/package.json`, `web/package-lock.json`, backend and worker source imports, configuration
  defaults, `deploy/` scripts, `Dockerfile`, `Dockerfile.worker`, `docker-compose.yml`,
  `.env.example` and `worker/.env.example`. No secrets are reproduced.
- **Reading conventions:** solid arrows are in-process, loopback or browser-to-local-API calls;
  dashed arrows are optional or operator-configured paths. "Leaves machine" means data crosses
  off the host; loopback traffic does not.
- **Companion material:** subsystem deep dives are in [subsystems/README.md](subsystems/README.md),
  configuration and CLI are in [reference.md](reference.md), and product design is in
  [design/studio-redesign-2026.md](design/studio-redesign-2026.md).

## Presentation sequence

| Step | What it answers | Visual |
| --- | --- | --- |
| 1. Big picture | What are the moving parts and where is the boundary? | Figure 1 |
| 2. Local-only request path | What works with no key, no GPU and no network? | Figure 2 |
| 3. Cloud and OpenAI-compatible model path | What happens when an LLM or vision endpoint is configured? | Figure 3 |
| 4. Agent path | How do openJiuwen tools, on-screen approvals and the JiuwenSwarm bridge work? | Figure 4 |
| 5. Voice, speech and the live lane | How do STT, TTS, video replies and live calls flow? | Figure 5 |
| 6. Present, render, export and verify | How does a script become a labelled, verifiable clip? | Figure 6 |
| 7. Knowledge, citations and embeddings | How do local documents answer questions? | Figure 7 |
| 8. Trust, egress, audit and public surfaces | What can leave the machine, and what gates it? | Figure 8, Table 2 |
| 9. Deployment topology, ports and operations | What runs where, on which port? | Figure 9, Table 3 |
| Appendix A | Exhaustive third-party and component inventory | Tables 4–8 |
| Appendices B–C | Boundaries and verification notes | — |

**One-paragraph executive summary.** Avatar is one FastAPI control plane on loopback plus a React
PWA and a handful of small public pages, with all durable state in one local directory
(`~/.avatar`, or `AVATAR_HOME`). Optional, token-protected GPU processes add speech recognition,
speech synthesis and MuseTalk lip-sync; optional operator-configured services add an
OpenAI-compatible LLM, one-shot vision, optional embeddings, the openJiuwen agent runtime for
assistant personas, the external JiuwenSwarm bridge, MCP connectors, signed webhooks, OBS/WHEP
controls and share/embed distribution. Text chat works offline with a built-in demo provider;
everything else is opt-in, honest about unavailability, and gated by consent, allowlists, approval
cards, labels and an audit trail.

---

## 1. Big picture

**Figure 1 — Whole system: local studio, optional local GPU helpers and opt-in external services.**

```mermaid
flowchart LR
  subgraph Client["On this machine — browser"]
    Studio["Open Studio web app<br/>React PWA + public pages"]
    BrowserAPIs["Browser APIs<br/>microphone, Web Audio, WebSocket,<br/>service worker, localStorage"]
  end

  subgraph Core["Avatar API process — 127.0.0.1:8787"]
    API["FastAPI control plane<br/>337 API operations, SPA hosting"]
    Services["Service layer<br/>chat, memory, knowledge, coach,<br/>presenter, voice proxy, trust, egress"]
  end

  subgraph Local["Local data plane — ~/.avatar"]
    DB[("SQLite avatar.db<br/>27 tables + FTS5 index")]
    Files["Media, notes, renders, audit.jsonl,<br/>provenance.key, JSON feature stores"]
  end

  subgraph OptionalLocal["Optional local GPU processes"]
    Worker["Voice worker :8793<br/>faster-whisper + Qwen3-TTS"]
    MuseRenderer["MuseTalk renderer :8794<br/>or subprocess + ffmpeg"]
  end

  subgraph External["Operator-configured services — opt-in"]
    LLM["OpenAI-compatible LLM<br/>local Ollama/llama.cpp or cloud"]
    Vision["Vision endpoint<br/>one-shot, consent required"]
    Embed["Embedding endpoint<br/>optional hybrid retrieval"]
    Swarm["JiuwenSwarm<br/>external, never modified"]
    MCP["MCP connectors"]
    Hooks["Signed webhooks"]
    Web["Public web page fetch"]
  end

  Studio -->|"HTTP /api + SSE"| API
  Studio <-->|"WebSocket PCM live lane"| API
  BrowserAPIs --> Studio
  API --> Services
  Services --> DB
  Services --> Files
  Services -.->|"HTTP + X-Avatar-Token"| Worker
  Worker -.->|"HTTP /render"| MuseRenderer
  Worker -.->|"subprocess fallback"| MuseRenderer
  Services -.->|"allowlist + audit receipt"| LLM
  Services -.->|"consent + allowlist"| Vision
  Services -.->|"operator URL"| Embed
  Services -.->|"opt-in bridge"| Swarm
  Services -.->|"allowlist + approval"| MCP
  Services -.->|"signed CloudEvents"| Hooks
  Services -.->|"SSRF-checked fetch"| Web
```

Avatar is one local control plane, not a fleet of cloud microservices. The browser talks to the
FastAPI process over HTTP, WebSocket and SSE; the API owns the database, the service modules and
the public pages. Three optional processes sit beside it: the voice worker for speech-to-text and
text-to-speech, the MuseTalk renderer for lip-synced video, and (optionally) a local or cloud
OpenAI-compatible model endpoint. External integrations are all configured by the operator and
are never required for the default text experience.

**Takeaway 1.** The default install is a single laptop process with local storage; every GPU,
model or network dependency is an explicit, replaceable edge around that core.

---

## 2. Local-only request path

**Figure 2 — Default text turn with the built-in offline demo provider.**

```mermaid
sequenceDiagram
  autonumber
  participant Studio as Studio (browser)
  participant API as FastAPI API
  participant Chat as Conversation engine
  participant Demo as Offline demo provider
  participant Store as SQLite + ~/.avatar
  Studio->>API: POST /api/conversations/{id}/messages
  API->>API: Auth mode check, rate limit, CORS/origin checks
  API->>Chat: build context (persona, mode, memories, summary, knowledge, wellbeing)
  Chat->>Demo: complete(messages) - deterministic, no network
  Demo-->>Chat: demo reply text
  Chat->>Chat: parse delivery metadata + wellness claim check
  Chat->>Store: persist user and assistant messages
  API-->>Studio: ChatResponse (text, metadata, optional safety card)
  Note over Studio,Store: No account, no API key, no GPU, no outbound request.
```

With no configuration, `AVATAR_LLM_PROVIDER` is `mock` (the built-in offline demo provider, model
identifier `mock-echo`). `POST /api/conversations/{id}/messages` goes through middleware
(`AuthMiddleware` is a pass-through in the default `local` auth mode, `RateLimitMiddleware` is off
at `AVATAR_RATE_LIMIT_REQUESTS=0`, CORS allows the local Vite origins), then `services/chat.py`
assembles the prompt from the persona prompt, mode addendum, language rule, memories, rolling
summary, recent turns (default 20) and any knowledge excerpts. The demo provider returns a
deterministic reply with no network call, the wellness claim policy checks the text, messages are
stored in SQLite, and the response returns to the Studio. Memory extraction is deliberately skipped
for the demo provider; crisis turns add a support card and bypass tools and memory extraction.
The default public assets, icons and fonts are local; the CSS names font families as system/local
fallbacks with no web-font request.

**Takeaway 2.** A new user can open the studio and have a complete, private conversation with zero
credentials, zero GPU and zero outbound traffic; the rest of this document only adds opt-in edges
to this loop.

---

## 3. Cloud and OpenAI-compatible model path

**Figure 3 — Opt-in OpenAI-compatible LLM turn (cloud or loopback local model) and one-shot vision.**

```mermaid
sequenceDiagram
  autonumber
  participant Studio as Studio (browser)
  participant API as FastAPI API
  participant Chat as Conversation engine
  participant Guard as Egress allowlist + optional redaction
  participant LLM as OpenAI-compatible LLM endpoint
  participant Audit as Audit log + SQLite
  Studio->>API: POST /api/conversations/{id}/messages
  API->>Chat: assemble system prompt, addenda, memories, summary, recent turns, knowledge
  Chat->>Chat: optional cloud redaction of keys and card numbers
  Chat->>Guard: check egress_allowed(base_url)
  Guard->>Audit: record egress_sent (host, component, characters only)
  Guard->>LLM: POST {base_url}/chat/completions (model, messages, temperature, bearer key)
  LLM-->>Chat: assistant reply
  Chat->>Chat: parse delivery metadata + wellness claim check
  Chat->>Audit: persist messages, optional memory candidates
  API-->>Studio: ChatResponse
  Note over Studio,LLM: Applies to any OpenAI-compatible URL. Ollama or llama.cpp on loopback stays local.
```

One provider class (`OpenAICompatibleLLM` in `services/llm.py`) covers every non-demo option.
`AVATAR_LLM_PROVIDER` accepts `openai`, `openai-compatible` or `ollama`; all three require
`AVATAR_LLM_BASE_URL` and `AVATAR_LLM_MODEL`, with `AVATAR_LLM_API_KEY` optional at the HTTP layer
(the assistant agent runtime additionally requires it). Defaults are temperature `0.7` and timeout
`60` seconds. The endpoint is always `{base_url}/chat/completions`. The provider presets exposed by
`GET /api/providers/presets` are DeepSeek (`https://api.deepseek.com/v1`, `deepseek-v4-flash`),
Qwen/DashScope (`https://dashscope.aliyuncs.com/compatible-mode/v1`, `qwen-plus`), Ollama
(`http://127.0.0.1:11434/v1`, `qwen3:8b`) and a local llama.cpp server
(`http://127.0.0.1:8080/v1`, `qwen3-8b-instruct`); `.env.example` also shows
`https://api.openai.com/v1` and Ollama `qwen2.5:7b` as examples. No key is stored in the repo.

The same provider also handles rolling summaries, memory-candidate extraction, coach feedback,
Presenter script drafting/translation and several vertical pack generators. Before any call,
`services/egress.py` checks `AVATAR_EGRESS_ALLOWLIST` (empty allows any configured destination;
when set it is a host allowlist with `*.example.com` wildcards and acts as a kill switch) and
writes a metadata-only `egress_sent` audit receipt. When `AVATAR_REDACT_CLOUD=true`,
`protect_for_provider` strips obvious API keys/tokens and card numbers before external calls
(skipped for the demo provider and providers whose base URL contains `11434`, i.e. Ollama). The
system prompt and conversation contain the persona prompt, memories the user chose to keep,
rolling summary, recent turns and any retrieved knowledge excerpts. Responses run through the
wellness claim policy before being stored or spoken; blocked claims are replaced with a safe
reply and audited by category only.

**One-shot vision ("Look at this").** `POST /api/conversations/{id}/look` accepts one JPEG, PNG
or WebP image up to 8 MB, requires `consent=true` in the multipart request, and calls
`VisionClient` (`services/vision.py`) against an OpenAI-compatible `/chat/completions` endpoint
with a base64 data URL. `AVATAR_VISION_MODEL` defaults to empty (feature disabled unless the
demo provider is active); `AVATAR_VISION_BASE_URL` and `AVATAR_VISION_API_KEY` fall back to the
LLM settings, timeout `60` seconds. The image is never written to disk or the database; the
returned description is treated as untrusted text, prompt-injection screened, and passed to the
normal chat turn. The egress allowlist and audit receipt apply, and the event `image_shared` is
audited without storing the image. With the demo provider the vision client returns a clearly
labelled placeholder description.

**Takeaway 3.** Turning on a real model changes one edge: a single OpenAI-compatible POST gated by
an optional host allowlist, optional redaction and metadata-only receipts; nothing else about
Avatar's storage, identity or UI changes.

---

## 4. Agent path: openJiuwen tools and JiuwenSwarm

**Figure 4 — Assistant persona path: openJiuwen ReActAgent, approval interrupts and local tools.**

```mermaid
sequenceDiagram
  autonumber
  participant Studio as Studio (browser)
  participant API as FastAPI API
  participant Mgr as OpenJiuwenManager (dedicated asyncio loop)
  participant Agent as openJiuwen ReActAgent (backend venv 0.1.22)
  participant LLM as Configured OpenAI-compatible LLM
  participant Tools as Local tools (time, notes, reminder)
  participant Store as SQLite + ~/.avatar + audit
  Studio->>API: POST /api/conversations/{id}/messages (assistant persona)
  API->>API: runtime ready? non-demo + base URL + model + key + openjiuwen installed
  alt Runtime ready and turn is not a crisis
    API->>Mgr: send_agent_message
    Mgr->>Agent: run_turn(system prompt + knowledge addendum, max 6 iterations)
    Agent->>LLM: plan and tool call (provider OpenAI, api_base, model, key)
    alt Consequential tool (save note, delete note, set reminder)
      Agent-->>Mgr: ConfirmInterruptRail interrupt
      Mgr->>Store: pending run in memory + ApprovalRecord row (TTL 600s)
      API-->>Studio: reply + pending_action (Approve / Decline on screen)
      Studio->>API: POST /api/conversations/{id}/approvals (approved, optional edited args)
      API->>Mgr: resume same agent and event loop
      Mgr->>Tools: run only if approved, with policy-validated arguments
    else Safe read-only tool (get current time, search notes)
      Mgr->>Tools: run immediately
    end
    Tools-->>Mgr: result (prompt-injection screened)
    Mgr-->>API: final answer
  else Runtime not ready
    API->>API: fall back to plain chat pipeline
  end
  API-->>Studio: assistant message
```

The agent runtime is optional and lives **only in the backend**, as the `agent` extra in
`backend/pyproject.toml`: `openjiuwen>=0.1.21,<0.2` plus
`opentelemetry-exporter-otlp-proto-common>=1.27`. In the verified backend virtual environment
(`backend/.venv`) `openjiuwen` is installed at **0.1.22**; the worker and web packages do not
import or depend on it. Imports are lazy in `services/openjiuwen_agent.py`. The runtime activates
only when all of these hold: the persona mode is `assistant` (the built-in starter is Atlas),
`AVATAR_ASSISTANT_RUNTIME=openjiuwen` (the default), the LLM provider is not the offline demo,
`AVATAR_LLM_BASE_URL`, `AVATAR_LLM_MODEL` and `AVATAR_LLM_API_KEY` are all non-empty, and
`openjiuwen` is importable. Otherwise the turn uses the plain chat pipeline, and crisis turns
always skip the agent. The manager owns one background thread with a dedicated asyncio event loop
so interrupt and resume happen on the same agent instance; `Runner.start()` runs once.

`ReActAgent` is configured with provider `OpenAI`, `api_base=AVATAR_LLM_BASE_URL`,
`model_name=AVATAR_LLM_MODEL`, the API key, TLS verification on, a system prompt and a maximum of
six iterations. Five local tools are registered: `get_current_time` (safe), `search_notes` (safe,
read-only scan of local markdown notes), `save_note` (confirm, writes a markdown note, editable
text), `delete_note` (dangerous, one validated `note-*.md` file) and `set_reminder` (confirm,
stores a local `background_tasks` row). `AVATAR_ALLOWED_TOOLS` filters the set (default all five);
arguments are validated by `services/policy.py`; every tool result passes through the
prompt-injection guard. Consequential tools interrupt through a custom `ConfirmInterruptRail`:
the pending action is returned to the UI and stored durably in `approval_records` with expiry
`AVATAR_APPROVAL_TTL_SECONDS` (default 600). The user's on-screen **Approve** or **Decline**
resumes the same loop; approved edits are validated server-side; approvals never come from voice
or another turn; expired or already-resolved records are rejected; after an API restart an
unexpired approved record can recover the policy-checked local action. Audit events record
requests, edits, resolutions, expiry and tool execution with hashes and file names, not note text.
The tool's model call itself goes to the configured OpenAI-compatible endpoint under the same
egress allowlist and audit receipt rules as Figure 3.

**JiuwenSwarm bridge.** JiuwenSwarm is a separately running service that Avatar never starts,
restarts or modifies. It is disabled while `AVATAR_SWARM_URL` is empty. When set (example in
`.env.example`: `http://127.0.0.1:18000`), `services/swarm_bridge.py` can probe
`GET {url}/api/v1/health` and forward a turn to `POST {url}/api/v1/chat/completions` with a
Bearer token if `AVATAR_SWARM_TOKEN` is set, model `AVATAR_SWARM_MODEL` (default `default`),
non-streaming messages and an optional session id, timeout `120` seconds. The bridge checks the
egress allowlist and writes an `egress_sent` receipt. It is one-way for actions: any consequential
Avatar tool still needs the normal on-screen approval inside Avatar. API entry points are
`GET /api/swarm/status` and `POST /api/swarm/chat`.

**Takeaway 4.** Tool use is an optional backend adapter around the same chat contract: the model
plans, Avatar's own policy layer decides what is safe, and every consequential action pauses on an
auditable on-screen approval.

---

## 5. Voice, speech and the live lane

**Figure 5 — Speech and video paths: microphone, streaming TTS, live WebSocket calls and MuseTalk.**

```mermaid
flowchart TB
  subgraph BrowserBox["Browser (Studio)"]
    Mic["Microphone capture<br/>MediaRecorder / Web Audio"]
    LiveWS["Live call WebSocket<br/>PCM16 16 kHz mono"]
    Player["Audio playback + prefetch"]
  end

  subgraph APIBox["FastAPI control plane — :8787"]
    STTEnd["POST /api/stt"]
    TTSEnd["POST /api/tts<br/>POST /api/tts/stream (NDJSON)"]
    VideoEnd["POST /api/personas/{id}/video"]
    LiveEnd["WS /api/conversations/{id}/live<br/>energy VAD + barge-in"]
    Safe["Output moderation<br/>watermark + AIGC metadata"]
  end

  subgraph WorkerBox["Optional voice worker — :8793, token-protected"]
    WSTT["/v1/stt<br/>faster-whisper large-v3 (CTranslate2)"]
    WTTS["/v1/tts<br/>Qwen3-TTS CustomVoice / Base clone"]
    WLip["/v1/lipsync"]
    FF["ffmpeg postprocess<br/>aspect crop, AI label, captions"]
  end

  subgraph MuseBox["Optional lip-sync"]
    MuseSrv["Persistent MuseTalk server :8794<br/>models loaded once, face cache"]
    MuseSub["MuseTalk subprocess fallback<br/>separate Python 3.10 environment"]
  end

  subgraph ModelBox["Model provider"]
    LLM["Configured LLM or demo provider"]
  end

  Mic -->|"audio upload"| STTEnd --> WSTT -->|"transcript into draft"| Mic
  TTSEnd --> Safe --> WTTS -->|"WAV"| Player
  VideoEnd --> Safe --> WTTS -->|"speech WAV"| WLip
  WLip -->|"server URL set"| MuseSrv -->|"MP4"| WLip
  WLip -->|"no server URL"| MuseSub -->|"MP4"| WLip
  WLip --> FF -->|"MP4"| VideoEnd
  LiveWS --> LiveEnd
  LiveEnd -->|"utterance WAV"| WSTT
  LiveEnd -->|"text turn"| LLM -->|"reply text"| LiveEnd
  LiveEnd -->|"reply + base64 WAV"| LiveWS --> Player
```

The optional GPU worker (`worker/`, Python 3.11+) is a separate FastAPI process on
`127.0.0.1:8793` protected by the `X-Avatar-Token` header when `AVATAR_WORKER_TOKEN` is set. The
backend talks to it through `VoiceClient` (`services/voice.py`) when `AVATAR_WORKER_URL` is set
(default empty; timeout `180` seconds). The worker exposes `/health`, `/v1/voices`, `/v1/tts`,
`/v1/stt` and `/v1/lipsync`, and reports honest capability flags for STT, TTS, lip-sync and voice
clone. Without the worker, text still works and speech endpoints return clear unavailable errors.

- **Speech in (optional).** The browser records with `MediaRecorder` on an explicit user action and
  posts to `POST /api/stt`; the API forwards to the worker's `/v1/stt`. The worker decodes any
  accepted audio (including WebM/Opus) with PyAV into 16 kHz mono float32 and transcribes with
  faster-whisper, default model `large-v3` (CTranslate2), device `auto` (CUDA when `nvidia-smi`
  reports a GPU, otherwise CPU), compute type float16 on GPU or int8 on CPU, language auto-detect
  unless `AVATAR_WORKER_STT_LANGUAGE` is set. The transcript returns to the composer draft for
  review; it is not auto-sent. The voice device bridge endpoint reuses the same local STT.
- **Speech out.** `POST /api/tts` runs output moderation, then calls the worker's `/v1/tts` with
  Qwen3-TTS. Defaults are `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice` for presets and
  `Qwen/Qwen3-TTS-12Hz-1.7B-Base` for zero-shot cloning; nine preset voices are exposed (Vivian
  default, Serena, Aiden, Ryan, Uncle Fu, Dylan, Eric, Ono Anna, Sohee) across ten languages (de,
  en, es, fr, it, ja, ko, pt, ru, zh); requests are capped at 2000 characters with an optional
  style instruction up to 240 characters. A persona can attach a consented voice sample that is
  sent as reference audio for cloning; consent is stored as a `ConsentRecord` plus
  `voice_meta.json` beside the sample. The returned WAV is watermarked and carries AIGC metadata
  and the `X-Avatar-AIGC-Label` header. `POST /api/tts/stream` chunks text into a short first chunk
  and sentence-sized follow-ups (helpers in `services/streaming_tts.py`) and streams NDJSON
  events. The browser plays reply chunks with prefetch and a tap-unlocked audio element.
- **Video replies.** `POST /api/personas/{id}/video` renders a persona photo plus synthesized
  speech: moderation, TTS (with optional clone and China-profile spoken notice), WAV watermark,
  then the worker's `/v1/lipsync`. The worker either calls the persistent MuseTalk renderer at
  `AVATAR_WORKER_MUSETALK_SERVER_URL` (default empty; `deploy/avatar-musetalk-start.sh` runs
  `deploy/musetalk_server.py` on `127.0.0.1:8794`) or falls back to spawning
  `scripts.realtime_inference` inside a separate Python 3.10 MuseTalk environment under
  `third_party/MuseTalk` (`AVATAR_WORKER_MUSETALK_DIR`). MuseTalk 1.5 loads its UNet/VAE/Whisper/
  face-parsing stack once in the persistent server, caches prepared faces by SHA-256 (up to eight)
  and renders MP4; `deploy/setup-musetalk.sh` downloads the weights and a separate torch 2.0.1
  environment during operator setup (about 5.5 GB, not in the repo). The worker then uses ffmpeg to
  crop 16:9 or 9:16, burn the visible AI-generated label and optional captions, and re-encode with
  libx264. Frame rate defaults to 25; timeout 300 seconds; label burn-in is on by default.
- **Live calls.** `WS /api/conversations/{id}/live` is the current interactive lane. The browser
  streams 16 kHz PCM16 mono frames; the API segments utterances by RMS energy (defaults:
  `AVATAR_LIVE_VAD_THRESHOLD=450`, silence 700 ms, minimum speech 250 ms, maximum utterance
  15000 ms), sends the WAV clip to worker STT, runs the normal chat pipeline and output moderation,
  synthesizes the reply through worker TTS, watermarks it and sends a `reply` event with text and
  base64 WAV. If the user speaks while the persona is thinking or speaking, barge-in cancels the
  active turn, advances the turn epoch and keeps the heard prefix with `[Interrupted by user]`.
  `WS /api/live/ping` is a small echo endpoint for the first-use connection check. Minor-mode
  companion live calls are rejected. WebRTC, the realtime-shaped adapter, WHEP lanes and OBS
  controls are additive contracts; the bundled media gateway reports unavailable rather than
  pretending, and the interactive lane remains WebSocket PCM.
- **Model download boundary.** Qwen3-TTS and faster-whisper weights are downloaded from their
  model hubs on first load unless already present in the worker's cache/preload (`preload=1` in
  `worker/.env.example` loads them at startup). Rendering and transcription themselves stay local.

**Takeaway 5.** Voice and face are optional local workers with honest unavailable states: speech
input is an optional way to ask, speech output is synthesized, labelled and watermarked, and live
calls are a WebSocket PCM loop with no mandatory WebRTC or cloud dependency.

---

## 6. Present, render, export and verify

**Figure 6 — Presenter pipeline from script or source to labelled, signed, verifiable output.**

```mermaid
flowchart LR
  subgraph Inputs["Inputs"]
    Brief["Brief or idea<br/>LLM draft"]
    Script["Editable script<br/>segments, translate, proofread"]
    File["PDF / PPTX upload<br/>pure-stdlib extractor"]
    URL["Public URL<br/>httpx + SSRF guard"]
    AudioIn["Audio or recording<br/>STT via worker"]
  end

  subgraph Workspace["Present workspace"]
    Draft["Draft, style, voice, framing, captions"]
    Preview["3-second preview"]
    Queue["POST /api/presenter/jobs<br/>RenderQueue: one daemon thread"]
  end

  subgraph Render["Render pipeline"]
    Mod["Moderation gate"]
    TTS["Worker Qwen3-TTS<br/>optional clone + CN spoken notice"]
    WM["WAV watermark token"]
    Lip["Worker /v1/lipsync to MuseTalk 1.5"]
    Brand["Brand overlay + optional CN opening banner<br/>ffmpeg"]
    Manifest["Signed provenance manifest<br/>HMAC-SHA256 + GB 45438 Annex E AIGC box"]
  end

  subgraph Outputs["Outputs and distribution"]
    MP4["~/.avatar/renders/{job}.mp4"]
    Exports["MP4, SRT/VTT, thumbnail, ZIP pack<br/>Pillow + optional ffmpeg"]
    Share["Share links and /verify"]
  end

  Brief --> Draft
  Script --> Draft
  File --> Draft
  URL --> Draft
  AudioIn --> Draft
  Draft --> Preview
  Draft --> Queue --> Mod --> TTS --> WM --> Lip --> Brand --> Manifest --> MP4
  MP4 --> Exports
  MP4 --> Share
```

Presenter starts with a script or a source: an LLM-drafted script from a brief, an editable
script with segments/translation/proofreading, a local PDF or PPTX (`services/doc_extract.py`
uses pure standard-library parsing; no cloud document service), a public web page
(`services/web_extract.py` fetches only public global IPs, disallows embedded credentials,
redirects are re-validated, egress allowlist and audit receipts apply, timeout 12 seconds, 1.5 MB
cap), or an audio/recording transcribed through the worker. The workspace provides styles,
prompted voice generation, 16:9/9:16 framing, captions, brand kit settings, a short preview, and
a render queue.

Rendering is serialized by `RenderQueue` in `services/presenter.py` (one daemon thread so the GPU
worker is not oversubscribed; queued jobs live in SQLite `render_jobs`). For each job: a unique
watermark token is recorded; output moderation runs before synthesis; Qwen3-TTS renders the speech
(using the consented clone when present, and concatenating a spoken notice when the China
GB 45438 profile is active); the WAV is watermarked; the worker renders lip-sync through MuseTalk;
the backend applies the brand overlay with ffmpeg and, under the China profile, an opening banner;
the video hash is computed; a provenance manifest is built and signed with HMAC-SHA256 using the
per-install key in `~/.avatar/provenance.key`; the signed manifest and GB 45438-2025 Annex E
`AIGC` metadata are appended as UUID boxes inside the MP4; the file is written atomically to
`~/.avatar/renders/{job}.mp4`; status and errors live in SQLite. Exports include generated
SRT/VTT subtitles, thumbnails via Pillow plus optional ffmpeg frame extraction, and a ZIP export
pack of video, captions, thumbnail and provenance. `POST /api/verify` and the public `/verify`
page check the manifest signature, content hash, AIGC metadata and label for MP4, PNG and WAV
files. Labels are visible in the burnt-in frame label, share pages and kiosk/embed chrome. If the
worker, MuseTalk or ffmpeg is missing, the job fails with a clear error while script drafting and
saving still work.

**Takeaway 6.** Presenter is a deterministic local pipeline: each output carries a visible label,
an audio watermark, a signed manifest and standards-based metadata so provenance can be checked
without trusting the UI.

---

## 7. Knowledge, citations and embeddings

**Figure 7 — Local document ingestion, retrieval and optional embedding tier.**

```mermaid
flowchart LR
  subgraph Ingest["Ingestion — local"]
    Upload["Upload TXT, Markdown, PDF or PPTX"]
    Extract["Extract text locally<br/>text decode or stdlib PDF/PPTX parser"]
    Chunk["Chunk 800 chars / 100 overlap<br/>max 200 chunks per document"]
    EmbedClient["Optional embedding client<br/>AVATAR_EMBEDDING_URL"]
    Store[("SQLite<br/>knowledge_documents,<br/>knowledge_chunks, knowledge_fts")]
  end

  subgraph Query["Retrieval — Ask and chat"]
    Question["User question"]
    FTS["SQLite FTS5 BM25 search"]
    Vectors["Cosine similarity over stored JSON vectors"]
    Blend["Hybrid blend, FTS baseline"]
    Screen["Prompt-injection screen snippets"]
    Prompt["Prompt addendum with filename citations"]
  end

  Upload --> Extract --> Chunk --> Store
  Chunk -.->|"when configured"| EmbedClient --> Store
  Question --> FTS --> Blend
  Question -.->|"when configured"| EmbedClient
  EmbedClient --> Vectors --> Blend
  Store --> FTS
  Store --> Vectors
  Blend --> Screen --> Prompt
```

Knowledge documents are stored per persona. Supported uploads are TXT, Markdown, PDF and PPTX
(max upload 8 MB by default; knowledge text capped at 50,000 characters; presenter document
extraction capped at 10 MB and 6,000 characters). Extraction is local and library-free: text and
Markdown are decoded directly, PDF content streams and PPTX slide XML are parsed with the Python
standard library (`services/doc_extract.py`), and image-only or encrypted PDFs are rejected with a
clear error. Text is chunked (default 800 characters with 100-character overlap, up to 200 chunks
per document) and written into `knowledge_documents`, `knowledge_chunks` and the SQLite FTS5
virtual table `knowledge_fts`.

Retrieval defaults to local SQLite FTS5 BM25 search (with a LIKE fallback for unusual query
syntax). If `AVATAR_EMBEDDING_URL` and `AVATAR_EMBEDDING_MODEL` are set (default model
`qwen3-embedding:0.6b`; API key optional; timeout 20 seconds), chunks are sent to an
OpenAI-compatible `/embeddings` endpoint or Ollama `/api/embed` and the vectors are stored as JSON
in `knowledge_chunks.embedding`. At query time the query is embedded and blended with BM25 using
cosine similarity; any embedding failure falls back silently to keyword search. There is no
external vector database or vector service: the vector tier is optional and the stored vectors
stay in SQLite. Retrieved snippets are treated as untrusted reference data, screened for prompt
injection, and added to the prompt as numbered excerpts with file name and chunk index so the
model can cite `[filename]`; the `.env.example` suggests a local endpoint such as Ollama or
llama.cpp. Note the difference in gating: the embedding client does not call the egress allowlist
helper in code, so an operator should point it at a trusted local URL. Deletion removes a
document's chunks and FTS rows; forget-by-scope removes documents/memories with a receipt.

**Local backup, archive and "sync".** Avatar has no cloud sync. Everything durable lives under
`AVATAR_HOME` (default `~/.avatar`): `avatar.db`, `media/`, `notes/`, `renders/`, `audit.jsonl`,
`provenance.key`, plus feature-owned JSON directories (`avatar_engines`, `devices`, `docent`,
`kiosk`, `memoir`, `obs`, `outcomes`, `puppet`, `reminiscence`, `roleplay`, `sandbox`,
`storybook`, `tabletop`, `temporal_facts`, `traces`, `turn_taking`, `whep`, `browser_sessions`,
`media_engine`). The CLI `avatar backup` snapshots SQLite consistently with the rest of the home
into a checksummed ZIP; `avatar restore --from` validates checksums and supports `--force`
keeping the previous home aside. The API also exports a conversation, persona export cards, a
local analytics CSV and a full `GET /api/data/export` archive, and produces deletion reports.

**Takeaway 7.** Asking your own documents works offline with local parsing and SQLite full-text
search; embeddings are a pluggable local accelerator, not a dependency, and there is no hidden
vector cloud or sync service.

---

## 8. Trust, egress, audit and public surfaces

**Figure 8 — Trust boundary: what stays local, what can leave and which gate applies.**

```mermaid
flowchart TB
  subgraph Device["On this machine"]
    UI["Studio UI + public pages"]
    API["FastAPI API + policy layer"]
    Data[("~/.avatar<br/>SQLite, media, renders, notes,<br/>audit.jsonl, provenance.key")]
    Worker["Optional voice worker / MuseTalk"]
  end

  subgraph Outside["Outside this machine — only when configured"]
    CloudLLM["Cloud LLM / vision endpoint"]
    Embed["Embedding endpoint"]
    Swarm["JiuwenSwarm"]
    MCP["MCP servers"]
    Hooks["Webhook endpoints"]
    Web["Public web page"]
    Visitors["Share / embed / kiosk visitors"]
  end

  UI --> API --> Data
  API --> Worker
  API -->|"egress allowlist + receipt"| CloudLLM
  API -->|"operator-configured URL"| Embed
  API -->|"egress allowlist + receipt"| Swarm
  API -->|"URL allowlist + approval"| MCP
  API -->|"validated URL + signature"| Hooks
  API -->|"public IP + allowlist + receipt"| Web
  Visitors -->|"share or channel token"| API
```

**Table 2 — What can leave the machine, by component.**

| Component | Data sent out | When / consent and gating | Receipt and audit |
| --- | --- | --- | --- |
| Cloud OpenAI-compatible LLM | System prompt (persona, addenda, memories the user kept, summary, recent turns, knowledge excerpts) and user message | Only when configured; egress allowlist checked per call; optional cloud redaction | `egress_sent` receipt (host, component, character count); not message text |
| Vision ("Look") | One base64 image + prompt | One explicit `consent=true` request; image never stored; egress allowlist + 8 MB/type limits | `image_shared` audit event + `egress_sent` receipt |
| Embedding endpoint | Document chunks on upload; question text on query | Only when `AVATAR_EMBEDDING_URL` set; intended local; not allowlist-gated in code | None from `egress.py`; vectors stored locally |
| JiuwenSwarm bridge | System prompt, user message, optional session id | Only when `AVATAR_SWARM_URL` set; egress allowlist; external service never modified | `egress_sent` receipt metadata |
| Voice worker (if not loopback) | Text, audio, persona photo | Only when `AVATAR_WORKER_URL` set; token header; loopback by default | No egress receipt; local logs/health only |
| External HTTP lip-sync adapter | Persona photo + speech WAV | Only when selected and `AVATAR_AVATAR_ENGINE_URL` set; falls back to MuseTalk | No allowlist check in code; selection audited locally |
| MCP connector | Tool arguments and call context | Connectors disabled and untrusted by default; URL allowlist, no credentials/link-local/metadata hosts; on-screen approval for untrusted tools | MCP approvals + audit events |
| Signed webhook | Event payload (for example reply text up to 4000 chars or render events) | Only endpoints explicitly created; URL validated including egress allowlist; signed HMAC-SHA256 CloudEvents with retries | Delivery rows in SQLite; signing headers |
| Presenter URL source | HTTP GET of a public page | Explicit user action; public global IP only; egress allowlist; 12 s timeout, 1.5 MB cap | `egress_sent` receipt (component `web_fetch`) |
| Share / embed / kiosk visitors | Inbound visitor messages; model prompts then follow the LLM rules above | Share tokens + optional password; channel origin/CIDR/rate/concurrency limits; embeds have no tools or memory extraction | Visitor conversations stored locally; local analytics only if opted in |
| OBS / WHEP / TURN / WeChat | Local control calls or URLs only when configured | OBS WebSocket `ws://127.0.0.1:4455`; WHIP/WHEP/HLS loopback defaults; WeChat builds a login URL, callback exchange not bundled | Local settings JSON; nothing automatically sent |

**Access, consent and safety controls in one view.**

- **Identity and hosting:** default `AVATAR_AUTH_MODE=local` is account-free and loopback-bound.
  `accounts` mode adds cookie sessions (`avatar_session`, token hashes in SQLite), PBKDF2-SHA256
  password hashing (120,000 iterations), registration switching and an optional per-IP rate limit;
  a TLS reverse proxy is the operator's job. Public API paths are `/api/health`, `/api/meta`,
  `/api/auth/*`, `/api/verify`, `/api/share/*` and `/api/embed/*`; embed CORS is scoped by the
  channel's allowed origins.
- **Consent:** voice cloning requires an explicit bilingual consent attestation and creates a
  `ConsentRecord` plus `voice_meta.json`; samples can be replaced or deleted. Child face/voice
  cloning is prohibited and minor mode gates companion features and live calls. Vision requires a
  per-request consent flag. Estate labels and memoir/storybook flows keep real recording distinct
  from synthetic playback.
- **Human approval:** openJiuwen consequential tools and untrusted MCP tools never run silently;
  approvals are on-screen, expire after a TTL, are persisted and audited, and never inherit from
  voice or another turn. Browser automation and device-bridge sessions have their own policy,
  limits and approval records.
- **Safety gates:** prompt-injection screening covers retrieved knowledge, vision descriptions and
  tool output; output moderation runs before TTS, video, Presenter renders and live speech;
  wellness policy blocks diagnosis/dosage/cure/OTP claims and replaces the reply; crisis cues
  surface support cards and bypass tools and memory extraction.
- **Audit and provenance:** `~/.avatar/audit.jsonl` is a hash-chained log (no message text; hashes
  and metadata instead) exposed through `/api/audit` and verified by `/api/audit/verify`. Media
  outputs carry visible AI labels, audio watermarks, signed manifests and AIGC metadata checked
  by `/verify`. Forget-by-scope produces downloadable receipts; backups are checksummed.
- **Local-only visibility:** local analytics (share views, embed opens/messages, live calls) are
  stored only in SQLite and are **off by default** behind an explicit toggle; turn spans are
  opt-in and stored under `~/.avatar/traces`. Avatar sends no product telemetry anywhere. The
  Studio shows a "What leaves this machine?" destination summary in Models & device.

**Public surfaces and integrations (all additive, all local-first).**

- **Shares and `/verify`:** `POST /api/shares` creates read-only conversation or render shares with
  URL-safe tokens (24 random bytes) and optional PBKDF2 passwords; `/api/share/{token}` is public
  and read-only; `/share/:token` and `/verify` are React public routes. Share views count locally
  only when local analytics is on.
- **Visitor channels and embeds:** `public/embed.js` is a small standalone script that registers
  an `<avatar-stage>` custom element and talks to `/api/embed/{token}/config|chat|speech`. Embeds
  are text-only by default, can enable voice if the worker is present, never expose tools,
  memories or secrets, enforce origin/CIDR/rate/concurrency limits, and can request page abilities
  through a directive the host page must approve. The full-page host lives at `/embed/:token`.
- **MCP connectors:** `services/mcp.py` is a Streamable HTTP JSON-RPC client (protocol
  `2025-03-26`) for initialize, tools/list and tools/call; up to 50 tools, schema and argument
  caps, 10-second timeout, disabled/untrusted by default, explicit allowlist and per-tool policies
  (`read`, `write`, `external`), approval cards and prompt-injection screening. Local loopback MCP
  servers are allowed; embedded credentials, link-local, multicast, unspecified and cloud metadata
  hosts are refused; the connector URL is checked against the egress allowlist. The sandbox policy
  in `services/sandbox.py` holds per-session limits and approval policy for untrusted MCP/code
  tools; optional container-gateway and microVM backends are operator-run URLs and not bundled.
- **Webhooks and AG-UI:** `services/webhooks.py` delivers JSON CloudEvents signed in Standard
  Webhooks style (`webhook-id`, `webhook-timestamp`, `webhook-signature`, HMAC-SHA256) with retries
  to explicitly created endpoints; `POST /api/agui` exposes an AG-UI 1.0-shaped SSE bridge for
  incoming chat turns.
- **Kiosk, OBS, WHEP, puppet, traces, accessibility:** `/kiosk`, `/overlay`, `/puppet`, `/traces`
  and `/accessibility` are server-rendered pages from `app.py`. Kiosk sessions, pairing codes, QR
  payloads and NFC records are generated locally; WHEP lanes and OBS control store local settings
  and call the configured loopback OBS/relay URLs; the overlay is a transparent browser-source
  page driven by `postMessage`; traces expose opt-in local spans and OTLP JSON; the accessibility
  page is a local statement. OBS itself, the WHEP/WHEP relay, a native WebRTC engine, TURN relay,
  the WeChat OAuth callback exchange and signed Tauri/Capacitor builds are not bundled.

**Takeaway 8.** Privacy is enforced by concrete gates rather than a slogan: loopback by default,
explicit configuration for every outbound edge, consent at capture, on-screen approval at action,
and metadata-only receipts plus verifiable provenance on outputs.

---

## 9. Deployment topology, ports and operations

**Figure 9 — Default local topology and optional Docker Compose profile.**

```mermaid
flowchart TB
  subgraph LocalInstall["Default local install"]
    Browser["Browser<br/>http://127.0.0.1:5173 or :8787"]
    APIProc["avatar serve<br/>127.0.0.1:8787 (FastAPI + built Studio)"]
    WorkerProc["avatar-worker serve<br/>127.0.0.1:8793 (optional)"]
    MuseProc["MuseTalk persistent server<br/>127.0.0.1:8794 (optional)"]
    OllamaProc["Ollama :11434 / llama.cpp :8080 (optional)"]
    HomeDir[("AVATAR_HOME ~/.avatar")]
    Browser --> APIProc
    APIProc --> HomeDir
    APIProc --> WorkerProc --> MuseProc
    APIProc -.-> OllamaProc
  end

  subgraph Compose["Docker Compose option"]
    ComposeAPI["avatar service :8787<br/>volume avatar-data:/data"]
    ComposeWorker["worker service :8793<br/>profile gpu"]
    ComposeAPI --> ComposeWorker
  end

  Proxy["Operator TLS reverse proxy<br/>for hosted use"] --> APIProc
  Proxy --> ComposeAPI
```

**Table 3 — Services, ports and defaults.**

| Service / process | Default address / port | Protocol | Required? | Configuration | Notes |
| --- | --- | --- | --- | --- | --- |
| Avatar API + Studio (`avatar serve`) | `127.0.0.1:8787` | HTTP, SSE, WebSocket | Yes | `--host`, `--port`, `--home`, `--web-dist`; `AVATAR_HOME` | Serves `web/dist` when built; Swagger at `/docs`, OpenAPI at `/api/openapi.json` |
| Vite dev server (`npm run dev`) | `127.0.0.1:5173` | HTTP (dev) | Optional | `web/vite.config.ts` proxies `/api` to `127.0.0.1:8787` | Hot reload during frontend development |
| Voice worker (`avatar-worker serve`) | `127.0.0.1:8793` | HTTP | Optional | `AVATAR_WORKER_HOST`, `_PORT`, `_TOKEN`, `_DEVICE`; `.env` in `worker/` | Token-protected; `/health`, `/v1/voices`, `/v1/tts`, `/v1/stt`, `/v1/lipsync` |
| MuseTalk persistent renderer | `127.0.0.1:8794` | HTTP | Optional | `AVATAR_MUSETALK_HOST`, `_PORT`; `AVATAR_WORKER_MUSETALK_SERVER_URL` | Separate Python 3.10 env; models loaded once; `/health`, `/render` |
| Ollama preset | `127.0.0.1:11434` | HTTP (OpenAI-compatible `/v1`) | Optional | `AVATAR_LLM_BASE_URL`, `_MODEL` | Preset example `qwen3:8b`; `.env.example` example `qwen2.5:7b` |
| llama.cpp server preset | `127.0.0.1:8080` | HTTP (OpenAI-compatible `/v1`) | Optional | `AVATAR_LLM_BASE_URL`, `_MODEL`; also example embedding base `http://127.0.0.1:8080/v1` | Preset example `qwen3-8b-instruct` |
| Embedding endpoint | Operator-configured | HTTP | Optional | `AVATAR_EMBEDDING_URL`, `_MODEL` (default `qwen3-embedding:0.6b`), `_API_KEY` | OpenAI `/embeddings` or Ollama `/api/embed`; empty disables |
| OBS WebSocket / WHIP | `ws://127.0.0.1:4455`, `http://127.0.0.1:8889` | WebSocket, HTTP | Optional | Stored in `~/.avatar/obs/settings.json`; API `/api/presenter/obs/*` | OBS is an external app, not bundled |
| WHEP / HLS relay URLs | `http://127.0.0.1:8889`, `http://127.0.0.1:8888` | HTTP | Optional | Stored in `~/.avatar/whep/settings.json`; `/api/presenter/whep/*` | Relay not bundled; contract only |
| Docker Compose `avatar` | Host `127.0.0.1:8787` to container `8787` | HTTP | Optional | `AVATAR_HOME=/data`; named volume `avatar-data` | Multi-stage build: `node:22-alpine` then `python:3.11-slim`, non-root user |
| Docker Compose `worker` | Compose network `8793` (`profile: gpu`) | HTTP | Optional | `Dockerfile.worker`, CUDA base optional build arg, ffmpeg/curl installed | Not published to the host by compose; enable GPU reservation as commented |

**Operations.** `avatar doctor [--json] [--no-probe]` checks writable storage, disk space, SQLite,
model configuration, egress allowlist, auth/rate-limit settings, worker health/model readiness,
optional JiuwenSwarm reachability, and GPU/VRAM readiness; the same report is at
`GET /api/system/doctor`. `avatar backup` and `avatar restore` handle the local home ZIP.
Linux helper scripts are `deploy/avatar-api-start.sh` (serves `web/dist`), `deploy/avatar-worker-start.sh`,
`deploy/avatar-musetalk-start.sh` and `deploy/setup-musetalk.sh`; Windows has `install.ps1`. The
doctor hints that roughly 17 GB of disk covers adding MuseTalk with headroom; the MuseTalk setup
script itself notes about 5.5 GB of weights. For hosted use, put a TLS reverse proxy in front of
the loopback API; the app never binds publicly by default.

**Takeaway 9.** One loopback API and one home directory are the product; GPU work lives in
separate optional local processes and Docker is a packaging convenience, not a new architecture.

---

## Appendix A: Verified component inventory

Tables 4–8 list every non-Avatar component, service, model, provider, tool and frontend library
used in the code, with the required columns: **Component / What it does / Local or external /
Default, model, endpoint or config / Leaves machine? / Code reference.** Version ranges come from
the manifests; frontend versions are the resolved versions in `web/package-lock.json` (lockfile v3).

### Table 4 — Backend Python runtime, storage and local parsers

| Component | What it does | Local or external | Default, model, endpoint or config | Leaves machine? | Code reference |
| --- | --- | --- | --- | --- | --- |
| Python 3.11+ | Runtime for backend and worker | Local | `requires-python = ">=3.11"` | No | `backend/pyproject.toml`, `worker/pyproject.toml` |
| FastAPI `>=0.115,<1` | HTTP/WebSocket/SSE API, SPA fallback and static hosting | Local | Core; 337 route decorators in `api.py` plus server pages in `app.py` | No (listens loopback by default) | `backend/pyproject.toml`, `backend/src/avatar/app.py`, `api.py` |
| Uvicorn `[standard] >=0.30,<1` | ASGI server | Local | `avatar serve` defaults `127.0.0.1:8787`; worker `127.0.0.1:8793` | No | `backend/src/avatar/cli.py`, `worker/src/avatar_worker/cli.py` |
| Pydantic `>=2.8,<3` | Request/response and config validation models | Local | Core schemas and worker schemas | No | `backend/pyproject.toml`, `backend/src/avatar/schemas.py`, `worker/src/avatar_worker/schemas.py` |
| pydantic-settings `>=2.4,<3` | Loads `AVATAR_*` and `AVATAR_WORKER_*` env and `.env` | Local | `env_prefix="AVATAR_"` / `"AVATAR_WORKER_"`, `.env` in working directory | No | `backend/src/avatar/config.py`, `worker/src/avatar_worker/config.py` |
| SQLAlchemy `>=2.0,<3` | ORM, sessions and SQLite engine | Local | `sqlite:///{AVATAR_HOME}/avatar.db`; `PRAGMA foreign_keys=ON`, `journal_mode=WAL`; 27 tables | No | `backend/pyproject.toml`, `backend/src/avatar/db.py`, `models.py` |
| SQLite (stdlib `sqlite3`) and SQLite FTS5 virtual table | Embedded relational store, full-text index, consistent backup/restore, doctor checks | Local | `~/.avatar/avatar.db` (or `AVATAR_HOME`); `knowledge_fts` FTS5 table; no database server | No | `backend/src/avatar/db.py`, `services/knowledge.py`, `services/backup.py`, `services/doctor.py` |
| httpx `>=0.27,<1` | Outbound HTTP client | Local client; destination configured | Used for LLM, vision, embeddings, worker, MCP, JiuwenSwarm, webhooks, web fetch, external lip-sync, doctor; timeouts 5–180 s depending on call | Only to configured destinations; several paths are allowlist-gated | `backend/pyproject.toml`; `services/llm.py`, `vision.py`, `embeddings.py`, `voice.py`, `mcp.py`, `swarm_bridge.py`, `webhooks.py`, `web_extract.py`, `avatar_engines.py`, `doctor.py` |
| python-multipart `>=0.0.9,<1` | Multipart file upload parsing | Local | Photos, audio, knowledge docs, look image, Presenter sources | No | `backend/pyproject.toml`, `api.py`, `services/media.py` |
| Pillow `>=10,<13` | Image hashing/thumbnail/poster/illustration processing | Local | Photo fingerprint, PNG/JPEG thumbnails and brand badges, storybook and memoir images | No | `backend/pyproject.toml`, `services/media.py`, `presenter_export.py`, `storybook.py`, `memoir.py` |
| `websockets` sync client (transitive via `uvicorn[standard]`) | OBS WebSocket v5 client | Local to configured OBS | Default stored URL `ws://127.0.0.1:4455`; password optional | Only to configured OBS WebSocket URL | `services/obs_control.py` |
| `openjiuwen >=0.1.21,<0.2` (optional `agent` extra) | ReActAgent, runner, tools, AgentCard, ConfirmInterruptRail for assistant persona (Atlas) | Local runtime calling configured LLM | Verified installed `0.1.22` in `backend/.venv`; only backend; requires non-demo provider, base URL + model + API key, `AVATAR_ASSISTANT_RUNTIME=openjiuwen`; max 6 iterations | Prompt/tool calls go to configured LLM endpoint; no separate openJiuwen cloud call | `backend/pyproject.toml`, `services/openjiuwen_agent.py`, `services/chat.py`, `api.py` |
| `opentelemetry-exporter-otlp-proto-common >=1.27` (optional `agent` extra) | Declared dependency alongside openjiuwen; no direct import in Avatar source | Local | `agent` extra only | No direct egress from Avatar code | `backend/pyproject.toml` |
| Optional Python `playwright` (not declared in pyproject) | Availability probe for browser automation; interactive execution contract returns unavailable even when detected | Local | No runtime install required; policy/session data under `~/.avatar/browser_sessions` | No | `services/browser_automation.py` |
| Pure-stdlib document extractor (`zlib`, `zipfile`, `xml.etree`, regex) | Extract text from PDF content streams and PPTX slide XML; reject scanned/encrypted PDFs; zip-bomb bounds | Local | TXT/MD direct; PDF/PPTX max 10 MB, 6,000 chars for Presenter, 50,000 chars for knowledge | No | `services/doc_extract.py`, `services/knowledge.py` |
| Stdlib web extractor (`httpx`, `html.parser`, `socket`, `ipaddress`) | Fetch public HTML/text for Presenter source; readable text extraction; SSRF guard | Local client fetching external public URL | Timeout 12 s, max 1.5 MB, public global IPs only, credentials refused, redirects revalidated | GET request leaves to user-supplied public URL; egress allowlist + audit receipt | `services/web_extract.py` |

### Table 5 — Models, speech, lip-sync and media tools

| Component | What it does | Local or external | Default, model, endpoint or config | Leaves machine? | Code reference |
| --- | --- | --- | --- | --- | --- |
| Built-in offline demo provider (`mock`, `MockLLM`, model `mock-echo`) | Deterministic replies for first run and tests | Local | `AVATAR_LLM_PROVIDER=mock` (default); no network, no key | No | `services/llm.py`, `config.py` |
| OpenAI-compatible LLM endpoint (`openai`, `openai-compatible`, `ollama`) | Chat replies, summaries, memory candidates, coach feedback, Presenter drafts/translation, pack text | Local (Ollama/llama.cpp) or external (cloud) | `AVATAR_LLM_BASE_URL` + `AVATAR_LLM_MODEL` required, `AVATAR_LLM_API_KEY` optional here (required by agent), temperature 0.7, timeout 60 s; POST `{base_url}/chat/completions`; presets: DeepSeek `https://api.deepseek.com/v1` / `deepseek-v4-flash`; Qwen/DashScope `https://dashscope.aliyuncs.com/compatible-mode/v1` / `qwen-plus`; Ollama `http://127.0.0.1:11434/v1` / `qwen3:8b`; llama.cpp `http://127.0.0.1:8080/v1` / `qwen3-8b-instruct` | Prompt containing persona prompt, addenda, kept memories, summary, recent turns, knowledge excerpts and user text; egress allowlist + optional `AVATAR_REDACT_CLOUD`; audit receipt | `services/llm.py`, `services/chat.py`, `api.py` (`PROVIDER_PRESETS`) |
| Vision model (`VisionClient`) | One-shot "Look at this" image description | Local placeholder in demo; external OpenAI-compatible vision endpoint otherwise | `AVATAR_VISION_MODEL` empty (disabled unless demo); base URL/key fall back to LLM; timeout 60 s; JPEG/PNG/WebP up to 8 MB; POST `{base_url}/chat/completions` with base64 data URL | Image + prompt only with explicit `consent=true`; not stored; egress allowlist + audit receipt | `services/vision.py`, `api.py` (`look_at_image`) |
| Embedding endpoint (`embeddings.py`) | Optional chunk/query vectors for hybrid knowledge retrieval | Local or external configured endpoint | `AVATAR_EMBEDDING_URL` empty (default FTS-only); `AVATAR_EMBEDDING_MODEL=qwen3-embedding:0.6b`; `AVATAR_EMBEDDING_API_KEY` optional; timeout 20 s; batch 32; OpenAI `/embeddings` or Ollama `/api/embed`; vectors JSON in `knowledge_chunks.embedding` | Chunk text and question text when configured; no egress allowlist check in this module | `services/embeddings.py`, `services/knowledge.py`, `config.py` |
| JiuwenSwarm bridge (`SwarmBridge`) | Optional health probe and chat forwarding to a separately running service Avatar never starts or modifies | External service, disabled by default | `AVATAR_SWARM_URL` empty (example `http://127.0.0.1:18000`), `AVATAR_SWARM_TOKEN`, `AVATAR_SWARM_MODEL=default`, timeout 120 s; GET `/api/v1/health`, POST `/api/v1/chat/completions` | System prompt, user message, optional session id when configured; egress allowlist + audit receipt | `services/swarm_bridge.py`, `config.py`, `api.py` |
| Avatar GPU worker (`avatar-worker`) | Token-protected HTTP service for STT/TTS/lip-sync and voice catalog | Local separate process (optional) | `AVATAR_WORKER_URL` empty disabled; default host `127.0.0.1:8793`; `AVATAR_WORKER_TOKEN` via `X-Avatar-Token`; timeout 180 s; `/health`, `/v1/voices`, `/v1/tts`, `/v1/stt`, `/v1/lipsync` | Text/audio/photo to configured worker URL; loopback by default | `worker/src/avatar_worker/app.py`, `service.py`, `config.py`; `backend/src/avatar/services/voice.py` |
| faster-whisper `>=1.1,<2` (CTranslate2) + PyAV `av>=11` | Speech recognition; audio decode to 16 kHz mono float32 | Local worker; model weights downloadable from hub during setup | `AVATAR_WORKER_STT_MODEL=large-v3`; device `auto`/`cuda`/`cpu`; compute float16 GPU or int8 CPU; language auto unless set; optional preload | Audio stays local after model download; no per-request external call | `worker/src/avatar_worker/engines.py`, `config.py`, `worker/pyproject.toml` |
| Qwen3-TTS `qwen-tts>=0.1.1,<0.2`, torch, soundfile `>=0.12` | Preset and zero-shot cloned speech synthesis | Local worker; weights downloadable from hub during setup | CustomVoice `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice`; clone Base `Qwen/Qwen3-TTS-12Hz-1.7B-Base`; 9 presets (default `vivian`), 10 languages, max 2,000 chars, style instruct up to 240 chars; `soundfile` writes PCM16 WAV | Text stays local after model download; reference audio sent only from backend to configured worker | `worker/src/avatar_worker/engines.py`, `config.py`, `app.py`, `worker/pyproject.toml` |
| MuseTalk 1.5 lip-sync (persistent server or subprocess) | Renders photo + speech WAV into talking-head MP4 | Local separate Python 3.10 environment and process | `AVATAR_WORKER_MUSETALK_DIR` empty; `AVATAR_WORKER_MUSETALK_SERVER_URL` empty -> subprocess fallback; server default `127.0.0.1:8794`; 25 fps; timeout 300 s; burn-in label on; aspect `original`/`16:9`/`9:16`; setup downloads ~5.5 GB weights and torch 2.0.1 cu118 stack | Render traffic stays local; setup downloads weights from external hubs (operator step) | `worker/src/avatar_worker/lipsync.py`, `deploy/musetalk_server.py`, `deploy/setup-musetalk.sh`, `deploy/avatar-musetalk-start.sh` |
| External HTTP lip-sync adapter (`external-http`) | Optional POST photo + audio to an operator-run engine; fallback to MuseTalk | External/operator service, not selected by default | Selected `musetalk`; `AVATAR_AVATAR_ENGINE_URL` empty, `AVATAR_AVATAR_ENGINE_TOKEN`, `AVATAR_AVATAR_ENGINE_TIMEOUT=120`; POST `{url}/v1/lipsync`; `fallback_to_musetalk=true` | Photo + speech WAV when configured; no egress allowlist check in code | `services/avatar_engines.py`, `services/voice.py` |
| ffmpeg (binary) | Lip-sync postprocess (crop, label, captions), brand overlay, CN opening banner, video frame thumbnails | Local binary | `AVATAR_FFMPEG_PATH` empty -> `FFMPEG_PATH` -> PATH -> `third_party/MuseTalk/ffmpeg-static`; worker Docker image installs ffmpeg/curl; MuseTalk setup links `imageio-ffmpeg` binary | No | `worker/src/avatar_worker/lipsync.py`, `deploy/musetalk_server.py`, `services/brand_kit.py`, `presenter_export.py`, `compliance.py`, `Dockerfile.worker` |
| System/local TrueType fonts | Burned AI label, captions, brand badge, CN banner, thumbnails, memoir images | Local | `AVATAR_BRAND_FONT_PATH` / `AVATAR_BRAND_FONT` empty -> DejaVu/Liberation/Arial/Noto CJK/system candidates | No | `services/brand_kit.py`, `compliance.py`, `worker/src/avatar_worker/lipsync.py`, `memoir.py`, `storybook.py` |

### Table 6 — External integrations, media contracts and public surfaces

| Component | What it does | Local or external | Default, model, endpoint or config | Leaves machine? | Code reference |
| --- | --- | --- | --- | --- | --- |
| MCP connector client | Streamable HTTP JSON-RPC 2025-03-26: initialize, tools/list, tools/call; allowlist, policies, approvals | Local or external configured URL | Connectors disabled and untrusted by default; timeout 10 s (`AVATAR_MCP_TIMEOUT_SECONDS`); max 50 tools; URL blocks credentials, link-local, multicast, unspecified, metadata hosts; egress allowlist checked on URL validation | Tool arguments and context to configured MCP server after allowlist/approval; local loopback servers common | `services/mcp.py`, `api.py`, `config.py` |
| MCP sandbox policy | Policy, per-session limits and approval settings for untrusted MCP/code tools; optional external gateways | Local policy; optional external gateway URLs | `AVATAR_SANDBOX_CONTAINER_GATEWAY_URL` / `AVATAR_SANDBOX_MICROVM_URL` empty; default backend `windows-stdio-allowlist`; limits in `~/.avatar/sandbox/settings.json` | No execution bundled; gateways only if configured | `services/sandbox.py` |
| Signed webhooks | Outbound CloudEvents with Standard Webhooks-style HMAC-SHA256 signatures and retries | External configured endpoint | Registry empty by default; timeout 5 s (`AVATAR_WEBHOOK_TIMEOUT_SECONDS`); URL validated including egress allowlist | Event payload (for example reply text up to 4,000 chars or render state) to explicitly created endpoints | `services/webhooks.py`, `config.py`, `api.py` |
| AG-UI SSE bridge | Maps chat turns to AG-UI 1.0-style SSE events | Local API contract | `POST /api/agui`; protocol `ag-ui-1.0`; no outbound call itself | No (response stream to caller) | `services/agui.py`, `api.py` |
| Share links and `/verify` | Read-only conversation/render shares, optional passwords, public verification of MP4/PNG/WAV provenance | Local API/browser; external visitors only if operator exposes the host | Share token `secrets.token_urlsafe(24)`; PBKDF2-SHA256 120,000 iterations; public `/api/share/{token}`, `/api/verify`, `/verify`, `/share/:token`; manifests signed with `~/.avatar/provenance.key` | Content deliberately shared is served to visitors; no analytics unless local analytics is opted in | `services/shares.py`, `provenance.py`, `api.py`, `web/src/components/SharePage.tsx`, `VerifyPage.tsx` |
| Visitor channels and `<avatar-stage>` embeds | Embeddable visitor chat; standalone `public/embed.js` custom element; optional voice | Local API; third-party site browser if embedded | `/embed/:token`, `/api/embed/{token}/config`, `/chat`, `/speech`; origin allowlist, CIDR, rate limit, max concurrent; embed features: `voice` per channel, `attachments=false`, `tools=false`; page abilities require visitor approval | Visitor messages to configured LLM if cloud; visitor conversations stored locally; local analytics only if opted in | `web/public/embed.js`, `web/src/components/EmbedPage.tsx`, `services/channels.py`, `channel_limits.py`, `api.py`, `middleware.py` |
| Kiosk `/kiosk` + sessions | Server-rendered touch kiosk shell, pairing code, QR payload and NFC record | Local; public only if host exposed | `~/.avatar/kiosk`; `/api/kiosk/*`; QR payload is entry URL, no QR image service | No outbound | `services/kiosk.py`, `api.py`, `app.py` |
| OBS overlay and OBS control | Transparent browser-source overlay; OBS WebSocket v5 scene/control helpers | Local pages; optional external OBS app | `/overlay`; stored `~/.avatar/obs/settings.json` defaults `ws://127.0.0.1:4455`, scene `Avatar Presence`, WHIP `http://127.0.0.1:8889` | Only to configured OBS/WHIP URLs; OBS not bundled | `services/obs_overlay.py`, `obs_control.py`, `api.py`, `app.py` |
| WHEP playback lanes | Read-only playback lane settings and contract for shares/kiosks/overlays | Local contract; optional external relay | `~/.avatar/whep/settings.json`: `whep_base_url=http://127.0.0.1:8889`, `hls_base_url=http://127.0.0.1:8888`, `public_host=""`; relay not bundled | Only if operator exposes/configured relay | `services/whep_lane.py`, `api.py` |
| WebRTC media gateway, realtime adapter, TURN helper | Additive contracts: media gateway SDP/DataChannel contract with `NullMediaEngine`, realtime-shaped event contract, short-lived TURN REST credentials | Local contract; optional operator media binary/TURN relay | `AVATAR_WRTC_BINARY` empty; `AVATAR_TURN_URLS`, `AVATAR_TURN_SECRET`, `AVATAR_TURN_TTL_SECONDS=300` (60–3600), `AVATAR_TURN_REALM=avatar`; media engine not bundled; current lane is WebSocket PCM | No by default; credentials minted locally; only when configured | `services/media_gateway.py`, `realtime_adapter.py`, `turn_auth.py`, `media_transport.py`, `backend/src/avatar/media_gateway.py` |
| Human-puppet, traces and accessibility pages | Server-rendered local pages; opt-in local turn spans with OTLP JSON export | Local | `/puppet`, `/traces`, `/accessibility`; trace setting `enabled=false`; state under `~/.avatar/puppet` and `~/.avatar/traces` | No | `services/puppet_mode.py`, `turn_spans.py`, `accessibility.py`, `app.py` |
| WeChat bridge scaffold | Builds a signed QR-connect URL and state when configured and legally confirmed; callback exchange not bundled | External URL only, built locally | `AVATAR_WECHAT_APP_ID`, `AVATAR_WECHAT_APP_SECRET`, `AVATAR_WECHAT_REDIRECT_URI`, `AVATAR_WECHAT_MINI_APP_ID`, `AVATAR_WECHAT_LEGAL_CONFIRMED=1`; target `https://open.weixin.qq.com/connect/qrconnect` | Backend does not call it; browser would contact WeChat only if operator uses URL | `services/wechat_bridge.py`, `api.py` |
| Device bridge | Local companion-device pairing, tokens, diary, guardian limits and offline replies; optional worker TTS | Local | `~/.avatar/devices/devices.json`; `/api/devices/*` | No network except configured local worker; no cloud sync | `services/device_bridge.py`, `api.py` |
| Browser automation policy | Browser session policy, approvals, screenshots/evidence; optional Playwright detection; interactive execution disabled/contract-only | Local | `~/.avatar/browser_sessions`; `/api/browser/*`; Python Playwright not in dependencies | No | `services/browser_automation.py`, `api.py` |
| Vertical packs and learning services | Memoir, Storybook, Docent, Reminiscence, Roleplay, Tabletop, Drama, outcome metrics, China packs, coach/learning/outcomes | Local services over SQLite/JSON dirs; use configured LLM/TTS only when invoked | `~/.avatar/memoir`, `storybook`, `docent`, `reminiscence`, `roleplay`, `tabletop`, `outcomes`, `temporal_facts`; `/api/coach/*`, `/api/outcomes/*`, `/api/memoir/*`, `/api/storybook/*`, `/api/docent/*` etc. | Prompts/audio text to configured providers when used; no separate cloud service | `services/*.py`, `api.py` |
| Local analytics | Opt-in local counting of share views, embed opens/messages and live calls; CSV export and deletion | Local SQLite | Off by default; `local_analytics_enabled` setting; `/api/analytics/*`; max top questions 10; CSV local | No | `services/analytics.py`, `api.py` |

### Table 7 — Frontend, PWA, shells and test toolchain

| Component | What it does | Local or external | Default, model, endpoint or config | Leaves machine? | Code reference |
| --- | --- | --- | --- | --- | --- |
| React `18.3.1` + react-dom `18.3.1` | Studio UI rendering | Local browser | Runtime dependencies; no UI/component/CSS framework | No | `web/package.json`, `web/package-lock.json` |
| react-router-dom `6.30.6` | Client-side routing for app and public routes | Local browser | Runtime dependency; app routes, `/verify`, `/share/:token`, `/embed/:token` | No | `web/package.json`, `web/src/routes.ts`, `web/src/App.tsx` |
| Vite `6.4.6` + `@vitejs/plugin-react` `4.7.0` | Dev server on `127.0.0.1:5173` with `/api` proxy to `127.0.0.1:8787`; production build to `web/dist` | Local development/build tool | `npm run dev`, `npm run build` (`tsc --noEmit && vite build`), `npm run preview` | No runtime egress; dev proxy only loopback | `web/package.json`, `web/vite.config.ts` |
| TypeScript `5.9.3` | Type checking and build | Local development tool | `tsc --noEmit` in build script; strict config | No | `web/package.json`, `web/tsconfig.json` |
| Vitest `2.1.9` + jsdom `31.3.0` | Unit/component test runner and DOM environment | Local development tool | `npm test` (`vitest run`); jsdom environment, setup `src/test/setup.ts` | No | `web/package.json`, `web/vite.config.ts`, `web/src/test/setup.ts` |
| Testing Library: `@testing-library/react` `16.3.3`, `dom` `10.4.2`, `jest-dom` `8.0.0`, `user-event` `14.6.15` | Component interaction/assertion helpers | Local development tool | Dev dependencies | No | `web/package.json`, `web/src/**/*.test.tsx` |
| Playwright `@playwright/test` `1.66.1` + `@axe-core/playwright` `4.14.1` | E2E smoke tests and automated WCAG 2 A/AA checks; preview server on `127.0.0.1:4173`; desktop and mobile projects | Local development tool; browser runtime not bundled | `npm run test:e2e`; `web/playwright.config.ts`; test dir `web/e2e` | No product egress; tests use local preview and mocked API routes | `web/package.json`, `web/playwright.config.ts`, `web/e2e/studio.spec.ts` |
| Hand-written CSS and primitives | Living Stage design tokens (`styles/tokens.css`), base and creative layers (`styles.css`, `styles/base.css`, `styles/creative.css`), reusable React primitives, custom SVG icon set | Local | No external CSS framework, icon package, chart library or state library; font stacks name Fraunces/Newsreader/Inter/JetBrains Mono with local/system fallbacks and no web-font `@font-face` or CDN link | No | `web/src/styles/tokens.css`, `web/src/ui/*`, `web/index.html` |
| PWA manifest and service worker | Installable app shell, offline navigation fallback, icon cache; never caches `/api` | Local browser | `web/public/manifest.webmanifest`, `web/public/sw.js` cache `avatar-shell-v2`; icons in `web/public` | No | `web/public/sw.js`, `web/public/manifest.webmanifest`, `web/index.html` |
| Browser APIs | `fetch`, `WebSocket` (`/api/live/ping`, `/api/conversations/{id}/live`), Web Audio `AudioContext`, `navigator.mediaDevices.getUserMedia` (audio only), `MediaRecorder`, `localStorage` (draft, active persona, voice preference, Calm), service worker, `matchMedia`, `navigator.onLine`, `navigator.clipboard.writeText` (copy actions), Blob download | Local browser | Same-origin `/api`; microphone only after explicit user action; drafts stay local; no push/notifications/indexedDB/broadcast-channel dependency in product code | Same-origin API only in default setup; embed scripts and shared pages call their host API | `web/src/api/*`, `web/src/state/*`, `web/src/download.ts`, `web/src/components/VoiceRecorder.tsx`, `LiveCallModal.tsx`, `CallPreflightModal.tsx`, `web/public/sw.js` |
| Tauri 2 scaffold | Desktop shell reusing the PWA | Local scaffold; not built/signed/bundled | `@tauri-apps/api`/`cli ^2`, Rust `tauri 2`, `tauri-plugin-opener 2` in `shells/tauri` | No | `shells/tauri/package.json`, `shells/tauri/src-tauri/Cargo.toml`, `tauri.conf.json` |
| Capacitor 6 scaffold | Mobile shell reusing the PWA/H5 bundle | Local scaffold; not built/signed/bundled | `@capacitor/core`, `android`, `ios`, `cli ^6` in `shells/capacitor`; app id `ai.avatar.mobile`; `webDir: www` | No | `shells/capacitor/package.json`, `shells/capacitor/capacitor.config.ts` |
| Deployment/packaging files | Multi-stage Docker build, GPU worker image, Compose profiles, Windows installer and Linux start scripts | Local packaging tooling | `Dockerfile` (Node 22 build, Python 3.11 runtime, non-root, `/data`), `Dockerfile.worker`, `docker-compose.yml`, `install.ps1`, `deploy/*.sh` | No runtime egress beyond configured services | `Dockerfile`, `Dockerfile.worker`, `docker-compose.yml`, `install.ps1`, `deploy/` |

### Table 8 — Directory layout verified in the repo

| Path | Contents |
| --- | --- |
| `backend/src/avatar/` | `app.py` factory, `api.py` route table (337 operations), `config.py`, `db.py`, `models.py`, `schemas.py`, `middleware.py`, `cli.py`, `modes.py`, `presets.py` and 80 files in `services/`. |
| `worker/src/avatar_worker/` | `app.py` FastAPI worker, `service.py`, `engines.py` (faster-whisper, Qwen3-TTS), `lipsync.py` (MuseTalk), `config.py`, `schemas.py`, `cli.py`. |
| `web/` | React 18 PWA source in `src/` (shell, views, components, state, ui, styles), `public/` (`embed.js`, `sw.js`, manifest, icons), `e2e/` Playwright tests, `dist/` build output. |
| `deploy/` | `avatar-api-start.sh`, `avatar-worker-start.sh`, `avatar-musetalk-start.sh`, `setup-musetalk.sh`, `musetalk_server.py`. |
| `shells/` | `tauri/` and `capacitor/` reusable shell scaffolds. |
| `docs/` | Architecture walkthrough (this file), subsystem guides, integration guides, design docs, security, reference, benchmark and verification docs. |
| `scripts/` | `check_originality.py`, `generate_sbom.py`, `benchmark.py`. |

---

## Appendix B: Architecture principles — optional by design

- **Persona replies are the product.** Microphone capture is optional input; the full four-job
  studio works by typing, documents and one-click prompts. Spoken replies and live calls activate
  when the optional voice worker is connected.
- **Everything runs on one machine.** The offline demo provider is the default; `local` auth mode
  needs no account; the architecture has no hosted control plane, billing, email, SMS or push tier.
- **Local data plane.** State lives in SQLite with WAL plus local files, and retrieval uses SQLite
  FTS5 with optional embeddings stored as JSON in SQLite — one folder to back up, no external
  database, cache, queue or vector service to operate.
- **Self-contained frontend.** The Studio loads no external fonts, icon packages, CSS frameworks,
  chart libraries, state-management libraries or third-party scripts. The only standalone browser
  script is the local `public/embed.js` widget.
- **CPU-friendly API.** Faster-whisper, Qwen3-TTS, PyTorch and MuseTalk live in the optional
  worker and MuseTalk environments, so the API stays installable on a CPU-only laptop.
- **Optional native and media helpers.** A WebRTC media engine, TURN relay, WHEP relay, OBS, the
  WeChat OAuth callback exchange, Python Playwright browser execution, external ONNX turn models
  and signed Tauri/Capacitor builds activate when installed; their API contracts otherwise report a
  clear unavailable state.
- **JiuwenSwarm stays external.** JiuwenSwarm is an optional service reached over HTTP; Avatar
  never starts, restarts or modifies it, and the bridge stays off until configured.
- **Clear failure states.** If a configured provider, worker, renderer or ffmpeg is missing,
  Avatar returns an explicit error or a clearly labelled demo/unavailable state instead of
  fabricating a capability.
- **Original, attributed work.** All shipped code, copy and assets are original; third-party
  components and model licenses are attributed in `THIRD_PARTY_NOTICES.md`.

---

## Appendix C: Verification notes

- **Counts:** `api.py` contains 337 `@router.*` operations (152 GET, 129 POST, 29 DELETE, 18 PUT,
  7 PATCH, 2 WebSocket); `models.py` defines 27 SQLAlchemy tables; `worker/tests` contains worker
  API, engine and lip-sync tests; the frontend has a Vitest suite and Playwright/axe e2e suite.
- **openJiuwen version:** `backend/pyproject.toml` declares `openjiuwen>=0.1.21,<0.2` in the
  optional `agent` extra; `backend/.venv` contains `openjiuwen-0.1.22.dist-info` (verified 0.1.22).
  Worker and web manifests do not list or import openJiuwen.
- **Frontend lock versions:** resolved from `web/package-lock.json` (lockfile v3): React 18.3.1,
  react-router-dom 6.30.6, Vite 6.4.6, Vitest 2.1.9, TypeScript 5.9.3, Playwright 1.66.1,
  axe-core Playwright 4.14.1, jsdom 31.3.0, Testing Library react 16.3.3 and user-event 14.6.15.
- **Defaults:** checked against `backend/src/avatar/config.py`, `worker/src/avatar_worker/config.py`,
  `.env.example`, `worker/.env.example`, `docker-compose.yml` and deploy scripts. No secret values
  are included in this document.
- **Status honesty:** backend services and the API are live; the Open Studio / Living Stage
  frontend redesign is in progress. In the current working tree the routed shell renders Home,
  persona atelier/Create, Practice home/room/review, Present home/studio/result, Ask, Library,
  Settings and Labs views; `/chat` and `/studios*` still render the existing Studio shell,
  `/settings/models` renders Models & device inside Settings, `/studio` redirects to `/`, and the
  public `/verify`, `/share/:token`, `/embed/:token` routes are unchanged. Memoir, Storybook and
  Docent have backend services/endpoints but are not yet first-class Studio UIs.
