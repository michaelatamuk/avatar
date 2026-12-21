# Avatar Wave 3 plan 2026 — presence, expression and creation polish

Companion to [avatar-expansion-plan-2026.md](avatar-expansion-plan-2026.md). Wave 1 and
Wave 2 build the model abilities and studios; **Wave 3 makes the existing Apps and Studios
feel alive, personal and finished**, without growing the top-level App list.

Status: **complete locally — 44 of 44 slices implemented locally and tested; deployment pending.** Batch 1 (10 slices) covers the capability registry, Diagram, Vector and Mix/Master cores with backend APIs, frontend Tools panels/tests, Imagine Diagram tab, Lookbook vector badge hook, and Podcast/Music Video Mix/Master hooks. Batch 2 (15 slices) covers Sketch (3), Erase (4), Relight (3), Voice Design / Direct (4) and Sense core heuristics (1) with backend services/routes, worker `/v1/erase` honest gate, frontend APIs/Tools panels/tests, Imagine Sketch and Remove tabs, Lookbook Relight card, Shorts/Documentary Erase cards, Persona/Casting Room Voice Design card and PracticeRoom Sense card, plus registry updates. Batch 3 (10 slices) covers Express (3), Gaze (2), the remaining Sense audio/face gates (2) and Duplex/Omni (3: worker `/v1/omni` gate plus backend turn-based STT + LLM + TTS sessions, Tools DuplexPanel and TalkView/PresentStudio hooks). Batch 4 (9 slices) completes Interpreter (4: worker `/v1/interpreter` honest gate, backend sessions/translation with configured non-mock LLM or labelled local phrase/echo fallback, Tools InterpreterPanel, Dub/Talk hooks) and Avatar 3D (5: worker `/v1/avatar3d` honest rig gate, backend static GLB via local TripoSR sculpt worker or honest 422, Tools Avatar3DPanel, Persona/Exhibit hooks, Present/Live Show disabled 3D avatar clip card). All worker-gated abilities (Sketch generation, Erase, Express, Gaze, Omni full-duplex, streaming Interpreter, rigged Avatar 3D and animated 3D avatar clips) stay honest without their optional local models and never fake output. Optional local engines (ControlNet Sketch, LaMa/ProPainter, IC-Light/SwitchLight, directed TTS, wav2vec2/MediaPipe, EMO/JoyVASA/Hallo, DeepVOG, Qwen-Omni/Moshi, SeamlessStreaming, PIFuHD/ECON/TeCH/SMPL-X) remain uninstalled optional follow-ups; secondary hooks not listed in the batch statuses remain optional polish.

## Goals

1. **Presence:** Talk & Play and Live Show feel like a conversation, not a request/response
   pipeline (duplex speech, voice direction, micro-expressions, gaze, live translation).
2. **Creation polish:** imagine/editing gains drawing, vector and diagram outputs; Present,
   Music Video, Campaign and Lookbook gain erasing, relighting and audio mastering.
3. **Coaching with evidence:** Practice, Care and Podcast get local affect/prosody/engagement
   signals with clearly labelled basic fallbacks.
4. **One frontier bet:** Avatar 3D grows from photo → turntable/GLB to a rigged 3D character,
   gated behind a viewer/export decision.
5. **No app sprawl:** every Wave 3 ability lands as a mode/tab inside an existing App, an
   Other tool, or a Studio feature. Top-level Apps stay capped at 9–10.

## Rules (same as Wave 1/2)

- Local-only by default; loopback worker; no cloud fallback; non-local worker URLs ignored.
- Every ability works without its heavy model: either a deterministic local fallback or an
  honest disabled state with the reason and what is needed.
- Heavy models are optional worker capabilities advertised via `/health`; UI hides or disables
  unavailable actions instead of faking output.
- Consent gates remain for voice cloning / voice conversion / likeness; synthetic media stays
  labelled and provenance-signed.
- Each slice ships: backend/worker + API + UI + backend/frontend tests + i18n (en/ru/zh where
  applicable) + plan-log update + deploy check.

## Abilities and slices (44 committed slices)

