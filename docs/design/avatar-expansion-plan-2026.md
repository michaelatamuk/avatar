# Avatar expansion plan: new model abilities, apps and studios

Status: **implemented with honest boundaries — Wave 3 complete locally at 44/44 slices (deployment
pending)** — see "Already built" and "Build progress" below for what shipped (26/26 studios
available, 9 Apps, 9 Other tools). Worker-gated Wave 2/3 abilities (Interpreter streaming, Duplex/Omni
full-duplex, Express, Gaze, Erase, Sketch generation, rigged Avatar 3D and animated 3D avatar clips,
etc.) stay honest without their optional local models and never fake output; optional engines that
are not installed remain follow-ups.

Date: 20 December 2026.

This plan captures the expansion discussion after Imagine, Animate, Look and Sing shipped. It is
the source of truth for the next abilities and studios. Each item lists the new model type, the
local-only model candidates, the offline fallback, API/worker shape, UI integration and
acceptance checks.

## What is already built

### Avatar Apps (9)

| App | Route | Model family | Local-only behaviour |
| --- | --- | --- | --- |
| Photo Clip | `/present/quick` | TTS + MuseTalk lip-sync | Optional local worker; text/demo fallbacks |
| Talk & Play | `/talk` | LLM + memory + TTS + STT + lip-sync | Local LLM or configured model; voice/video worker optional |
| Imagine | `/imagine` | Diffusion text-to-image / image-to-image | Loopback worker `/v1/image`; built-in Pillow renderer; non-local worker ignored |
| Animate | `/animate` | Diffusers image-to-video | Loopback worker `/v1/animate`; built-in Pillow + ffmpeg MP4 (GIF without ffmpeg) |
| Look | `/look` | Vision-language (VLM) | Persona-first; worker `/v1/vision`, loopback vision endpoint, built-in Pillow inspector |
| Sing | `/sing` | Music generation (ACE-Step) | Loopback worker `/v1/sing`; built-in local synth melody WAV; lip-sync clip via MuseTalk |
| Sound | `/sound` | Text-to-audio / sound effects | Loopback worker `/v1/sound`; built-in deterministic local synthesizer WAV |
| Present | `/present` | TTS + lip-sync + render queue | Local worker or preview fallback; signed provenance |
| Personas & Casting Room | `/personas/...` | Identity layer (photo, voice, memory, roles) | Local SQLite/media |

### Avatar Studios (6)

Practice Studio, Storybook Studio, Memoir Studio, Dub Studio, Lesson Studio,
Podcast / Interview Studio (`/studios/...`).

### Other tools (9)

Curator Docent, Care sessions, Ask, Enhance, Cutout, Clean, Sculpt, Library, Settings & Labs (`/tools`). They do
not use a persona, face or voice; they share local storage, LLM, search, shares, trust and
settings. Enhance (`/enhance`) and Cutout (`/cutout`) run Pillow fallbacks offline and use optional
local workers (`/v1/enhance`, `/v1/cutout`) for neural results.

### Build progress

