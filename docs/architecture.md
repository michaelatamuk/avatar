# Avatar architecture

**How to read this document.** This walkthrough describes Avatar in eleven numbered steps. Steps 1–2
are purely user-facing: what Avatar does, and how each user workflow runs end to end, in plain user
terms. Steps 3–11 explain the technical architecture: processes, requests, data flows, storage, trust
gates and ports. Read the steps in order. Each step gives a figure, a self-contained
explanation of the components and the flow, the Mermaid source for editing, and a short key point.
Every figure is also a standalone SVG with its own legend and flow summary. Appendix A lists every
non-Avatar component, model, provider, tool and frontend library used in the code.

- **Verified** on 19 December 2026 against `backend/pyproject.toml`, `worker/pyproject.toml`,
  `web/package.json`, `web/package-lock.json`, backend and worker source imports, configuration
  defaults, `deploy/` scripts, `Dockerfile`, `Dockerfile.worker`, `docker-compose.yml`,
  `.env.example` and `worker/.env.example`. No secrets are reproduced.
- **Reading conventions:** solid arrows are in-process, loopback or browser-to-local-API calls;
  dashed borders and dashed arrows are optional or operator-configured paths. "Local" means the
  browser, the Avatar API process, files under `AVATAR_HOME`, or optional GPU processes on the same
  host. "External" means a service that runs outside the Avatar process and is configured by the
  operator. Loopback traffic stays on the host.
- **Companion material:** subsystem guides are in [subsystems/README.md](subsystems/README.md),
  configuration and CLI are in [reference.md](reference.md), and product design is in
  [design/studio-redesign-2026.md](design/studio-redesign-2026.md).

## Deck index

Standalone SVG figures live in `docs/assets/architecture/`. Every step has a light and a dark file.
`architecture-overview.svg` and `architecture-overview-dark.svg` are copies of Step 3
(`02-system-overview`) kept for existing README and ARCHITECTURE links.

The README Avatar Apps section uses a compact overview figure that names the external services and
models on the diagram: [avatar-architecture.svg](assets/architecture/avatar-architecture.svg), with
a stacked portrait variant for phones: [avatar-architecture-mobile.svg](assets/architecture/avatar-architecture-mobile.svg)
(used automatically below 700 px via `<picture>`). It summarizes Avatar Studio, the Avatar API control
plane, `~/.avatar`, Avatar Apps (Photo Clip, Talk & Play, Imagine, Animate, Look, Sing, Sound,
Personas & Casting Room, Present), Avatar Studios (Practice Studio, Storybook Studio, Memoir
Studio, Dub Studio, Lesson Studio, Podcast / Interview Studio, Music Video Studio, Tabletop Studio, Storyboard Studio, Family Archive Studio, Audio Description Studio, Karaoke Studio), Other tools (including Enhance and
Cutout), the local speech models (voice worker), MuseTalk + ffmpeg, Imagine local image
generation, Animate local image-to-video, Sing local songs and Sound local audio clips (optional
diffusers worker or built-in local renderers, never cloud services), Look local vision (worker
vision model, loopback vision endpoint or built-in local inspector), Enhance/Cutout local edits
(built-in Pillow or local worker), built-in and local LLM/embedding providers, cloud APIs,
openJiuwen, JiuwenSwarm, MCP, webhooks and web fetch.

| Step | Heading | Light SVG | Dark SVG | In this document |
| --- | --- | --- | --- | --- |
| 1 | Step 1 — Avatar at a glance | [00-what-avatar-does.svg](assets/architecture/00-what-avatar-does.svg) | [00-what-avatar-does-dark.svg](assets/architecture/00-what-avatar-does-dark.svg) | Figure 1, Table 1 |
| 2 | Step 2 — User journeys | [01-user-journeys.svg](assets/architecture/01-user-journeys.svg) | [01-user-journeys-dark.svg](assets/architecture/01-user-journeys-dark.svg) | Figure 2 |
| 3 | Step 3 — System overview | [02-system-overview.svg](assets/architecture/02-system-overview.svg) | [02-system-overview-dark.svg](assets/architecture/02-system-overview-dark.svg) | Figure 3 |
| 4 | Step 4 — Local-only request path (offline demo provider) | [03-local-turn.svg](assets/architecture/03-local-turn.svg) | [03-local-turn-dark.svg](assets/architecture/03-local-turn-dark.svg) | Figure 4 |
| 5 | Step 5 — Model request path (cloud or local endpoint) | [04-model-path.svg](assets/architecture/04-model-path.svg) | [04-model-path-dark.svg](assets/architecture/04-model-path-dark.svg) | Figure 5 |
| 6 | Step 6 — Agent path: openJiuwen ReActAgent, tools and approvals | [05-agent-tools.svg](assets/architecture/05-agent-tools.svg) | [05-agent-tools-dark.svg](assets/architecture/05-agent-tools-dark.svg) | Figure 6 |
| 7 | Step 7 — Voice, speech, video replies and live calls | [06-voice-live.svg](assets/architecture/06-voice-live.svg) | [06-voice-live-dark.svg](assets/architecture/06-voice-live-dark.svg) | Figure 7 |
| 8 | Step 8 — Present, render, export and verify | [07-present-render.svg](assets/architecture/07-present-render.svg) | [07-present-render-dark.svg](assets/architecture/07-present-render-dark.svg) | Figure 8 |
| 9 | Step 9 — Knowledge, citations and embeddings | [08-knowledge.svg](assets/architecture/08-knowledge.svg) | [08-knowledge-dark.svg](assets/architecture/08-knowledge-dark.svg) | Figure 9 |
| 10 | Step 10 — Trust boundary, egress, audit and public surfaces | [09-trust-egress.svg](assets/architecture/09-trust-egress.svg) | [09-trust-egress-dark.svg](assets/architecture/09-trust-egress-dark.svg) | Figure 10, Table 2 |
| 11 | Step 11 — Deployment topology, processes and ports | [10-deployment.svg](assets/architecture/10-deployment.svg) | [10-deployment-dark.svg](assets/architecture/10-deployment-dark.svg) | Figure 11, Table 3 |

Each SVG is 1280 px wide and carries the step badge, the title, a one-line flow summary, the legend
for box colours and line styles, and the ports or gates that apply to that step.

## Presentation sequence

| Step | Question it answers | Figure | Deck files |
| --- | --- | --- | --- |
| 1. Avatar at a glance | What is Avatar, who is it for, and what do the four jobs give you? | Figure 1, Table 1 | `00-what-avatar-does.svg`, `00-what-avatar-does-dark.svg` |
| 2. User journeys | How does each user workflow run end to end, and what does the system produce at each step? | Figure 2 | `01-user-journeys.svg`, `01-user-journeys-dark.svg` |
| 3. System overview | Which processes, directories and services exist, and which ones are optional? | Figure 3 | `02-system-overview.svg`, `02-system-overview-dark.svg` |
| 4. Local-only request path | How does one text turn run with the built-in offline demo provider? | Figure 4 | `03-local-turn.svg`, `03-local-turn-dark.svg` |
| 5. Model request path | How does a turn reach a cloud or local OpenAI-compatible model, and how does one-shot vision work? | Figure 5 | `04-model-path.svg`, `04-model-path-dark.svg` |
| 6. Agent path | How do openJiuwen tools, on-screen approvals and the JiuwenSwarm bridge work? | Figure 6 | `05-agent-tools.svg`, `05-agent-tools-dark.svg` |
| 7. Voice and live calls | How do speech-to-text, text-to-speech, video replies and live WebSocket calls flow? | Figure 7 | `06-voice-live.svg`, `06-voice-live-dark.svg` |
| 8. Present and render | How does a script or source become a labelled, signed, verifiable video? | Figure 8 | `07-present-render.svg`, `07-present-render-dark.svg` |
| 9. Knowledge and retrieval | How do local documents answer questions with citations? | Figure 9 | `08-knowledge.svg`, `08-knowledge-dark.svg` |
| 10. Trust and egress | Which data stays on the host, what can leave, and which gate and receipt apply? | Figure 10, Table 2 | `09-trust-egress.svg`, `09-trust-egress-dark.svg` |
| 11. Deployment and ports | Which process listens where, and how do local and Compose installs compare? | Figure 11, Table 3 | `10-deployment.svg`, `10-deployment-dark.svg` |
| Appendix A | Exhaustive third-party and component inventory | Tables 4–8 | — |
| Appendices B–C | Architecture principles, optional components and verification notes | — | — |

**Executive summary.** Avatar is a self-hosted studio where one person chooses or creates one AI
persona with a face, voice, memory and rules, and uses it for four jobs: Practice, Present, Ask and
Talk. The
technical core is one FastAPI control plane on loopback (`127.0.0.1:8787`), a React PWA and a small
set of public pages, with all durable state in one local directory (`~/.avatar`, or `AVATAR_HOME`): a
SQLite database with 27 tables, an FTS5 index, media, notes, renders, a hash-chained audit log and a
signing key. Optional token-protected GPU processes on the same host add speech recognition, speech
synthesis and MuseTalk lip-sync. Optional operator-configured services add an OpenAI-compatible LLM
(cloud or local), one-shot vision, optional embeddings, the openJiuwen agent runtime for assistant
personas, the external JiuwenSwarm bridge, MCP connectors, signed webhooks, OBS/WHEP controls and
share/embed distribution. Text chat runs offline with the built-in demo provider. Each optional
capability activates when its dependency is configured, reports a clear unavailable error otherwise,
and is gated by consent, allowlists, approval cards, labels and an audit trail.

---

## Step 1 — Avatar at a glance

**Figure 1 — Avatar at a glance: You and Your AI persona (one character with a face, a voice, a memory and rules you set), the four jobs Practice, Present, Ask and Talk (what you do and what you get), and Your Library.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture/00-what-avatar-does-dark.svg">
    <img alt="Step 1 Avatar at a glance: you choose or create an AI character (your AI persona) with a face, a voice, a memory and rules you set; you use it for four jobs: Practice (rehearse a conversation, get feedback on what to improve), Present (turn a script into a talking-head video, get a downloadable video clip), Ask (ask questions about your documents, get answers with sources), Talk (have a conversation, get replies with memory you control); your Library keeps clips, chats, answers, notes and reminders; everything you make is saved in your studio." src="assets/architecture/00-what-avatar-does.svg" width="100%">
  </picture>
</p>

Avatar is a studio for one AI character. You choose or create an AI character — **your AI persona** —
and then use it for four things. Your persona is one character with a **face** (a photo used in
videos), a **voice** (a preset voice, or your own voice clone added with consent), a **memory** (facts
you choose to keep) and **rules** you set (how the persona speaks and behaves). The same persona
works across all four jobs.

**Table 1 — The four jobs: what you do and what you get.**

| Job | What you do | What you get |
| --- | --- | --- |
| Practice | Rehearse a conversation. | Feedback on what to improve. |
| Present | Turn a script into a talking-head video. | A downloadable video clip. |
| Ask | Ask questions about your documents. | Answers with sources. |
| Talk | Have a conversation. | Replies with memory you control. |

The four jobs connect to each other. A Practice answer can become a clip script in Present. An Ask
answer can become a Practice drill or a Present clip script. A finished clip can be shared as a link
or checked on the public verification page. **Your Library** keeps clips, chats, answers, notes and
reminders, and everything you make is saved in your studio. In the Studio you start at **Home**,
shape the persona in **Persona atelier**, find your items in **Library**, and choose voices, privacy
and data options in **Settings & Models**.

**Mermaid source (Figure 1).**

```mermaid
flowchart TB
  You["You: any person"] -->|"chooses or creates"| Persona["Your AI persona: face, voice, memory, rules"]
  Persona --> Practice["Practice: rehearse a conversation, get feedback on what to improve"]
  Persona --> Present["Present: turn a script into a talking-head video, get a downloadable clip"]
  Persona --> Ask["Ask: ask questions about your documents, get answers with sources"]
  Persona --> Talk["Talk: have a conversation, get replies with memory you control"]
  Practice -->|"practice answer becomes clip script"| Present
  Ask -->|"answer becomes drill or clip script"| Practice
  Ask -->|"answer becomes clip script"| Present
  Present --> Library["Your Library: clips, chats, answers, notes and reminders"]
  Talk --> Library
  Library --> Saved["Everything you make is saved in your studio"]
```