| # | Working title | What it adds | Local candidates (check licences) | Offline / missing-worker fallback | Folded into | Slices |
| --- | --- | --- | --- | --- | --- | --- |
| W3-A1 | **Diagram** | Text → structured diagrams, flowcharts, mind maps, infographics | Deterministic SVG/HTML layout; LLM optional for structure | Local template renderer works with no model | Imagine Diagram tab, Lesson, Present, Briefing | 3 |
| W3-A2 | **Vector** | Text/photo → editable SVG icons, logos, spot illustrations | Deterministic SVG templates + LLM SVG code path; StarVector/OmniSVG optional | Template SVG icons/shapes | Imagine Vector tab, Campaign, Lookbook | 3 |
| W3-A3 | **Mix / Master** | Loudness normalisation, limiter, simple mastering presets | ffmpeg `loudnorm`/filters; Matchering/DeepAFx optional | ffmpeg loudness/peak normalisation labelled basic | Music Video, Sing, Podcast, Present | 3 |
| W3-A4 | **Relight** | Portrait/product relighting to match a scene or mood | IC-Light / SwitchLight optional worker | Pillow brightness/colour-grade presets labelled basic | Imagine, Campaign, Lookbook, Present | 3 |
| W3-A5 | **Sketch** | Sketch/lineart-conditioned image generation inside Imagine | SD + ControlNet Scribble/Lineart via existing Imagine worker | Show cleaned sketch preview; generation disabled with note | Imagine Sketch tab | 3 |
| W3-A6 | **Erase** | Image/video object removal and inpainting | LaMa/ControlNet inpaint (image); ProPainter/E2FGVI (video) optional worker | Image: honest disabled unless local inpaint worker; no fake erase | Imagine/Edit Remove mode, Shorts, Documentary | 4 |
| W3-A7 | **Voice Design / Direct** | Described voices, per-line acting/direction, multi-speaker dialogue TTS | Kokoro (CPU), local multi-speaker TTS / F5-TTS / Spark-TTS / Dia optional | Existing preset/clone TTS; direction ignored with visible note | Casting Room voice tab, Present, Audio books, Sing | 4 |
| W3-A8 | **Express** | Audio-driven full-face emotion, micro-expressions, gaze beyond lips | EMO / local expression model / JoyVASA / Hallo optional worker | Existing MuseTalk lip-sync only + note | Present, Talk video replies, Music Video | 3 |
| W3-A9 | **Gaze** | Eye-contact/gaze redirection for presenter clips | DeepVOG-style / gaze-correction optional worker | Disabled with honest note | Present, Talk video replies | 2 |
| W3-A10 | **Sense** | Voice emotion/prosody + face/posture/eye-contact signals | wav2vec2 emotion, MediaPipe blendshapes optional worker | Transcript heuristics only, marked basic | Practice coach, Care sessions, Podcast insights | 3 |
| W3-A11 | **Duplex / Omni** | Full-duplex speech-to-speech conversation with interruptions | Qwen2.5-Omni / Qwen3-Omni / MiniCPM-o / Moshi optional | Existing STT + LLM + TTS pipeline with latency note | Talk & Play live calls, Live Show | 4 |
| W3-A12 | **Interpreter** | Streaming speech-to-speech translation / bilingual mode | SeamlessStreaming / quantized Omni optional | Existing Dub pipeline (STT + LLM + TTS) with latency note | Dub live mode, Talk & Play | 4 |
| W3-A13 | **Avatar 3D** | Single-photo 3D head/body + rig, GLB export | PIFuHD/ECON/TeCH/SMPL-X fitting optional; Sculpt/TripoSR first | Static Sculpt GLB/preview only + note | Casting Room, Exhibit, Live Show, VR calls | 5 |

**Total committed: 44 slices.** (3+3+3+3+3+4+4+3+2+3+4+4+5.)

## Research gate — not committed as slices

**Sign / Lip-reading / World models:** research-grade and vocabulary-limited; no reliable open
local models with clear licences. Keep as exploratory notes in Access Studio only; captions and
transcripts stay primary. Revisit only when credible local models exist.

## Phases and build order

### Phase 0 — foundation (1 slice, included in Phase 1 batch)
- Capability registry entries + worker `/health` flags for all Wave 3 optional engines.
- Common "needs local worker" UI state and docs/test helpers; no new top-level Apps.