- Wave 2 first slice batch (done): Scribe core (rule-based speaker labels + chapters) with Podcast episode scribe endpoint; Verify core (local metadata/marker/SHA-256 media checks); Scan core (local TXT/MD/CSV/DOCX extraction, honest OCR-worker gate for images/PDF); Revoice core (consent-gated speech conversion through local worker, stored WAV). UI panels added: Podcast Scribe speakers/chapters; public Verify page local media check; Tools Scan document panel; Dub Revoice speech panel.
- Wave 2 studio integrations batch (done): Briefing Studio Scribe (`POST /api/briefing/projects/{id}/scribe`) and document Scan (`POST /api/briefing/projects/{id}/scan`) filling/replacing the transcript; Shorts Studio Scribe chapters/speakers (`POST /api/shorts/projects/{id}/scribe`); Documentary Studio Scribe from sources/notes (`POST /api/documentary/projects/{id}/scribe`); Access Studio document Scan (`POST /api/access/projects/{id}/scan`) updating source text; Media Desk stored-file local media Verify added to `POST /api/provenance/records/{id}/verify`; Tools page cards plus mounted Scan, Verify media, Revoice speech and Scribe text panels under `/tools`. Remaining Wave 2 work: optional local workers for acoustic diarization, image/PDF OCR, forensic detectors and Seed-VC/RVC revoice, plus deeper per-studio reuse (Language, Live Show, Provenance Scribe/Scan) and Wave 3 candidates.
- Wave 2 studio integrations batch 3 (done): Live Show Studio Scribe from cue segments/notes (`POST /api/live-show/projects/{id}/scribe`) storing `scribe`; Access Studio Scribe from source text (`POST /api/access/projects/{id}/scribe`); Venue Studio document Scan filling/replacing intro with scan preview (`POST /api/venue/projects/{id}/scan`); Documentary Studio document Scan adding/replacing a labelled research-note source (`POST /api/documentary/projects/{id}/scan`); Visual Novel Studio Scribe joining scene speaker/text (`POST /api/visual-novel/projects/{id}/scribe`); Puppet Theater Studio Scribe using cast names (`POST /api/puppet/projects/{id}/scribe`); Choreo Studio Scribe from moves/notes (`POST /api/choreo/projects/{id}/scribe`); Language Studio deterministic typed-text pronunciation check with honest no-audio caveat (`POST /api/language/decks/{id}/phrases/{phrase_id}/pronunciation`, stored on the phrase); Podcast Studio mounts the existing RevoicePanel in a compact "Revoice a guest clip" details card; Media Desk document Scan suggests record fields (title/source/notes excerpt) without creating a record (`POST /api/provenance/scan`). Shared `ScribeSummary` component renders speaker/chapter results across studios. Remaining Wave 2 work: optional local workers for acoustic diarization, image/PDF OCR, forensic detectors, Seed-VC/RVC revoice and wav2vec2 phoneme pronunciation scoring, plus further per-studio reuse and Wave 3 candidates.
- Wave 2 studio integrations batch 4 (done): Tabletop Studio Scribe from campaign notes/log (`POST /api/tabletop/campaigns/{id}/scribe`) storing `scribe` with UI display; Live Show Studio document Scan filling/replacing the show intro with preview (`POST /api/live-show/projects/{id}/scan`); Choreo Studio Scan filling/replacing routine notes (`POST /api/choreo/projects/{id}/scan`); Puppet Theater Studio Scan filling/replacing play notes (`POST /api/puppet/projects/{id}/scan`); Visual Novel Studio Scan filling/replacing story notes (`POST /api/visual-novel/projects/{id}/scan`); Campaign Studio Scan filling/replacing the brief key message (`POST /api/campaign/projects/{id}/scan`); Lookbook Studio Scan filling/replacing the intro (`POST /api/lookbook/projects/{id}/scan`); Lookbook look Cutout running the local Cutout service on the look image or an uploaded photo and storing `cutout_url`/`cutout_label` (`POST /api/lookbook/projects/{id}/looks/{look_id}/cutout`); Media Desk scan-to-record creating a ledger record with title from filename, source "scanned document" and extracted notes (`POST /api/provenance/records/from-scan`); Audio Description Studio Scan storing `scan` and filling project notes/title when appropriate (`POST /api/audio-description/projects/{id}/scan`). Remaining Wave 2 work: optional local workers for acoustic diarization, image/PDF OCR, forensic detectors, Seed-VC/RVC revoice and wav2vec2 phoneme pronunciation scoring, plus further per-studio reuse and Wave 3 candidates.
- Wave 2 core batch 5 (done): Mirror core (`GET /api/mirror/info`, `POST /api/mirror/analyze`) with local ffmpeg frame sampling via Look, frame-difference motion score and changed-pixel bbox summary, plus honest note that real-time face/hand tracking needs a local MediaPipe/worker and Tools "Mirror motion check" panel; Gesture core (`GET /api/gesture/info`, `POST /api/gesture/clips`) worker-gated with optional worker `/v1/gesture` checking gesture module availability and returning honest 503 when not installed (no fake body motion), Tools panel with disabled state; Capture core (`GET /api/capture/info`, `POST /api/capture/spaces` up to 6 photos, `GET /api/capture/spaces`, `GET /api/capture/spaces/{id}/page`) storing under `~/.avatar/capture` and rendering a self-contained HTML 360-style photo tour with Next/Prev and clear "360 photo tour fallback, not 3D reconstruction" note, Tools panel upload/list/open; Restyle core (`GET /api/restyle/presets`, `POST /api/restyle/clips`, `GET /api/restyle/clips/{id}`) with warm/cool/noir presets applied by local ffmpeg (honest 422 without ffmpeg, labelled local colour filter not AI model restyle), Tools panel with result video and download; Dress core (`GET /api/dress/info`, `POST /api/dress/tryons`) honest 422 "needs local try-on worker" with no fake try-on and no records created, Tools panel disabled/notice; Language Studio roleplay (`POST /api/language/decks/{id}/roleplay`, `POST /api/language/decks/{id}/roleplay/turn`) using the configured LLM when non-mock or a deterministic labelled scripted fallback, with roleplay transcript UI; Language Studio audio pronunciation check (`POST /api/language/decks/{id}/phrases/{phrase_id}/pronunciation-audio`) transcribing through local `voice.transcribe` (Depends(get_voice), 503 when STT unavailable), normalized text-similarity score with honest not-phoneme-level note, and phrase audio upload/result UI; mounted RevoicePanel compact cards in Live Show Studio ("Revoice a host clip"), Shorts Studio ("Revoice a short clip") and Documentary Studio ("Revoice a narration clip"). Remaining Wave 2 work: optional local workers/models for MediaPipe face/hand tracking, real body-motion gesture generation, try-on workers (IDM-VTON/CatVTON), neural video restyle (Wan VACE/LTX-Video etc.), acoustic diarization, image/PDF OCR, forensic detectors, Seed-VC/RVC revoice, wav2vec2 phoneme pronunciation scoring and real 3D reconstruction (nerfstudio/gsplat/COLMAP), plus further per-studio reuse and Wave 3 candidates.
- Wave 2 studio integrations batch 6 (done): Language Studio deterministic mini-lesson builder from deck phrases + quiz steps (`POST /api/language/decks/{id}/lessons`, optional local TTS audio with honest text-only fallback, stored on deck, "Build a mini-lesson" UI); Lookbook Studio Dress try-on honest worker gate (`POST /api/lookbook/projects/{id}/looks/{look_id}/tryon`, multipart garment + optional person or look image, 422 "needs local try-on worker" with no fake output, per-look notice/UI); Campaign Studio Sound stinger/backing attach/clear (`POST/DELETE /api/campaign/projects/{id}/sound`, stored sound fields + `audio_url`, Sound clip picker and player); Venue Studio Sound ambience attach/clear (`POST/DELETE /api/venue/projects/{id}/ambience`, project-level or per-spot via optional `spot_id`, picker and player); Choreo Studio Mirror motion check (`POST /api/choreo/projects/{id}/mirror`, local frame-difference report stored as `mirror`, upload/button/report UI); Puppet Theater Animate honest gate (`POST /api/puppet/projects/{id}/animate`, 422 "Puppet performance video needs local gesture/animation worker", no fake animation, honest notice/error UI); Shorts to Dub job (`POST /api/shorts/projects/{id}/dub`, transcript/captions as English source script through `create_dub_job`, target-language select/Create dub job button/result info); Access Studio sign-language avatar honest panel (`GET /api/access/sign/info`, `available: false` with "local sign-language avatar model not installed" note); Live Show Sound stinger attach/clear (`POST/DELETE /api/live-show/projects/{id}/sound`, picker and player); Storybook Story Sound ambience attach/clear (`POST/DELETE /api/storybook/stories/{story_id}/ambience`, stored ambience fields + `audio_url`, picker and player); Audio Description Studio Scribe (`POST /api/audio-description/projects/{id}/scribe`, joins cue texts/notes through `scribe_analyze`, stores `scribe`, button and `ScribeSummary` UI). Remaining Wave 2 work: optional local workers/models for MediaPipe face/hand tracking, real body-motion gesture/animation generation, puppet performance video, try-on workers (IDM-VTON/CatVTON), sign-language avatar models, neural video restyle, acoustic diarization, image/PDF OCR, forensic detectors, Seed-VC/RVC revoice, wav2vec2 phoneme pronunciation scoring and real 3D reconstruction (nerfstudio/gsplat/COLMAP), plus Wave 3 candidates.
- Wave 3 batch 1 (done locally, deploy pending): Wave 3 capability registry (`GET /api/wave3/info`) advertising Diagram, Vector and Mix/Master with `local_only: true`, `worker_required: false`, labels/notes and honest missing-setup notes; frontend `web/src/api/wave3.ts` types/fetch plus `wave3CapabilityState()` "Needs local setup" helper. Diagram core (`backend/src/avatar/services/diagram.py`, `GET /api/diagram/presets`, `POST /api/diagram/render`, `POST /api/diagram/export`) deterministic rule-based flowcharts (arrows) and mind maps (headings/bullets/indentation) with auto-layout, wrapped labels, calm/dark/forest palettes and SVG/HTML/JSON export, labelled "Local diagram" with no LLM/cloud; frontend `web/src/api/diagram.ts` + Tools `DiagramPanel` (preview + SVG/HTML download) mounted in OtherToolsView and as a Diagram tab in Imagine Studio. Vector core (`backend/src/avatar/services/vector.py`, `GET /api/vector/icons`, `POST /api/vector/render`) deterministic keyword-matched template SVG library (leaf, lantern, castle, rocket, star, shield, book, note, wave, mountain, cat, robot and more) with badge/icon/spot styles, five palettes, deterministic seed, safe 120x120 viewBox and note "Deterministic local template SVG; StarVector/LLM optional later."; frontend `web/src/api/vector.ts` + Tools `VectorPanel` (preview + SVG download) mounted in OtherToolsView and as a compact "Make a vector badge/icon" card in Lookbook Studio. Mix/Master core (`backend/src/avatar/services/mix_master.py`, `GET /api/mix-master/presets`, `POST /api/mix-master/clips`, `GET /api/mix-master/clips/{id}` and `/download`) local ffmpeg loudness/peak normalisation presets (clean, loudness -14 LUFS, podcast -16 LUFS, broadcast -23 LUFS, peak -1 dBFS) stored as WAV under `~/.avatar/mix-master` with measured volume levels, label "Local audio master" and honest 422 when ffmpeg is unavailable or audio is invalid; frontend `web/src/api/mixMaster.ts` + Tools `MixMasterPanel` (upload, preset select, normalize, audio player, WAV download, honest disabled state when ffmpeg is missing) mounted in OtherToolsView and as compact "Mix and master audio" cards in Podcast Studio and Music Video Studio. Tests added: `backend/tests/test_wave3_batch1.py` and `web/src/views/tools/Wave3Batch1.test.tsx`; i18n keys added for en/ru/zh. Optional local models (LLM structure planner, StarVector/OmniSVG, Matchering/DeepAFx) remain out of scope and are never faked; Lesson/Present/Briefing and Campaign/Present secondary hooks are still follow-ups beyond this batch's Imagine, Lookbook, Podcast and Music Video integrations.
- Wave 3 batch 2 (done locally, deploy pending): 15 more slices across Sketch, Erase, Relight, Voice Design/Direct and Sense, all local-only with honest worker gates and no fake output. Sketch core (`backend/src/avatar/services/sketch.py`, `GET /api/sketch/info`, `POST /api/sketch/preview`, `POST /api/sketch/render`, preview serving/download) cleans an uploaded sketch into a real Pillow edge/threshold lineart PNG under `~/.avatar/sketch`, labelled "Sketch preview only" with note "Sketch preview only; generated image needs local sketch/ControlNet worker"; render stays honest 422 "needs local sketch/ControlNet worker" and creates no fake image. Erase core (`erase.py`, `GET /api/erase/info`, `POST /api/erase/images`, `POST /api/erase/videos`) is worker-gated for LaMa/ProPainter and returns honest 422 with no records/files; worker gained optional `POST /v1/erase` returning honest 503 when no erase engine is installed. Relight core (`relight.py`, `GET /api/relight/presets`, `POST /api/relight/images`, image/download GET) applies real local Pillow brightness/tint/contrast/colour grades (warm, cool, golden, soft-studio, noir) stored under `~/.avatar/relight`, labelled "Local relight (basic grade)" with note "Pillow colour grade; real relighting needs local IC-Light/SwitchLight worker". Voice Design / Direct core (`voice_design.py`, `GET /api/voice-design/info`, `GET/POST /api/voice-design/voices`, `POST /api/voice-design/render`, render audio/download GET) saves local described-voice designs with directions (calm/warm/excited/whisper/dramatic) without model weights, validates inputs and synthesizes through `Depends(get_voice)` with a mapped preset voice_id, storing WAV under `~/.avatar/voice-design` and honestly reporting `direction_applied: false` with note "direction not applied by local TTS; needs local directed-TTS model". Sense core (`sense.py`, `POST /api/sense/analyze`, `GET /api/sense/info`) computes deterministic transcript heuristics (word count, optional pace from `duration_s`, filler-word ratio, simple positive/negative/neutral tone word lists, 0-100 engagement score) labelled "Basic transcript heuristics" with note "No audio/face model; needs local emotion/prosody worker for real signals". Wave 3 registry (`GET /api/wave3/info`) now also advertises sketch (`worker_required: true`, `available: false` without worker), erase, relight, voice_design and sense with honest notes. Frontend adds `api/sketch.ts`, `api/erase.ts`, `api/relight.ts`, `api/voiceDesign.ts`, `api/sense.ts`; Tools panels `SketchPanel`, `ErasePanel`, `RelightPanel`, `VoiceDesignPanel`, `SensePanel` mounted under Other tools; Imagine Sketch and Remove (Erase) tabs; Lookbook compact Relight card; Shorts and Documentary compact Erase cards; Persona/Casting Room Look & voice compact Voice Design card; PracticeRoom compact Sense card. Tests added: `backend/tests/test_wave3_batch2.py`, worker `/v1/erase` tests, `web/src/views/tools/Wave3Batch2.test.tsx`; `test_wave3_batch1.py` registry expectations updated for the expanded capability list. Optional local models (ControlNet Sketch, LaMa/ProPainter, IC-Light/SwitchLight, directed-TTS, emotion/prosody) remain out of scope and are never faked.
- Wave 3 batch 3 (done locally, deploy pending): 10 further slices across Express (3), Gaze (2), Sense audio/face gates (2) and Duplex/Omni (3), all local-only with honest worker gates and no fake output. Express core (`backend/src/avatar/services/express.py`, `GET /api/express/info`, `POST /api/express/clips`) and Gaze core (`gaze.py`, `GET /api/gaze/info`, `POST /api/gaze/clips`) accept image or video uploads and return honest 422 "needs local expression/EMO-style worker" / "needs local gaze/DeepVOG-style worker" with no records or fake clips; worker gained optional `POST /v1/express`, `POST /v1/gaze` and `POST /v1/omni` returning honest 503 when their modules are absent, plus `express`/`gaze`/`omni` capabilities and config fields. Sense gained `POST /api/sense/analyze-audio` (upload audio, honest 422 "needs local audio emotion/prosody worker", no fake scores) and `POST /api/sense/analyze-face` (upload image/video, honest 422 "needs local face-signals worker"), with `/api/sense/info` advertising transcript/audio/face capabilities. Duplex/Omni core (`duplex.py`, `GET /api/duplex/info`, `POST /api/duplex/sessions`, `POST /api/duplex/sessions/{id}/turn`, turn audio GET) reports full-duplex worker availability and a turn-based fallback note, stores short sessions under `~/.avatar/duplex`, and answers text or uploaded-audio turns through local STT (`Depends(get_voice)`), the configured LLM and local TTS, returning reply text, optional `audio_url`, honest latency/latency-note and a text-only note when voice/TTS is unavailable (503 for audio input when STT is missing). Wave 3 registry (`GET /api/wave3/info`) now also advertises express, gaze and duplex with honest notes. Frontend adds `api/express.ts`, `api/gaze.ts`, `api/duplex.ts`, Sense audio/face API helpers, Tools `ExpressPanel`, `GazePanel`, `DuplexPanel` (text turn, transcript, audio reply, honest notes) mounted on `/tools`, a compact Express/Gaze card in Present Studio, a compact turn-based duplex box in TalkView, SensePanel audio/face upload gates, and compact basic Sense cards in Care Runner and Podcast Studio (PracticeRoom already mounted SensePanel). Tests added: `backend/tests/test_wave3_batch3.py`, worker `/v1/express` `/v1/gaze` `/v1/omni` gate tests and `web/src/views/tools/Wave3Batch3.test.tsx`; `test_wave3_batch1.py`/`test_wave3_batch2.py` registry expectations updated. Optional local models (EMO/JoyVASA/Hallo, DeepVOG, Qwen-Omni/Moshi, wav2vec2 emotion, MediaPipe face) remain out of scope and are never faked.
- Local heavy-worker package 2 (done locally, deploy pending): installed `demucs` Clean; pipeline voice conversion (local STT + Qwen3-TTS voice clone) replacing Seed-VC; Voice Design directions sent as Qwen3-TTS `instruct` style prompts; MediaPipe HandLandmarker/PoseLandmarker added to Mirror/Sense body signals; local AI-image detector on `/v1/verify/image` wired into Verify/Media Desk; wav2vec2 phoneme pronunciation scoring wired into Language pronunciation-audio; faster-whisper + SpeechBrain ECAPA acoustic diarization with `POST /api/scribe/audio` and Tools Scribe audio upload; frame-wise sd-turbo AI video restyle (`/v1/restyle`, `POST /api/restyle/clips/ai`, Tools AI restyle controls); rembg+pose geometric try-on heuristic (`/v1/dress`, stored try-on PNGs with preview/list/download); utterance-level SeamlessM4T interpreter translation (`/v1/interpreter` text+speech, backend uses worker model before LLM/fallback); `AVATAR_WORKER_PRELOAD_EXTENDED` warmup for optional engines. Also added local heuristic Express (`/v1/express` landmark/audio-warp MP4) and Gaze (`/v1/gaze` iris-warp PNG/MP4) engines with stored results and Tools result previews. Local heavy-worker package 3: video erase via per-frame LaMa + static mask (`/v1/erase/video`, stored MP4 list/download); video Verify via sampled frames (`/v1/verify/video`, wired into `/api/verify/media`); Capture 3D via Depth Anything V2 depth point clouds + trimesh GLB (`/v1/capture/reconstruct`, stored per capture space); Avatar 3D 2.5D landmark animation clip (`/v1/avatar3d`, `/api/avatar-3d/clips`, stored MP4 preview/download); turn-based Qwen2.5-Omni-7B worker (`/v1/omni`, used by Duplex before LLM fallback); phoneme IPA normalisation tuning; inline narration highlighting inside Talk & Play message text. Package 4 (local, deployment pending): ProPainter optical-flow video erase with per-frame LaMa fallback; pycolmap sparse COLMAP SfM reconstruction with Depth Anything V2 depth point-cloud fallback; local heuristic Gesture animation (MediaPipe Pose landmarks + OpenCV warp + audio envelope). Package 5: IC-Light SD1.5 neural relight installed (1.7 GB offset checkpoint merged onto cached SD1.5 base, worker `POST /v1/relight`, backend Relight prefers local worker with recorded `method: iclight` and Pillow fallback). Remaining honest gates: neural EMO/JoyVASA/Hallo, DeepVOG, full-duplex streaming Omni, live streaming SeamlessStreaming, rigged 3D mesh animation, Gaussian splatting, neural EMAGE/TalkSHOW gesture models, neural try-on (IDM-VTON/CatVTON), SwitchLight relighting. Studio leftovers batch (local, tests passing): Access Studio VTT/SRT captions export alongside HTML/PDF/JSON; Live Show local OBS browser-source overlay HTML + scene collection JSON with honest no-automation note; Venue drag-to-pan 360-style HTML preview (true equirectangular capture/VR still gated); Visual Novel branch flags/inventory (set/require flag, give/require item) in choices and HTML reader; Campaign multilingual variants through the local translation worker (`POST /api/campaign/projects/{id}/localize?language=es`); Puppet per-scene narration + stitched full-play TTS WAV (`POST/GET /api/puppet/projects/{id}/voice`); Lookbook garment try-on wired to local Dress worker; Karaoke AI cover wired to local voice-convert worker; Language mini-lessons and mobile architecture SVG verified. Still open: Access signing avatar (no local sign-language model) and full WebXR/true 360 capture (local WebGL equirectangular viewer + stereo split preview are available). OBS WebSocket start/stop/switch control and elapsed-time rundown live-state switching are available when local OBS is configured; Exhibit Studio has a live local WebGL GLB viewer (`@google/model-viewer`); Puppet uses local 2D paper-puppet animation; Choreo renders procedural 2D skeleton choreo animation plus reference frame-difference guide; Campaign/Briefing/Documentary storyboard videos can mux synthetic local TTS narration; Visual Novel has UI narration buttons; Language has UI practice-song generation. Follow-up local batch (tests passing): shared local slideshow MP4 renderer (`studio_video.py`, `/api/studio-videos/{id}.mp4`); Puppet performance storyboard video (`POST /api/puppet/projects/{id}/animate`); Choreo reference motion guide (`POST /api/choreo/projects/{id}/motion`) and Animate routine storyboard (`POST /api/choreo/projects/{id}/animate`); Campaign presenter-ad storyboard (`POST /api/campaign/projects/{id}/presenter-ad`); Briefing summary video (`POST /api/briefing/projects/{id}/summary-video`); Documentary chapter storyboard (`POST /api/documentary/projects/{id}/render`); Language practice songs (`POST /api/language/decks/{id}/songs`); Visual Novel TTS narration endpoints and embedded audio. All videos honestly labelled local storyboard/slideshow (Pillow + ffmpeg), not neural talking-head/character animation.
- Local heavy-worker package 1 (done, deployed on the demo GPU worker): installed and wired TripoSR (real GLB via `/v1/sculpt`, `third_party/TripoSR` + marching-cubes shim), RapidOCR + pypdfium2 (`/v1/ocr`, used by `scan_document` for image/PDF with all Studio callers passing `settings`), MediaPipe FaceLandmarker (`/v1/sense/face` powering Sense face signals and Mirror tracking), wav2vec2 emotion + numpy prosody (`/v1/sense/audio`), SimpleLama/LaMa image inpainting (`/v1/erase`, mask required, stored PNG list/preview/download, video stays gated), ControlNet lineart Sketch (`/v1/sketch`, stored renders, preview/download), and SeamlessM4T v2 text translation (`/v1/translate` with `AutoProcessor` + `SeamlessM4Tv2Model` and language mapping). Backend/frontend panels now show real previews/downloads/results when the local worker is available and keep honest errors otherwise. Remaining optional engines (video erase/ProPainter, directed TTS, Express, Gaze, streaming Interpreter, Omni duplex, rigged Avatar 3D, try-on, splatting, diarization, phoneme scoring) stay gated and never fake output.
- Wave 3 batch 4 (done locally, deploy pending): final 9 slices across Interpreter (4) and Avatar 3D (5), completing Wave 3 at **44/44 slices implemented locally and tested**; deployment pending. Interpreter core (`backend/src/avatar/services/interpreter.py`, `GET /api/interpreter/info`, `POST/GET /api/interpreter/sessions`, `GET /api/interpreter/sessions/{id}`, `POST /api/interpreter/sessions/{id}/translate`) reports streaming worker availability (`interpreter` capability on worker `/v1/interpreter` multipart text + source/target language + optional audio, honest 503 when the optional SeamlessStreaming/quantized Omni engine is absent), notes the existing local Dub pipeline (STT + LLM + TTS) as the audio fallback, stores short sessions under `~/.avatar/interpreter`, validates languages/text/turn limits, and translates text through the configured non-mock LLM when available or a deterministic clearly-labelled local phrase/echo fallback with an honest note when the LLM is mock/failing. Avatar 3D core (`avatar3d.py`, `GET /api/avatar-3d/info`, `GET/POST /api/avatar-3d/models`) reports Sculpt/TripoSR worker availability, optional rigged-avatar `avatar3d` worker availability (worker `/v1/avatar3d` honest 503 gate) and static viewer/export limits; portrait uploads call `sculpt_service.create_model(mode='model')` to return a real local GLB record stored under `~/.avatar/avatar-3d` referencing the GLB/preview, or return an honest 422 "needs local TripoSR sculpt worker" with no fake model or stored record. Worker gained `interpreter`/`avatar3d` capabilities, model config fields and honest `/v1/interpreter`/`/v1/avatar3d` gates. Wave 3 registry (`GET /api/wave3/info`) now advertises all 13 capabilities including `interpreter` (`worker_required: true`, `fallback_available: true`) and `avatar3d` (`worker_required: true`, sculpt/rigged flags) with honest missing-worker notes. Frontend adds `api/interpreter.ts`, `api/avatar3d.ts`, Tools `InterpreterPanel` and `Avatar3DPanel` mounted on `/tools`, compact `InterpreterPanel` hooks in Dub Studio and TalkView, compact `Avatar3DPanel` hooks in PersonaView Look & voice and Exhibit Studio, and a compact disabled "3D avatar clip" card (`Avatar3DClipCard`) in Present Studio and Live Show Studio driven by `/api/avatar-3d/info`. Tests added: `backend/tests/test_wave3_batch4.py`, worker `/v1/interpreter`/`/v1/avatar3d` gate tests and `web/src/views/tools/Wave3Batch4.test.tsx`; batch 1/2 registry expectations updated for the final capability set. Honest model limits: streaming speech-to-speech Interpreter, rigged/animated Avatar 3D and 3D avatar clips, Duplex/Omni full-duplex, Express, Gaze and the other worker-gated Wave 3 abilities remain disabled without their optional local engines (SeamlessStreaming/quantized Omni, PIFuHD/ECON/TeCH/SMPL-X, Qwen-Omni/Moshi, EMO/JoyVASA/Hallo, DeepVOG, ControlNet Sketch, LaMa/ProPainter, IC-Light/SwitchLight, directed TTS, wav2vec2/MediaPipe) and never fake output; those optional engines remain uninstalled follow-ups.
- Wave 1 studio leftovers batch (done): Storyboard panel TTS narration + voiced animatic
  player; Tabletop Imagine scene/portrait illustrations + Sound ambience; Music Video Sound
  backing (`sound_ids`) and unified scene + lip-sync export (needs local ffmpeg + lipsync
  worker, honest 422 otherwise); Family Archive synthetic voice memory + living portrait;
  Exhibit Sculpt integration (2.5D turntable preview, optional TripoSR GLB); Shorts local
  visual-frame analysis suggestions + share/Dub JSON pack; Audio Description draft cues from
  local frame sampling; Karaoke consent-gated lip-sync clip via local MuseTalk worker.
  Frame-sampling paths use local ffmpeg and fall back honestly when it is absent.
- Wave 1 optional integration leftovers (done): Imagine Upscale x2 enhancement; Memoir photo Enhance and Clean recording with before/after audio; Persona figurine preview / optional GLB via Sculpt (2.5D turntable fallback). Clean on Podcast/Care, Sound ambience beds in Animate/Present/Storybook/Podcast, Edit links in Storyboard/Music Video/Casting, SeamlessM4T /v1/translate and TripoSR weights remain optional hardware/capability-gated extensions.
- Wave 1 optional tail part 2: Podcast Studio and Care Runner gained a local Clean recording utility (basic local denoise WAV with label/note/download); worker gained optional /v1/translate (SeamlessM4T via transformers, honest 503 until model is installed). Remaining optional: Sound audio beds in Animate/Present/Storybook/Podcast, Edit buttons in Storyboard/Music Video/Casting Room, TripoSR weights.
- Navigation slice batch (done): `/apps` hub with search, category filters, pinned Quick apps
  (max 4) and Recently used; compact sidebar `Home · Apps · Studios · Other tools` + Quick apps;
  reduced Home app shelf; 5-item mobile bottom nav with Search; command palette indexes apps and
  studios; Studios shelf grouped into five categories with search/filter and available/planned
  status (26 available, 0 planned - every studio on the shelf is now available).