**Key point 1.** You choose or create one AI persona with a face, a voice, a memory and rules you
set, then use it for Practice, Present, Ask and Talk. Your Library keeps what you make: clips, chats,
answers, notes and reminders, all saved in your studio.

---

## Step 2 — User journeys

**Figure 2 — User journeys: Persona atelier (template, face, voice, memory, knowledge, enabled jobs) and the Practice, Present, Ask and Talk workflows from first action to saved result.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture/01-user-journeys-dark.svg">
    <img alt="Step 2 user journeys: Persona atelier path starts from a template, sets face, voice, memory, knowledge and rules, then enables jobs. Practice: pick goal, plan, rehearsal room, feedback review, then try a drill or turn the answer into a clip script. Present: template, script or import, persona and voice, 3-second preview, render, clip result, download, share and verify. Ask: upload documents, ask, grounded answer with sources, then save a note, read aloud or turn it into a clip. Talk: choose persona, chat or voice call, memory proposals and approval, saved in Library." src="assets/architecture/01-user-journeys.svg" width="100%">
  </picture>
</p>

Each row of Figure 2 is one end-to-end flow for you and your persona. The top row sets up the
persona; the four rows below are the jobs. In every flow, you act at each box and the system produces
the result stated in the box.

- **Persona atelier path.** You start from a ready-made character template, add a photo for videos,
  pick a preset voice or clone your own with consent, choose what your persona remembers, add your
  documents and set its rules, then enable the jobs the persona will run (Practice, Present, Ask,
  Talk). The Studio saves the persona and makes it available in Home and every job screen.
- **Practice.** You pick a goal and a scenario to practise; your persona suggests a practice plan. In
  the rehearsal room you answer in text while the persona plays its role and asks follow-up
  questions. The feedback review shows scores, strengths and next steps for each answer and saves
  them to your session. You then choose the next step: try a drill, or send a practice answer to
  Present, where it becomes a clip script.
- **Present.** You pick a template, write a script with AI writing help or import a brief, PDF,
  slides, link or audio recording, choose persona, voice and 16:9 or 9:16 frame, and watch a
  3-second preview. The system produces the speech, lip-sync and video and returns the clip result: a
  video with a visible AI label and captions. You download the clip, subtitles, thumbnail and ZIP
  pack, share a link or embed, or check the public verification page.
- **Ask.** You upload documents (PDF, slides, text or Markdown files); the system reads and indexes
  them. You ask a question in Ask, chat or a tool; the system searches your documents and returns an
  answer with sources: cited file names and excerpts. From the answer you can save a note, read it
  aloud in the persona's voice, turn it into a Practice drill, or turn it into a Present clip script.
- **Talk.** You choose a persona and start a conversation by text or by a live voice call where
  speech becomes text and replies are spoken. When the persona suggests facts to remember, you
  approve, edit or ignore each one. The conversation is saved in Library, where replies can be
  played aloud again.

**Mermaid source (Figure 2).**

```mermaid
flowchart TB
  subgraph PersonaPath["Persona atelier: set up your persona"]
    P1["1 Template"] --> P2["2 Face"] --> P3["3 Voice (preset or clone with consent)"] --> P4["4 Memory"] --> P5["5 Knowledge and rules"] --> P6["6 Enabled jobs"]
  end
  subgraph Practice["Practice"]
    A1["1 Pick goal"] --> A2["2 Plan"] --> A3["3 Rehearsal room"] --> A4["4 Feedback review"] --> A5["5 Try a drill or turn the answer into a clip script"]
  end
  subgraph Present["Present"]
    B1["1 Template"] --> B2["2 Script or import"] --> B3["3 Persona, voice, frame"] --> B4["4 3-second preview"] --> B5["5 Render"] --> B6["6 Clip result: video with AI label and captions"] --> B7["7 Download clip, share, verify"]
  end
  subgraph Ask["Ask"]
    C1["1 Upload documents"] --> C2["2 Ask"] --> C3["3 Grounded answer with sources"] --> C4["4 Save note, read aloud, or turn into clip"]
  end
  subgraph Talk["Talk"]
    D1["1 Choose persona"] --> D2["2 Chat or voice call"] --> D3["3 Memory proposals and approval"] --> D4["4 Library"]
  end
  P6 -.-> Practice
  P6 -.-> Present
  P6 -.-> Ask
  P6 -.-> Talk
  A5 -.->|"clip script"| B2
  C4 -.->|"drill or clip script"| A1
  C4 -.->|"clip script"| B2
```

**Key point 2.** Every job is a short, visible sequence: you act, the system produces a concrete
result (a plan, feedback, a labelled video, a cited answer or a saved conversation), and each result
can move into the next job or into Library and a shared, verified link.

---

## Step 3 — System overview

**Figure 3 — System overview: browser Studio, FastAPI control plane on 127.0.0.1:8787, local data in ~/.avatar, optional local GPU processes, and operator-configured external services.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture/02-system-overview-dark.svg">
    <img alt="Step 3 system overview: the Studio PWA and public pages in the browser call the FastAPI control plane on 127.0.0.1:8787 over HTTP/SSE and WebSocket PCM; the service layer reads and writes SQLite avatar.db and files in ~/.avatar; optional local GPU processes are the voice worker on 8793 and MuseTalk on 8794; operator-configured external services are an OpenAI-compatible LLM, vision, embeddings, JiuwenSwarm, MCP connectors, signed webhooks and public web page fetch." src="assets/architecture/02-system-overview.svg" width="100%">
  </picture>
</p>

Avatar runs as one FastAPI server process on `127.0.0.1:8787`. The Studio is a React 18 PWA in the
browser and sends HTTP, SSE and WebSocket requests to that server. The same server hosts the public
pages and embeds: `/verify`, `/share/:token`, `/embed/:token`, `/kiosk`, `/overlay` and `/puppet`.
Inside the server, the API layer exposes 337 route operations, serves the built SPA and speaks HTTP,
SSE and WebSocket. The service layer contains chat, memory, knowledge, coach, presenter, voice proxy,
trust, egress, policy, approvals, provenance and packs.

All durable state lives under `AVATAR_HOME` (default `~/.avatar`). The SQLite database `avatar.db`
holds 27 tables plus the FTS5 virtual table `knowledge_fts`, including conversations, messages,
personas, memories, knowledge, approvals, render jobs, shares, background tasks and accounts. Beside
it sit `media/`, `notes/`, `renders/`, the hash-chained `audit.jsonl`, the HMAC signing key
`provenance.key` and feature-owned JSON stores such as `obs`, `whep`, `kiosk`, `devices`, `docent` and
`traces`.

Two optional groups surround that core. Local GPU processes on the same host are the voice worker on
`:8793` (faster-whisper speech recognition and Qwen3-TTS speech synthesis) and the MuseTalk renderer on
`:8794` (or a subprocess fallback), with ffmpeg for post-processing; the API calls them over loopback
HTTP with an `X-Avatar-Token` header. Operator-configured external services are an OpenAI-compatible
LLM (cloud API, or local Ollama or llama.cpp), a vision endpoint, an embedding endpoint, a separate
JiuwenSwarm service, MCP connectors, signed webhooks and public web page fetch for Presenter sources.
Each external service is optional and stays off until configured. The default configuration listens
on loopback, uses local auth (`AVATAR_AUTH_MODE=local`, account-free), uses the built-in mock provider
(`AVATAR_LLM_PROVIDER=mock`) and keeps local analytics off.

**Mermaid source (Figure 3).**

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

**Key point 3.** The default install is one FastAPI process on loopback with all data in one folder.
Optional local GPU processes, model servers and external integrations are separate, operator-enabled
edges around that core.

---

## Step 4 — Local-only request path (offline demo provider)

**Figure 4 — Local-only request path: Studio, FastAPI middleware, conversation engine, built-in offline demo provider, SQLite storage and ChatResponse.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture/03-local-turn-dark.svg">
    <img alt="Step 4 local-only request path: the Studio browser posts /api/conversations/{id}/messages; AuthMiddleware passes in local mode and rate limiting is off; the conversation engine builds the prompt from persona, mode, memories, summary, recent turns and knowledge; MockLLM (model mock-echo) returns deterministic text in process; delivery metadata and the wellness claim policy are checked, messages are saved in SQLite and ChatResponse returns to the Studio." src="assets/architecture/03-local-turn.svg" width="100%">
  </picture>
</p>

With default settings, one text turn stays entirely on the local host. The Studio sends
`POST /api/conversations/{id}/messages` to the FastAPI server. Middleware lets the request through:
`AuthMiddleware` is a pass-through in the default `local` auth mode, `RateLimitMiddleware` is off while
`AVATAR_RATE_LIMIT_REQUESTS=0`, and CORS allows the local Vite origins (`http://127.0.0.1:5173` and
`http://localhost:5173`). `services/chat.py` builds the prompt from the persona prompt, mode addendum,
language rule, kept memories, rolling summary, recent turns (`context_messages=20` by default) and any
knowledge excerpts.

The built-in offline demo provider (`MockLLM`, model `mock-echo`) returns deterministic reply text in
process. Memory extraction runs when a real model provider is configured; the demo provider returns
text only. The reply passes delivery-metadata parsing and the wellness claim policy, the user and
assistant messages are saved in SQLite, and `ChatResponse` returns to the Studio. Crisis turns use a
separate support-card flow and go directly to it. Fonts, icons and assets are served locally with
local font fallbacks, so this default path uses the FastAPI process, one SQLite file and loopback
traffic only.

**Mermaid source (Figure 4).**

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
  Note over Studio,Store: Default setup: demo provider, CPU only, zero outbound requests.
```

**Key point 4.** A new user opens the Studio and holds a complete conversation with the built-in demo
provider using the default install: one local API process, one SQLite file and zero API keys, GPUs or
outbound requests. Steps 5–11 describe each optional edge that can be added to this baseline loop.

---

## Step 5 — Model request path (cloud or local endpoint)

**Figure 5 — Model request path: conversation engine, egress allowlist and redaction, OpenAICompatibleLLM POST, audit receipt and SQLite, provider presets, and one-shot vision with consent.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture/04-model-path-dark.svg">
    <img alt="Step 5 model request path: the conversation engine builds the prompt from persona, addenda, memories, summary, recent turns and knowledge; the egress gate applies optional cloud redaction and the host allowlist and records an egress_sent receipt; OpenAICompatibleLLM posts to {base_url}/chat/completions on a cloud or local endpoint; the reply is checked, saved in SQLite and returned; presets are DeepSeek, Qwen/DashScope, Ollama on 11434 and llama.cpp on 8080; one-shot vision sends one image with consent=true through VisionClient." src="assets/architecture/04-model-path.svg" width="100%">
  </picture>
</p>

Setting `AVATAR_LLM_PROVIDER` to `openai`, `openai-compatible` or `ollama` switches chat to one
OpenAI-compatible endpoint. `AVATAR_LLM_BASE_URL` and `AVATAR_LLM_MODEL` are required;
`AVATAR_LLM_API_KEY` is optional at the HTTP layer and required by the assistant runtime. One provider
class, `OpenAICompatibleLLM` in `services/llm.py`, sends `POST {base_url}/chat/completions` with model,
messages, temperature `0.7` and timeout `60` seconds, and adds an `Authorization: Bearer` header when a
key is set. `GET /api/providers/presets` returns four presets: DeepSeek (`https://api.deepseek.com/v1`,
`deepseek-v4-flash`), Qwen/DashScope (`https://dashscope.aliyuncs.com/compatible-mode/v1`,
`qwen-plus`), Ollama on loopback (`http://127.0.0.1:11434/v1`, `qwen3:8b`) and a local llama.cpp server
(`http://127.0.0.1:8080/v1`, `qwen3-8b-instruct`). `.env.example` also lists `https://api.openai.com/v1`
and Ollama `qwen2.5:7b`. The same provider writes rolling summaries, memory candidates, coach feedback,
Presenter script drafts and translations, and vertical pack text.

