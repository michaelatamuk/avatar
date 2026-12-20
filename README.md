<p align="center">
  <img src="docs/assets/banner-hero-v7.png" alt="Avatar — The Living Studio" width="100%" />
</p>

<h1 align="center">Avatar</h1>

<p align="center"><b>Your character studio: a face, a voice, a memory — and a photo that starts talking.</b></p>

<p align="center">
  <a href="#personas">Personas</a> ·
  <a href="#avatar-apps">Avatar Apps</a> ·
  <a href="#avatar-studios">Avatar Studios</a> ·
  <a href="#other-tools">Other tools</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#optional-helpers">Helpers</a> ·
  <a href="#docs">Docs</a>
</p>

Open Avatar and you land on one simple thing: **upload a photo → type one line → get a lip-sync
talking clip** in about a minute. No setup, no script editor, no sidebar.

<p align="center">
  <img src="docs/assets/readme/02-photo-clip-form.jpg" alt="Upload a photo, type one line, pick a voice — press Create my clip" width="49%" />
  <img src="docs/assets/readme/talking-clip-demo.gif" alt="The talking clip: your photo speaks with lip-sync" width="49%" />
</p>

<p align="center"><i>Photo + one line in — a lip-sync talking clip out.
<a href="docs/assets/video-reply-demo.mp4">Download the MP4</a>.</i></p>

That is what Avatar is about: characters with a face, a voice, a memory and a personality —
talking clips, spoken chat, video replies, local pictures, moving portraits, visual answers, sung songs and local sound clips.

The rest of Avatar is built from **three pillars**, and every longer project is a mix of them:

- **Personas & Casting Room — who it is.** One character with a photo, a voice and a memory, reused across every app and studio.
- **Avatar Apps — what it can do.** Eight single abilities (modalities) you can open directly: Photo Clip, Talk & Play, Present, Imagine, Animate, Look, Sing, Sound.
- **Avatar Studios — what you make.** A persona plus several apps, combined step by step into 26 guided workflows across five families.

In one formula: **Persona + Apps = Studio** — all local on this computer, on the same Avatar API and `~/.avatar` data folder.

<p align="center">
  <img src="docs/assets/architecture/avatar-three-pillars-v4.svg?v=28" alt="The Avatar Triangle: Avatar Studios sits on top; Personas &amp; Casting Room (Companion, Speaking Coach, Storybook Narrator, Family Interviewer, Create a persona from scratch, or Become a persona using your own face, voice and memory) and Avatar Apps feed it, and Personas also powers Avatar Apps. The formula in the centre is Persona + Apps = Studio." width="100%" />
</p>

<p align="center"><i>Three pillars, one character: Personas give it a face, voice and memory; Avatar Apps are the single abilities it can use; Avatar Studios combine them into finished projects.</i></p>

<a id="personas"></a>
## Personas & Casting Room

The first pillar answers **who it is**. A persona is one character with a photo, a voice, a memory and a role. Set it up once and the same character works across every Avatar App and Avatar Studio: it speaks in its voice, looks with its face, remembers notes you approve and keeps its role.

| Role | What it is for |
| --- | --- |
| **Companion** | Talk, reflect and think out loud privately, with memory of what matters. |
| **Speaking coach** | Rehearse interviews, pitches and hard conversations and get specific feedback. |
| **Storybook narrator** | Read bedtime stories in a parent's consented voice. |
| **Family interviewer** | Keep family stories, one gentle question at a time. |
| **Venue docent** | Answer visitors only from a curator-approved collection. |
| **Presenter** | Turn scripts into labelled, captioned talking-head clips. |
| **Document guide** | Answer from your own documents with sources and approved local tools. |
| **Build from scratch** | Configure photo, voice, memory and prompt yourself. |

Ready-made personas such as **Nova** (Companion), **Vera** (Speaking coach), **Lyra** (Presenter) and **Atlas** (Document guide) appear in Casting Room — and you can go further: **create a persona** from scratch, or **become a persona** yourself using your own face, voice and memory. Voice cloning stays consented and local, and any persona can be reused by every app and studio.