- Sound app (done, Wave 1 slice): backend/worker/UI/tests/guides + built-in synth; `/sound` added
  to `/apps` (9 apps).
- Enhance and Cutout tools (done, Wave 1/2 helper slices): `/enhance` and `/cutout` other-tool pages,
  worker endpoints, Pillow fallbacks, tests and guides.
- Imagine Edit tab + worker `/v1/image/edit` (done, A5): local-worker-only instruction editing
  with honest disabled state without the worker.
- Look Video tab + `/api/look/videos` frame sampling with ffmpeg or local vision worker (done, A6).
- Dub Studio upload + `/api/dub/transcribe` using the local STT helper (done, A7 composition path).
- Music Video Studio scene board (`/studios/music-video`, done, S1 slices 1-2): project CRUD,
  lyric auto-split into scenes, scene image generation via local Imagine, and JSON bundle export;
  shelf now 7 available + 19 planned studios.
- Music Video Studio render + motion (done, S1 slices 3-4 partial): motion hints (pan/zoom/still)
  produce animated frames; render exports GIF offline or MP4 with Sing song audio when local
  ffmpeg is available, labelled `AI-generated`, with honest placeholder-card note. Talking-head
  lip-sync remains. Clean tool (done, A4 basic slice): `/clean` under Other tools with local WAV
  denoise and center-channel stereo vocal/instrumental separation via `/api/clean/clips`.
- Game Master / Tabletop Studio (`/studios/tabletop`, done, S4 UI slice): full studio page over
  the existing local tabletop backend (campaigns, NPC presets, dice rolls, inventory, notes).
- Storyboard / Animatic Studio (`/studios/storyboard`, done, S3 slices 1-3): project CRUD,
  script-to-panel split with speaker/dialogue parsing, per-panel Imagine artwork, self-contained
  HTML and multi-page PDF exports. Voiced animatic playback remains for a later slice.
- Family Archive / Restoration Studio (`/studios/archive`, done, S2 core slices): photo shelf with
  captions/dates/people/memories, local Enhance restore copy with untouched original, labelled
  restore copies, self-contained HTML and multi-page PDF slideshow exports. Voice memories reuse
  Memoir and AI colourisation remains future work.
- Sculpt tool (done, A2 first slices): `/sculpt` under Other tools with deterministic 2.5D
  turntable GIF fallback and optional local worker `POST /v1/sculpt` (TripoSR) returning GLB;
  honest disabled state offline, original preserved, tests backend/worker/web.
- Audio Description Studio (`/studios/audio-description`, done, S7 core slices): uploaded clip,
  timed cue editing, SRT export and local TTS narration WAV built with cue-start timing.
  Muxing narration into the video (done, S7 mux slice): local ffmpeg mixes original audio with
  narration (or replaces audio), writes a described MP4 and is disabled honestly when ffmpeg is
  missing; UI/API expose ffmpeg state.
- Post-shelf polish: Venue Studio spots gained optional labelled synthetic local TTS narration
  embedded in the HTML walkthrough; Documentary Studio gained a multi-page PDF treatment export
  next to HTML (`?format=pdf`); Lookbook Studio gained a multi-page PDF lookbook export; Puppet
  Theater scenes gained optional labelled synthetic local TTS narration (with a no-child-voice-
  cloning note) embedded in the HTML play reader; Language Studio phrases gained optional labelled
  synthetic TTS pronunciation audio embedded in the HTML phrasebook; Briefing Studio gained a
  multi-page PDF briefing pack export (`?format=pdf`); Visual Novel Studio gained a multi-page
  illustrated story PDF; Campaign Studio gained a PDF campaign pack export; Access Studio gained
  a large-print easy-read PDF; Choreo Studio gained a PDF routine sheet export; Karaoke lyric lines
  are click-to-seek; Shorts clips gained an in-player range preview that pauses at the clip end,
  plus local STT transcription with estimated clip suggestions added only on explicit user action.
- Apps hub refreshed into a readable editorial studio index: one unified 3-column app grid (2
  columns tablet, 1 mobile) with no sparse category rows, compact category filter chips + search,
  quiet recently-used strip, compact cards with tinted icon tiles, sans-serif titles and
  descriptions, hover/focus states, and shell/main width fixes so content centers instead of being
  squeezed to the right.
- Tabletop Studio gained a GM turn loop (`POST /api/tabletop/campaigns/{id}/turn`,
  deterministic demo GM fallback or configured LLM reply, saved as a `gm` log entry with UI
  NPC picker/action form).
- Wave 1 ability leftovers: Enhance gained a worker-gated Colorize mode (honest offline `422`);
  Family Archive gained the Colorize mode with **AI-colourised** labels; Clean worker gained
  `/v1/clean` (optional demucs engine) and the backend now uses it when advertised, falling back
  to built-in filters; worker gained `/v1/voice/convert` (optional Seed-VC engine) and Karaoke
  gained consent-gated **Generate AI cover vocal** with AI cover audio/download and consent
  withdrawal cleanup; Venue, Puppet, Exhibit and Language narration cards gained download links.
- Shorts, Storyboard and Venue gained CSV exports (`GET .../export?format=csv`: clips, panels,
  spots); Puppet Theater, Storyboard and Lookbook gained client-side shelf filters (scenes,
  panels, looks).
- Audio Description gained a cues CSV export (`GET .../export?format=csv`) and Exhibit Studio
  gained an objects CSV checklist export (`GET .../export?format=csv`); Music Video and Visual
  Novel scene boards gained a Filter scenes search; Language gained Copy phrases; Shorts gained
  Copy clip list.
- Documentary, Live Show, Campaign and Lookbook studios gained plain-text copy actions (Copy
  treatment outline / Copy rundown text / Copy campaign copy / Copy lookbook text).
- Language Studio gained a phrasebook JSON export (`GET /api/language/decks/{id}/export?format=json`)
  and Family Archive gained an archive CSV export (`GET /api/archive/export?format=csv`);
  Karaoke gained Copy LRC; Visual Novel, Puppet and Storyboard gained Copy story script / Copy
  play script / Copy shot list for rehearsal and editing.
- Briefing gained Copy Markdown; Shorts gained Copy captions SRT; Choreo gained Copy routine
  text; Exhibit Studio gained a Filter objects shelf search; Audio Description gained Copy SRT;
  Access Studio gained Copy easy-read text; Tabletop gained Copy recap (Markdown); Media Desk
  gained a disclosure JSON export (`GET /api/provenance/records/{id}/export?format=json`).
- Media Desk gained an Edit record details form (title/creator/source/licence/notes/status);
  Language, Family Archive and Venue studios gained client-side shelf filters (phrases, photos,
  spots); Visual Novel catalog copy now reflects branching choices; plan header refreshed.
- Language Studio gained CSV phrase import (`POST /api/language/decks/{id}/phrases/import-csv`)
  with file picker; Media Desk gained a **Copy SHA-256** button; Dub, Lesson and Podcast studios
  gained JSON exports (`...?format=json`) with matching UI links.
- Audio Description, Karaoke and Tabletop studios gained project/campaign JSON exports
  (`GET .../export?format=json`) with matching UI download links.
- Language Studio gained an in-app Practice quiz (type the translation, local case-insensitive
  check, score and restart); Family Archive gained an archive JSON export
  (`GET /api/archive/export?format=json`); Access Studio gained a project JSON export
  (`GET /api/access/projects/{id}/export?format=json`).
- Lookbook Studio, Puppet Theater, Visual Novel Studio and Exhibit Studio gained JSON exports
  (`GET .../export?format=json`) with matching UI download links.
- Audio Description Studio gained project renaming (`PUT /api/audio-description/projects/{id}`)
  with a Rename project form; Karaoke lyrics gained Shift all -0.5s / +0.5s timing buttons;
  Media Desk ledger gained a client-side Filter ledger search box.
- Tabletop Studio gained campaign renaming (`PUT /api/tabletop/campaigns/{id}`); Visual Novel
  exported HTML readers gained Left/Right arrow navigation and number keys 1-6 for choices.
- Documentary Studio gained Edit source (title/kind/date/transcript via
  `PUT /api/documentary/projects/{id}/sources/{source_id}`); Campaign Studio brief editing now
  includes channel checkboxes (`channels` in `PUT /api/campaign/projects/{id}`).
- Family Archive gained Edit photo details (caption/title, date, people, memory via
  `PUT /api/archive/entries/{id}`); Documentary Studio gained per-chapter editing
  (`PUT /api/documentary/projects/{id}/chapters/{chapter_id}`) with synthetic/editor-written
  toggle and citation changes.
- Storyboard Studio, Documentary Studio and Venue Studio gained JSON exports
  (`GET .../export?format=json`) with matching UI download links.
- Exhibit Studio objects gained optional Caption fields (add form and object card) and stale
  narration invalidation when approved facts change; Language deck language changes remove all
  phrase pronunciation audio; Briefing Studio gained a Markdown briefing export (`?format=md`).
- Audio Description Studio now invalidates stale narration/muxed MP4 renders (and deletes their
  files) whenever cues change or are imported, and clears a previous muxed MP4 when narration is
  re-rendered.
- Language Studio gained a phrasebook CSV export (`?format=csv`); Lookbook Studio gained Edit look
  (`PUT /api/lookbook/projects/{id}/looks/{look_id}`); Venue Studio gained Edit spot
  (`PUT /api/venue/projects/{id}/spots/{spot_id}`, invalidating narration on title/caption edits
  and keeping it on prompt-only edits).
- Storyboard Studio gained Edit storyboard (title/style/persona/script via existing
  `PUT /api/storyboard/projects/{id}`); Documentary Studio gained Edit documentary
  (title/subject/intro via existing `PUT /api/documentary/projects/{id}`); Shorts Studio gained
  per-clip editing (`PUT /api/shorts/projects/{id}/clips/{clip_id}`) with inline Edit clip forms.
- Karaoke lyric parsing now accepts SRT timestamps as well as LRC/plain text (cue starts become
  synced line timings, multi-line text joined); the create form's file picker accepts `.srt`.
- Live Show Studio gained per-cue editing (`PUT /api/live-show/projects/{id}/cues/{cue_id}`) with
  inline Edit cue forms; Choreo Studio gained Edit move (`PUT
  /api/choreo/projects/{id}/moves/{move_id}`); Shorts SRT panel gained a local `.srt` file picker.
- Exhibit Studio gained Edit exhibit (title/intro/guide name via existing
  `PUT /api/exhibit/projects/{id}`); Access Studio gained Edit page (title/source text via
  `PUT /api/access/projects/{id}`, current easy-read lines stay until edited).
- Shorts Studio gained SRT caption import (`POST
  /api/shorts/projects/{id}/suggestions/import-srt`) that replaces pending suggestions with one
  clip idea per SRT cue; clips are still added only on explicit user action.
- Campaign Studio gained Edit campaign (title/product/audience/key message/tone via
  `PUT /api/campaign/projects/{id}`); Lookbook Studio gained Edit lookbook (title/season/intro/
  style via `PUT /api/lookbook/projects/{id}`); Live Show Studio gained Edit show (title/host/
  intro via `PUT /api/live-show/projects/{id}`); Karaoke create form gained a local LRC/TXT
  lyrics file picker.
- Choreo Studio gained Edit routine (title/song/BPM/style via `PUT /api/choreo/projects/{id}`);
  Venue Studio gained Edit venue (title/place/intro/access note/style via
  `PUT /api/venue/projects/{id}`); Briefing Studio gained Edit briefing (title/source
  label/transcript via `PUT /api/briefing/projects/{id}`, transcript changes clear analysis);
  Audio Description's Import SRT panel gained a local `.srt` file picker.
- Puppet Theater gained Edit play (title/moral via `PUT /api/puppet/projects/{id}`); Language
  Studio gained Edit deck (title/language/level via `PUT /api/language/decks/{id}`); Karaoke's
  edit panel gained project title editing alongside lyrics.
- Music Video Studio gained an Edit project form (title, song, style, persona via
  `PUT /api/music-video/projects/{id}`); Audio Description cue cards gained Use current time
  buttons for retiming; Venue Studio exported walkthroughs support Left/Right arrow navigation.
- Media Desk gained a full ledger CSV export (`GET /api/provenance/ledger.csv`) with a download
  link; Tabletop Studio gained note removal (`DELETE
  /api/tabletop/campaigns/{id}/notes/{note_id}`) with a Remove note button.
- Audio Description Studio gained video-time helpers (capture Start/End from the video clock,
  Preview at start per cue); Karaoke lines gained Sync to current time (rebuilds LRC from the
  audio clock); Puppet Theater gained scene editing (`PUT /api/puppet/projects/{id}/scenes/{id}`)
  that invalidates narration when speaker/text changes but keeps it on sound-effect edits.
- Language Studio gained inline phrase editing (`PUT /api/language/decks/{id}/phrases/{phrase_id}`)
  that keeps pronunciation audio on note-only edits and invalidates/removes it when the
  translation changes; Visual Novel Studio gained an Edit scene form for title, speaker, text and
  illustration prompt.
- Language Studio HTML flashcards gained offline Reveal all / Hide all / Shuffle controls; Media
  Desk gained local stored-file integrity verification (`POST
  /api/provenance/records/{id}/verify`) with a UI status message and mismatch hash display.
- Visual Novel Studio gained simple branching choices per scene (up to 6 valid scene-to-scene
  jumps, cleaned up when a target scene is deleted) that switch the HTML reader from linear
  Next/Back to choice buttons; PDF lists choices read-only and uses updated honest footers.
- Karaoke Studio gained in-player lyric editing (`PUT /api/karaoke/projects/{id}`) that re-parses
  LRC timestamps or plain text and refreshes synced lines.
- Audio Description Studio gained SRT import (`POST
  /api/audio-description/projects/{id}/import-srt`) that appends or replaces timed cues from
  pasted SRT text.
- Lesson Studio gained a printable lesson handout PDF (sections, key points, quiz with answers,
  practice task and source label), Podcast / Interview Studio a notebook PDF (summary, show notes,
  clip ideas and transcript) and Dub Studio a bilingual dub script PDF.
- Venue Studio gained a printable walkthrough guide PDF (`?format=pdf`) and Karaoke Studio
  gained a lyric sheet PDF (`?format=pdf`).
- Tabletop Studio gained a PDF session recap (`GET /api/tabletop/campaigns/{id}/export?format=pdf`);
  Shorts suggestion clips now consume their suggestion (`suggestion_id`) and pending suggestions
  can be dismissed via `DELETE /api/shorts/projects/{id}/suggestions`.
- Puppet Theater gained a printable script PDF (`?format=pdf`) and Live Show Studio gained a
  PDF rundown export (`?format=pdf`). Language Studio gained a printable phrasebook PDF, Audio
  Description Studio a cue sheet PDF, Media Desk a disclosure record PDF, and Exhibit Studio an
  approved-objects label sheet PDF.
- Audio Description, Venue, Puppet Theater and Language studios gained a local-TTS voice picker
  (`useLocalVoices` loads presets from `GET /api/voices`) that sends the chosen `voice_id` with
  each narration request.
- Briefing Studio gained local audio/video upload transcription (`POST
  /api/briefing/projects/{id}/transcribe` via the local speech helper), filling the transcript and
  clearing stale analysis; Shorts Studio gained local STT transcription with estimated clip
  suggestions added only on explicit user action.
- Studio shelf completion and docs consistency pass (done): all 26 studios now available; README
  table covers 44 entries (9 Apps, 26 Studios, 9 Other tools), architecture diagrams show studio
  category counts instead of an overflowing long list (`?v=21`), catalog test asserts unique
  available destinations.