### Phase 1 — cheap, CPU-first wins (10 slices to start)
1. Capability registry/foundation (above).
2. Diagram: deterministic SVG/HTML renderer + API + Imagine Diagram tab + Lesson/Present/Briefing hooks (3).
3. Vector: template SVG generator + API + Imagine Vector tab + Campaign/Lookbook hooks (3).
4. Mix/Master: ffmpeg loudness/preset service + API + Music Video/Podcast/Present hooks (3).

First batch is deliberately model-free: works on CPU in demo, no heavy downloads, strong visual
payoff, and proves the Wave 3 contracts before GPU work begins.

### Phase 2 — Imagine creation modes (10 slices)
- Sketch (3), Erase image/video (4), Relight (3): worker-gated with honest fallbacks and
  consistent modes inside Imagine/Edit plus Shorts/Documentary/Campaign/Lookbook hooks.

### Phase 3 — voice, presence and live translation (14 slices)
- Voice Design / Direct (4), Express (3), Gaze (2), Duplex/Omni (4), Interpreter (4).
- Order: Voice Design first (CPU Kokoro path), then Express/Gaze on Present, then Duplex and
  Interpreter in Talk & Play / Live Show / Dub. Existing pipelines stay as fallback.
- Consent/voice-owner checks and AI labels are acceptance criteria, not follow-ups.

### Phase 4 — coaching signals (3 slices)
- Sense in Practice feedback, Care session notes (non-clinical, labelled), Podcast delivery
  insights; transcript-only fallback always available.

### Phase 5 — Avatar 3D frontier (5 slices)
- Prerequisite: Sculpt/TripoSR installed and verified; decide viewer/export target
  (browser GLB viewer vs turntable + GLB download).
- Slices: 3D head from photo, rig/animation hook, Present/Live Show clip driver, Exhibit/Casting
  Room viewer, export/share pipeline with provenance.

### Phase 6 — research gate
- Sign / lip-reading / world models: no committed slices; quarterly review of local model
  availability and licences.

## Slice estimates by phase

| Phase | Slices | GPU need |
| --- | --- | --- |
| Phase 0+1 Diagram/Vector/Mix+foundation | 10 | none |
| Phase 2 Sketch/Erase/Relight | 10 | Imagine/worker optional |
| Phase 3 Voice/Express/Gaze/Duplex/Interpreter | 14 (split 4+7+3 into batches) | 8–16 GB optional |
| Phase 4 Sense | 3 | CPU heuristics first |
| Phase 5 Avatar 3D | 5 | 8–16 GB optional |
| **Total** | **44** | |

## First 10-slice batch (ready to start after Wave 2)

1. Wave 3 capability registry + honest worker-gated UI foundation.
2–4. Diagram core (renderer/API), Imagine Diagram tab, Lesson/Present/Briefing hooks.
5–7. Vector core (template SVG/API), Imagine Vector tab, Campaign/Lookbook hooks.
8–10. Mix/Master core (ffmpeg loudness/presets/API), Music Video/Podcast hooks, Present hook.

Acceptance for the batch: all tests green, `tsc` clean, web+backend deployed, every new action
works offline with the deterministic fallback, and docs/README explain what needs a local worker.

Batch 1 status: **implemented locally (tests + `tsc` green; deploy pending).** Backend services
`wave3.py`, `diagram.py`, `vector.py`, `mix_master.py` back `GET /api/wave3/info`,
`/api/diagram/*`, `/api/vector/*` and `/api/mix-master/*`. Frontend adds `api/wave3.ts`,
`api/diagram.ts`, `api/vector.ts`, `api/mixMaster.ts`, Tools panels `DiagramPanel`,
`VectorPanel`, `MixMasterPanel`, Imagine's Diagram tab, Lookbook's vector badge card, and
Podcast/Music Video Mix/Master cards. Diagram and Vector need no worker; Mix/Master needs local
ffmpeg and returns an honest 422 (and disabled UI state) when it is missing. Secondary hooks
(Lesson/Present/Briefing, Campaign, Present) and optional LLM/StarVector/Matchering engines are
follow-ups, not faked.