## Avatar Apps

The second pillar answers **what it can do**. Each app is one ability (modality) you can open directly — it uses the active persona's face, voice or memory, or works on an upload. Use one app for a quick result, or combine several in an [Avatar Studio](#avatar-studios) to make a longer project.

| # | App | Scenario |
| --- | --- | --- |
| 1 | **Photo Clip** | You want a talking clip from an ordinary photo → upload one photo, type one line and pick a voice; you get a captioned clip you can download or share by link. |
| 2 | **Talk & Play** | You want to ask something or talk without typing → write or speak to your persona and hear replies in its voice; you can also get a short video reply or call the persona for a live voice conversation. |
| 3 | **Imagine** | You want a picture of your character in a new scene or style — or an existing photo edited → describe the scene, pick a style and aspect (or switch to the Edit tab and give an instruction); a local image model draws or edits it on this machine (optionally from a persona or uploaded photo as the reference), with an AI-generated label. |
| 4 | **Animate** | You want your photo to move without speech → pick a motion (Alive, Nod, Smile, Look around or Cinematic push-in), choose a persona photo or upload your own; a local image-to-video model or the built-in local renderer makes a short silent clip or living-portrait loop with an AI-generated label. |
| 5 | **Look** | You want your persona to understand a picture or a video → choose who is looking, show a photo (their own or an upload) or switch to the Video tab and upload a clip, then ask a question; the local vision model, a loopback vision endpoint or the built-in local inspector answers in that persona's character, you hear the answer in their voice, and a video reply uses the same character. |
| 6 | **Sing** | You want your persona to sing a song → write a few lines, pick a style (Pop, Ballad, Anthem, Lullaby, Folk or Synthwave) and vocals; a local music model or the built-in local synth melody makes a track with an AI-generated label that you can play, download and turn into a lip-synced clip with a persona. |
| 7 | **Sound** | You want a sound under a scene → pick a preset (rain, wind, footsteps, chimes, room hum, celebration) or describe what should be heard; a local audio model or the built-in local synthesizer makes a short clip with an AI-generated label that you can play and download as WAV. |
| 8 | **Present** | You want a video with a talking presenter without filming yourself → paste a script, choose a persona, voice and format; you get a captioned video you can download, share by link or export with signed provenance. |

<p align="center">
  <img src="docs/assets/readme/04-home.jpg" alt="Studio Home with the active persona and job cards" width="49%" />
  <img src="docs/assets/readme/07-present-studio.jpg" alt="Present studio: Turn a script into a talking head video" width="49%" />
</p>

### The first minute

1. Open the studio — just a photo picker, one line to say and **Create my clip**.
2. The clip renders with the photo as a new persona (**My clip star**); the result page has
   **Download MP4**, **Share clip**, **Download SRT/VTT** subtitles, **Verify provenance** and a
   **Your voice** block to remake the clip in your own voice.
3. A ranked **Try next** shelf then appears with ten distinct next things — add your voice, Talk &
   Play, a bedtime story, Practice, Ask, Memoir, Docent, Care, another clip, Settings/Labs. The
   full studio Home keeps every tool one click away.

<details>
<summary><strong>How Avatar Apps work</strong></summary>

- **Face:** a photo on camera; the optional MuseTalk renderer creates lip-synced video replies and
  Present talking head videos.
- **Voice:** the optional GPU worker runs faster-whisper STT and Qwen3-TTS — ten languages, nine
  preset voices and consented local voice cloning (first clip or reply may take longer while the
  model loads; replies are cached for instant replay).
- **Memory:** explicit notes, accepted proposals, conversation summary and a memory drawer per
  persona.
- **Imagine:** local image generation. The optional GPU worker runs diffusers text-to-image, or
  image-to-image when a persona or uploaded photo is supplied as the reference; without the worker,
  a built-in Pillow renderer makes demo artwork offline. Every picture carries the AI-generated
  label and PNG metadata, and a non-local worker URL is ignored — no cloud image service is called.