- Choreo / Dance Studio (`/studios/choreo`, done, core slice): routine sheets with moves, counts,
  formations, cumulative timeline/estimated BPM timing and HTML/JSON export; motion transfer, AI
  dance video and Animate composition remain future work and are labelled as not applied.
- Puppet Theater / Kids Play Studio (`/studios/puppet`, done, core slice): built-in puppet cast
  only, gentle scenes with text sound cues, HTML play reader and guardian note; voice acting and
  audio/video render remain future work and are labelled as not applied.
- Immersive Venue / Space Studio (`/studios/venue`, done, core slice): guided spot walkthrough
  with Imagine images, Previous/Next reader, access note and accessible text version; true 360
  capture/VR viewer remain future work and are labelled as not applied.
- Live Show / Stream Studio (`/studios/live-show`, done, core slice): show rundowns with timed
  cues, overlay text, HTML/JSON export; live switching/OBS/RTMP control remain future work and are
  labelled as not applied.
- Campaign / Ad Studio (`/studios/campaign`, done, core slice): brief-driven template copy drafts
  per channel (explicitly not an LLM), HTML/JSON campaign pack; presenter ad render and
  multilingual variants remain future work.
- Fashion / Lookbook Studio (`/studios/lookbook`, done, core slice): collections and looks with
  garment notes, Imagine 4:5 illustrations and self-contained HTML lookbook; garment try-on is
  explicitly not applied yet.
- Access Studio (`/studios/access`, done, easy-read core slice): rule-based local easy-read line
  draft, review editor and high-contrast large-text HTML export; explicitly not an LLM. Captions
  and signing avatar remain future work.
- Provenance / Media Desk Studio (`/studios/provenance`, done, core slices): local media ledger
  with SHA-256, source/licence, disclosure status, HTML disclosure page; explicitly not a C2PA
  signature. Existing presenter C2PA service kept untouched in `services/provenance.py`.
- Briefing / Meeting Intelligence Studio (`/studios/briefing`, done, core slice): pasted
  transcript analysis via deterministic local rule-based extractor (summary, decisions, actions,
  questions), honest non-LLM label, HTML/JSON briefing export. Speaker diarisation, chapters and
  persona summary video remain future work.
- Language Studio (`/studios/language`, done, phrasebook core slice): local decks, phrase pairs,
  click-to-reveal HTML flashcards, no automatic translation; persona roleplay/pronunciation
  feedback remain future work.
- Interactive Story / Visual Novel Studio (`/studios/visual-novel`, done, story core slice):
  ordered scenes, speaker/text, Imagine illustrations, self-contained playable HTML reader with
  Next/Back plus simple scene-to-scene branching choices (up to 6 per scene, cleaned up when a
  target scene is removed); branch flags/inventory and voice remain explicitly future work.
- Documentary / Biopic Studio (`/studios/documentary`, done, S2-adjacent story slice): real
  sources labelled Real source/Research note, narration chapters labelled editor-written or
  synthetic, source citations, self-contained HTML treatment; audio/video render pending.
- Shorts / Clip Studio (`/studios/shorts`, done, S6 core slices): media upload, clip markers with
  captions, JSON plan and SRT exports offline, optional 9:16 MP4 render via local ffmpeg with an
  honest disabled state when ffmpeg is missing. Automatic transcript-based moment suggestions
  remain future work.
- 3D Exhibit / Diorama Studio (`/studios/exhibit`, done, S5 core slices): object photos with
  curator approval, labelled local TTS narration, self-contained HTML exhibit page/export.
  Live 3D model viewer remains future work and is labelled as not applied; GLB files come from
  the separate Sculpt tool.
- Music Video lip-sync clip composition (done, S1 slice 3): projects with a Sing song and persona
  can render a local lip-sync singing clip through the existing Sing clip path in the browser;
  Tabletop Studio also gained a local Markdown campaign recap download.
- Karaoke / Cover Studio (`/studios/karaoke`, done, S8 slices 1-2 partial): Sing song or audio
  upload, LRC/plain lyric parsing, basic stereo instrumental via Clean, timed lyric player,
  LRC/SRT exports and per-project consent scaffold. AI cover voice conversion remains pending a
  local RVC/Seed-VC worker and is explicitly labelled as not applied.

### Shared local-worker foundation

- `backend/src/avatar/services/local_worker.py`: loopback-only worker URL check, token headers,
  `/health` capability lookup (`image`, `animate`, `vision`, `sing`, `sound`, `enhance`, `cutout`,
  plus Wave 2/3 gates such as `erase`, `gesture`, `express`, `gaze`, `omni`, `interpreter` and `avatar3d`).
- Guard rule: a non-loopback `AVATAR_WORKER_URL` is ignored and reported in each app's info/presets
  response. New abilities must follow the same rule.
- Every new generated artifact is labelled **AI-generated** in the UI; where applicable the label
  is burned into pixels/frames and embedded in file metadata.
- Worker: `worker/src/avatar_worker/` exposes `/v1/tts`, `/v1/stt`, `/v1/lipsync`, `/v1/image`,
  `/v1/animate`, `/v1/vision`, `/v1/sing`, `/v1/sound`, `/v1/enhance`, `/v1/cutout`, plus honest
  optional-engine gates `/v1/erase`, `/v1/gesture`, `/v1/express`, `/v1/gaze`, `/v1/omni`,
  `/v1/interpreter` and `/v1/avatar3d` (503 when their local modules are absent); capabilities and
  models are reported by `/health`.
- Guides: `docs/guides/imagine.md`, `animate.md`, `look.md`, `sing.md`, `sound.md`, `enhance.md`,
  `cutout.md`.
- Look is persona-first: the user picks "Who is looking?", persona name/role/tone are passed to
  the vision model, the answer is spoken in that persona's voice and the video reply uses the same
  persona.
- Sing's built-in fallback is an honest local demo melody (synth lead, not real vocals); real
  sung vocals require the local ACE-Step worker.
- Navigation foundation is now implemented: primary sidebar nav is `Home · Apps · Studios ·
  Other tools` plus a `Quick apps` group (default pinned: Photo Clip, Talk & Play, Imagine,
  Present; users can unpin/pin up to four in `/apps`). `/apps` is the searchable catalog of all
  eight apps grouped by modality with planned-mode hints and Recently used; Home shows pinned app
  cards plus quick links and a Studios band instead of a card wall; the mobile bottom nav has five
  items (Home, Apps, Studios, Other tools, Search); `Ctrl+K` indexes apps, studios and categories.
  The Studios shelf is grouped into five categories with search/filter URL state, available vs
  planned status (all 26 studios now available; no planned cards remain).

## Product rules for every new ability

1. **Local only by default.** New model abilities must never call a cloud service. Ignore
   non-loopback worker/endpoint URLs for these features. If a cloud option ever exists, it must be
   explicit, separate and never the default.
2. **Honest fallback.** Without the worker, use a deterministic local fallback (Pillow, ffmpeg,
   pure Python synth, Pillow inspector) and say plainly in the result note what the fallback can
   and cannot do. Never label a demo fallback as real model output.
3. **Labels and provenance.** Visible AI-generated label + burned-in label where media allows +
   metadata/provenance consistent with Imagine/Animate/Sing. Real recordings remain labelled
   separately from synthetic media.
4. **Persona-first integration.** New Apps and Studios should reuse the selected persona's face,
   voice, memory and roles where meaningful. Plain utility behaviour is allowed only as an
   explicit fallback when no persona exists.
5. **One clear verb per App; longer multi-step projects belong to Studios.** Do not add a new App
   for a feature that is really an upgrade to an existing App (see Edit, Watch, speech-to-speech).
6. **Navigation hygiene.** Before adding more than one App, revisit the desktop sidebar (group or
   compact) and mobile bottom nav (scroll or "More" sheet). Avoid duplicate entries and keep
   active-state highlighting unambiguous.
7. **Model licences.** Check the model card licence before bundling or recommending weights;
   record licence notes in the guide and README helper table.
8. **No "Avatar Core" / "Core Avatar" wording** in docs or UI.
9. **Cap the primary navigation.** Never append every new model ability to the sidebar/Home card
   wall. Sidebar primary items stay at roughly 7–8 links max. New abilities become a mode/tab
   inside an existing App, an Other tool, or a Studio feature by default. Only genuinely
   daily-driver abilities earn a top-level App entry, and all Apps live in the searchable `/apps`
   hub described under "Navigation when all basic abilities are built".

## Proposed new model abilities

### A1. Sound — text-to-audio / sound effects and ambience

**New App candidate:** **Sound** (`/sound`), 9th Avatar App. Priority: **high**.

- **Scenario:** "You want a sound under a scene → describe what should be heard (rain on a roof,
  footsteps in a corridor, a spaceship hum, a celebration fanfare) and get a short audio clip."
- **Model type:** text-to-audio / audio generation (non-speech, non-music).
- **Local model candidates:** Stable Audio Open (check Stability AI Community Licence), Tango 2,
  AudioGen (check licences). Typical VRAM ~6–8 GB.
- **Worker:** `POST /v1/sound` with `prompt`, `duration` (1–30 s), `seed`; returns `audio/wav`;
  capabilities `sound`, models `sound`. Config `AVATAR_WORKER_SOUND_BACKEND`,
  `AVATAR_WORKER_SOUND_MODEL`, `AVATAR_WORKER_SOUND_MAX_DURATION`.
- **Offline fallback:** deterministic local synth: filtered noise + envelopes per preset
  (rain, wind, footsteps, chime, hum) built in pure Python + `wave`; labelled "Local demo sound".
- **Backend:** `services/sound.py`; routes `GET /api/sound/presets`,
  `GET/POST /api/sound/clips`, `GET/DELETE /api/sound/clips/{id}` (WAV); storage
  `~/.avatar/sound/`; log generated clips (no need to add to Library initially, or add read-only
  hook later).
- **UI:** prompt textarea, duration select (3/5/10 s), optional preset chips, result audio player,
  download, delete, gallery.
- **Integrations:** Animate/Present background ambience (pick a Sound clip as audio bed),
  Storybook scene ambience, Podcast stingers, Music Video Studio.
- **Tests:** backend `tests/test_sound.py` (catalog, create, WAV serving, delete, validation,
  non-local worker guard); worker `/v1/sound` forwarding/validation; frontend
  `views/sound/Sound.test.tsx`.

### A2. Sculpt — image-to-3D

**New App candidate:** **Sculpt** (`/sculpt`), 10th Avatar App. Priority: **medium-high**
(the strongest "wow", but heavier UI/model).

- **Scenario:** "You want an object or character from a photo as a 3D model → upload a photo, get
  a turntable preview, a 3D mesh and GLB export for games/VR/AR/3D printing."
- **Model type:** image-to-3D generation.
- **Local model candidates:** TripoSR (~6 GB VRAM), Stable Fast 3D (~7–10 GB), Hunyuan3D-2
  (check licence). Verify model licences before shipping.
- **Worker:** `POST /v1/sculpt` with `image`, `seed`, quality option; returns GLB bytes and/or
  mesh + turntable frames. For a lean first slice: worker returns GLB; backend also renders a
  turntable preview video/GIF locally from multi-view snapshots or a simple Pillow rotation
  placeholder in demo mode. Capabilities/models `sculpt`.
- **Offline fallback:** no real 3D generation offline. Return an honest demo "extruded card" or
  turntable-preview placeholder clearly marked as demo geometry (or disable the Generate action
  with "needs local 3D worker" notice). Prefer an honest disabled state over fake 3D.
- **Backend:** `services/sculpt.py`; routes `GET /api/sculpt/presets`, `GET/POST /api/sculpt/models`,
  `GET/DELETE /api/sculpt/models/{id}` (GLB + preview); storage `~/.avatar/sculpt/`.
- **UI:** photo upload, quality/options, result viewer (three.js or `<model-viewer>` web component
  — adds bundle weight; evaluate; alternative: embedded turntable video for first slice), GLB
  download, delete, gallery.
- **Integrations:** 3D Exhibit / Diorama Studio, Casting Room figurines, Present "3D prop" clips.
- **Tests:** backend `tests/test_sculpt.py` (worker mocked, local guard, download/delete);
  worker tests with fake engine; frontend `views/sculpt/Sculpt.test.tsx` (viewer mocked).

### A3. Enhance — super-resolution, restoration and colorization

**Capability, optional standalone App or tool:** **Enhance** (`/enhance` or as a tool used by
Memoir/Imagine/Present). Priority: **high for usefulness, low hardware barrier**.

- **Scenario:** "You want a sharper, cleaner or colourised version of an old photo or generated
  picture → upload it, pick Upscale x2/x4, Restore faces or Colorize, and download the result."
- **Model type:** super-resolution / restoration / colorization (GAN or diffusion refinement).
- **Local model candidates:** Real-ESRGAN x2/x4, GFPGAN or CodeFormer for faces (check licences,
  CodeFormer has non-commercial-style terms), DeOldify or DDColor for colorization. 2–6 GB VRAM;
  CPU possible for small images.
- **Worker:** `POST /v1/enhance` form: `image`, `mode` (`upscale2`, `upscale4`, `restore`,
  `colorize`); returns PNG; capabilities/models `enhance`.
- **Offline fallback:** Pillow Lanczos upscale + unsharp mask is an honest basic upscale; for
  restore/colorize return a clear "needs local enhance worker" note or offer only basic upscale.
- **Backend:** `services/enhance.py`; routes `GET /api/enhance/presets`,
  `POST /api/enhance/images` (multipart image + mode), `GET/DELETE /api/enhance/images/{id}`;
  storage `~/.avatar/enhance/`.
- **UI:** upload + mode cards + before/after slider; download PNG; delete; optional "Enhance"
  buttons in Memoir chapter photos and Imagine result cards.
- **Integrations:** Memoir Studio (old family photos), Imagine (upscale output), Present/Animate
  source photo cleanup, Family Archive / Restoration Studio.
- **Tests:** backend `tests/test_enhance.py`, worker tests, frontend `Enhance.test.tsx`.

### A4. Clean — audio separation and denoise

**Utility / Studio capability**, not necessarily a standalone App. Priority: **medium**.

- **Scenario:** "Your recording has background noise, or you want the vocals / instrumental from
  a song, or a clean voice track for a podcast/Memoir." 
- **Model type:** audio source separation / speech enhancement.
- **Local model candidates:** Demucs (vocals/drums/bass/other; MIT), DeepFilterNet or RNNoise for
  denoise (check licences). 2–4 GB VRAM or CPU.
- **Worker:** `POST /v1/clean` with `audio`, `mode` (`denoise`, `vocals`, `instrumental`);
  returns WAV; capabilities/models `clean`.
- **Offline fallback:** no real separation offline; use a basic high-pass / noise-gate filter in
  pure Python clearly marked "basic filter", or disable separation modes.
- **Backend:** `services/clean.py`; routes under `/api/clean/`; storage `~/.avatar/clean/`.
- **Integrations:** Podcast / Interview Studio (clean guest recordings), Memoir/Care recordings
  (denoise), Karaoke / Cover Studio (instrumental + vocal stems), Dub.
- **Tests:** backend/worker/frontend per convention.

### A5. Edit — instruction-based image editing (Imagine tab, not a new App)

**Priority: medium-high; implement as an Imagine mode.**

- **Scenario:** "Change the background, remove an object, restyle a coat, make it evening."
- **Model type:** instruction-based image editing (diffusion edit model).
- **Local model candidates:** InstructPix2Pix (light), Qwen-Image-Edit, FLUX.1 Kontext (check
  licences), OmniGen; 8–20 GB VRAM depending on model.
- **Worker:** extend image engine with `POST /v1/image/edit` (image + instruction + strength) or a
  new `/v1/edit` endpoint; keep `/v1/image` compatible.
- **Offline fallback:** cannot really edit locally without worker; disable edit with honest "needs
  local edit model" note, while Imagine text-to-image demo still works.