Before each call, `services/egress.py` checks `AVATAR_EGRESS_ALLOWLIST` with `egress_allowed(base_url)`
and writes a metadata-only `egress_sent` receipt containing host, component and character count;
message text stays out of the log. An empty allowlist permits any configured destination URL. A set
allowlist restricts calls to listed hosts, supports `*.example.com` wildcards and blocks other hosts
before sending. When `AVATAR_REDACT_CLOUD=true`, `protect_for_provider` removes obvious API keys,
tokens and card numbers before external calls; the mock provider and Ollama on `:11434` keep their
text unchanged. The system prompt contains the persona prompt, addenda, memories the user kept, rolling
summary, recent turns and any retrieved knowledge excerpts. Responses pass the wellness claim policy
before they are stored or spoken; blocked claims are replaced with a safe reply and audited by category
only.

**One-shot vision ("Look at this").** `POST /api/conversations/{id}/look` accepts one JPEG, PNG or
WebP image up to 8 MB and requires `consent=true` in the multipart request. `VisionClient`
(`services/vision.py`) calls an OpenAI-compatible `/chat/completions` endpoint with a base64 data URL.
`AVATAR_VISION_MODEL` enables the feature (in demo mode the client returns a clearly labelled
placeholder description); `AVATAR_VISION_BASE_URL` and `AVATAR_VISION_API_KEY` default to the LLM
settings; timeout is 60 seconds. The image is processed in memory and is written to neither disk nor
the database. The returned description is treated as untrusted text, screened for prompt injection and
passed to the normal chat turn. The egress allowlist and `egress_sent` receipt apply, and the event
`image_shared` is audited without storing the image.

**Mermaid source (Figure 5).**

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

**Mermaid source (one-shot vision).**

```mermaid
sequenceDiagram
  autonumber
  participant Studio as Studio (browser)
  participant API as FastAPI API
  participant Vision as VisionClient (services/vision.py)
  participant LLM as OpenAI-compatible vision endpoint
  participant Audit as Audit log
  Studio->>API: POST /api/conversations/{id}/look (image + consent=true)
  API->>API: check type/size (JPEG/PNG/WebP, <= 8 MB) and consent flag
  API->>Vision: describe(image, prompt, consent=true)
  Vision->>Audit: egress_allowed + egress_sent receipt; image_shared event
  Vision->>LLM: POST {base_url}/chat/completions (base64 data URL)
  LLM-->>Vision: description text
  Vision-->>API: description (untrusted)
  API->>API: prompt-injection screen, then normal chat turn
  API-->>Studio: ChatResponse
```

**Key point 5.** Enabling a real model adds one edge: a single OpenAI-compatible POST gated by an
optional host allowlist, optional redaction and metadata-only receipts. Storage, identity and UI stay
as described in Step 4.

---

## Step 6 — Agent path: openJiuwen ReActAgent, tools and approvals

**Figure 6 — Agent path: Studio request, activation conditions, OpenJiuwenManager, openJiuwen ReActAgent, five local tools, ConfirmInterruptRail approval flow, fallback rules and the optional JiuwenSwarm HTTP bridge.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture/05-agent-tools-dark.svg">
    <img alt="Step 6 agent path: Studio posts /api/conversations/{id}/messages for an assistant persona; FastAPI checks activation conditions; OpenJiuwenManager runs the openJiuwen ReActAgent 0.1.22 on a dedicated asyncio loop with its own model client to the configured LLM endpoint; five local tools are get_current_time, search_notes, save_note, delete_note and set_reminder; consequential tools interrupt through ConfirmInterruptRail, are saved in approval_records with TTL 600 s, and run after on-screen approval; an optional JiuwenSwarm HTTP bridge forwards turns when AVATAR_SWARM_URL is set." src="assets/architecture/05-agent-tools.svg" width="100%">
  </picture>
</p>

The agent runtime is optional and lives in the backend as the `agent` extra in
`backend/pyproject.toml`: `openjiuwen>=0.1.21,<0.2` plus
`opentelemetry-exporter-otlp-proto-common>=1.27`. The verified backend virtual environment
(`backend/.venv`) contains `openjiuwen` 0.1.22; the worker and web packages do not import it. Imports
are lazy in `services/openjiuwen_agent.py`. The runtime activates when all of these conditions hold:
the persona mode is `assistant` (built-in starter Atlas), `AVATAR_ASSISTANT_RUNTIME=openjiuwen` (the
default), the LLM provider is a real provider (not the offline demo), `AVATAR_LLM_BASE_URL`,
`AVATAR_LLM_MODEL` and `AVATAR_LLM_API_KEY` are all set, and `openjiuwen` is importable. When any
condition is unset, the turn uses the plain chat pipeline. Crisis turns go directly to the support-card
flow.

`OpenJiuwenManager` owns one background thread with a dedicated asyncio event loop, so interrupt and
resume happen on the same agent instance; `Runner.start()` runs once. `ReActAgent` is configured with
provider `OpenAI`, `api_base=AVATAR_LLM_BASE_URL`, `model_name=AVATAR_LLM_MODEL`, the API key, TLS
verification on, a system prompt and a maximum of six iterations. Its tool model calls go to the same
configured OpenAI-compatible endpoint through its own client, under the same egress allowlist and
`egress_sent` receipt rules as Step 5.

Five local tools are registered: `get_current_time` (safe; returns the current local time),
`search_notes` (safe, read-only scan of local markdown notes), `save_note` (confirm; writes a markdown
note with editable text), `delete_note` (dangerous; deletes one validated `note-*.md` file) and
`set_reminder` (confirm; stores a local `background_tasks` row). `AVATAR_ALLOWED_TOOLS` filters the set
(default: all five), arguments are validated by `services/policy.py`, and every tool result passes the
prompt-injection guard.

Consequential tools interrupt through a custom `ConfirmInterruptRail`. The pending action is returned
to the Studio, kept in memory and stored durably in `approval_records` with expiry
`AVATAR_APPROVAL_TTL_SECONDS` (default 600 s). The on-screen **Approve** or **Decline** dialog (with
optional edited arguments) posts to `/api/conversations/{id}/approvals` and resumes the same agent and
loop. Approved edits are validated server-side. Approvals are accepted only from the on-screen dialog;
expired or already-resolved records are rejected; after an API restart an unexpired approved record can
recover the policy-checked local action. Audit events record requests, edits, resolutions, expiry and
tool execution with hashes and file names; note text stays out of the log.

**JiuwenSwarm bridge.** JiuwenSwarm is a separate service managed by the operator. The bridge stays
off while `AVATAR_SWARM_URL` is empty. When it is set (example in `.env.example`:
`http://127.0.0.1:18000`), `services/swarm_bridge.py` probes `GET {url}/api/v1/health` and forwards a
turn with `POST {url}/api/v1/chat/completions`, using Bearer token `AVATAR_SWARM_TOKEN` when set, model
`AVATAR_SWARM_MODEL` (default `default`), non-streaming messages, an optional session id and timeout
120 seconds. The bridge checks the egress allowlist and writes an `egress_sent` receipt. Actions are
one-way: any consequential Avatar tool still requires the normal on-screen approval inside Avatar. API
endpoints: `GET /api/swarm/status` and `POST /api/swarm/chat`.

**Mermaid source (Figure 6).**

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
    API->>API: use plain chat pipeline
  end
  API-->>Studio: assistant message