- **Animate:** local image-to-video. The optional GPU worker runs a diffusers image-to-video model
  (LTX-Video by default, or Wan / Stable Video Diffusion), or the built-in local renderer animates
  the photo with Pillow frames and ffmpeg into an MP4 (an animated GIF if ffmpeg is missing). Every
  clip carries the burned-in AI-generated label and a non-local worker URL is ignored — no cloud
  video service is called. See [docs/guides/animate.md](docs/guides/animate.md).
- **Look:** local image understanding in character. You first choose the persona who is looking;
  their name, role and tone are passed to the local worker vision model or a loopback vision
  endpoint such as Ollama or llama.cpp on this machine, and otherwise a built-in Pillow inspector
  answers with the persona's name and style while honestly reporting size, palette and lighting. A
  non-local endpoint is ignored — no cloud vision service is called. Answers are labelled
  AI-generated, read aloud in that persona's voice, and turned into a video reply with the same
  character and photo. See [docs/guides/look.md](docs/guides/look.md).
- **Sing:** local song generation. The optional GPU worker runs ACE-Step (`diffusers`) with lyrics,
  style prompt and vocals; without the worker, a built-in local synth melody with a vocal-like lead
  renders a WAV track offline. Every song is labelled AI-generated, and a non-local worker URL is
  ignored — no cloud music service is called. A persona with a photo can turn the track into a
  lip-synced clip when the local lip-sync worker is available. See [docs/guides/sing.md](docs/guides/sing.md).
- **Sound:** local sound effects and ambience. The optional GPU worker runs a diffusers text-to-audio
  model (Stable Audio Open by default); without the worker, the built-in local synthesizer renders
  rain, wind, footsteps, chimes, a room hum or a celebration offline. Every clip is labelled
  AI-generated, and a non-local worker URL is ignored — no cloud audio service is called. See
  [docs/guides/sound.md](docs/guides/sound.md).
- **Trust:** AI-generated labels, watermarks, AIGC metadata and signed provenance on generated
  media; approval cards for tools and actions; a public verify page checks exports. Real recordings
  and synthetic media are always labelled separately.

</details>

## Avatar Studios

The third pillar answers **what you make**. A studio combines a persona with several Avatar Apps in
one guided, step-by-step workflow: the character brings its face, voice and memory, the apps supply
the abilities, and the studio ties them into a finished project. **26 studios, all available**,
grouped into five shelf categories (Stage & Play 7, Stories & Memory 6, Work, Learning & Commerce 8,
Access & Trust 3, 3D & Venues 2).