- **Backend:** extend `services/imagine.py` (`generate_edit`) and routes
  `POST /api/imagine/images/edit`; same gallery/labels/metadata.
- **UI:** Imagine mode switch "Create / Edit" with image upload, instruction, strength; result
  saves to same gallery.
- **Integrations:** Storyboard / Animatic Studio consistency edits, Music Video scenes, Casting
  Room character look changes.

### A6. Watch — video understanding (Look upgrade, not a new App)

**Priority: medium; implement as video support in Look.**

- **Scenario:** "Ask questions about a video clip, not just a photo."
- **Model type:** video-language model (VLM with frame sampling or native video).
- **Local model candidates:** Qwen2.5-VL / Qwen3-VL video inputs, VideoLLaMA, MiniCPM-V video;
  8–16 GB VRAM.
- **Worker:** extend `/v1/vision` or add `/v1/watch` with video upload + question; sample frames
  or pass video frames; returns answer.
- **Offline fallback:** built-in inspector can analyse sampled frames (size, palette, motion
  between frames) and say honestly what it cannot understand.
- **Backend/UI:** extend `/api/look/sessions` to accept video uploads (MP4/WebM) and show video
  preview; history shows media type.
- **Integrations:** Shorts / Clip Studio, Audio Description Studio, Dub (source video analysis).

### A7. Speech-to-speech translation (Dub Studio upgrade)

**Priority: medium.**

- **Scenario:** upload a video/audio file and get translated speech in another language without
  manually typing/pasting a script.
- **Model type:** speech-to-speech translation (or pipeline Whisper STT + LLM translate + TTS).
- **Local model candidates:** SeamlessM4T v2 (~3–8 GB), or reuse existing local STT + LLM + TTS.
- **Worker/backend:** add audio/video upload to `services/creator_studios.py` Dub path; store the
  extracted audio or transcript; real local STT endpoint already exists (`/api/stt`), LLM translate
  exists, TTS exists. First slice can compose the existing local endpoints without a new model;
  later add optional SeamlessM4T worker endpoint `/v1/translate`.
- **UI:** Dub Studio "Upload video/audio" option that fills the source script and language, plus
  optional video preview.
- **Tests:** upload → transcript → translated dub script → edit/play/render.

### A8. Singing voice conversion (enables Karaoke / Cover Studio)

**New model type:** singing voice conversion (SVC) + source separation (Clean).

- **Scenario:** "Take a song, keep the instrumental, let a persona sing it in their voice."
- **Local model candidates:** RVC, Seed-VC, so-vits-svc (check licences and consent requirements;
  require explicit voice-owner consent and label as synthetic cover).
- **Worker:** `/v1/voice/convert` with target reference audio/embedding + source vocal stem;
  returns WAV. Use existing TTS clone consent model for authorization.
- **Guardrails:** consent record mandatory; visible "AI cover" label; never offer impersonation of
  public figures; keep real vs synthetic separation.

## Proposed new Studios

| Studio | Depends on new abilities | Existing pieces reused | Priority |
| --- | --- | --- | --- |
| Music Video Studio | Sound, Edit (optional), Animate, Sing | Personas, TTS, lip-sync, Present render/export | 1 |
| Family Archive / Restoration Studio | Enhance, Colorize | Memoir, real voice recordings, Photo Clip/Animate, Look, Library shares | 2 |
| Storyboard / Animatic Studio | Edit, Sound (optional) | Imagine, TTS, Animate (optional), Present | 3 |
| Game Master / Tabletop Studio | Sound | LLM roleplay, Imagine, TTS voices, personas | 4 |
| 3D Exhibit / Diorama Studio | Sculpt | Docent, Present, TTS | 5 |
| Shorts / Clip Studio | Watch, Sound (optional) | Present, Dub, captions, shares | 6 |
| Audio Description Studio | Watch / Look | TTS, Present captions, exports | 7 |
| Karaoke / Cover Studio | Singing voice conversion, Clean | Sing, TTS/voice consent, lip-sync, Present | 8 |

### S1. Music Video Studio (`/studios/music-video`)

**Scenario.** "You have a song and want a music video → write or pick a Sing song, plan scenes per
verse/chorus, generate backdrops with Imagine/Edit, animate the persona singing with Animate +
lip-sync, add Sound effects, preview and export a clip."

- **Data model:** project JSON in `~/.avatar/studios/music-video/projects.json` (or
  `~/.avatar/music-video/`): id, title, song_id (Sing song record or snapshot), scene list
  (`order`, `lyrics_excerpt`, `prompt`, `style`, `image_id`, `motion`, `duration`, `sound_ids`),
  persona_id, voice, status, created_at/updated_at.
- **Flow:** Step 1 pick/generate song → Step 2 auto-split lyrics into scene beats → Step 3
  generate/edit scene images (persona reference) → Step 4 animate scenes (Animate) or lip-sync
  persona performance (MuseTalk + song WAV via Sing clip path) → Step 5 add Sound clips → Step 6
  export: at minimum downloadable project bundle + scene sequence preview; full muxed MP4 render
  via ffmpeg when available (concatenate scene clips/GIFs with song audio, burn AI label).
- **APIs:** `/api/music-video/projects` CRUD, `/api/music-video/projects/{id}/scenes`,
  `/api/music-video/projects/{id}/render`; reuse `/api/sing/songs/{id}/clip` for lip-sync chorus.
- **Offline fallback:** demo motion via Animate renderer + Pillow/ffmpeg slideshow synced to song
  WAV; clearly marked demo. Without ffmpeg, export animated GIF/audio bundle.
- **Tests:** backend project CRUD + render fallback; frontend wizard flow; Playwright scene board.

### S2. Family Archive / Restoration Studio (`/studios/archive`)

**Scenario.** "You want to preserve and share family history → collect old photos, restore and
colourise them, record real memories in your own voice, then get a book, a slideshow film or a
consented 'living portrait' clip."

- **Flow:** Step 1 archive shelf (photos with captions, dates, people) → Step 2 Enhance/Colorize
  each photo (store original + restored versions, never overwrite original) → Step 3 record real
  memories (reuse Memoir recording/transcription consent gates) → Step 4 assemble chapter /
  slideshow film (real voice audio over restored photos, captions, honest "Restored photo" and
  "AI-colourised" labels) → Step 5 optional Photo Clip/Animate preview of a restored photo marked
  synthetic; Step 6 export book/audiobook pack or read-only family share.
- **Data model:** reuse Memoir sessions/chapters + new archive entries (photo original id,
  enhanced id, mode, labels, order, caption). Store under `~/.avatar/archive/` or extend
  `~/.avatar/memoir/`.
- **Important labels:** restored/colourised photos must say "Restored" / "AI-colourised"; real
  voice recording stays labelled real; synthetic motion/likeness stays synthetic and separate.
- **Tests:** enhancement integration with mocked worker; original preserved; slideshow/slideshow
  export fallback (Pillow + ffmpeg / PDF) and share read-only.

### S3. Storyboard / Animatic Studio (`/studios/storyboard`)

**Scenario.** "You have an idea or script → break it into panels, cast personas, write lines,
generate consistent panel images, add voice/SFX, preview an animatic and export."

- **Flow:** script input → shot/panel list (LLM or manual) → per-panel image generation with
  consistent character reference (Imagine + Edit later) → per-panel dialogue/narration with
  persona voice (`/api/tts`) → optional slight motion (Animate) and Sound (later) → animatic
  preview (sequence of panels with audio timing) → export PDF/HTML storyboard + optional MP4/GIF
  animatic.
- **Offline fallback:** Imagine/Pillow demo images, TTS demo/voice unavailable note, ffmpeg or
  browser-based preview without render.
- **Data model:** `~/.avatar/storyboard/projects.json`; panels with order, prompt, image_id,
  dialogue, speaker_persona_id, duration.
- **APIs:** `/api/storyboard/projects` CRUD + `/panels` + `/preview`/`/export`.
- **Tests:** project creation, panel image/audio attachment, export PDF (Pillow), animatic
  fallback (GIF/HTML), validation.

### S4. Game Master / Tabletop Studio (`/studios/tabletop`)

**Scenario.** "You want to run a tabletop campaign → create a world and NPC cast, let a persona
host narrate scenes, illustrate key moments, add ambience/SFX, roll dice, and finish with a recap
and portrait gallery."

- **Flow:** campaign setup (genre, tone, safety rules) → cast/world sheets → live session loop
  (player action → LLM GM narration + optional dice roll from existing tabletop dice logic →
  optional Imagine scene/portrait + Sound ambience → save turn) → session end recap + NPC portrait
  gallery + export transcript.
- **Dependencies:** Sound ability; existing LLM, Imagine, TTS voices, persona templates.
- **Data model:** campaigns/sessions/turns under `~/.avatar/tabletop/`.
- **Offline fallback:** deterministic demo GM prompts and Imagine demo images, clear notes.
- **Safety:** content boundaries (session zero settings), no real-person likeness without
  consent, label AI images/audio.

### S5. 3D Exhibit / Diorama Studio (`/studios/3d-exhibit`)

**Scenario.** "You run a small museum or want a 3D diorama → turn object photos into 3D models,
attach approved facts (Docent-style), and let a persona guide narrate on a kiosk/embed page."

- **Depends on:** Sculpt ability + existing Docent pack/approval flow + Present/TTS.
- **Flow:** objects list → Sculpt from photos (GLB + preview) → curator approves facts/sources →
  assign persona guide voice → publish exhibit page/QR/embed with 3D viewer and narrated notes.
- **Honest fallback:** if no Sculpt worker, show photos + 360 placeholder and clear "3D needs
  local worker" notice.
- **Reuse:** Docent public pages/QR, Library shares, AI labels.

### S6. Shorts / Clip Studio (`/studios/shorts`)

**Scenario.** "You have a long video or podcast → get chapter markers, vertical short clips with
captions, optional persona intro/outro, translations."

- **Depends on:** Watch (video understanding) + ffmpeg; optional Sound/Dub.
- **Flow:** upload long video/audio → transcribe (existing STT) → Watch/Look scene/chapter
  analysis → pick suggested moments → ffmpeg crop to 9:16 with burned captions and AI label →
  optional persona voice intro, optional Dub translation → download/share.
- **Offline fallback:** if no STT/watch worker, disable analysis and show honest requirements;
  ffmpeg clipping can still work from manual timestamps when ffmpeg exists.
- **Safety/consent:** user-provided media only; signed media labels; no scraping.

### S7. Audio Description Studio (`/studios/audio-description`)

**Scenario.** "Make a film or clip accessible → generate timed audio descriptions between dialogue
and export an audio description track."

- **Depends on:** Watch/Look + TTS (or human-edited script).
- **Flow:** upload video → sample scenes/timeline → draft descriptions → user edits/adds timing →
  TTS narration track + SRT/audio export; clearly label synthetic narration.
- **Reuse:** Present captions/subtitles, Library shares/export.

### S8. Karaoke / Cover Studio (`/studios/karaoke`)

**Scenario.** "You want a cover song with a persona's voice → take a song, separate vocals and
instrumental, convert the lead vocal to the persona's consented voice, add synced lyrics and
optional lip-sync video."

- **Depends on:** Clean (Demucs) + Singing voice conversion (RVC/Seed-VC).
- **Flow:** upload song → separate stems → pick persona + consent confirmation → convert vocal →
  preview cover, synced lyrics (LRC/SRT) → optional lip-sync clip (Sing clip path) → export.
- **Guardrails:** strict consent record for voice conversion; visible "AI cover" label; block
  public-figure mimicry; local-only.

## Wave 2 — after all Wave 1 basics are built

Wave 2 assumes Imagine, Animate, Look (persona-first + Watch), Sing, Sound, Sculpt,
Enhance/Colorize, Clean, Edit, Watch, speech-to-speech Dub, and singing voice conversion are all
available. It adds new model types that are still missing, then studios that become possible when
everything above exists.

### Wave 2 new basic abilities

| Ability | Model type | Local candidates (check licences) | Typical VRAM | Offline fallback |
| --- | --- | --- | --- | --- |
| **Mirror** | Real-time face/hand/pose tracking + motion transfer | MediaPipe FaceMesh/Hands/Pose, LivePortrait, DWPose/RTMPose, MimicMotion/UniAnimate/Wan Animate | CPU–4 GB live; 8–16 GB recorded transfer | Preset motion loops / disabled with honest note |
| **Capture** | 3D scene reconstruction / Gaussian splatting | nerfstudio/gsplat, OpenSplat, COLMAP | 8–16 GB | 360 photo tour (not 3D) with note |
| **Restyle** | Video-to-video editing preserving motion | Wan VACE, LTX-Video video-to-video, CogVideoX + ControlNet, AnimateDiff + ControlNet | 12–24 GB | ffmpeg/Pillow colour grade + grain labelled "basic filter" |
| **Scribe** | Speaker diarization + alignment + chapters | pyannote.audio, NeMo diarization, WhisperX + existing STT | 1–4 GB or CPU | Existing STT without speaker labels + note |
| **Cutout** | Image/video segmentation and alpha matting | SAM 2, BiRefNet, rembg/U2-Net, RobustVideoMatting | 1–4 GB or CPU | Pillow edge/colour removal for plain backgrounds |
| **Dress** | Virtual try-on / garment transfer | IDM-VTON, CatVTON, OOTDiffusion | 6–12 GB | Disabled with "needs local try-on worker" |
| **Scan** | OCR + document layout/table extraction | PaddleOCR, Surya, TrOCR, dots.ocr, olmOCR | CPU–8 GB | No fake OCR; clear "needs local OCR worker" notice |
| **Verify** | AI-media forensics + provenance checks | AASIST (audio anti-spoof), image AI detectors, metadata/C2PA/HMAC verification | CPU–4 GB | Provenance/metadata/signature checks only; detector is never presented as definitive |
| **Gesture** | Audio-driven body/hand gesture generation | EMAGE, TalkSHOW, local expression modelV2, CyberHost, Sonic | 8–16 GB | Existing MuseTalk lip-sync only + note |
| **Revoice** | Speech voice conversion preserving timing/emotion | Seed-VC, OpenVoice, RVC speech mode | 2–6 GB or CPU | Existing TTS reading transcript (prosody differs) + note |

#### B1. Mirror — `/mirror`

- **Scenario:** "You want your persona to move with you → webcam drives head pose, blinks,
  expressions and hand/body motion live for calls, streams and overlays; or record a motion clip
  and transfer it to a persona photo (dance, wave, gesture)."
- **New model type:** real-time tracking/retargeting and recorded motion transfer.
- **Shape:** browser-side landmarks (MediaPipe Web, camera frames stay on device) + local WebSocket
  `/api/mirror/sessions`; worker `POST /v1/mirror` for LivePortrait/pose-conditioned video;
  storage `~/.avatar/mirror/` for recorded loops. Camera/mic only after explicit user gesture;
  recordings stay local unless shared; AI labels on synthetic performances.
- **Fallbacks:** preset motion loops (nod, wave, dance) rendered by Animate; no webcam tracking
  when the helper is absent — say so.
- **Integrations:** Live Show Studio, Talk & Play live video avatar, Practice body language,
  Choreo Studio, Puppet Theater.

#### B2. Capture — `/capture`

- **Scenario:** "Photograph or film a room, exhibit or garden → get a navigable 3D scene for a
  kiosk, VR headset, embed or video backdrop."
- **New model type:** multi-view 3D reconstruction / Gaussian splatting (Sculpt covers single
  objects; Capture covers spaces).
- **Shape:** async job-based `POST /v1/capture` (upload photos/video, poll status because
  reconstruction is slow); returns splat/GLB + preview video; storage `~/.avatar/capture/`.
- **Fallbacks:** 360 photo tour viewer from uploaded stills, clearly labelled not-3D; no fake
  geometry.
- **Integrations:** Immersive Venue / Space Studio, Present backdrops, Family Archive (family
  home), 3D Exhibit.

#### B3. Restyle — `/restyle`