```

**Key point 6.** Tool use is an optional backend adapter around the same chat contract. The model
plans, Avatar's policy layer decides what is safe, and every consequential action pauses on an
auditable on-screen approval.

---

## Step 7 — Voice, speech, video replies and live calls

**Figure 7 — Voice and video paths: microphone, faster-whisper speech-to-text, Qwen3-TTS speech with watermarking and chunked playback, MuseTalk 1.5 video replies with ffmpeg post-processing, and the WebSocket PCM live call loop with energy VAD and barge-in.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture/06-voice-live-dark.svg">
    <img alt="Step 7 voice and live calls: the browser sends microphone audio to POST /api/stt and the optional voice worker /v1/stt (faster-whisper large-v3), returning a transcript to the composer; POST /api/tts and /api/tts/stream run moderation, worker /v1/tts Qwen3-TTS with presets or a consented clone, WAV watermarking and playback with prefetch; POST /api/personas/{id}/video runs moderation, TTS, WAV watermark, worker /v1/lipsync to MuseTalk 1.5 (persistent server on 8794 or subprocess) and ffmpeg post-processing to a labelled MP4; live calls use WebSocket PCM16 16 kHz from browser to API endpointing, worker STT, chat and moderation, worker TTS and watermark, reply event and browser playback, with barge-in." src="assets/architecture/06-voice-live.svg" width="100%">
  </picture>
</p>

The optional voice worker (`worker/`, Python 3.11+) is a separate FastAPI process on `127.0.0.1:8793`,
protected by the `X-Avatar-Token` header when `AVATAR_WORKER_TOKEN` is set. The backend talks to it
through `VoiceClient` (`services/voice.py`) when `AVATAR_WORKER_URL` is set (default empty; timeout
180 seconds). The worker exposes `/health`, `/v1/voices`, `/v1/tts`, `/v1/stt`, `/v1/lipsync`,
`/v1/image`, `/v1/image/edit`, `/v1/animate`, `/v1/vision`, `/v1/sing`, `/v1/sound`,
`/v1/enhance`, `/v1/cutout` and `/v1/sculpt`, and reports capability flags for STT, TTS, lip-sync,
voice clone, local image generation, animation, vision, singing, sound, enhancement, cutout and
sculpting (TripoSR GLB). Text chat runs with the default
install; speech endpoints become available when the worker URL is configured and return a clear
unavailable error otherwise. Imagine (`services/imagine.py`, `POST /api/imagine/images`), Animate
(`services/animate.py`, `POST /api/animate/videos`), Look (`services/look.py`,
`POST /api/look/sessions`), Sing (`services/sing.py`, `POST /api/sing/songs`), Sound
(`services/sound.py`, `POST /api/sound/clips`), Enhance (`services/enhance.py`,
`POST /api/enhance/images`) and Cutout (`services/cutout.py`, `POST /api/cutout/images`) only call
a loopback worker URL. Imagine accepts a reference photo for diffusers image-to-image and
otherwise falls back to the built-in local Pillow renderer; Animate accepts a photo for diffusers
image-to-video and otherwise renders motion with Pillow frames plus ffmpeg (or GIF); Look tries the
worker vision model, then a loopback vision endpoint, then a built-in Pillow inspector; Sing uses
a diffusers ACE-Step worker and otherwise renders a local synth melody WAV; Sound uses a diffusers
text-to-audio worker and otherwise renders a deterministic local synth clip; Enhance/Cutout use
local worker models when present and otherwise run Pillow upscaling and plain-background cutout.
Imagine Edit uses `/v1/image/edit` only when the local worker image model is available; Look's
Video tab samples frames with local ffmpeg and sends the sampled frame to the same local vision
paths; Dub Studio can transcribe an uploaded audio/video file through the local STT worker
(`POST /api/dub/transcribe`). Music Video Studio renders scene boards to a local GIF (Pillow)
or MP4 with song audio (ffmpeg) and exports a JSON bundle; Clean denoises WAV audio and runs
basic stereo vocal/instrumental separation locally (`/api/clean/clips`). No cloud image, video,
vision, music or audio service is ever called
(see
[guides/imagine.md](guides/imagine.md), [guides/animate.md](guides/animate.md),
[guides/look.md](guides/look.md), [guides/sing.md](guides/sing.md), [guides/sound.md](guides/sound.md),
[guides/enhance.md](guides/enhance.md) and [guides/cutout.md](guides/cutout.md)).

- **Speech to text (optional).** The browser records with `MediaRecorder` on an explicit user action
  and posts to `POST /api/stt`; the API forwards the audio to the worker's `/v1/stt`. The worker
  decodes accepted audio (including WebM/Opus) with PyAV into 16 kHz mono float32 and transcribes with
  faster-whisper, default model `large-v3` (CTranslate2), device `auto` (CUDA when `nvidia-smi`
  reports a GPU, otherwise CPU), compute type float16 on GPU or int8 on CPU, and language auto-detect
  unless `AVATAR_WORKER_STT_LANGUAGE` is set. The transcript returns to the composer draft for review
  before sending. The voice device bridge endpoint reuses the same local STT.
- **Speech out.** `POST /api/tts` runs output moderation, then calls the worker's `/v1/tts` with
  Qwen3-TTS. Defaults are `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice` for presets and
  `Qwen/Qwen3-TTS-12Hz-1.7B-Base` for zero-shot cloning. Nine preset voices are exposed (Vivian
  default, Serena, Aiden, Ryan, Uncle Fu, Dylan, Eric, Ono Anna, Sohee) across ten languages (de, en,
  es, fr, it, ja, ko, pt, ru, zh); requests are capped at 2,000 characters with an optional style
  instruction up to 240 characters. A persona can attach a consented voice sample that is sent as
  reference audio for cloning; consent is stored as a `ConsentRecord` plus `voice_meta.json` beside the
  sample. Child face and voice cloning is prohibited. The returned WAV is watermarked, carries AIGC
  metadata and the `X-Avatar-AIGC-Label` header. `POST /api/tts/stream` chunks text into a short first
  chunk and sentence-sized follow-ups (helpers in `services/streaming_tts.py`) and streams NDJSON
  events (`start`, `chunk` with base64 WAV and timing, `done`, or `error` on failure). The browser
  plays reply chunks with prefetch and a tap-unlocked audio element.
- **Video replies.** `POST /api/personas/{id}/video` renders a persona photo plus synthesized speech:
  moderation, TTS (with optional clone and a China-profile spoken notice), WAV watermark, then the
  worker's `/v1/lipsync`. The worker either calls the persistent MuseTalk renderer at
  `AVATAR_WORKER_MUSETALK_SERVER_URL` (`deploy/avatar-musetalk-start.sh` runs
  `deploy/musetalk_server.py` on `127.0.0.1:8794`) or spawns `scripts.realtime_inference` inside a
  separate Python 3.10 MuseTalk environment under `third_party/MuseTalk` (`AVATAR_WORKER_MUSETALK_DIR`).
  MuseTalk 1.5 loads its UNet/VAE/Whisper/face-parsing stack once in the persistent server, caches
  prepared faces by SHA-256 (up to eight) and renders MP4. `deploy/setup-musetalk.sh` downloads the
  weights and a separate torch 2.0.1 environment during operator setup (about 5.5 GB). The worker then
  uses ffmpeg to crop 16:9 or 9:16, burn the visible AI-generated label and optional captions, and
  re-encode with libx264. Frame rate defaults to 25; timeout is 300 seconds; label burn-in is on by
  default. For lip-sync the worker can also call an operator-run external HTTP adapter (`external-http`
  in `services/avatar_engines.py`, `AVATAR_AVATAR_ENGINE_URL`, `POST {url}/v1/lipsync`, timeout
  120 seconds, fallback to MuseTalk on by default).
- **Live calls.** `WS /api/conversations/{id}/live` is the current interactive lane. The browser
  streams 16 kHz PCM16 mono frames; the API segments utterances by RMS energy (defaults:
  `AVATAR_LIVE_VAD_THRESHOLD=450`, silence 700 ms, minimum speech 250 ms, maximum utterance
  15000 ms), sends the WAV clip to worker STT, runs the normal chat pipeline and output moderation,
  synthesizes the reply through worker TTS, watermarks it and sends a `reply` event with text and
  base64 WAV; the browser answers with `playback_done`. If the user speaks while the persona is
  thinking or speaking, barge-in cancels the active turn, advances the turn epoch and keeps the heard
  prefix with `[Interrupted by user]`. `WS /api/live/ping` is a small echo endpoint for the first-use
  connection check. Minor-mode companion live calls are rejected. WebRTC, the realtime-shaped adapter,
  WHEP lanes and OBS controls are additive contracts; the bundled media gateway reports unavailable
  while the interactive lane remains WebSocket PCM.
- **Model download boundary.** Qwen3-TTS and faster-whisper weights are downloaded from their model
  hubs on first load unless they are already present in the worker's cache or preloaded (`preload=1`
  in `worker/.env.example` loads them at startup). Rendering and transcription themselves run locally.

**Mermaid source (Figure 7).**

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
  WLip -->|"subprocess fallback"| MuseSub -->|"MP4"| WLip
  WLip --> FF -->|"MP4"| VideoEnd
  LiveWS --> LiveEnd
  LiveEnd -->|"utterance WAV"| WSTT
  LiveEnd -->|"text turn"| LLM -->|"reply text"| LiveEnd
  LiveEnd -->|"reply + base64 WAV"| LiveWS --> Player
```

**Key point 7.** Speech and video are optional local workers with clear unavailable states when the
worker URL is unset. Speech input is an optional way to ask, speech output is synthesized, labelled
and watermarked, and live calls are a WebSocket PCM loop on `:8793` with `:8794` for lip-sync and
loopback playback, with WebRTC and OBS endpoints available as additive contracts.

---

## Step 8 — Present, render, export and verify

**Figure 8 — Presenter pipeline: script, source or recording inputs, draft and 3-second preview, SQLite RenderQueue, moderation, Qwen3-TTS, WAV watermark, MuseTalk 1.5 lip-sync, ffmpeg post-processing, signed provenance and AIGC metadata, and the MP4, captions, export pack, share link and /verify outputs.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture/07-present-render-dark.svg">
    <img alt="Step 8 Present render pipeline: inputs (brief, editable script, PDF or PPTX, public URL, audio or recording) feed the Present workspace with a 3-second preview and RenderQueue stored in SQLite table render_jobs; each job passes six stages: moderation check, Qwen3-TTS speech, WAV watermark, MuseTalk 1.5 lip-sync on 8794 or subprocess, ffmpeg post-process (brand overlay, China opening banner, 16:9 or 9:16 crop, captions, libx264) and signed provenance plus GB 45438 Annex E AIGC metadata; outputs are an MP4 in ~/.avatar/renders, SRT and VTT subtitles, thumbnail, ZIP export pack, share link and /verify." src="assets/architecture/07-present-render.svg" width="100%">
  </picture>
</p>

Presenter starts with a script or a source: an LLM-drafted script from a brief, an editable script
with segments, translation and proofreading, a local PDF or PPTX (`services/doc_extract.py` parses
both with the Python standard library), a public web page (`services/web_extract.py` fetches public
global IPs only, rejects embedded credentials, re-validates redirects, applies the egress allowlist
and audit receipts, uses a 12-second timeout and a 1.5 MB cap), or an audio or video recording
transcribed through the voice worker. The Present workspace provides styles, prompted voice
generation, 16:9 or 9:16 framing, captions, brand kit settings, a 3-second preview and a render
queue.

Rendering is serialized by `RenderQueue` in `services/presenter.py`: one daemon thread keeps the GPU
worker to one job at a time, and queued jobs live in the SQLite table `render_jobs`. Each job runs six
stages in order. (1) **Moderation check:** output moderation runs before synthesis or rendering and
blocks severe categories plus an optional operator blocklist. (2) **Speech (Qwen3-TTS):** the worker's
`/v1/tts` renders the speech with the consented clone when attached, and the China GB 45438 profile
adds a spoken notice. (3) **WAV watermark:** a unique watermark token is recorded for the job and the
WAV is watermarked with AIGC metadata before lip-sync. (4) **MuseTalk 1.5 lip-sync:** the worker's
`/v1/lipsync` uses the persistent server on `:8794` or the subprocess fallback and returns a
talking-head MP4. (5) **ffmpeg post-process:** the backend applies the brand overlay, an optional
China-profile opening banner, the 16:9 or 9:16 crop, optional captions and a libx264 re-encode. (6)
**Provenance and AIGC:** the video hash is computed; a provenance manifest is built and signed with
HMAC-SHA256 using the per-install key in `~/.avatar/provenance.key`; the signed manifest and the
GB 45438-2025 Annex E `AIGC` metadata are appended as UUID boxes inside the MP4; the file is written
atomically to `~/.avatar/renders/{job}.mp4`, with status and errors in SQLite.

Outputs are the MP4, generated SRT and VTT subtitles, thumbnails (Pillow plus optional ffmpeg frame
extraction), a ZIP export pack of video, captions, thumbnail and provenance, read-only share links
and the public `/verify` check. `POST /api/verify` and the public `/verify` page check the manifest
signature, content hash, AIGC metadata and label for MP4, PNG and WAV files. Labels appear in the
burnt-in frame label, share pages and kiosk/embed chrome. Rendering requires the worker, MuseTalk and
ffmpeg: when one is unavailable the job reports an error while script drafting and saving keep
working.

**Mermaid source (Figure 8).**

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

**Key point 8.** Presenter is a local pipeline of six ordered stages. Each output carries a visible AI
label, an audio watermark, a signed manifest and GB 45438 Annex E metadata, so provenance can be
checked through `/verify` on MP4, PNG and WAV files.

---

## Step 9 — Knowledge, citations and embeddings

**Figure 9 — Knowledge flow: local ingestion of TXT, Markdown, PDF and PPTX into SQLite FTS5 with optional embedding vectors stored as JSON, retrieval by BM25 and optional cosine similarity, prompt-injection screening, and cited excerpts in the prompt.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture/08-knowledge-dark.svg">
    <img alt="Step 9 knowledge flow: uploads (TXT, Markdown, PDF, PPTX, 8 MB limit) are extracted locally with the Python standard library, chunked at 800 characters with 100 overlap (max 200 chunks), and stored in SQLite tables knowledge_documents, knowledge_chunks and knowledge_fts; an optional embedding endpoint (AVATAR_EMBEDDING_URL, default model qwen3-embedding:0.6b, timeout 20 s, batch 32) stores vectors as JSON in knowledge_chunks.embedding; a question runs SQLite FTS5 BM25 search and optional cosine similarity, blends results, screens snippets for prompt injection and builds a prompt with [filename] citations. A documented gap notes the embedding client skips the egress allowlist." src="assets/architecture/08-knowledge.svg" width="100%">
  </picture>
</p>

Knowledge documents are stored per persona. Supported uploads are TXT, Markdown, PDF and PPTX (8 MB
upload limit by default; knowledge text capped at 50,000 characters; presenter document extraction
capped at 10 MB and 6,000 characters). Extraction is local and library-free: text and Markdown are
decoded directly, and PDF content streams and PPTX slide XML are parsed with the Python standard
library (`services/doc_extract.py`); image-only or encrypted PDFs are rejected with a clear error.
Text is chunked (default 800 characters with 100-character overlap, up to 200 chunks per document)
and written into `knowledge_documents`, `knowledge_chunks` and the SQLite FTS5 virtual table
`knowledge_fts`.

Retrieval defaults to local SQLite FTS5 BM25 search with a LIKE fallback for unusual query syntax.
When `AVATAR_EMBEDDING_URL` and `AVATAR_EMBEDDING_MODEL` are set (default model
`qwen3-embedding:0.6b`; API key optional; timeout 20 seconds; batch 32), chunks are sent to an
OpenAI-compatible `/embeddings` endpoint or Ollama `/api/embed` and the vectors are stored as JSON in
`knowledge_chunks.embedding`. At query time the question is embedded and blended with BM25 using
cosine similarity; when the embedding endpoint is unreachable the query falls back silently to
keyword search. Vectors live inside SQLite; the vector store is part of the database file. Retrieved
snippets are treated as untrusted reference data, screened for prompt injection and added to the
prompt as numbered excerpts with file name and chunk index so the model can cite `[filename]`. The
`.env.example` suggests a local endpoint such as Ollama or llama.cpp. **Documented gap:** the embedding
client (`services/embeddings.py`) calls the endpoint without the egress allowlist helper and writes
no `egress_sent` receipt, so the operator should point `AVATAR_EMBEDDING_URL` at a trusted local URL.
Deletion removes a document's chunks and FTS rows; forget-by-scope removes documents and memories with
a receipt.