| # | Studio | Scenario |
| --- | --- | --- |
| 9 | **Practice Studio** | You have an interview, presentation or hard conversation coming up → rehearse it with a coach and get scores by criterion, a practice plan and your next exercise. |
| 10 | **Storybook Studio** | You want your child to hear bedtime stories in your voice even when you are not there → record about one minute of your speech once, and every story you create is narrated in that voice with highlighted words. |
| 11 | **Memoir Studio** | You want to preserve family memories → record or type a story and add photos; you get a book chapter you can share with family by a read-only link or export as a book or audiobook pack. |
| 12 | **Dub Studio** | You have a video in one language and want to reach people in another → paste the script or upload the audio/video to transcribe locally, pick the target language and a voice; you get a translated dub script you can hear and edit, or render as a talking-head video with a persona. |
| 13 | **Lesson Studio** | You need to learn or explain a topic quickly → give Lesson Studio a topic and optional notes; it builds a short lesson with a summary, key points and a quick quiz, ready to listen to or render as a video. |
| 14 | **Podcast / Interview Studio** | You want to record an interview or podcast but have no host → a persona asks the questions, you answer in your own words, and at the end you get a summary, show notes and clip ideas. |
| 15 | **Music Video Studio** | You have a song or lyric beats and want a scene board → pick a Sing song or paste lyrics, plan one scene per beat, describe the artwork and let the local image model or the built-in demo renderer draw each frame; edit prompts, style, motion and duration, render a local GIF or MP4 preview, and download the scene board JSON. |
| 16 | **Game Master / Tabletop Studio** | You want to run a tabletop campaign → create a campaign with an NPC cast, roll local dice (d20, 2d6+3, 4d6kh3), track shared inventory and session notes; everything stays on this machine. |
| 17 | **Storyboard / Animatic Studio** | You have a script or scene beats → break them into panels with speaker and dialogue, generate local panel artwork, and export a self-contained HTML or PDF storyboard. |
| 18 | **Family Archive / Restoration Studio** | You want to keep old family photos with their stories → add photos with dates and people, restore a labelled copy locally while preserving the untouched original, and export a self-contained HTML or PDF slideshow. |
| 19 | **Audio Description Studio** | You want a film or clip described for listeners → upload a video, write timed description cues, export SRT and synthesize a local narration WAV track (not muxed into the video yet, stated honestly). |
| 20 | **Karaoke / Cover Studio** | You want to sing along with a song → bring a Sing song or upload audio, paste LRC or plain lyrics, play with a highlighted synced lyric line, toggle a basic stereo instrumental from Clean and download LRC/SRT; AI cover conversion is explicitly not applied yet. |
| 21 | **Interactive Story / Visual Novel Studio** | You want an illustrated story → write ordered scenes with speaker text, generate local scene illustrations with Imagine and export a self-contained playable HTML reader with Next/Back; branching choices are not applied yet. |
| 22 | **Documentary / Biopic Studio** | You want to plan a short documentary → collect interview/archive notes labelled Real source, write narration chapters marked editor-written or synthetic, cite sources and export a self-contained HTML treatment; audio/video render is not applied yet. |
| 23 | **Language Studio** | You want a local phrasebook and flashcards → write phrase pairs, review click-to-reveal cards and export a self-contained HTML phrasebook; no automatic translation or cloud calls. |
| 24 | **Briefing / Meeting Intelligence Studio** | You have a meeting transcript → run a deterministic local rule-based pass for summary lines, decisions, action items and open questions and export an HTML or JSON briefing pack; explicitly not an LLM summary. |
| 25 | **Provenance / Media Desk Studio** | You need a local media ledger → register files with a stored copy, SHA-256 hash, source, licence and disclosure status and export a self-contained HTML disclosure page; not a C2PA signature. |
| 26 | **Access Studio** | You want an easy-read page → get an editable draft of short lines from a deterministic local rule-based pass and export a high-contrast large-text HTML page; not an LLM, review before publishing. |
| 27 | **Fashion / Lookbook Studio** | You want an editorial lookbook → plan looks with garment notes, generate local 4:5 look illustrations labelled AI-generated and export a self-contained HTML lookbook; garment try-on is not applied yet. |
| 28 | **Campaign / Ad Studio** | You have a product brief → generate template-based copy drafts per channel (social, email, landing, video script) and export an HTML/JSON campaign pack; built from local templates, not an LLM. |
| 29 | **Exhibit Studio** | You run a small exhibit → add object photos with facts and sources, approve what may be published, synthesize labelled local guide narration and export a self-contained HTML exhibit page; the live 3D viewer is not applied yet. |
| 30 | **Shorts / Clip Studio** | You have a long video or audio file → mark clip moments with captions, export a JSON plan and SRT offline and render 9:16 MP4 clips when local ffmpeg is available; rendering is disabled honestly without ffmpeg. |
| 31 | **Live Show / Stream Studio** | You plan a live show → build a timed cue sheet with segments, overlay text and notes and export an HTML/JSON rundown; live switching and OBS/RTMP control are not applied yet. |
| 32 | **Venue Studio** | You want a guided space walkthrough → add ordered spots with local Imagine images, include an access note and export a self-contained walkthrough with Previous/Next and an accessible text version; true 360 capture/VR viewer are not applied yet. |
| 33 | **Puppet Theater / Kids Play Studio** | You want a gentle play for kids → pick from a built-in puppet cast, write short scenes with a moral and text sound cues and export a self-contained HTML play reader with a guardian note; no child voice or face cloning. |
| 34 | **Choreo / Dance Studio** | You want a dance routine sheet → build moves with counts, formations and instructions, see cumulative counts and BPM timing and export a self-contained HTML/JSON routine sheet; motion transfer is not applied yet. |