- **Scenario:** "Keep the motion, change the look → upload a clip and restyle lighting, weather,
  era, animation or set while preserving movement."
- **New model type:** video-to-video diffusion/editing (Edit is single-image; Restyle is
  temporally coherent video).
- **Shape:** async `POST /v1/restyle` with video + prompt + strength; MP4 result; storage
  `~/.avatar/restyle/`; heavy GPU so background job + progress.
- **Fallback:** deterministic colour-grade / LUT / film-grain via ffmpeg or Pillow, labelled
  "basic filter", never called generative restyle.
- **Integrations:** Music Video Studio, Documentary / Biopic Studio, Shorts / Clip Studio,
  Choreo.

#### B4. Scribe — `/scribe`

- **Scenario:** "Upload a recording → get who-said-what with timestamps, speaker labels and
  chapter markers."
- **New model type:** speaker diarization + word alignment (complements existing STT).
- **Shape:** extend `/v1/stt` or add `/v1/scribe` returning `{segments: [{speaker, start, end,
  text}], language}`; backend composes with LLM for chapters/summary; storage
  `~/.avatar/scribe/`.
- **Fallback:** existing local STT without speaker labels + deterministic chapters; UI marks
  "speaker labels need the local diarization helper".
- **Integrations:** Briefing / Meeting Intelligence Studio, Podcast / Interview Studio, Dub,
  Documentary interviews, Shorts, Access Studio.

#### B5. Cutout — `/cutout`

- **Scenario:** "Remove the background or isolate a person/object → transparent PNG or alpha
  video."
- **New model type:** image/video segmentation and matting.
- **Shape:** `POST /v1/cutout` image or short video, prompt/auto/point prompt; returns PNG alpha
  or WebM/MP4 matte; storage `~/.avatar/cutout/`.
- **Fallback:** Pillow edge/colour threshold for plain backgrounds, honest note; video matting
  disabled without worker.
- **Integrations:** Imagine/Edit, Present overlays, thumbnails, Storybook, Dress, stickers and
  Print Studio.

#### B6. Dress — `/dress`

- **Scenario:** "Put a garment on your persona → upload a clothing photo and see the persona
  wearing it, save as a new look."
- **New model type:** virtual try-on / garment transfer.
- **Shape:** `POST /v1/dress` person image + garment image + category; PNG result; storage
  `~/.avatar/dress/`; consent and safety moderation required; no minors/sexualized try-on.
- **Fallback:** disabled with honest "needs local try-on worker" notice.
- **Integrations:** Fashion / Lookbook Studio, Casting Room looks, Campaign / Ad Studio, Imagine.

#### B7. Scan — `/scan`

- **Scenario:** "Photograph a document, receipt, sign or page → clean searchable text and tables."
- **New model type:** OCR + document layout/table extraction.
- **Shape:** `POST /v1/scan` image/PDF page; returns Markdown/JSON with blocks and tables; storage
  `~/.avatar/scan/`; feeds Ask documents and Archive letters.
- **Fallback:** no fake OCR; show "needs local OCR worker" and keep the image attached.
- **Integrations:** Ask, Memoir/Archive letters, Look "Read the text" upgrade, Dub source
  scanning, Access easy-read.

#### B8. Verify — `/verify`

- **Scenario:** "You received a photo, voice clip or video and want a second opinion whether it
  looks AI-generated or edited, plus a provenance check."
- **New model type:** media forensics / anti-spoofing detection combined with existing signed
  provenance.
- **Shape:** `POST /v1/verify` or backend `POST /api/verify/media` with image/audio/video; local
  detectors + metadata/C2PA/HMAC verification; storage of local check receipts; never definitive
  accusation, always "signals + confidence + provenance".
- **Fallback:** provenance/metadata/signature checks only; detector absent = say so.
- **Integrations:** public verify page, Library, Family Archive, Provenance / Media Desk Studio.

#### B9. Gesture — `/gesture`

- **Scenario:** "The talking head should move naturally → add body and hand gestures synchronized
  to speech, beyond lip-sync."
- **New model type:** audio-driven co-speech gesture / upper-body animation.
- **Shape:** `POST /v1/gesture` persona photo + WAV + optional style/energy; MP4 with AI label;
  storage `~/.avatar/gesture/`; combines with MuseTalk lips.
- **Fallback:** existing lip-sync only with note "body motion needs the local gesture worker".
- **Integrations:** Present, Talk & Play video replies, Music Video, Live Show, Lesson,
  Podcast video clips.

#### B10. Revoice — `/revoice`

- **Scenario:** "Keep my timing and emotion, but sound like another persona" — convert existing
  speech instead of reading text from scratch.
- **New model type:** speech voice conversion (distinct from TTS and from singing SVC).
- **Shape:** `POST /v1/revoice` source WAV + target voice id/reference + consent token; WAV with
  watermark and AI label; consent/anti-impersonation checks (no public figures, no minors).
- **Fallback:** existing TTS reading the transcript, noted as different prosody; or disabled.
- **Integrations:** Dub (timing-preserving), Podcast guest voice, Live Show, Language Studio,
  Memoir only with explicit consent (real recording remains primary).

#### Pronunciation scoring (small add-on for Language Studio)

- **Model type:** acoustic pronunciation assessment / forced alignment (wav2vec2 phoneme model +
  alignment, or WhisperX word timestamps + GOP scoring). CPU–2 GB.
- **Shape:** backend scoring endpoint over `/api/stt`/forced alignment; returns per-word/phoneme
  scores and notes; offline fallback: text-level diff only with honest caveat.
- **Integrations:** Language Studio, Practice Studio, Lesson Studio.

#### Exploratory: Sign (text/speech → sign-language avatar)

- **Model type:** text-to-sign-language pose generation; local models are still research-grade
  and vocabulary-limited. Keep out of the committed build order; revisit for Access Studio when a
  reliable local model with clear licence exists. If added: always paired with captions and
  transcripts, never the only accessible output.

### Wave 2 new studios

| Studio | Uses Wave 1 + Wave 2 abilities | Priority |
| --- | --- | --- |
| Briefing / Meeting Intelligence Studio | Scribe, Watch, Scan, LLM, Present, Sound | 1 |
| Live Show / Stream Studio | Mirror, Sound, Imagine/Cutout, Sing/Revoice, Gesture, Watch, OBS overlays | 2 |
| Documentary / Biopic Studio | Family Archive, Enhance/Colorize, Scribe, Restyle, Look/Watch, Present, Sound | 3 |
| Access Studio | Scribe, Watch/Look, Scan, Audio Description, Present captions, Sign (exploratory) | 4 |
| Language Studio | Scribe, pronunciation scoring, Revoice, Talk & Play, Lesson, Sing, speech-to-speech | 5 |
| Fashion / Lookbook Studio | Dress, Cutout, Imagine/Edit, Enhance, Animate, Present, Sound | 6 |
| Campaign / Ad Studio | Dress/Cutout, Imagine/Edit, Present, Dub, Sound, Shorts formats | 7 |
| Interactive Story / Visual Novel Studio | LLM (Drama), Imagine/Edit, Cutout, Gesture/voices, Sound, Sing | 8 |
| Immersive Venue / Space Studio | Capture + Sculpt, Docent, TTS, Gesture, Access text version | 9 |
| Choreo / Dance Studio | Mirror recorded transfer, Animate, Sing/Music Video, Restyle, Sound | 10 |
| Puppet Theater / Kids Play Studio | Mirror, Storybook, Sing, Sound, Gesture, Animate + guardian controls | 11 |
| Provenance / Media Desk Studio | Verify, Scan, Scribe, Look/Ask, Library shares, audit | 12 |

#### S9. Briefing / Meeting Intelligence Studio (`/studios/briefing`)

**Scenario.** "Upload a meeting, interview or webinar → get a speaker-labelled transcript,
chapters, decisions, action items, a follow-up brief and a 60-second persona summary video."

- **Flow:** upload audio/video → Scribe (speakers + timestamps) + optional Watch/Scan for shared
  slides → LLM extraction of decisions, risks, owners, action items → brief/email draft → optional
  Present summary clip with persona presenter → optional Dub translation.
- **Data:** `~/.avatar/briefing/` jobs with media refs, transcript segments, brief JSON, share
  links; redaction/consent options; delete removes media and derived text.
- **Fallback:** STT transcript without speaker labels + deterministic extraction; TTS unavailable
  note for the summary clip.
- **Tests:** job create/list/delete, speaker segments passed through, extraction fallback, brief
  export, non-local worker guard.

#### S10. Live Show / Stream Studio (`/studios/live-show`)

**Scenario.** "Run a recurring persona-hosted show → show format and cue sheet, overlays, sound
stings, live avatar driven by your webcam or fully scripted, episodes and automatic highlights."

- **Flow:** show setup (format, cast, recurring segments) → cue sheet/rundown → live mode (Mirror
  webcam-driven persona or Present/Animate synthetic host, Sound stings, Imagine/Cutout overlays,
  guest personas) → local stream via existing OBS overlay/stream helpers → episode archive →
  highlights to Shorts / Access Studio.
- **Data:** `~/.avatar/live-show/shows.json`, episodes, cue sheets, overlay assets; never auto
  uploads or streams to third-party platforms without explicit user action.
- **Fallback:** recorded rehearsal mode using Present/Animate + overlay pages; live tracking
  needs Mirror helper.
- **Safety:** clear synthetic-host disclosure on stream overlay; guest consent; moderation hooks.

#### S11. Documentary / Biopic Studio (`/studios/documentary`)

**Scenario.** "Turn real interviews and family archives into a short documentary film with
restored photos, honest narration and disclosure credits."

- **Flow:** project brief → ingest real interview recordings (Scribe transcripts, real voices kept
  primary) → restored/colourised photos from Family Archive → optional archival Restyle clips
  (clearly labelled synthetic when used) → chapter markers and narration timeline → Sound
  ambience/music → MP4 + SRT + disclosure/provenance sheet + poster.
- **Rules:** real recordings and synthetic restyle/voice segments are always labelled separately;
  no synthetic replacement of a real interviewee's voice unless explicitly chosen and labelled.
- **Fallback:** slideshow film with real audio + restored photos via Pillow/ffmpeg; restyle clips
  disabled without worker.

#### S12. Access Studio (`/studios/access`)

**Scenario.** "Make a video, audio or document accessible → captions, audio description, easy-read
summary and optional signing avatar."

- **Flow:** upload media/doc → Scribe captions (SRT/VTT) + speaker labels → Audio Description
  draft with timing (Watch/Look) → Scan/LLM easy-read summary → optional sign avatar (only when
  the exploratory Sign model is available) → accessible package page with player, transcripts and
  download pack.
- **Fallback:** captions from existing STT; manual timing editor for descriptions; sign avatar
  hidden with honest "not available yet" note.
- **Rules:** sign avatar is never the only output; captions/transcript always present; AI
  narration labelled.

#### S13. Language Studio (`/studios/language`)

**Scenario.** "Practise a language with a persona → roleplay real situations, get pronunciation
and phrasing feedback, learn with songs and graded mini-lessons."

- **Flow:** choose target language + scenario (travel, interview, café) → dialogue turn with
  persona (text/voice) → pronunciation scoring (word/phoneme) + gentle corrections → drills and
  micro-lesson (Lesson Studio) → song-based practice (Sing with lyrics in target language) →
  progress history and export.
- **Fallback:** text-only roleplay with deterministic feedback; pronunciation scoring requires
  local acoustic helper; speech playback requires voice helper.

#### S14. Fashion / Lookbook Studio (`/studios/lookbook`)

**Scenario.** "Build a persona wardrobe and lookbook → try garments on the persona, generate
looks and runway clips, export a lookbook."

- **Flow:** persona + garment uploads (Cutout cleanup) → Dress variants → scene backdrop
  (Imagine/Edit) → lookbook cards (Enhance) → runway loop (Animate + optional music) → PDF/HTML
  lookbook + share; consent and safety moderation for all try-on images.
- **Fallback:** garment cutout + simple composite clearly marked demo, or disabled try-on with
  honest note; lookbook layout still works with existing photos.

#### S15. Campaign / Ad Studio (`/studios/campaign`)

**Scenario.** "One product brief → a pack of presenter ads in several lengths, formats and
languages."

- **Flow:** brief + product assets (Cutout/Edit/Imagine scenes) → persona presenter scripts for
  15/30/60 s and 16:9/9:16/1:1 → Present renders with captions/provenance → Dub translations →
  Sound stings → export/share pack and variant comparison.
- **Fallback:** demo product scenes, Present preview/fallback render, note where model helpers
  are absent; never auto-publish to ad platforms.

#### S16. Interactive Story / Visual Novel Studio (`/studios/visual-novel`)

**Scenario.** "Create a branching illustrated story with voiced characters, choices and a
playable ending."

- **Flow:** premise → world/character sheets (personas) → branching graph (reuse Drama
  templates/seeds) → scene backgrounds and portraits (Imagine/Edit with consistent character
  references, Cutout layers) → voiced lines (TTS/Revoice) + ambient Sound + optional Sing →
  playable HTML export with save-state JSON and a recorded video playthrough.
- **Safety:** content boundaries for younger players; AI labels in exported pages; no external
  CDN dependencies in exports.

#### S17. Immersive Venue / Space Studio (`/studios/venue`)

**Scenario.** "Turn a real room, gallery or exhibit into a 3D walkthrough with a persona guide
who answers only from curator-approved facts."

- **Flow:** Capture space (phone photos/video) + Sculpt objects → curator approves facts/sources
  (reuse Docent) → persona guide waypoints with TTS/Gesture narration → publish QR/VR/embed page
  with accessible text version and transcript.
- **Fallback:** photo tour with approved facts, clearly not 3D; same approval/transparency log.

#### S18. Choreo / Dance Studio (`/studios/choreo`)

**Scenario.** "Make a persona dance to a song or copy a move from a reference clip, then export
a loop or a step-by-step tutorial."

- **Flow:** reference motion (upload/preset) + full-body persona photo → Mirror recorded motion
  transfer/Animate → sync with Sing song or uploaded audio → optional Restyle backdrop → export
  loop, tutorial breakdown, and music-video scene.
- **Fallback:** preset motion loops + song; pose transfer requires local motion helper; AI label
  burned in.

#### S19. Puppet Theater / Kids Play Studio (`/studios/puppet`)

**Scenario.** "A safe puppet theater for children: approved puppet cast, story and songs, child
moves the puppet on camera or taps actions, show is saved locally."

- **Flow:** guardian picks approved cast/voices and time limit → pick story or song → child
  controls puppet (Mirror camera tracking or on-screen actions) → scenes/story narration/SFX
  (Storybook + Sing + Sound + Gesture) → local recording and playback; no open-ended chat, no
  uploads, no sharing without guardian approval.
- **Fallback:** preset puppet animations with Storybook/Sing; Clear "camera tracking needs local
  helper" note.

#### S20. Provenance / Media Desk Studio (`/studios/provenance`)

**Scenario.** "A small museum, archive or newsroom receives media → verify provenance, label
what is synthetic, attach sources and publish disclosure pages."

- **Flow:** ingest files/links → Verify checks + metadata/C2PA/signature → Scan/Scribe extract
  text/transcripts → curator/user adds source, licence, consent → generate disclosure labels and
  read-only verification pages + audit log; Library receipt links.
- **Rules:** never declares media "fake" from a detector alone; presents signals, provenance and
  uncertainty; local-only checks.

## Wave 3 candidates - if more basic abilities are added after Wave 2

**Detailed Wave 3 plan (44 committed slices, phases 0–6, first 10-slice batch):**
[avatar-wave3-plan-2026.md](avatar-wave3-plan-2026.md).

The top-level App list is already capped at 10 by the navigation rule. Nearly every Wave 3
ability therefore lands as a **mode, upgrade or tool** rather than a new sidebar destination. These
are the genuinely different model types still missing after Wave 1 and Wave 2.