Batch 2 status: **implemented locally (tests + `tsc` green; deploy pending).** Backend services
`sketch.py`, `erase.py`, `relight.py`, `voice_design.py` and `sense.py` back
`/api/sketch/*`, `/api/erase/*`, `/api/relight/*`, `/api/voice-design/*` and `/api/sense/*`;
the registry (`/api/wave3/info`) now advertises Sketch, Erase, Relight, Voice Design and Sense.
Sketch cleans sketches to a real local Pillow lineart preview under `~/.avatar/sketch` and keeps
generation honestly disabled/422 until a local sketch/ControlNet worker exists. Erase is
worker-gated for LaMa/ProPainter with honest 422 and worker `/v1/erase` honest 503, never faking
erasure. Relight stores real Pillow-colour-graded PNGs under `~/.avatar/relight`. Voice Design
saves local described-voice designs without model weights and renders local TTS WAVs under
`~/.avatar/voice-design` with direction ignored and noted honestly. Sense returns deterministic
basic transcript heuristics labelled "Basic transcript heuristics". Frontend adds Tools panels
`SketchPanel`, `ErasePanel`, `RelightPanel`, `VoiceDesignPanel`, `SensePanel`, Imagine Sketch and
Remove tabs, Lookbook Relight card, Shorts/Documentary Erase cards, Persona voice-design card and
PracticeRoom Sense card. Tests: `backend/tests/test_wave3_batch2.py`, worker API erase tests and
`web/src/views/tools/Wave3Batch2.test.tsx`.

Batch 3 status: **implemented locally (tests + `tsc` + ruff green; deploy pending).** Express
(`services/express.py`, `GET /api/express/info`, `POST /api/express/clips`, worker `/v1/express`)
and Gaze (`services/gaze.py`, `GET /api/gaze/info`, `POST /api/gaze/clips`, worker `/v1/gaze`)
are honest worker-gated gates (422 + no fake output; worker 503) advertising the optional
`express`/`gaze` capabilities and config fields. Sense adds `POST /api/sense/analyze-audio` and
`POST /api/sense/analyze-face` honest gates ("needs local audio emotion/prosody worker" /
"needs local face-signals worker", no fake scores), an expanded `/api/sense/info` with
per-capability availability, Tools SensePanel audio/face uploads and compact basic Sense cards in
Care Runner and Podcast Studio on top of the existing PracticeRoom card. Duplex/Omni
(`services/duplex.py`, `GET /api/duplex/info`, `POST /api/duplex/sessions`,
`POST /api/duplex/sessions/{id}/turn`, turn audio GET, worker `/v1/omni`) stores short sessions
under `~/.avatar/duplex`, uses the local STT (worker) + configured LLM + TTS (worker) pipeline
with honest turn-based latency notes and text-only fallback when TTS is unavailable, and never
fakes full-duplex audio. Frontend adds `api/express.ts`, `api/gaze.ts`, `api/duplex.ts`,
`api/sense.ts` expansions, Tools `ExpressPanel`, `GazePanel`, `DuplexPanel`, a compact
Express/Gaze card in Present Studio and a compact turn-based duplex box in TalkView. Tests:
`backend/tests/test_wave3_batch3.py`, worker API express/gaze/omni gate tests and
`web/src/views/tools/Wave3Batch3.test.tsx`; unused optional engines (EMO/DeepVOG/Omni) remain
uninstalled and are never faked.