<p align="center">
  <img src="docs/assets/readme/studio-practice-review.jpg" alt="Practice review: That was strong, 4.1 / 5, evidence quotes, confidence and reflection" width="32%" />
  <img src="docs/assets/readme/studio-storybook-player.jpg" alt="Storybook player: illustrated child avatar, narrated bedtime story with highlighted words and Download story" width="32%" />
  <img src="docs/assets/readme/studio-memoir-chapter.jpg" alt="Memoir chapter: real recording badge, audio player, transcript, photo caption and a read-only family link" width="32%" />
</p>

## Other tools

These are not Avatar features: no persona, face or voice is involved. They are separate small tools
that live in the same local studio, store their data in the same folder and follow the same privacy
rules.

| # | Tool | Scenario |
| --- | --- | --- |
| 35 | **Curator Docent** | You run a museum or a venue and want guests to get answers on their own → you review and approve the facts the guide is allowed to use and put a QR code at the entrance; a guest scans it or walks up to a tablet, asks a question, and gets an answer only from the material you approved, with its source and an AI label. |
| 36 | **Care sessions** | You work in a care home or in care and want a calm activity with a resident → pick a topic such as childhood or family, and the app suggests questions; you can also bring a photo or a song, sit and talk together, and at the end get a short note for the next carer — the camera never records, and the conversation is not saved unless you choose to. |
| 37 | **Ask** | You have documents you need answers from → upload TXT, Markdown, PDF or PPTX files and ask questions; get grounded answers with clickable citations, sources, notes and reminders. |
| 38 | **Enhance** | You want an old or small photo sharper → upload it and pick Upscale ×2, Upscale ×4 or Sharpen & restore; the built-in Pillow pass or a local worker model gives a before/after preview and a PNG download — no cloud image service. |
| 39 | **Cutout** | You want a transparent PNG of a person or object → upload a photo and remove the background; the built-in Pillow cutout handles plain backdrops and a local worker handles complex photos. |
| 40 | **Clean** | You want cleaner audio or a quick karaoke-style split → upload WAV (or other audio with local ffmpeg), choose Reduce noise, Keep vocals (basic) or Remove center vocal (basic); the built-in local filter gives before/after players and a WAV download, labelled as a basic local filter. |
| 41 | **Sculpt** | You want a 3D-ish look from one photo → the built-in Pillow renderer makes a 2.5D turntable GIF offline (honestly labelled "not a 3D mesh"), or a local TripoSR worker makes a real GLB model when connected. |
| 42 | **Library** | You want one place for everything you made → browse clips, chats, notes, reminders, shares and receipts to replay, reuse, share, revoke or back up. |
| 43 | **Settings & Labs** | You want to tune the studio and its connections → adjust models, privacy, compliance, channels and security; connect MCP tools, webhooks, embeds and streaming helpers with honest Available / Needs helper / Contract only statuses. |

### Shared interfaces

Desktop and mobile responsive studio, installable PWA, public share pages, embeddable stage widget,
visitor kiosk and docent pages, stream overlay and export verification.

## Architecture

<p align="center">
  <picture>
    <source media="(max-width: 700px)" srcset="docs/assets/architecture/avatar-architecture-mobile.svg?v=22">
    <img src="docs/assets/architecture/avatar-architecture.svg?v=22" alt="Avatar architecture: Avatar Studio with all 26 Avatar Studios listed on the left (Stage & Play 7, Stories & Memory 6, Work, Learning & Commerce 8, Access & Trust 3, 3D & Venues 2). Centre top: one superbox holds Avatar Apps (Photo Clip, Talk & Play, Present, Imagine, Animate, Look, Sing, Sound) and Personas & Casting Room (Companion, Speaking Coach, Roleplay Partner, Character Builder). Centre below: Avatar API control plane with API services, Trust & egress gate, Local data in ~/.avatar, and Agent & external integrations. Right: Models & services with local worker models (faster-whisper large-v3, Qwen3-TTS CustomVoice and Base, Seed-VC, MuseTalk 1.5, ffmpeg, sd-turbo, LTX-Video, ACE-Step, Stable Audio Open, Qwen2.5-VL-3B, SD x4 upscaler, rembg u2net, demucs htdemucs, TripoSR, MockLLM, Ollama, llama.cpp, embeddings) and Cloud APIs with consent, allowlist and receipt." width="100%" />
  </picture>