**Local backup and restore.** Avatar keeps everything durable under `AVATAR_HOME` (default
`~/.avatar`): `avatar.db`, `media/`, `notes/`, `renders/`, `audit.jsonl`, `provenance.key`, plus
feature-owned JSON directories (`avatar_engines`, `devices`, `docent`, `kiosk`, `memoir`, `obs`,
`outcomes`, `puppet`, `reminiscence`, `roleplay`, `sandbox`, `storybook`, `tabletop`, `temporal_facts`,
`traces`, `turn_taking`, `whep`, `browser_sessions`, `media_engine`). The CLI `avatar backup` snapshots
SQLite consistently with the rest of the home into a checksummed ZIP; `avatar restore --from`
validates checksums and supports `--force`, keeping the previous home aside. The API also exports a
conversation, persona export cards, a local analytics CSV and a full `GET /api/data/export` archive,
and produces deletion reports.

**Mermaid source (Figure 9).**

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

**Key point 9.** Asking your own documents works offline with local parsing and SQLite full-text
search. Embeddings are an optional local accelerator whose vectors stay in SQLite, and the one
documented gap in this area is that the embedding client calls its endpoint without the egress
allowlist helper or an `egress_sent` receipt; point it at a trusted local endpoint.

---

## Step 10 — Trust boundary, egress, audit and public surfaces

**Figure 10 — Trust boundary: what stays on this machine, what can leave when configured, the gate for each external destination, the two documented gaps in code, and the audit receipt for each component.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture/09-trust-egress-dark.svg">
    <img alt="Step 10 trust and egress: on this machine are the Studio UI and pages, FastAPI API with policy layer, ~/.avatar data and audit, and the optional loopback worker and MuseTalk; outside this machine when configured by the operator are Cloud LLM, vision, embedding endpoint, JiuwenSwarm, MCP servers, signed webhooks, public web pages and inbound share, embed and kiosk visitors; a table lists data sent out, gate and receipt for each of ten components, with gold warning rows for the embedding endpoint and external lip-sync adapter gaps." src="assets/architecture/09-trust-egress.svg" width="100%">
  </picture>
</p>

By default Avatar listens on loopback with local auth (account-free). The Studio, the FastAPI API and
policy layer, the `~/.avatar` data plane and the optional loopback worker and MuseTalk processes stay
on the same machine. External destinations are configured by the operator and each one has a gate:
the egress allowlist and an `egress_sent` audit receipt for the cloud LLM, JiuwenSwarm and public web
page fetch; explicit `consent=true` plus the allowlist for one-shot vision; URL validation, an
allowlist and on-screen approval for MCP connectors; URL validation including the allowlist plus
HMAC-SHA256 CloudEvents signatures for webhooks; and an operator-configured URL for the embedding
endpoint. Two gaps are documented in code and marked in gold in the figure and table: the embedding
client calls its endpoint without the allowlist helper and writes no `egress_sent` receipt, and the
external HTTP lip-sync adapter has no allowlist check in code (its settings change is audited
locally). Inbound traffic reaches the API only through share tokens, channel origin/CIDR/rate/
concurrency limits and kiosk or embed tokens.

**Table 2 — What can leave the machine, by component.**

| Component | Data sent out | Gate and condition | Receipt and audit |
| --- | --- | --- | --- |
| Cloud OpenAI-compatible LLM | System prompt (persona, addenda, memories the user kept, summary, recent turns, knowledge excerpts) and user message | Only when configured; egress allowlist checked per call; optional cloud redaction | `egress_sent` receipt (host, component, character count); message text stays out of the log |
| Vision ("Look") | One base64 image + prompt | One explicit `consent=true` request; image processed in memory and written to neither disk nor database; egress allowlist + 8 MB/type limits | `image_shared` audit event + `egress_sent` receipt |
| Embedding endpoint | Document chunks on upload; question text on query | Only when `AVATAR_EMBEDDING_URL` set; intended local; **gap:** allowlist check and egress receipt absent in code | None from `egress.py`; vectors stored locally |
| JiuwenSwarm bridge | System prompt, user message, optional session id | Only when `AVATAR_SWARM_URL` set; egress allowlist; separate service managed by the operator | `egress_sent` receipt metadata |
| Voice worker (if not loopback) | Text, audio, persona photo | Only when `AVATAR_WORKER_URL` set; token header; loopback by default | No egress receipt; local logs/health only |
| External HTTP lip-sync adapter | Persona photo + speech WAV | Only when selected and `AVATAR_AVATAR_ENGINE_URL` set; falls back to MuseTalk; **gap:** allowlist check absent in code | Settings change audited locally; no egress receipt |
| MCP connector | Tool arguments and call context | Connectors untrusted by default; URL allowlist rejects credentials, link-local and metadata hosts; on-screen approval for untrusted tools | MCP approvals + audit events |
| Signed webhook | Event payload (for example reply text up to 4000 chars or render events) | Only endpoints explicitly created; URL validated including egress allowlist; signed HMAC-SHA256 CloudEvents with retries | Delivery rows in SQLite; signing headers |
| Presenter URL source | HTTP GET of a public page | Explicit user action; public global IP only; egress allowlist; 12 s timeout, 1.5 MB cap | `egress_sent` receipt (component `web_fetch`) |
| Share / embed / kiosk visitors | Inbound visitor messages; model prompts then follow the LLM rules above | Share tokens + optional password; channel origin/CIDR/rate/concurrency limits; embeds run text and optional voice only | Visitor conversations stored locally; local analytics only if opted in |
| OBS / WHEP / TURN / WeChat | Local control calls or URLs only when configured | OBS WebSocket `ws://127.0.0.1:4455`; WHIP/WHEP/HLS loopback defaults; WeChat builds a login URL and the callback exchange is a separate operator step | Local settings JSON; nothing sent automatically |

**Access, consent and safety controls in one view.**

- **Identity and hosting:** default `AVATAR_AUTH_MODE=local` is account-free and loopback-bound.
  `accounts` mode adds cookie sessions (`avatar_session`, token hashes in SQLite), PBKDF2-SHA256
  password hashing (120,000 iterations), registration switching and an optional per-IP rate limit; a
  TLS reverse proxy is the operator's job. Public API paths are `/api/health`, `/api/meta`,
  `/api/auth/*`, `/api/verify`, `/api/share/*` and `/api/embed/*`; embed CORS is scoped by the
  channel's allowed origins.
- **Consent:** voice cloning requires an explicit bilingual consent attestation and creates a
  `ConsentRecord` plus `voice_meta.json`; samples can be replaced or deleted. Child face and voice
  cloning is prohibited, and minor mode gates companion features and live calls. Vision requires a
  per-request consent flag. Estate labels and memoir/storybook flows keep real recordings distinct
  from synthetic playback.
- **Human approval:** openJiuwen consequential tools and untrusted MCP tools run only after on-screen
  approval; approvals expire after a TTL, are persisted and audited, and are accepted only from the
  on-screen dialog. Browser automation and device-bridge sessions have their own policy, limits and
  approval records.
- **Safety gates:** prompt-injection screening covers retrieved knowledge, vision descriptions and
  tool output; output moderation runs before TTS, video, Presenter renders and live speech; wellness
  policy blocks diagnosis/dosage/cure/OTP claims and replaces the reply; crisis cues surface support
  cards and route the turn through the support-card flow.
- **Audit and provenance:** `~/.avatar/audit.jsonl` is a hash-chained log (no message text; hashes
  and metadata instead) exposed through `/api/audit` and verified by `/api/audit/verify`. Media
  outputs carry visible AI labels, audio watermarks, signed manifests and AIGC metadata checked by
  `/verify`. Forget-by-scope produces downloadable receipts; backups are checksummed.
- **Local-only visibility:** local analytics (share views, embed opens/messages, live calls) are
  stored only in SQLite and are **enabled by an explicit toggle**; turn spans are opt-in
  and stored under `~/.avatar/traces`. Avatar sends no product telemetry. The Studio shows a "What
  leaves this machine?" destination summary in Models & device.

**Public surfaces and integrations (all additive, all local-first).**

- **Shares and `/verify`:** `POST /api/shares` creates read-only conversation or render shares with
  URL-safe tokens (24 random bytes) and optional PBKDF2 passwords; `/api/share/{token}` is public and
  read-only; `/share/:token` and `/verify` are React public routes. Share views count locally only
  when local analytics is on.
- **Visitor channels and embeds:** `public/embed.js` is a small standalone script that registers an
  `<avatar-stage>` custom element and talks to `/api/embed/{token}/config|chat|speech`. Embeds are
  text-only by default, can enable voice when the worker is present, never expose tools, memories or
  secrets, enforce origin/CIDR/rate/concurrency limits, and can request page abilities through a
  directive the host page approves. The full-page host lives at `/embed/:token`.
- **MCP connectors:** `services/mcp.py` is a Streamable HTTP JSON-RPC client (protocol
  `2025-03-26`) for initialize, tools/list and tools/call; up to 50 tools, schema and argument caps,
  10-second timeout, disabled/untrusted by default, explicit allowlist and per-tool policies (`read`,
  `write`, `external`), approval cards and prompt-injection screening. Local loopback MCP servers are
  allowed; embedded credentials, link-local, multicast, unspecified and cloud metadata hosts are
  refused; the connector URL is checked against the egress allowlist. The sandbox policy in
  `services/sandbox.py` holds per-session limits and approval policy for untrusted MCP/code tools;
  optional container-gateway and microVM backends are operator-run URLs.
- **Webhooks and AG-UI:** `services/webhooks.py` delivers JSON CloudEvents signed in Standard
  Webhooks style (`webhook-id`, `webhook-timestamp`, `webhook-signature`, HMAC-SHA256) with retries
  to explicitly created endpoints; `POST /api/agui` exposes an AG-UI 1.0-shaped SSE bridge for
  incoming chat turns.
- **Kiosk, OBS, WHEP, puppet, traces, accessibility:** `/kiosk`, `/overlay`, `/puppet`, `/traces` and
  `/accessibility` are server-rendered pages from `app.py`. Kiosk sessions, pairing codes, QR payloads
  and NFC records are generated locally; WHEP lanes and OBS control store local settings and call the
  configured loopback OBS/relay URLs; the overlay is a transparent browser-source page driven by
  `postMessage`; traces expose opt-in local spans and OTLP JSON; the accessibility page is a local
  statement. OBS itself, a WHEP relay, a native WebRTC engine, a TURN relay, the WeChat OAuth callback
  exchange and signed Tauri/Capacitor builds are separate operator-installed or operator-run pieces;
  their API contracts otherwise report an unavailable state.

**Mermaid source (Figure 10).**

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

**Key point 10.** Privacy comes from concrete gates: loopback by default, explicit configuration for
every external edge, consent at capture, on-screen approval at action, and metadata-only receipts plus
verifiable provenance on outputs. Two gaps are documented rather than hidden: the embedding endpoint
allowlist and receipt, and the external HTTP lip-sync allowlist check.

---

## Step 11 — Deployment topology, processes and ports

**Figure 11 — Deployment topology and ports: default local install (browser, TLS reverse proxy, avatar serve on 8787, AVATAR_HOME, optional worker on 8793, MuseTalk on 8794, Ollama on 11434, llama.cpp on 8080), Docker Compose option (avatar service and gpu-profile worker service) and the full service, port and configuration table.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture/10-deployment-dark.svg">
    <img alt="Step 11 deployment: default local install has the browser on 5173 or 8787, an operator TLS reverse proxy for hosted use, avatar serve on 127.0.0.1:8787 with AVATAR_HOME ~/.avatar, optional avatar-worker serve on 8793, MuseTalk renderer on 8794, and optional Ollama on 11434 and llama.cpp on 8080; Docker Compose offers avatar service publishing 127.0.0.1:8787:8787 with volume avatar-data and a gpu-profile worker service on port 8793 inside the Compose network; a table lists services, addresses, protocols, whether each is required and configuration notes." src="assets/architecture/10-deployment.svg" width="100%">
  </picture>