Batch 4 status: **implemented locally (tests + `tsc` + ruff green; deploy pending) — Wave 3 is
44/44 slices complete locally.** Interpreter (`services/interpreter.py`, `GET /api/interpreter/info`,
`POST/GET /api/interpreter/sessions`, `GET /api/interpreter/sessions/{id}`,
`POST /api/interpreter/sessions/{id}/translate`, worker `/v1/interpreter` honest streaming gate)
stores short sessions under `~/.avatar/interpreter`, validates languages/text/turn limits, and
translates through the configured non-mock LLM when available or a deterministic clearly-labelled
local phrase/echo fallback with an honest note; `/api/interpreter/info` reports streaming worker
availability and the local Dub pipeline (STT + LLM + TTS) audio-fallback note with a latency
caveat. Avatar 3D (`services/avatar3d.py`, `GET /api/avatar-3d/info`, `GET/POST /api/avatar-3d/models`,
worker `/v1/avatar3d` honest rig gate) reports local Sculpt/TripoSR and rigged avatar-3d worker
availability plus viewer/export limits; uploads use `sculpt_service.create_model(mode='model')` to
return a real local GLB record stored under `~/.avatar/avatar-3d` referencing the GLB/preview, or
return an honest 422 ("needs local TripoSR sculpt worker") with no fake model or stored record.
The Wave 3 registry (`/api/wave3/info`) now advertises `interpreter` (`worker_required: true`,
`fallback_available: true`) and `avatar3d` (`worker_required: true`, sculpt/rigged availability
flags) with honest notes. Frontend adds `api/interpreter.ts`, `api/avatar3d.ts`, Tools
`InterpreterPanel` and `Avatar3DPanel` (mounted on `/tools`), compact `InterpreterPanel` hooks in
Dub Studio and TalkView, compact `Avatar3DPanel` hooks in PersonaView Look & voice and Exhibit
Studio, and a compact disabled "3D avatar clip" card (`Avatar3DClipCard`) in Present Studio and
Live Show Studio driven by `/api/avatar-3d/info`. Tests: `backend/tests/test_wave3_batch4.py`,
worker `/v1/interpreter` and `/v1/avatar3d` gate tests, and
`web/src/views/tools/Wave3Batch4.test.tsx`; batch 1/2 registry expectations updated for the final
13 Wave 3 capabilities. Honest model limits: streaming Interpreter (SeamlessStreaming/quantized
Omni), rigged/animated Avatar 3D (PIFuHD/ECON/TeCH/SMPL-X), Duplex/Omni full-duplex,
Express (EMO), Gaze (DeepVOG) and the other worker-gated abilities remain disabled without their
optional local engines and never fake output.

### Local heavy-worker package 1 (installed on the demo GPU worker)

The first optional-model package is now installed in the demo GPU worker and wired end to end
(loopback only, honest 503/422 errors when a model or input mask is missing):

- **TripoSR** (`stabilityai/TripoSR`, checkpoint cached) via a `third_party/TripoSR` checkout plus
  a CPU marching-cubes shim for `torchmcubes`; `/v1/sculpt` returns real GLB models (used by
  Sculpt, Exhibit, Persona figurines and Avatar 3D model creation).
- **OCR**: `rapidocr` (PP-OCR ONNX) + `pypdfium2` for PDF page rendering; worker `/v1/ocr` reads
  images and PDFs, and `wave2_light.scan_document` sends image/PDF uploads to the local OCR worker
  before raising the honest gate. All Scan endpoints in Studios/Media Desk now pass `settings`.
- **MediaPipe FaceLandmarker** (`mediapipe==0.10.21`, `face_landmarker.task` cached): worker
  `/v1/sense/face` returns face presence, blendshape smile/blink/brow/jaw summaries, head-pose and
  eye-contact proxy heuristics; Sense face analysis and Mirror tracking call it when available.
- **Audio emotion/prosody**: `superb/wav2vec2-base-superb-er` audio-classification plus numpy
  energy/pitch/silence prosody on worker `/v1/sense/audio`; surfaced in SensePanel and Practice/
  Care/Podcast hooks.
- **Erase (images)**: `simple-lama-inpainting` (LaMa TorchScript) on worker `/v1/erase`; requires a
  white mask image, stores PNG results under `~/.avatar/erase/images` with list/preview/download
  endpoints. Video removal (ProPainter) stays an honest gate.
- **Sketch**: diffusers `ControlNetModel` (`lllyasviel/control_v11p_sd15_lineart`) +
  `stable-diffusion-v1-5/stable-diffusion-v1-5` on worker `/v1/sketch`; backend stores renders under
  `~/.avatar/sketch/renders` with preview/download endpoints.
- **SeamlessM4T v2** (`facebook/seamless-m4t-v2-large`, fp16): worker `/v1/translate` now uses
  `AutoProcessor` + `SeamlessM4Tv2Model` with ISO-to-Seamless language mapping instead of a generic
  translation pipeline. (`sentencepiece==0.2.0` + `protobuf==4.25.9` are required so MediaPipe and
  sentencepiece can coexist.)

### Local heavy-worker package 2 (installed on the demo GPU worker)

A second package replaces several honest gates with real local engines (loopback only, explicit
heuristic labels where a research model is not used):

- **Clean**: `demucs` `htdemucs` separation/denoise on `/v1/clean` (previously gated off).
- **Revoice / voice conversion**: worker backend `pipeline` = local faster-whisper STT +
  Qwen3-TTS Base voice cloning with the uploaded reference sample (replaces the unavailable
  Seed-VC integration; labelled as STT + cloned TTS voice conversion).