</p>

## Quick start

The text studio runs on **Python 3.11+** and **Node.js 20+** — no GPU and no API key required (a
built-in demo model replies offline).

```powershell
git clone https://github.com/michaelatamuk/avatar.git
cd avatar

# Terminal 1 — backend (from the repo root)
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\avatar.exe serve          # http://127.0.0.1:8787  (API docs at /docs)

# Terminal 2 — web studio (from the repo root)
cd web
npm install
npm run dev                               # http://127.0.0.1:5173
```

Open **http://127.0.0.1:5173** — the first screen is the photo → clip flow. To serve the built studio
from one URL instead:

```powershell
cd web; npm run build
cd ..\backend; .\.venv\Scripts\avatar.exe serve --web-dist ..\web\dist
# open http://127.0.0.1:8787
```

On Windows, `.\install.ps1` from the repo root creates the venv, installs backend and web, builds
the studio and prints the start command (`-NoWeb` for API-only, `-Force` to recreate the venv).

### Connect a real model

Copy [`.env.example`](.env.example) to `.env` in the folder you start the backend from (for example
`backend/.env`), or set environment variables in that terminal:

```powershell
# OpenAI, DeepSeek, Qwen, OpenRouter, vLLM or any OpenAI-compatible endpoint
$env:AVATAR_LLM_PROVIDER = "openai"
$env:AVATAR_LLM_BASE_URL = "https://api.openai.com/v1"
$env:AVATAR_LLM_API_KEY  = "..."          # never commit this
$env:AVATAR_LLM_MODEL    = "gpt-4o-mini"

# ...or a local Ollama model
$env:AVATAR_LLM_PROVIDER = "ollama"
$env:AVATAR_LLM_BASE_URL = "http://127.0.0.1:11434/v1"
$env:AVATAR_LLM_MODEL    = "qwen2.5:7b"
```

## Optional helpers

| Setup | Extra install | What it unlocks |
| --- | --- | --- |
| **Text studio** | Python + Node only | Avatar Apps text chat, Present scripts, Practice, Ask, Memoir, Storybook text, Docent, Care, Library, Settings/Labs; demo model or your configured model |
| **+ Voice** | GPU worker (`worker/`, NVIDIA GPU recommended) | Spoken replies, live voice calls, preset voices, consented voice cloning, Storybook narration |
| **+ Video** | MuseTalk renderer (`deploy/setup-musetalk.sh`, ~5.5 GB weights) | Photo → lip-sync clips, Present previews/renders, chat video replies |
| **+ Images** | GPU worker image extra (`diffusers` + `torch`; SD-Turbo ~2 GB or SDXL / FLUX weights) | Imagine diffusion pictures (the built-in Pillow renderer works offline) |
| **+ Animation** | GPU worker `video` extra (`diffusers`, `torch`, `imageio-ffmpeg`; LTX-Video ~8 GB or Wan / SVD weights) | Animate image-to-video clips (the built-in Pillow + ffmpeg renderer works offline, GIF without ffmpeg) |
| **+ Vision (Look)** | GPU worker `vision` extra (`transformers`, `torch`, `torchvision`; Qwen2.5-VL-3B ~6–8 GB) or a local Ollama / llama.cpp vision endpoint | Real image questions and reading in Look (the built-in local inspector works offline) |
| **+ Singing** | GPU worker `sing` extra (`diffusers`, `torch`, `torchaudio`; ACE-Step ~8–12 GB VRAM) | Real sung vocals in Sing (the built-in local synth melody works offline; lip-sync clips need MuseTalk) |
| **+ Sound** | GPU worker `sound` extra (`diffusers`, `torch`, `soundfile`; Stable Audio Open ~6–8 GB VRAM) | Text-to-audio effects and ambience in Sound (the built-in local synthesizer works offline) |
| **+ Enhance / Cutout** | GPU worker `enhance` extra (`diffusers` upscaler) and `cutout` extra (`rembg`) | Neural upscaling/restoration and complex-photo background removal (Pillow upscale/cutout fallbacks work offline) |
| **+ Assistant tools** | Backend `agent` extra + OpenAI-compatible model | openJiuwen ReActAgent tools with on-screen approval cards |
| **Everything in Docker** | Docker Compose | API + built studio on `127.0.0.1:8787`; optional GPU worker profile |