| Working title | New model type | Local open candidates (check licences) | Hardware | Offline / missing-worker behaviour | Folded into |
| --- | --- | --- | --- | --- | --- |
| **Duplex / Omni** | Full-duplex speech-language (omni) model | Qwen2.5-Omni / Qwen3-Omni, MiniCPM-o, Moshi | 8–16 GB (quantized lower) | Existing STT + LLM + TTS pipeline with honest note | Talk & Play live calls, Live Show |
| **Voice Design / Direct** | Text-described voice design + per-line acting/direction + multi-speaker dialogue TTS | Kokoro (CPU), local multi-speaker TTS, F5-TTS, Spark-TTS, Dia, Orpheus | CPU–8 GB | Existing preset/clone TTS, direction ignored with note | Casting Room voice tab, Present, Audio books, Sing |
| **Express** | Audio-driven full-face emotion, micro-expressions and gaze (beyond MuseTalk lips) | EMO, local expression model, MEMO, JoyVASA, Hallo | 8–16 GB | Existing lip-sync only + note | Present, Talk & Play replies, Music Video |
| **Sketch** | Sketch/scribble-conditioned image generation | SD + ControlNet Scribble/Lineart, local LoRA | 6–10 GB or existing Imagine worker | Cleaned sketch preview only; generation disabled with note | Imagine "Sketch" tab |
| **Vector** | Text/photo → SVG icons, logos, illustrations | LLM-generated SVG + renderer; StarVector, OmniSVG (check licences) | CPU–8 GB | Deterministic SVG templates / LLM code path | Imagine "Vector" tab, Campaign, Lookbook |
| **Diagram** | Text → structured diagram/mind-map/flowchart/infographic | LLM + deterministic SVG/HTML layout (no diffusion needed) | CPU | Local template renderer; no LLM needed for basic shapes | Lesson, Present, Briefing, Imagine "Diagram" |
| **Erase** | Video/image object removal and inpainting | ProPainter, E2FGVI, MiniMax-Remover, LaMa/ControlNet inpaint | 8–16 GB video; 4–8 GB image | Image Pillow inpaint demo disabled/honest; video disabled with note | Edit/Animate "Remove" tab, Shorts, Documentary |
| **Sense** | Affect/prosody/engagement analysis (voice emotion, face blendshapes, posture, eye contact) | wav2vec2 emotion, MediaPipe blendshapes, OpenFace-style models | CPU–2 GB | Transcript heuristics only, clearly marked basic | Practice Studio coach, Care sessions, Podcast insights |
| **Avatar 3D** | Single-photo 3D head/full-body reconstruction + rig | PIFuHD, ECON, TeCH, SMPL-X fitting, Gaussian head avatars | 8–16 GB | Static Sculpt GLB only + note | Live Show, 3D Exhibit, VR calls |
| **Relight** | Portrait/product relighting to match a scene | IC-Light, SwitchLight, DiLightNet | 6–12 GB | Pillow brightness/colour grade labelled basic | Imagine, Campaign, Lookbook, Present |
| **Interpreter** | Streaming speech-to-speech translation / bilingual duplex mode | SeamlessStreaming, Qwen-Omni (quantized) | 8–16 GB | Existing Dub pipeline (STT + LLM + TTS) with latency note | Dub Studio live mode, Talk & Play |
| **Gaze** | Eye-contact / gaze redirection | DeepVOG-style / gaze-correction models | 2–6 GB | Disabled with honest note | Present, Talk video replies |
| **Mix / Master** | Audio mixing, loudness and mastering | Matchering, DeepAFx | CPU | ffmpeg loudness normalisation labelled basic | Music Video Studio, Sing |
| **Sign / Lip-reading / World models** | Sign language recognition/synthesis, visual speech recognition, interactive world models | Research-grade, vocabulary-limited; not reliable open local models yet | Varies | Never promised; captions/transcripts remain primary | Access Studio (exploratory only) |

### Wave 3 priority if we keep going

1. **Duplex / Omni** — the biggest upgrade to Talk & Play: natural interruptions, tone, lower
   latency, one model instead of a three-step pipeline; keep existing pipeline as fallback.
2. **Voice Design / Direct** — unlocks real voice acting for every studio (emotion per line,
   multi-speaker audio drama, audiobooks) with light local options such as Kokoro on CPU.
3. **Sketch + Vector + Diagram** — new input/output modalities inside Imagine (drawing canvas,
   editable SVG, structured diagrams) with cheap or CPU-friendly fallbacks; no new sidebar entries.
4. **Express + Relight + Gaze + Mix/Master** — polish upgrades that make Present/Music Video/
   Campaign output look and sound much more alive; fold into existing render settings.
5. **Sense** — turns Practice/Care into measurable coaching with local affect analysis; honest
   "basic heuristics" fallback.
6. **Erase + Avatar 3D + Interpreter** — heavier, high-value additions once Wave 2 GPU workloads
   are stable; Avatar 3D depends on a rigged-avatar viewer/export decision.
7. **Sign / Lip-reading / World models** — keep exploratory; revisit only when credible local
   models with clear licences exist.

## Navigation when all basic abilities are built

The sidebar must **not** keep growing with every model ability. Wave 1 + Wave 2 produce 15+ model
abilities, but the top-level App list should stay compact (about 8–10 entries). Proposed policy:

**App entry cap and folding rules**

- **Top-level Apps (daily drivers, capped ~8–10):** Photo Clip, Talk & Play, Imagine, Animate,
  Look, Sing, Present, Personas & Casting Room, plus at most Sound and Sculpt/Enhance if user
  testing shows they are used as standalone destinations.
- **Fold into an existing App as a mode/tab:**
  - Imagine → Create / Edit / Enhance tabs (Generate, instruction edit, upscale/restore/colorize).
  - Animate → Motion / Restyle tabs (image-to-video motions, recorded motion transfer, video
    restyle).
  - Look → Photo / Video / Read tabs (VLM photo Q&A, Watch video questions, Scan OCR "read").
  - Sing → Song / Cover tabs (ACE-Step songs, singing voice conversion karaoke with consent).
  - Present → script/style/aspect plus optional Gesture toggle, Revoice delivery, Cutout overlay.
  - Personas & Casting Room → photo/voice/memory/roles plus Dress "looks" as a tab.
- **Put in Other tools (not persona-first destinations):** Cutout, Scan (standalone document
  scanner), Verify, Clean, Revoice utility, Scribe/diarization utility — surfaced as tool cards
  with clear labels, while their results are reused inside Apps/Studios.
- **Keep inside Studios only:** Mirror (Live Show / Puppet Theater / Talk video calls), Capture
  (Immersive Venue), Gesture (Present/Music Video), Dress (Lookbook/Campaign), Restyle
  (Documentary/Music Video), Scribe (Briefing/Podcast).
- **Create menu and command palette** stay curated (5–7 actions); the palette (`Ctrl+K`) can
  search every app, mode and studio without cluttering the sidebar.
- **Search/favorites/recent** replace a long static list: users pin 3–4 apps to the sidebar; the
  rest live in `/apps` and are one Ctrl+K away.

When the app count passes ~10 (or already with the 9th app), implement the **Apps hub** instead of
growing the sidebar further:

- **`/apps`** catalog page grouping apps by modality:
  - **Talk & stage:** Talk & Play, Photo Clip, Present
  - **Visual:** Imagine, Edit, Enhance, Cutout, Restyle
  - **Motion & 3D:** Animate, Mirror, Gesture, Sculpt, Capture
  - **Vision & documents:** Look, Watch, Scan, Verify
  - **Audio & music:** Sing, Sound, Clean, Revoice, Dub
  - **Identity:** Personas & Casting Room
- **Sidebar primary nav:** Home, Apps, Studios, Other tools + 3-4 pinned favorite/recent apps;
  keep `Photo Clip` / `Talk & Play` reachable from Home hero.
- **Home:** hero actions + Continue + favorite apps row + a compact "All apps" entry + Studios
  shelf; avoid a giant card wall.
- **Mobile:** bottom nav stays 5 items (Home, Apps, Studios, Other tools, Search/palette) with
  swipeable pinned apps; the command palette (`Ctrl+K`) indexes every app and studio.
- **Tests:** update `AppShell.test`, `routes.test`, `HomeView.test`, sidebar/command palette
  snapshots; verify active state for `/apps` does not collide with app routes.
- **Naming:** app names above (Sound, Sculpt, Enhance, Cutout, Scan, Mirror, Revoice, ...) are
  working titles; confirm final labels before adding them to i18n and route paths.

### Studio shelf when all 26 studios exist

A flat `/studios` list of 26 cards is not usable. Group the shelf into five categories driven by a
single `studioCatalog` data file (`id`, `title`, one-liner, `category`, `to`, `icon`, `status:
available | planned`, optional `badge`), and render only `available` studios as open cards.
Planned studios appear in a subtle "Planned studios" section with an honest status badge (or link
to this plan) instead of fake clickable cards.

| Category | Studios | Count |
| --- | --- | --- |
| **Stage & Play** | Music Video Studio, Shorts / Clip Studio, Live Show / Stream Studio, Choreo / Dance Studio, Karaoke / Cover Studio, Game Master / Tabletop Studio, Puppet Theater / Kids Play Studio | 7 |
| **Stories & Memory** | Storybook Studio, Memoir Studio, Family Archive / Restoration Studio, Documentary / Biopic Studio, Storyboard / Animatic Studio, Interactive Story / Visual Novel Studio | 6 |
| **Work, Learning & Commerce** | Practice Studio, Lesson Studio, Podcast / Interview Studio, Dub Studio, Briefing / Meeting Intelligence Studio, Language Studio, Fashion / Lookbook Studio, Campaign / Ad Studio | 8 |
| **Access & Trust** | Access Studio, Audio Description Studio, Provenance / Media Desk Studio | 3 |
| **3D & Venues** | 3D Exhibit / Diorama Studio, Immersive Venue / Space Studio | 2 |

Shelf behaviour:

- **Header:** title, one-line explanation, search box ("Search studios"), and category filter chips
  (`All`, `Stage & Play`, `Stories & Memory`, `Work, Learning & Commerce`, `Access & Trust`,
  `3D & Venues`) with counts.
- **Top rows:** "Pick up where you left off" (recent studio projects, up to 3) and pinned/favorite
  studios (user can pin 3–4); then category sections in the order above with 2–4 cards per row
  on desktop and horizontal scroll or compact stacked cards on mobile.
- **URL state:** `/studios?category=stage-play&q=music` so filtered views are shareable and the
  back button works; keep `/studios/:studioId` routes unchanged.
- **Breadcrumbs:** studio pages show `All studios / <Category> / <Studio>` and return to the
  filtered shelf.
- **Active nav:** sidebar `Studios` stays highlighted for `/studios`, `/studios/music-video` and
  other nested studio routes; an individual studio is not added to the primary sidebar.
- **Command palette:** indexes all studios with their category as a hint; a query like "music" or
  "access" surfaces the right studio without opening the shelf.
- **Home:** shows at most 3–4 favorite/recent studios plus an **All studios** link; it never
  renders all 26.
- **Planned vs available:** existing 6 studios are `available`; new studios start as `planned`
  and flip to `available` in the same change that ships their page, backend service, docs and
  tests (no dead cards).
- **Tests:** catalog grouping/counts, search + category filter URL state, planned/available
  rendering, breadcrumb links, mobile overflow at 360/390/430 px, active state for nested studio
  routes, and existing shelf tests updated from six flat cards to grouped sections.

## Recommended build order

1. **Phase 1 — Sound ability + App** (9th App): worker `/v1/sound` + built-in offline synth,
   `/sound` page, gallery, docs/guide, tests, README/architecture updates. Low risk, unlocks
   studio value immediately.
2. **Phase 2 — Music Video Studio** (`/studios/music-video`): combines Sing + Animate + Imagine +
   Sound + lip-sync; deliver scene board, demo render with ffmpeg/GIF fallback, project storage,
   docs and tests.
3. **Phase 3 — Enhance ability + Family Archive / Restoration Studio**: worker `/v1/enhance`
   (upscale/restore/colorize) + Pillow fallback; integrate with Memoir/Imagine and build archive
   studio with careful real-vs-synthetic labels.
4. **Phase 4 — Edit ability in Imagine + Storyboard / Animatic Studio**: edit tab + panel
   workflow with PDF/animatic export.
5. **Phase 5 — Game Master / Tabletop Studio** (after Sound), then **Sculpt + 3D Exhibit /
   Diorama Studio** when 3D viewer/GLB export scope is approved.
6. **Phase 6 — Watch upgrade for Look + Shorts / Clip Studio + Audio Description Studio**.
7. **Phase 7 — Clean utility + Singing voice conversion + Karaoke / Cover Studio** with consent
   guardrails.

### Wave 2 phases (after Phases 1–7 are complete)

8. **Phase 8 — Light high-leverage helpers + Apps hub:** Cutout, Scribe (diarization), Scan (OCR);
   build the `/apps` hub and sidebar/mobile nav simplification before the app count grows further;
   upgrade Present (cutout overlays), Ask (Scan), Podcast (Scribe speaker labels), Shorts/Clip
   Studio.
9. **Phase 9 — Briefing / Meeting Intelligence Studio** on Scribe + Watch + Scan + LLM + Present
   (practical, low GPU, immediate value).
10. **Phase 10 — Mirror (real-time tracking + recorded motion transfer) + Gesture
    (audio-driven body motion):** upgrade Present/Talk video replies to full-body gesture; build
    **Live Show / Stream Studio** and **Choreo / Dance Studio**; extend Music Video Studio.
11. **Phase 11 — Verify + Access Studio + Provenance / Media Desk Studio:** trust and
    accessibility layer using Verify, Scribe captions, Audio Description, Scan easy-read; keep
    Sign exploratory until a reliable local model exists.
12. **Phase 12 — Revoice + pronunciation scoring + Language Studio:** upgrade Dub (timing-
    preserving revoice) and Podcast/Live Show; ship Language Studio with pronunciation feedback,
    roleplay, lessons and songs.
13. **Phase 13 — Dress + Cutout + Fashion / Lookbook Studio + Campaign / Ad Studio;** then
    **Documentary / Biopic Studio** (can start earlier with Family Archive + Enhance + Scribe;
    Restyle adds archival clip restyling later).
14. **Phase 14 — Capture (3D spaces) + Immersive Venue / Space Studio + Restyle + Interactive
    Story / Visual Novel Studio + Puppet Theater / Kids Play Studio.** Interactive Story can
    start after Phase 10 using existing LLM/Imagine/voices/Gesture/Sound; Capture/Restyle are the
    heaviest final model additions.

Sequencing rationale: start Wave 1 with Sound because it is a missing modality, has a simple
API/offline fallback and amplifies existing apps immediately; Music Video proves the multi-ability
studio pattern; Enhance/Archive adds real-life value with modest hardware; Edit/Storyboard unlocks
creator workflows; heavier/nichier 3D, Watch and SVC come later. In Wave 2, ship the light
helpers (Cutout/Scribe/Scan) and the Apps hub first, then practical studios (Briefing, Access,
Language) before the heavier real-time/3D studios; Mirror + Gesture unlock live presence and make
presenter video feel much more alive, while Capture/Restyle/Capture remain last because of their
GPU cost and UI scope.

## Work slice estimate

A slice is one vertical, deployable increment: backend/worker/API + minimal UI + tests + docs +
deploy verification (multi-step studios are split into 2–4 vertical slices, one per user-visible
capability). Already-built Imagine, Animate, Look and Sing are not counted.

### Wave 1 remaining: 36 slices