- **Voice Design direction**: acting directions are sent as short style instructions to
  Qwen3-TTS CustomVoice (`instruct`); `direction_applied: true` with the instruction echoed.
- **Mirror / Sense body**: MediaPipe HandLandmarker + PoseLandmarker alongside FaceLandmarker;
  pose landmarks, hand presence and body keypoints are returned and shown in Mirror.
- **Verify**: local AI-generated image classifier (`Organika/sdxl-detector`) on worker
  `/v1/verify/image`; adds an `ai_detector` check to `/api/verify/media` and Media Desk when the
  worker is available (explicitly labelled classifier heuristic, not forensic proof).
- **Language pronunciation**: worker `/v1/pronounce` uses wav2vec2 phoneme CTC
  (`facebook/wav2vec2-lv-60-espeak-cv-ft`) + dictionary phonemes (cmudict + ARPAbet-to-IPA) with
  edit-distance scoring; `/api/language/.../pronunciation-audio` prefers phoneme scoring when
  available and falls back to text similarity.
- **Scribe audio / diarization**: worker `/v1/diarize` uses faster-whisper segments + SpeechBrain
  ECAPA speaker embeddings + cosine clustering; new `POST /api/scribe/audio` and Tools Scribe audio
  upload.
- **AI Restyle video**: worker `/v1/restyle` applies frame-wise diffusers sd-turbo img2img +
  ffmpeg encode (labelled with temporal-flicker note); new `POST /api/restyle/clips/ai` and Tools
  panel AI restyle controls, while the ffmpeg colour presets stay as before.
- **Dress try-on heuristic**: worker `/v1/dress` uses rembg garment cutout + MediaPipe pose
  placement (geometric overlay, not neural IDM-VTON/CatVTON); `/api/dress/tryons` now stores and
  serves PNG results with list/preview/download endpoints.
- **Interpreter (utterance-level)**: worker `/v1/interpreter` now serves SeamlessM4T v2 text and
  speech translation (`mode: speech-utterance`), and the backend session translate uses the local
  worker model before falling back to the configured LLM/phrasebook (still explicitly not live
  streaming).
- **Preload**: `AVATAR_WORKER_PRELOAD_EXTENDED=1` warm-loads the optional engines in the worker
  background warmup thread so first requests are faster.

- **Express / Gaze (local heuristic warps)**: worker `/v1/express` animates a photo or clip with
  audio-driven mouth/jaw movement, smile/frown corners and periodic blinks (MediaPipe landmarks +
  OpenCV + ffmpeg); worker `/v1/gaze` warps the iris/eye region toward camera/center/left/right/
  up/down using MediaPipe iris landmarks. Results are stored under `~/.avatar/express` and
  `~/.avatar/gaze` with list/preview/download endpoints, explicitly labelled geometric heuristics
  (not EMO/DeepVOG neural models).

### Local heavy-worker package 3

A third package closes most remaining gates with real local heuristics/models and explicit notes:

- **Video erase (ProPainter + LaMa fallback)**: worker `/v1/erase/video` prefers local ProPainter
  optical-flow inpainting (`third_party/ProPainter`, RAFT flow completion + ProPainter fp16, static
  white mask image) and reports `X-Erase-Method: propainter`; if ProPainter is missing or fails it
  falls back to per-frame SimpleLama (up to 72 frames at 12 fps) with ffmpeg encoding. Backend
  `POST /api/erase/videos` accepts `mask`, stores MP4 under `~/.avatar/erase/videos`, serves
  list/preview/download and labels the actual method honestly (silent output).
- **Video Verify detector**: worker `/v1/verify/video` samples up to 3 frames with ffmpeg and
  classifies them with the local AI-image detector; `/api/verify/media` now adds `ai_detector`
  checks for videos as well as images (classifier heuristic, not forensic proof).
- **Capture 3D reconstruction (COLMAP sparse + depth fallback)**: worker
  `/v1/capture/reconstruct` first tries local pycolmap sparse SfM (SIFT features, exhaustive
  matching, incremental mapping) when 2+ photos register enough points, returning a colored point
  cloud GLB (`X-Capture-Method: colmap-sfm`). Otherwise it loads Depth Anything V2
  (`depth-anything/Depth-Anything-V2-Small-hf`), unprojects up to 6 photos into colored depth point
  clouds arranged around a circle and exports GLB via trimesh (`X-Capture-Method: depth-cloud`).
  Backend `capture_service` stores `reconstruction.glb` per space with the actual method/label/note
  and exposes `POST /api/capture/spaces/{id}/reconstruct` +
  `GET /api/capture/spaces/{id}/reconstruction`; no dense mesh or Gaussian splatting.