### Add voice (optional GPU worker)

On the GPU machine, from `worker/`:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[all]"
$env:AVATAR_WORKER_TOKEN = "choose-a-long-random-token"
.\.venv\Scripts\avatar-worker.exe serve --device cuda
# health check: http://127.0.0.1:8793/health (token protected)
```

Local image generation for Imagine is included in `.[all]` (or `pip install -e ".[image]"`). The
worker serves `POST /v1/image` with diffusers; pick the model with
`AVATAR_WORKER_IMAGE_MODEL` (default `stabilityai/sd-turbo`, Apache-2.0; `black-forest-labs/FLUX.1-schnell`
for higher quality on 12–24 GB VRAM). Imagine only calls a loopback worker URL — without one it uses
the built-in local renderer. See [docs/guides/imagine.md](docs/guides/imagine.md).

Animate is included in `.[all]` (or `pip install -e ".[video]"`). The worker serves
`POST /v1/animate` with `AVATAR_WORKER_ANIMATE_MODEL` (default `Lightricks/LTX-Video`, ~8 GB VRAM;
`Wan-AI/Wan2.2-TI2V-5B` or `stabilityai/stable-video-diffusion-img2vid-xt` for other quality/size
trade-offs). See [docs/guides/animate.md](docs/guides/animate.md).

Look is included in `.[all]` (or `pip install -e ".[vision]"`). The worker serves `POST /v1/vision`
with `AVATAR_WORKER_VISION_MODEL` (default `Qwen/Qwen2.5-VL-3B-Instruct`). Alternatively point
`AVATAR_VISION_MODEL` and `AVATAR_VISION_BASE_URL` at a **loopback** Ollama or llama.cpp vision
endpoint — non-loopback URLs are ignored. See [docs/guides/look.md](docs/guides/look.md).

Sing is included in `.[all]` (or `pip install -e ".[sing]"`). The worker serves `POST /v1/sing`
with `AVATAR_WORKER_SING_MODEL` (default `ACE-Step/ACE-Step-v1-3.5B`, ~8–12 GB VRAM). Without the
worker, Sing renders a deterministic local synth melody so the app works offline. See
[docs/guides/sing.md](docs/guides/sing.md).

Sound is included in `.[all]` (or `pip install -e ".[sound]"`). The worker serves `POST /v1/sound`
with `AVATAR_WORKER_SOUND_MODEL` (default `stabilityai/stable-audio-open-1.0`). Without the worker,
Sound uses the built-in local synthesizer. See [docs/guides/sound.md](docs/guides/sound.md).

Enhance and Cutout work offline with Pillow. The worker extras `.[enhance]` (diffusers upscaler)
and `.[cutout]` (`rembg`) expose `POST /v1/enhance` and `POST /v1/cutout` for neural results; see
[docs/guides/enhance.md](docs/guides/enhance.md) and [docs/guides/cutout.md](docs/guides/cutout.md).

See [docs/guides/README.md](docs/guides/README.md) for the video renderer setup, Docker, packaging
and the full guide index.

## Docs

- [docs/guides/README.md](docs/guides/README.md) — setup guides for every helper and feature.
- [docs/subsystems/studios.md](docs/subsystems/studios.md) — Memoir, Storybook, Docent and Care.
- [docs/guides/imagine.md](docs/guides/imagine.md) — local-only image generation, worker models and reference photos.
- [docs/guides/animate.md](docs/guides/animate.md) — local-only image-to-video, motion presets and worker models.
- [docs/guides/look.md](docs/guides/look.md) — local-only image understanding, loopback vision endpoints and the local inspector.
- [docs/guides/sing.md](docs/guides/sing.md) — local-only songs, ACE-Step worker model, demo melody and lip-sync clips.
- [docs/guides/sound.md](docs/guides/sound.md) — local-only sound effects and ambience, worker model and built-in synth.
- [docs/guides/enhance.md](docs/guides/enhance.md) — local upscaling/restore, Pillow fallback and worker upscaler.
- [docs/guides/cutout.md](docs/guides/cutout.md) - local background removal, Pillow fallback and rembg worker.
- [docs/guides/music-video.md](docs/guides/music-video.md) - Music Video Studio scene board, local scene art and GIF/MP4 preview.
- [docs/guides/clean.md](docs/guides/clean.md) - local audio denoise, basic stereo separation and WAV downloads.
- [docs/guides/tabletop.md](docs/guides/tabletop.md) - local tabletop campaigns, dice, inventory and session notes.
- [docs/guides/storyboard.md](docs/guides/storyboard.md) - Storyboard Studio panels, local artwork and HTML/PDF exports.
- [docs/guides/archive.md](docs/guides/archive.md) - Family Archive photo shelf, labelled restore copies and slideshow exports.
- [docs/guides/audio-description.md](docs/guides/audio-description.md) - timed video description cues, SRT and local TTS narration track.
- [docs/guides/karaoke.md](docs/guides/karaoke.md) - synced LRC lyrics, basic stereo instrumental, LRC/SRT exports and consent scaffold.
- [docs/guides/sculpt.md](docs/guides/sculpt.md) - local 2.5D turntable preview, TripoSR worker `/v1/sculpt` and GLB downloads.
- [docs/guides/exhibit.md](docs/guides/exhibit.md), [shorts.md](docs/guides/shorts.md), [documentary.md](docs/guides/documentary.md), [visual-novel.md](docs/guides/visual-novel.md), [language.md](docs/guides/language.md) - exhibit shelf, clip plans, documentary treatment, visual novel, phrasebook decks.
- [docs/guides/briefing.md](docs/guides/briefing.md), [mediadesk.md](docs/guides/mediadesk.md), [access.md](docs/guides/access.md), [lookbook.md](docs/guides/lookbook.md), [campaign.md](docs/guides/campaign.md) - briefings, media ledger, easy-read pages, lookbooks, campaign copy drafts.
- [docs/guides/live-show.md](docs/guides/live-show.md), [venue.md](docs/guides/venue.md), [puppet.md](docs/guides/puppet.md), [choreo.md](docs/guides/choreo.md) - show rundowns, venue walkthroughs, puppet plays, dance routine sheets.
- [docs/subsystems/web-studio.md](docs/subsystems/web-studio.md) — the Living Studio shell, themes,
  bundle budget and accessibility.
- [docs/architecture.md](docs/architecture.md) — architecture walkthrough.
- [docs/design/studio-redesign-2026-execution.md](docs/design/studio-redesign-2026-execution.md) —
  the 255-slice redesign plan.
- [docs/design/avatar-studios-2026.md](docs/design/avatar-studios-2026.md) — the plan for Dub Studio,
  Lesson Studio and Podcast / Interview Studio.
- [docs/design/avatar-expansion-plan-2026.md](docs/design/avatar-expansion-plan-2026.md) — build plan
  for the next model abilities (Sound, Sculpt, Enhance, Clean, Edit, Watch, voice conversion and
  Wave 2 abilities such as Mirror, Capture, Restyle, Scribe, Cutout, Dress, Scan, Verify, Gesture
  and Revoice) plus the studios built on them.

## Development

```powershell
# Backend tests
cd backend; .\.venv\Scripts\python.exe -m pytest

# Web unit tests and end-to-end flows
cd web; npm test; npm run test:e2e
```

Avatar is a local-first studio: everything you create lives in your studio folder on your machine,
and nothing is shared unless you create a link, embed or channel yourself.