</p>

The default local install is one FastAPI process. `avatar serve` listens on `127.0.0.1:8787`, serves
the built Studio from `web/dist`, exposes Swagger at `/docs` and OpenAPI at `/api/openapi.json`, and
stores data in `AVATAR_HOME` (`~/.avatar`). During frontend development the Vite dev server listens on
`127.0.0.1:5173` and proxies `/api` to `127.0.0.1:8787`. Optional local processes are the voice worker
on `127.0.0.1:8793` (token-protected STT, TTS and lip-sync), the persistent MuseTalk renderer on
`127.0.0.1:8794` (separate Python 3.10 environment), Ollama on `127.0.0.1:11434` and a llama.cpp
server on `127.0.0.1:8080`. For hosted use, an operator-managed TLS reverse proxy forwards to the
loopback API; the app binds loopback by default.

The optional Docker Compose file defines two services. `docker compose up -d --build` starts the
`avatar` service (multi-stage build: `node:22-alpine` then `python:3.11-slim`, non-root user), which
publishes `127.0.0.1:8787:8787`, sets `AVATAR_HOME=/data` and mounts the named volume `avatar-data`.
`docker compose --profile gpu up -d --build` adds the `worker` service built from
`Dockerfile.worker` (CUDA base as an optional build argument, ffmpeg and curl installed); it listens
on port 8793 inside the Compose network and uses the `profile: gpu` selector.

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
| OBS WebSocket / WHIP | `ws://127.0.0.1:4455`, `http://127.0.0.1:8889` | WebSocket, HTTP | Optional | Stored in `~/.avatar/obs/settings.json`; API `/api/presenter/obs/*` | OBS is a separate desktop app |
| WHEP / HLS relay URLs | `http://127.0.0.1:8889`, `http://127.0.0.1:8888` | HTTP | Optional | Stored in `~/.avatar/whep/settings.json`; `/api/presenter/whep/*` | Relay is a separate operator-run service; contract only |
| Docker Compose `avatar` | Host `127.0.0.1:8787` to container `8787` | HTTP | Optional | `AVATAR_HOME=/data`; named volume `avatar-data` | Multi-stage build: `node:22-alpine` then `python:3.11-slim`, non-root user |
| Docker Compose `worker` | Compose network `8793` (`profile: gpu`) | HTTP | Optional | `Dockerfile.worker`, CUDA base optional build arg, ffmpeg/curl installed | Reachable on the Compose network on port 8793; enable the commented GPU reservation |

**Operations.** `avatar doctor [--json] [--no-probe]` checks writable storage, disk space, SQLite,
model configuration, egress allowlist, auth/rate-limit settings, worker health/model readiness,
optional JiuwenSwarm reachability, and GPU/VRAM readiness; the same report is at
`GET /api/system/doctor`. `avatar backup` and `avatar restore` handle the local home ZIP. Linux
helper scripts are `deploy/avatar-api-start.sh` (serves `web/dist`), `deploy/avatar-worker-start.sh`,
`deploy/avatar-musetalk-start.sh` and `deploy/setup-musetalk.sh`; Windows has `install.ps1`. The
doctor hints that roughly 17 GB of disk covers adding MuseTalk with headroom; the MuseTalk setup
script notes about 5.5 GB of weights. For hosted use, put a TLS reverse proxy in front of the
loopback API.

**Mermaid source (Figure 11).**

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

**Key point 11.** One loopback API on `:8787` and one home directory are the product. GPU work lives
in separate optional local processes on `:8793` and `:8794`, model servers use `:11434` and `:8080`,
and Docker Compose packages the same architecture as an alternative install.

---

## Appendix A: Verified component inventory

Tables 4–8 list every non-Avatar component, service, model, provider, tool and frontend library used
in the code. Columns: **Component / What it does / Local or external / Default, model, endpoint or
config / Leaves machine? / Code reference.** Version ranges come from the manifests; frontend versions
are the resolved versions in `web/package-lock.json` (lockfile v3).

### Table 4 — Backend Python runtime, storage and local parsers

| Component | What it does | Local or external | Default, model, endpoint or config | Leaves machine? | Code reference |
| --- | --- | --- | --- | --- | --- |
| Python 3.11+ | Runtime for backend and worker | Local | `requires-python = ">=3.11"` | No | `backend/pyproject.toml`, `worker/pyproject.toml` |
| FastAPI `>=0.115,<1` | HTTP/WebSocket/SSE API, SPA fallback and static hosting | Local | Core; 337 route decorators in `api.py` plus server pages in `app.py` | Stays local (listens on loopback by default) | `backend/pyproject.toml`, `backend/src/avatar/app.py`, `api.py` |
| Uvicorn `[standard] >=0.30,<1` | ASGI server | Local | `avatar serve` defaults `127.0.0.1:8787`; worker `127.0.0.1:8793` | No | `backend/src/avatar/cli.py`, `worker/src/avatar_worker/cli.py` |
| Pydantic `>=2.8,<3` | Request/response and config validation models | Local | Core schemas and worker schemas | No | `backend/pyproject.toml`, `backend/src/avatar/schemas.py`, `worker/src/avatar_worker/schemas.py` |
| pydantic-settings `>=2.4,<3` | Loads `AVATAR_*` and `AVATAR_WORKER_*` env and `.env` | Local | `env_prefix="AVATAR_"` / `"AVATAR_WORKER_"`, `.env` in working directory | No | `backend/src/avatar/config.py`, `worker/src/avatar_worker/config.py` |
| SQLAlchemy `>=2.0,<3` | ORM, sessions and SQLite engine | Local | `sqlite:///{AVATAR_HOME}/avatar.db`; `PRAGMA foreign_keys=ON`, `journal_mode=WAL`; 27 tables | No | `backend/pyproject.toml`, `backend/src/avatar/db.py`, `models.py` |
| SQLite (stdlib `sqlite3`) and SQLite FTS5 virtual table | Embedded relational store, full-text index, consistent backup/restore, doctor checks | Local | `~/.avatar/avatar.db` (or `AVATAR_HOME`); `knowledge_fts` FTS5 table; embedded library | No | `backend/src/avatar/db.py`, `services/knowledge.py`, `services/backup.py`, `services/doctor.py` |
| httpx `>=0.27,<1` | Outbound HTTP client | Local client; destination configured | Used for LLM, vision, embeddings, worker, MCP, JiuwenSwarm, webhooks, web fetch, external lip-sync, doctor; timeouts 5–180 s depending on call | Only to configured destinations; several paths are allowlist-gated | `backend/pyproject.toml`; `services/llm.py`, `vision.py`, `embeddings.py`, `voice.py`, `mcp.py`, `swarm_bridge.py`, `webhooks.py`, `web_extract.py`, `avatar_engines.py`, `doctor.py` |
| python-multipart `>=0.0.9,<1` | Multipart file upload parsing | Local | Photos, audio, knowledge docs, look image, Presenter sources | No | `backend/pyproject.toml`, `api.py`, `services/media.py` |
| Pillow `>=10,<13` | Image hashing/thumbnail/poster/illustration processing | Local | Photo fingerprint, PNG/JPEG thumbnails and brand badges, storybook and memoir images | No | `backend/pyproject.toml`, `services/media.py`, `presenter_export.py`, `storybook.py`, `memoir.py` |
| `websockets` sync client (transitive via `uvicorn[standard]`) | OBS WebSocket v5 client | Local to configured OBS | Default stored URL `ws://127.0.0.1:4455`; password optional | Only to configured OBS WebSocket URL | `services/obs_control.py` |
| `openjiuwen >=0.1.21,<0.2` (optional `agent` extra) | ReActAgent, runner, tools, AgentCard, ConfirmInterruptRail for assistant persona (Atlas) | Local runtime calling configured LLM | Verified installed `0.1.22` in `backend/.venv`; backend only; activates with non-demo provider, base URL + model + API key, `AVATAR_ASSISTANT_RUNTIME=openjiuwen`; max 6 iterations | Prompt/tool calls go to configured LLM endpoint; one cloud destination | `backend/pyproject.toml`, `services/openjiuwen_agent.py`, `services/chat.py`, `api.py` |
| `opentelemetry-exporter-otlp-proto-common >=1.27` (optional `agent` extra) | Declared dependency alongside openjiuwen; no direct import in Avatar source | Local | `agent` extra only | No direct egress from Avatar code | `backend/pyproject.toml` |
| Optional Python `playwright` (installed separately) | Availability probe for browser automation; interactive execution contract reports unavailable | Local | Runtime install optional; policy/session data under `~/.avatar/browser_sessions` | No | `services/browser_automation.py` |
| Pure-stdlib document extractor (`zlib`, `zipfile`, `xml.etree`, regex) | Extract text from PDF content streams and PPTX slide XML; reject scanned/encrypted PDFs; zip-bomb bounds | Local | TXT/MD direct; PDF/PPTX max 10 MB, 6,000 chars for Presenter, 50,000 chars for knowledge | No | `services/doc_extract.py`, `services/knowledge.py` |
| Stdlib web extractor (`httpx`, `html.parser`, `socket`, `ipaddress`) | Fetch public HTML/text for Presenter source; readable text extraction; SSRF guard | Local client fetching external public URL | Timeout 12 s, max 1.5 MB, public global IPs only, credentials refused, redirects revalidated | GET request goes to the user-supplied public URL; egress allowlist + audit receipt | `services/web_extract.py` |

### Table 5 — Models, speech, lip-sync and media tools