- **Avatar 3D 2.5D clip heuristic**: worker `/v1/avatar3d` now animates a portrait (30 frames,
  12 fps) with gentle head sway and periodic blinks using MediaPipe landmarks + OpenCV + ffmpeg;
  `POST /api/avatar-3d/clips` stores MP4 under `~/.avatar/avatar-3d/clips` with preview/download;
  labelled 2.5D heuristic, not a rigged 3D mesh (PIFuHD/ECON/TeCH/SMPL-X).
- **Omni turn-based model**: Qwen2.5-Omni-7B weights are cached on the worker; worker `/v1/omni`
  answers text or audio turns with the local model (`return_audio=False`) via qwen-omni-utils;
  backend Duplex uses the Omni reply when available and still labels it turn-based, not
  full-duplex streaming (TTS audio is still synthesized locally by the voice worker).
- **Gesture heuristic**: worker `/v1/gesture` animates a single photo with MediaPipe Pose landmarks
  driving an OpenCV arm/body warp plus audio-envelope motion and ffmpeg encoding (12 fps, up to 6 s
  with audio, 2 s silent). Backend `/api/gesture/clips` now stores real local clips when the worker
  capability is available and labels them as a 2D heuristic, not neural EMAGE/TalkSHOW.
- **Phoneme scoring normalisation**: phoneme tokens are mapped to coarse IPA vowel classes with
  diphthong collapse and length marks stripped (ɹ→r, ɡ→g) before edit-distance scoring, reducing
  false mismatches while still flagging missing or substituted sounds.

### Local heavy-worker package 5

- **IC-Light SD1.5 neural relight**: the IC-Light offset checkpoint (`iclight_sd15_fc.safetensors`,
  1.7 GB) is installed under `third_party/IC-Light/models` and merged onto the cached
  `stable-diffusion-v1-5/stable-diffusion-v1-5` base UNet by `worker/src/avatar_worker/relight_engine.py`.
  Worker `POST /v1/relight` runs a local img2img pass conditioned on the image latent (preset prompt
  mapping for warm/cool/golden/soft-studio/noir; returns PNG + `X-Relight-Method: iclight`).
  Backend `relight_service` prefers this local worker when `/health` advertises `relight` and
  honestly falls back to the deterministic Pillow colour grade with a recorded fallback note; records
  include `method` (`iclight` / `pillow-grade`) and the prompt, visible in the existing Relight UI.
  On the demo worker the first call loaded the model + rendered in 12.4 s (0.5 s warm) and returned a
  755 KB PNG; no cloud call is made.

Still honest gates (research stacks not installed): neural EMO/JoyVASA/Hallo expression, DeepVOG
gaze, IDM-VTON/CatVTON video try-on, SwitchLight relighting (IC-Light SD1.5 is available),
full-duplex streaming Omni (turn-based Omni is available), live streaming SeamlessStreaming
(utterance-level SeamlessM4T is available), rigged 3D mesh animation (2.5D landmark animation is
available), Gaussian splatting (COLMAP sparse SfM and depth point-cloud GLB are available), neural
EMAGE/TalkSHOW gesture models (the local landmark warp is available), and neural phoneme assessment
beyond the heuristic.

## Open decisions before Phase 2/3/5

- Model licences: Kokoro, local multi-speaker TTS, F5-TTS, Qwen-Omni, SeamlessStreaming, IC-Light,
  ProPainter, PIFuHD/ECON/TeCH — record licence notes before recommending weights.
- Avatar 3D viewer/export target and GB budget for a browser GLB viewer. (Wave 3 local delivery
  keeps static GLB download + source-portrait preview; a live rigged viewer and animated 3D avatar
  clips stay honestly disabled until a local avatar-3d worker exists.)
- Where Sense signals appear: avoid clinical claims in Care; label everything as heuristic.
- Keep Apps hub at 9–10; all Wave 3 modes live inside existing Apps/Studios.