| Item | Slices | Slice breakdown |
| --- | --- | --- |
| Navigation foundation | 2 | `/apps` hub + Home/mobile/palette reduction; Studio shelf categories/search/planned-status foundation |
| Sound app | 1 | Worker `/v1/sound` + built-in synth + `/sound` page/gallery/tests |
| Sculpt app | 2 | Worker/API/storage; 3D viewer + turntable preview + GLB export/tests |
| Enhance | 1 | Worker/API + Pillow fallback + Imagine/Memoir integration |
| Clean | 1 | Worker/API + basic filter fallback + Podcast/Memoir hooks |
| Edit (Imagine tab) | 1 | Edit endpoint + Imagine Create/Edit UI + gallery/tests |
| Watch (Look tab) | 1 | Video upload + worker + Look Photo/Video tabs |
| Speech-to-speech Dub | 1 | Audio/video upload → STT + translate + TTS in Dub |
| SVC + Cover tab | 2 | SVC worker + consent; Sing Cover tab + synced lyrics/lip-sync |
| Music Video Studio | 4 | Project CRUD/scene board; scene image generation; scene motion/lip-sync to song; export/render + tests |
| Family Archive / Restoration Studio | 3 | Archive shelf + Enhance/Colorize; real memories recording; slideshow/book/export/share |
| Storyboard / Animatic Studio | 3 | Projects/panels + images; voices/timing; animatic preview + PDF/export |
| Game Master / Tabletop Studio | 3 | Campaign/cast + GM loop/dice; Imagine scenes/portraits + Sound; recap/export/safety |
| 3D Exhibit / Diorama Studio | 3 | Objects + Sculpt gallery; Docent facts/approval; public exhibit page/viewer/QR |
| Shorts / Clip Studio | 3 | Upload + Scribe/Watch analysis; ffmpeg vertical clips/captions; Dub/share pack |
| Audio Description Studio | 2 | Analysis/draft + timed editor; TTS track + SRT/export |
| Karaoke / Cover Studio | 3 | Clean stems + upload; SVC + consent; synced lyrics + lip-sync/export |

### Wave 2: 60 slices

| Item | Slices | Slice breakdown |
| --- | --- | --- |
| Cutout | 1 | Worker/API + Pillow fallback + UI |
| Scribe | 1 | Diarization worker + segments API + fallback |
| Scan | 1 | OCR worker + document UI + Ask integration |
| Verify | 2 | Detector worker/API + provenance checks; verify UI/receipts |
| Revoice | 2 | Worker + consent/watermark; Dub/Podcast integration |
| Pronunciation scoring | 1 | Forced-alignment endpoint + text-diff fallback |
| Mirror | 3 | Browser tracking/live session; recorded motion-transfer worker; Talk/overlay integration |
| Gesture | 2 | Gesture worker; Present integration/label |
| Dress | 2 | Try-on worker; consent/safety gates + UI |
| Capture | 3 | Async reconstruction job/queue; splat viewer; 360 fallback/export |
| Restyle | 2 | Async video worker; UI + basic-filter fallback |
| Briefing / Meeting Intelligence Studio | 3 | Upload + Scribe transcript; extraction/brief; summary video/export |
| Live Show / Stream Studio | 4 | Show/cue data; live avatar mode; overlays/Sound; episodes/highlights |
| Documentary / Biopic Studio | 4 | Project/timeline; interviews + archive; restyle clips; export/disclosure |
| Access Studio | 3 | Captions/transcript; audio description; easy-read/package + sign placeholder |
| Language Studio | 3 | Roleplay + pronunciation; lessons; songs/progress |
| Fashion / Lookbook Studio | 3 | Wardrobe + try-on; looks/scenes; lookbook/runway export |
| Campaign / Ad Studio | 3 | Brief/scripts; Present formats; Dub/localization/pack |
| Interactive Story / Visual Novel Studio | 4 | Branch graph/editor; scenes/portraits; voices/Sound; playable export |
| Immersive Venue / Space Studio | 3 | Capture/Sculpt models; facts/guide; public/VR/access page |
| Choreo / Dance Studio | 3 | Motion reference + transfer; song sync; tutorial/export |
| Puppet Theater / Kids Play Studio | 3 | Guardian controls/cast; puppet control/Mirror; story/Sing/SFX/recording |
| Provenance / Media Desk Studio | 3 | Verify/metadata ingest; sources/licences/disclosure; verification pages/audit |
| Navigation/studio shelf rollout polish | 1 | Pinning/recent/search across apps + 26 studios |

### Totals

- **Wave 1 remaining:** 36 slices (nav 2 + abilities 10 + studios 24).
- **Wave 2:** 60 slices (abilities 20 + studios 39 + nav polish 1).
- **Committed plan total:** **96 slices** (~90–100 depending on splitting) across **14 phases**
  (Wave 1 phases 1–7, Wave 2 phases 8–14).
- **Wave 3 candidates (not committed):** roughly **15–20 additional slices** if the top seven
  candidates are promoted later; no new studios are scheduled for Wave 3 yet.

## Per-ability implementation checklist (repeat for each item)

- [ ] Model licence checked and documented.
- [ ] Worker: config fields (`AVATAR_WORKER_<NAME>_*`), lazy engine import, engine tests with fake
      engine, `/v1/<name>` route with validation, `/health` capabilities/models.
- [ ] Backend: service module using `local_worker` loopback guard, deterministic offline fallback
      with honest note, storage under `~/.avatar/<name>/`, REST routes with 422/404 handling,
      AI labels/metadata, tests incl. non-local worker guard.
- [ ] Frontend: `api/<name>.ts`, page under `views/<name>/`, route in `App.tsx` + `routes.ts`,
      sidebar/mobile nav + Create menu + Command palette + Home card (for Apps), i18n en/ru/zh,
      gallery/history, error/loading states, tests.
- [ ] Docs: `docs/guides/<name>.md`, README table/helper/guide list, `docs/guides/README.md`,
      architecture SVG/alt text bump (`?v=N`), `docs/architecture.md`, `docs/subsystems/web-studio.md`.
- [ ] Verification: backend pytest, worker pytest, frontend vitest + `tsc`, build, deploy backend
      and web, verify through server localhost (tunnel is behind Basic Auth), screenshot desktop +
      mobile, check horizontal overflow and sidebar/bottom nav fit.
- [ ] Commit and push after verification; keep plan status updated.

## Local model reality check

Every ability in this plan is designed to run **inference locally**. No ability adds a cloud API
fallback: worker URLs must be loopback, and when a local model is missing the UI either uses a
deterministic local fallback or stays honestly disabled ("needs local worker"). Two practical
caveats are important for planning:

1. **Weights must be obtained once during setup.** Open-weight models are downloaded from their
   model host (for example Hugging Face) into the local cache on the GPU/worker machine, like
   MuseTalk and Qwen3-TTS today. After that, generation is offline. For air-gapped installs, an
   operator can pre-seed the cache or point the model path at a local directory; no user input
   leaves the machine either way.
2. **Local availability and quality vary by ability.** Not every listed model is equally mature,
   light or permissively licensed. The table below classifies the committed abilities. Anything
   marked "licence check" must be reviewed before it is bundled or recommended in README, and
   anything marked "research-grade" is not promised as a first-class feature until tested.

| Ability | Local open weights available today? | Hardware class | Notes / risks |
| --- | --- | --- | --- |
| Imagine (built) | Yes (SD-Turbo, SDXL, FLUX.1-schnell; FLUX.1-dev non-commercial) | Small–medium GPU (4–12 GB) | Loopback worker or built-in Pillow fallback |
| Animate (built) | Yes (LTX-Video, Wan 2.2 TI2V-5B, SVD) | Medium GPU (8–12 GB) | Built-in Pillow + ffmpeg fallback |
| Look (built) | Yes (Qwen2.5-VL 3B/7B, Qwen3-VL, MiniCPM-V); or local Ollama/llama.cpp endpoint | Small–medium GPU (4–12 GB) | Built-in Pillow inspector fallback; non-loopback ignored |
| Sing (built, Wave 1) | Yes (ACE-Step v1 3.5B; check model card licence) | Medium GPU (8–12 GB) | Built-in synth melody fallback; lip-sync clip needs MuseTalk |
| Sound (Wave 1) | Yes (Stable Audio Open, Tango 2, AudioGen) | Medium GPU (6–8 GB) | Licence check (Stability Community / model terms); built-in synth fallback |
| Sculpt (Wave 1) | Yes (TripoSR, Stable Fast 3D, Hunyuan3D-2) | Medium GPU (6–10 GB) | Licence check; 3D viewer/GLB scope; honest disabled state offline |
| Enhance (Wave 1) | Yes (Real-ESRGAN, GFPGAN/CodeFormer, DeOldify/DDColor) | CPU–small GPU (2–6 GB) | CodeFormer/DeOldify terms vary; Pillow Lanczos basic upscale fallback |
| Clean (Wave 1) | Yes (Demucs MIT, DeepFilterNet/RNNoise) | CPU–small GPU (2–4 GB) | Separation needs GPU for speed; basic filter fallback only |
| Edit (Wave 1) | Yes (InstructPix2Pix, Qwen-Image-Edit; FLUX.1 Kontext non-commercial) | Medium–large GPU (8–20 GB) | Disabled with honest notice without worker |
| Watch (Wave 1) | Yes (Qwen2.5-VL / Qwen3-VL video, VideoLLaMA) | Medium–large GPU (8–16 GB) | Frame-sampling fallback in local inspector |
| Speech-to-speech (Wave 1) | Yes, composed from local STT + LLM + TTS; SeamlessM4T v2 is a heavier single model | Small–medium GPU / CPU-friendly composition | SeamlessM4T licence is non-commercial — check before recommending; composition path avoids it |
| Singing voice conversion (Wave 1) | Yes (RVC, Seed-VC, so-vits-svc) | Small–medium GPU (2–6 GB) | Consent + licence/anti-impersonation guardrails mandatory |
| Cutout (Wave 2) | Yes (SAM 2, BiRefNet, rembg/U2-Net, RobustVideoMatting) | CPU–small GPU (1–4 GB) | SAM 2 model licence and BiRefNet/rembg terms check |
| Scribe (Wave 2) | Yes (pyannote.audio, NeMo diarization, WhisperX) | CPU–small GPU (1–4 GB) | pyannote pretrained models are gated with terms; fallback STT without labels |
| Scan (Wave 2) | Yes (PaddleOCR, TrOCR, dots.ocr, olmOCR) | CPU–small GPU (2–8 GB) | Surya/olmOCR terms check; no fake OCR fallback |
| Verify (Wave 2) | Partly (AASIST, open image detectors + provenance) | CPU–small GPU (1–4 GB) | Detectors are probabilistic and limited; never a definitive verdict; provenance path always local |
| Revoice (Wave 2) | Yes (Seed-VC, OpenVoice, RVC speech) | Small–medium GPU (2–6 GB) | Licence check + consent gate; TTS-transcript fallback |
| Pronunciation scoring (Wave 2) | Yes (wav2vec2 phoneme models + forced alignment) | CPU–small GPU (1–2 GB) | Quality varies by language; text-diff fallback with honest caveat |
| Mirror (Wave 2) | Yes (MediaPipe Apache-2.0; LivePortrait; DWPose/RTMPose; MimicMotion/UniAnimate/Wan Animate) | CPU–small GPU live (tracking) / 8–16 GB recorded transfer | LivePortrait/motion-transfer model licences check; camera frames stay local |
| Gesture (Wave 2) | Yes, research/community weights (EMAGE, TalkSHOW, local expression modelV2, CyberHost, Sonic) | Large GPU (8–16 GB) | Quality/setup varies; lip-sync fallback; verify licences |
| Dress (Wave 2) | Partly (IDM-VTON, CatVTON, OOTDiffusion) | Medium GPU (6–12 GB) | Many try-on weights are research/non-commercial — licence review; safety/consent gates; disabled offline |
| Capture (Wave 2) | Yes (nerfstudio/gsplat, OpenSplat, COLMAP) | Large GPU (8–16 GB) | Heavy setup/time; 360 photo tour fallback |
| Restyle (Wave 2) | Yes (Wan VACE, LTX-Video video-to-video, CogVideoX + ControlNet, AnimateDiff + ControlNet) | Large GPU (12–24 GB) | Heavy; licence check; basic colour-grade fallback only |
| Sign (exploratory) | Research-grade, vocabulary-limited | Varies | Not in committed build order; never the only accessible output |

**Hardware tiers used above**

- **Light (CPU or 1–4 GB):** Cutout, Scan, Scribe, basic Enhance, Verify, Pronunciation, Mirror
  tracking, small Revoice; also built-in demo fallbacks for Imagine/Animate/Look/Sing.
- **Medium (6–12 GB):** Imagine diffusion, Animate, Sing, Sound, Sculpt, Edit (small), Gesture
  (low end), Dress, SVC, Look VLM, Watch.
- **Heavy (12–24 GB+):** Restyle, Capture, full SDXL/FLUX dev, larger video models, full ACE-Step
  with offload disabled. These should ship with clear "needs GPU helper" status, optional
  quantization/offload notes, and honest disabled states — never a silent cloud fallback.

**Things that are not new ML models**

- Studio orchestration, timelines, PDF/HTML/MP4 composition, SRT/VTT captions, slide shows and
  exports use existing local code: ffmpeg, Pillow, browser APIs and JSON project storage. They are
  deterministic, work offline (with ffmpeg/GIF/HTML fallbacks), and do not add model dependencies.
- Verify's provenance/signature/metadata checks use existing HMAC/audit code; only the detector
  signals need optional local models.
- Pronunciation scoring and diarization are small acoustic/alignment models, not LLMs; they are
  planned as add-ons rather than standalone apps.

## Open decisions before building

- **Next ability:** Sound (recommended) vs Sculpt (if 3D viewer/GLB scope is accepted first).
- **Sidebar/navigation:** with a 9th App, decide whether to group Apps or keep a compact sidebar;
  Home grid currently 4x2 will become uneven (9 cards) — options: 3x3 grid, compact 9-card grid,
  or add a dedicated Apps shelf.
- **3D viewer dependency:** three.js / `<model-viewer>` bundle size vs turntable-video-only first
  slice for Sculpt.
- **Licences:** Stable Audio Open, Tango 2, AudioGen, TripoSR / Stable Fast 3D / Hunyuan3D-2,
  Real-ESRGAN / GFPGAN / CodeFormer / DeOldify / DDColor, RVC / Seed-VC vary; record decisions
  before recommending weights in README.
- **Heavy models on low VRAM:** document quantized/offload options or honest "needs GPU helper"
  statuses; never silently fall back to cloud.
- **Projects in Library:** decide how multi-asset studio outputs (Music Video scene boards,
  Archive collections, Storyboard projects, Live Show episodes, Briefing jobs) appear in Library
  and export archives.
- **Wave 2 licences:** MediaPipe (Apache-2.0), LivePortrait, MimicMotion/UniAnimate/Wan Animate,
  nerfstudio/gsplat/OpenSplat/COLMAP (mostly BSD/Apache, check weights), pyannote.audio (MIT code,
  pretrained model terms), SAM 2 (Apache-2.0 code + model licence), BiRefNet, rembg/U2-Net,
  RobustVideoMatting, IDM-VTON/CatVTON/OOTDiffusion (many research-only or non-commercial terms),
  PaddleOCR (Apache-2.0), Surya (GPL/enterprise terms — check), TrOCR (MIT), dots.ocr/olmOCR
  (check), AASIST, Seed-VC/OpenVoice/RVC (check weights and consent), EMAGE/TalkSHOW/local expression modelV2/
  CyberHost/Sonic, Wan VACE/LTX-Video/CogVideoX/AnimateDiff. Record the final choice in
  `docs/guides/<ability>.md` and README before recommending weights.
- **Detection honesty:** Verify detectors are probabilistic; UI copy must present signals and
  provenance, never a definitive "fake" verdict.
- **Consent and minors:** Dress/Revoice/SVC/Mirror/Puppet Theater require explicit consent gates,
  block public-figure impersonation, and Puppet Theater needs guardian controls (no open chat, no
  uploads/sharing by default).
- **3D and real-time streaming scope:** Capture/Immersive Venue needs a splat viewer and possibly
  WebXR; Live Show needs local OBS/overlay integration and clear synthetic-host disclosure. Decide
  whether the first slices ship as recorded previews/turntable videos instead of live renderers.