| Component | What it does | Local or external | Default, model, endpoint or config | Leaves machine? | Code reference |
| --- | --- | --- | --- | --- | --- |
| Built-in offline demo provider (`mock`, `MockLLM`, model `mock-echo`) | Deterministic replies for first run and tests | Local | `AVATAR_LLM_PROVIDER=mock` (default); runs in process with no network and no key | No | `services/llm.py`, `config.py` |
| OpenAI-compatible LLM endpoint (`openai`, `openai-compatible`, `ollama`) | Chat replies, summaries, memory candidates, coach feedback, Presenter drafts/translation, pack text | Local (Ollama/llama.cpp) or external (cloud) | `AVATAR_LLM_BASE_URL` + `AVATAR_LLM_MODEL` required, `AVATAR_LLM_API_KEY` optional here (required by agent), temperature 0.7, timeout 60 s; POST `{base_url}/chat/completions`; presets: DeepSeek `https://api.deepseek.com/v1` / `deepseek-v4-flash`; Qwen/DashScope `https://dashscope.aliyuncs.com/compatible-mode/v1` / `qwen-plus`; Ollama `http://127.0.0.1:11434/v1` / `qwen3:8b`; llama.cpp `http://127.0.0.1:8080/v1` / `qwen3-8b-instruct` | Prompt containing persona prompt, addenda, kept memories, summary, recent turns, knowledge excerpts and user text; egress allowlist + optional `AVATAR_REDACT_CLOUD`; audit receipt | `services/llm.py`, `services/chat.py`, `api.py` (`PROVIDER_PRESETS`) |
| Vision model (`VisionClient`) | One-shot "Look at this" image description | Local placeholder in demo; external OpenAI-compatible vision endpoint otherwise | `AVATAR_VISION_MODEL` empty (disabled unless demo); base URL/key fall back to LLM; timeout 60 s; JPEG/PNG/WebP up to 8 MB; POST `{base_url}/chat/completions` with base64 data URL | Image + prompt only with explicit `consent=true`; processed in memory; egress allowlist + audit receipt | `services/vision.py`, `api.py` (`look_at_image`) |
| Embedding endpoint (`embeddings.py`) | Optional chunk/query vectors for hybrid knowledge retrieval | Local or external configured endpoint | `AVATAR_EMBEDDING_URL` empty (default FTS-only); `AVATAR_EMBEDDING_MODEL=qwen3-embedding:0.6b`; `AVATAR_EMBEDDING_API_KEY` optional; timeout 20 s; batch 32; OpenAI `/embeddings` or Ollama `/api/embed`; vectors JSON in `knowledge_chunks.embedding` | Chunk text and question text when configured; **gap:** this module has no egress allowlist check and writes no egress receipt | `services/embeddings.py`, `services/knowledge.py`, `config.py` |
| JiuwenSwarm bridge (`SwarmBridge`) | Optional health probe and chat forwarding to a separately running service managed by the operator | External service, disabled by default | `AVATAR_SWARM_URL` empty (example `http://127.0.0.1:18000`), `AVATAR_SWARM_TOKEN`, `AVATAR_SWARM_MODEL=default`, timeout 120 s; GET `/api/v1/health`, POST `/api/v1/chat/completions` | System prompt, user message, optional session id when configured; egress allowlist + audit receipt | `services/swarm_bridge.py`, `config.py`, `api.py` |
| Avatar GPU worker (`avatar-worker`) | Token-protected HTTP service for STT/TTS/lip-sync and voice catalog | Local separate process (optional) | `AVATAR_WORKER_URL` empty disabled; default host `127.0.0.1:8793`; `AVATAR_WORKER_TOKEN` via `X-Avatar-Token`; timeout 180 s; `/health`, `/v1/voices`, `/v1/tts`, `/v1/stt`, `/v1/lipsync` | Text/audio/photo to configured worker URL; loopback by default | `worker/src/avatar_worker/app.py`, `service.py`, `config.py`; `backend/src/avatar/services/voice.py` |
| faster-whisper `>=1.1,<2` (CTranslate2) + PyAV `av>=11` | Speech recognition; audio decode to 16 kHz mono float32 | Local worker; model weights downloadable from hub during setup | `AVATAR_WORKER_STT_MODEL=large-v3`; device `auto`/`cuda`/`cpu`; compute float16 GPU or int8 CPU; language auto unless set; optional preload | Audio stays local after model download; no per-request external call | `worker/src/avatar_worker/engines.py`, `config.py`, `worker/pyproject.toml` |
| Qwen3-TTS `qwen-tts>=0.1.1,<0.2`, torch, soundfile `>=0.12` | Preset and zero-shot cloned speech synthesis | Local worker; weights downloadable from hub during setup | CustomVoice `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice`; clone Base `Qwen/Qwen3-TTS-12Hz-1.7B-Base`; 9 presets (default `vivian`), 10 languages, max 2,000 chars, style instruct up to 240 chars; `soundfile` writes PCM16 WAV | Text stays local after model download; reference audio sent only from backend to configured worker | `worker/src/avatar_worker/engines.py`, `config.py`, `app.py`, `worker/pyproject.toml` |
| MuseTalk 1.5 lip-sync (persistent server or subprocess) | Renders photo + speech WAV into talking-head MP4 | Local separate Python 3.10 environment and process | `AVATAR_WORKER_MUSETALK_DIR` empty; `AVATAR_WORKER_MUSETALK_SERVER_URL` empty -> subprocess fallback; server default `127.0.0.1:8794`; 25 fps; timeout 300 s; burn-in label on; aspect `original`/`16:9`/`9:16`; setup downloads ~5.5 GB weights and torch 2.0.1 cu118 stack | Render traffic stays local; setup downloads weights from external hubs (operator step) | `worker/src/avatar_worker/lipsync.py`, `deploy/musetalk_server.py`, `deploy/setup-musetalk.sh`, `deploy/avatar-musetalk-start.sh` |
| External HTTP lip-sync adapter (`external-http`) | Optional POST photo + audio to an operator-run engine; fallback to MuseTalk | External/operator service; selected separately from the default `musetalk` | Selected `musetalk`; `AVATAR_AVATAR_ENGINE_URL` empty, `AVATAR_AVATAR_ENGINE_TOKEN`, `AVATAR_AVATAR_ENGINE_TIMEOUT=120`; POST `{url}/v1/lipsync`; `fallback_to_musetalk=true` | Photo + speech WAV when configured; **gap:** this module has no egress allowlist check in code | `services/avatar_engines.py`, `services/voice.py` |
| ffmpeg (binary) | Lip-sync postprocess (crop, label, captions), brand overlay, CN opening banner, video frame thumbnails | Local binary | `AVATAR_FFMPEG_PATH` empty -> `FFMPEG_PATH` -> PATH -> `third_party/MuseTalk/ffmpeg-static`; worker Docker image installs ffmpeg/curl; MuseTalk setup links `imageio-ffmpeg` binary | No | `worker/src/avatar_worker/lipsync.py`, `deploy/musetalk_server.py`, `services/brand_kit.py`, `presenter_export.py`, `compliance.py`, `Dockerfile.worker` |
| System/local TrueType fonts | Burned AI label, captions, brand badge, CN banner, thumbnails, memoir images | Local | `AVATAR_BRAND_FONT_PATH` / `AVATAR_BRAND_FONT` empty -> DejaVu/Liberation/Arial/Noto CJK/system candidates | No | `services/brand_kit.py`, `compliance.py`, `worker/src/avatar_worker/lipsync.py`, `memoir.py`, `storybook.py` |

### Table 6 — External integrations, media contracts and public surfaces

| Component | What it does | Local or external | Default, model, endpoint or config | Leaves machine? | Code reference |
| --- | --- | --- | --- | --- | --- |
| MCP connector client | Streamable HTTP JSON-RPC 2025-03-26: initialize, tools/list, tools/call; allowlist, policies, approvals | Local or external configured URL | Connectors disabled and untrusted by default; timeout 10 s (`AVATAR_MCP_TIMEOUT_SECONDS`); max 50 tools; URL blocks credentials, link-local, multicast, unspecified, metadata hosts; egress allowlist checked on URL validation | Tool arguments and context to configured MCP server after allowlist/approval; local loopback servers common | `services/mcp.py`, `api.py`, `config.py` |
| MCP sandbox policy | Policy, per-session limits and approval settings for untrusted MCP/code tools; optional external gateways | Local policy; optional external gateway URLs | `AVATAR_SANDBOX_CONTAINER_GATEWAY_URL` / `AVATAR_SANDBOX_MICROVM_URL` empty; default backend `windows-stdio-allowlist`; limits in `~/.avatar/sandbox/settings.json` | Local policy; gateways contacted only if configured | `services/sandbox.py` |
| Signed webhooks | Outbound CloudEvents with Standard Webhooks-style HMAC-SHA256 signatures and retries | External configured endpoint | Registry empty by default; timeout 5 s (`AVATAR_WEBHOOK_TIMEOUT_SECONDS`); URL validated including egress allowlist | Event payload (for example reply text up to 4,000 chars or render state) to explicitly created endpoints | `services/webhooks.py`, `config.py`, `api.py` |
| AG-UI SSE bridge | Maps chat turns to AG-UI 1.0-style SSE events | Local API contract | `POST /api/agui`; protocol `ag-ui-1.0`; response stream to caller | No | `services/agui.py`, `api.py` |
| Share links and `/verify` | Read-only conversation/render shares, optional passwords, public verification of MP4/PNG/WAV provenance | Local API/browser; external visitors when the operator exposes the host | Share token `secrets.token_urlsafe(24)`; PBKDF2-SHA256 120,000 iterations; public `/api/share/{token}`, `/api/verify`, `/verify`, `/share/:token`; manifests signed with `~/.avatar/provenance.key` | Content deliberately shared is served to visitors; analytics counted locally only when local analytics is on | `services/shares.py`, `provenance.py`, `api.py`, `web/src/components/SharePage.tsx`, `VerifyPage.tsx` |
| Visitor channels and `<avatar-stage>` embeds | Embeddable visitor chat; standalone `public/embed.js` custom element; optional voice | Local API; third-party site browser if embedded | `/embed/:token`, `/api/embed/{token}/config`, `/chat`, `/speech`; origin allowlist, CIDR, rate limit, max concurrent; embed features: `voice` per channel, `attachments=false`, `tools=false`; page abilities require visitor approval | Visitor messages to configured LLM if cloud; visitor conversations stored locally; local analytics only if opted in | `web/public/embed.js`, `web/src/components/EmbedPage.tsx`, `services/channels.py`, `channel_limits.py`, `api.py`, `middleware.py` |
| Kiosk `/kiosk` + sessions | Server-rendered touch kiosk shell, pairing code, QR payload and NFC record | Local; public only if host exposed | `~/.avatar/kiosk`; `/api/kiosk/*`; QR payload is entry URL, no QR image service | No outbound | `services/kiosk.py`, `api.py`, `app.py` |
| OBS overlay and OBS control | Transparent browser-source overlay; OBS WebSocket v5 scene/control helpers | Local pages; optional external OBS app | `/overlay`; stored `~/.avatar/obs/settings.json` defaults `ws://127.0.0.1:4455`, scene `Avatar Presence`, WHIP `http://127.0.0.1:8889` | Only to configured OBS/WHIP URLs; OBS is a separate desktop app | `services/obs_overlay.py`, `obs_control.py`, `api.py`, `app.py` |
| WHEP playback lanes | Read-only playback lane settings and contract for shares/kiosks/overlays | Local contract; optional external relay | `~/.avatar/whep/settings.json`: `whep_base_url=http://127.0.0.1:8889`, `hls_base_url=http://127.0.0.1:8888`, `public_host=""`; relay is a separate service | Only if operator exposes or configures a relay | `services/whep_lane.py`, `api.py` |
| WebRTC media gateway, realtime adapter, TURN helper | Additive contracts: media gateway SDP/DataChannel contract with `NullMediaEngine`, realtime-shaped event contract, short-lived TURN REST credentials | Local contract; optional operator media binary/TURN relay | `AVATAR_WRTC_BINARY` empty; `AVATAR_TURN_URLS`, `AVATAR_TURN_SECRET`, `AVATAR_TURN_TTL_SECONDS=300` (60–3600), `AVATAR_TURN_REALM=avatar`; media engine is a separate operator binary; current lane is WebSocket PCM | No by default; credentials minted locally; only when configured | `services/media_gateway.py`, `realtime_adapter.py`, `turn_auth.py`, `media_transport.py`, `backend/src/avatar/media_gateway.py` |
| Human-puppet, traces and accessibility pages | Server-rendered local pages; opt-in local turn spans with OTLP JSON export | Local | `/puppet`, `/traces`, `/accessibility`; trace setting `enabled=false`; state under `~/.avatar/puppet` and `~/.avatar/traces` | No | `services/puppet_mode.py`, `turn_spans.py`, `accessibility.py`, `app.py` |
| WeChat bridge scaffold | Builds a signed QR-connect URL and state when configured and legally confirmed; callback exchange is a separate operator step | External URL only, built locally | `AVATAR_WECHAT_APP_ID`, `AVATAR_WECHAT_APP_SECRET`, `AVATAR_WECHAT_REDIRECT_URI`, `AVATAR_WECHAT_MINI_APP_ID`, `AVATAR_WECHAT_LEGAL_CONFIRMED=1`; target `https://open.weixin.qq.com/connect/qrconnect` | Backend builds the URL locally; browser contacts WeChat only if the operator uses the URL | `services/wechat_bridge.py`, `api.py` |
| Device bridge | Local companion-device pairing, tokens, diary, guardian limits and offline replies; optional worker TTS | Local | `~/.avatar/devices/devices.json`; `/api/devices/*` | No network except configured local worker; all data stays local | `services/device_bridge.py`, `api.py` |
| Browser automation policy | Browser session policy, approvals, screenshots/evidence; optional Playwright detection; interactive execution contract reports unavailable | Local | `~/.avatar/browser_sessions`; `/api/browser/*`; Python Playwright installed separately | No | `services/browser_automation.py`, `api.py` |
| Vertical packs and learning services | Memoir, Storybook, Docent, Reminiscence, Roleplay, Tabletop, Drama, outcome metrics, China packs, coach/learning/outcomes | Local services over SQLite/JSON dirs; use configured LLM/TTS only when invoked | `~/.avatar/memoir`, `storybook`, `docent`, `reminiscence`, `roleplay`, `tabletop`, `outcomes`, `temporal_facts`; `/api/coach/*`, `/api/outcomes/*`, `/api/memoir/*`, `/api/storybook/*`, `/api/docent/*` etc. | Prompts/audio text to configured providers when used; all data handled locally otherwise | `services/*.py`, `api.py` |
| Local analytics | Opt-in local counting of share views, embed opens/messages and live calls; CSV export and deletion | Local SQLite | Opt-in, enabled by toggle; `local_analytics_enabled` setting; `/api/analytics/*`; max top questions 10; CSV local | No | `services/analytics.py`, `api.py` |

### Table 7 — Frontend, PWA, shells and test toolchain

| Component | What it does | Local or external | Default, model, endpoint or config | Leaves machine? | Code reference |
| --- | --- | --- | --- | --- | --- |
| React `18.3.1` + react-dom `18.3.1` | Studio UI rendering | Local browser | Runtime dependencies; hand-written components and CSS | No | `web/package.json`, `web/package-lock.json` |
| react-router-dom `6.30.6` | Client-side routing for app and public routes | Local browser | Runtime dependency; app routes, `/verify`, `/share/:token`, `/embed/:token` | No | `web/package.json`, `web/src/routes.ts`, `web/src/App.tsx` |
| Vite `6.4.6` + `@vitejs/plugin-react` `4.7.0` | Dev server on `127.0.0.1:5173` with `/api` proxy to `127.0.0.1:8787`; production build to `web/dist` | Local development/build tool | `npm run dev`, `npm run build` (`tsc --noEmit && vite build`), `npm run preview` | No runtime egress; dev proxy is loopback only | `web/package.json`, `web/vite.config.ts` |
| TypeScript `5.9.3` | Type checking and build | Local development tool | `tsc --noEmit` in build script; strict config | No | `web/package.json`, `web/tsconfig.json` |
| Vitest `2.1.9` + jsdom `31.3.0` | Unit/component test runner and DOM environment | Local development tool | `npm test` (`vitest run`); jsdom environment, setup `src/test/setup.ts` | No | `web/package.json`, `web/vite.config.ts`, `web/src/test/setup.ts` |
| Testing Library: `@testing-library/react` `16.3.3`, `dom` `10.4.2`, `jest-dom` `8.0.0`, `user-event` `14.6.15` | Component interaction/assertion helpers | Local development tool | Dev dependencies | No | `web/package.json`, `web/src/**/*.test.tsx` |
| Playwright `@playwright/test` `1.66.1` + `@axe-core/playwright` `4.14.1` | E2E smoke tests and automated WCAG 2 A/AA checks; preview server on `127.0.0.1:4173`; desktop and mobile projects | Local development tool; browser runtime installed separately | `npm run test:e2e`; `web/playwright.config.ts`; test dir `web/e2e` | No product egress; tests use local preview and mocked API routes | `web/package.json`, `web/playwright.config.ts`, `web/e2e/studio.spec.ts` |
| Hand-written CSS and primitives | Living Stage design tokens (`styles/tokens.css`), base and creative layers (`styles.css`, `styles/base.css`, `styles/creative.css`), reusable React primitives, custom SVG icon set | Local | Ships its own CSS, React primitives and SVG icon set; font stacks name Fraunces/Newsreader/Inter/JetBrains Mono with local/system fallbacks and local assets | No | `web/src/styles/tokens.css`, `web/src/ui/*`, `web/index.html` |
| PWA manifest and service worker | Installable app shell, offline navigation fallback, icon cache; caches static shell assets | Local browser | `web/public/manifest.webmanifest`, `web/public/sw.js` cache `avatar-shell-v2`; icons in `web/public` | No | `web/public/sw.js`, `web/public/manifest.webmanifest`, `web/index.html` |
| Browser APIs | `fetch`, `WebSocket` (`/api/live/ping`, `/api/conversations/{id}/live`), Web Audio `AudioContext`, `navigator.mediaDevices.getUserMedia` (audio only), `MediaRecorder`, `localStorage` (draft, active persona, voice preference, Calm), service worker, `matchMedia`, `navigator.onLine`, `navigator.clipboard.writeText` (copy actions), Blob download | Local browser | Same-origin `/api`; microphone after explicit user action; drafts stay local | Same-origin API only in default setup; embed scripts and shared pages call their host API | `web/src/api/*`, `web/src/state/*`, `web/src/download.ts`, `web/src/components/VoiceRecorder.tsx`, `LiveCallModal.tsx`, `CallPreflightModal.tsx`, `web/public/sw.js` |
| Tauri 2 scaffold | Desktop shell reusing the PWA | Local scaffold; source provided, signed builds are a separate step | `@tauri-apps/api`/`cli ^2`, Rust `tauri 2`, `tauri-plugin-opener 2` in `shells/tauri` | No | `shells/tauri/package.json`, `shells/tauri/src-tauri/Cargo.toml`, `tauri.conf.json` |
| Capacitor 6 scaffold | Mobile shell reusing the PWA/H5 bundle | Local scaffold; source provided, signed builds are a separate step | `@capacitor/core`, `android`, `ios`, `cli ^6` in `shells/capacitor`; app id `ai.avatar.mobile`; `webDir: www` | No | `shells/capacitor/package.json`, `shells/capacitor/capacitor.config.ts` |
| Deployment/packaging files | Multi-stage Docker build, GPU worker image, Compose profiles, Windows installer and Linux start scripts | Local packaging tooling | `Dockerfile` (Node 22 build, Python 3.11 runtime, non-root, `/data`), `Dockerfile.worker`, `docker-compose.yml`, `install.ps1`, `deploy/*.sh` | No runtime egress beyond configured services | `Dockerfile`, `Dockerfile.worker`, `docker-compose.yml`, `install.ps1`, `deploy/` |

### Table 8 — Directory layout verified in the repo

| Path | Contents |
| --- | --- |
| `backend/src/avatar/` | `app.py` factory, `api.py` route table (337 operations), `config.py`, `db.py`, `models.py`, `schemas.py`, `middleware.py`, `cli.py`, `modes.py`, `presets.py` and 80 files in `services/`. |
| `worker/src/avatar_worker/` | `app.py` FastAPI worker, `service.py`, `engines.py` (faster-whisper, Qwen3-TTS), `lipsync.py` (MuseTalk), `config.py`, `schemas.py`, `cli.py`. |
| `web/` | React 18 PWA source in `src/` (shell, views, components, state, ui, styles), `public/` (`embed.js`, `sw.js`, manifest, icons), `e2e/` Playwright tests, `dist/` build output. |
| `deploy/` | `avatar-api-start.sh`, `avatar-worker-start.sh`, `avatar-musetalk-start.sh`, `setup-musetalk.sh`, `musetalk_server.py`. |
| `shells/` | `tauri/` and `capacitor/` reusable shell scaffolds. |
| `docs/` | Architecture walkthrough (this file), architecture SVG deck in `assets/architecture/`, subsystem guides, integration guides, design docs, security, reference, benchmark and verification docs. |
| `scripts/` | `check_originality.py`, `generate_sbom.py`, `benchmark.py`. |

---

## Appendix B: Architecture principles and optional components

- **Persona replies are the product.** Microphone capture is an optional input; all four jobs work by
  typing, uploading documents and using one-click prompts. Spoken replies and live calls activate
  when the optional voice worker is connected.
- **Single-host by default.** Avatar runs on one computer. The offline demo provider is the default,
  `local` auth mode is account-free, and the product has no hosted control plane, billing, email, SMS
  or push tier.
- **One local data plane.** State lives in SQLite with WAL plus local files, and retrieval uses SQLite
  FTS5 with optional embeddings stored as JSON in SQLite: one folder to back up, with the database,
  cache, queue and index all inside it.
- **Self-contained frontend.** The Studio loads its own fonts, icons, CSS, React primitives and
  scripts from local files. The only standalone browser script is the local `public/embed.js` widget.
- **CPU-friendly API.** faster-whisper, Qwen3-TTS, PyTorch and MuseTalk live in the optional worker and
  MuseTalk environments, so the API installs and runs on a CPU-only laptop.
- **Optional native and media components.** Each of these activates when installed or configured and
  reports its state through the API: the WebRTC media gateway, TURN relay, WHEP relay, OBS control,
  the WeChat OAuth callback exchange, Python Playwright browser execution, external ONNX turn models,
  signed Tauri and Capacitor builds, and operator-run external container or microVM sandbox gateways.
- **JiuwenSwarm runs separately.** JiuwenSwarm is an optional separate service reached over HTTP and
  managed by the operator; the bridge stays off until `AVATAR_SWARM_URL` is configured.
- **Clear capability states.** When a configured provider, worker, renderer or ffmpeg is unavailable,
  Avatar returns an explicit error or a clearly labelled demo state, and every other feature keeps
  working.
- **Original, attributed work.** All shipped code, copy and assets are original; third-party
  components and model licenses are attributed in `THIRD_PARTY_NOTICES.md`.

---

## Appendix C: Verification notes

- **Counts:** `api.py` contains 337 `@router.*` operations (152 GET, 129 POST, 29 DELETE, 18 PUT, 7
  PATCH, 2 WebSocket); `models.py` defines 27 SQLAlchemy tables; `services/` contains 80 Python files;
  `worker/tests` contains worker API, engine and lip-sync tests; the frontend has a Vitest suite and a
  Playwright/axe e2e suite.
- **openJiuwen version:** `backend/pyproject.toml` declares `openjiuwen>=0.1.21,<0.2` in the optional
  `agent` extra; `backend/.venv` contains `openjiuwen-0.1.22.dist-info` (verified 0.1.22). Worker and
  web manifests do not list or import openJiuwen.
- **Frontend lock versions:** resolved from `web/package-lock.json` (lockfile v3): React 18.3.1,
  react-router-dom 6.30.6, Vite 6.4.6, Vitest 2.1.9, TypeScript 5.9.3, Playwright 1.66.1, axe-core
  Playwright 4.14.1, jsdom 31.3.0, Testing Library react 16.3.3 and user-event 14.6.15.
- **Defaults:** checked against `backend/src/avatar/config.py`, `worker/src/avatar_worker/config.py`,
  `.env.example`, `worker/.env.example`, `docker-compose.yml` and deploy scripts. No secret values are
  included in this document.
- **SVG deck:** 11 steps in light and dark variants (22 files) plus 2 alias copies
  (`architecture-overview.svg`, `architecture-overview-dark.svg` copied from `02-system-overview`).
  Steps 1–2 (`00-what-avatar-does`, `01-user-journeys`) use only user-facing concepts, screens and
  results; technical storage, helper processes, model endpoints and ports appear from Step 3
  (`02-system-overview`) onward. Each SVG was rendered in Chromium at 1280 px width and checked for
  text overflow, text overlap and image embedding; each carries its step badge, title, flow summary
  and legend.
- **Gaps documented in code (19 December 2026):** `services/embeddings.py` calls the embedding endpoint
  without the egress allowlist helper and writes no `egress_sent` receipt; `services/avatar_engines.py`
  calls an external HTTP lip-sync adapter without an allowlist check (the settings change is audited
  locally). All other egress paths listed in Table 2 apply the allowlist and/or receipts as shown.
- **Status:** backend services and the API are live; the Open Studio / Living Stage frontend redesign
  is in progress. In the current working tree the routed shell renders Home, persona atelier/Create,
  Practice home/room/review, Present home/studio/result, Ask, Library, Settings and Labs views; `/chat`
  and `/studios*` still render the existing Studio shell, `/settings/models` renders Models & device
  inside Settings, `/studio` redirects to `/`, and the public `/verify`, `/share/:token`,
  `/embed/:token` routes are unchanged. Memoir, Storybook and Docent have backend services and
  endpoints and are planned as Studio UIs.
