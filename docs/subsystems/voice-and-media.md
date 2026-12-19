# Voice and media

Text chat needs no GPU. Speech recognition, speech synthesis, lip-sync and live calls are separate,
optional processes behind explicit interfaces, so the Studio degrades to text whenever a worker is
missing instead of pretending to speak.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/architecture/06-voice-live-dark.svg">
    <img alt="Step 7 voice and video paths: speech-to-text with faster-whisper, Qwen3-TTS speech with watermarking, MuseTalk 1.5 video replies with ffmpeg post-processing, and the WebSocket PCM live call loop" src="../assets/architecture/06-voice-live.svg" width="100%">
  </picture>
</p>

## Process boundaries

| Process | Default address | Owns | Auth |
| --- | --- | --- | --- |
| API (`avatar serve`) | `127.0.0.1:8787` | Orchestration, voice proxy, live-call loop, Presenter queue, metadata | Studio auth / reverse proxy |
| Worker (`avatar-worker serve`) | `127.0.0.1:8793` | STT, TTS, lip-sync proxy, voice catalog | `AVATAR_WORKER_TOKEN` header |
| Persistent lip-sync (`deploy/avatar-musetalk-start.sh`) | `127.0.0.1:8794` | Loaded MuseTalk model, face cache, MP4 render | Loopback service |
| Browser | - | Microphone capture, chunked playback, video reply element, live-call controls | Session |

The API talks to the worker over HTTP with a timeout (`AVATAR_WORKER_TIMEOUT_SECONDS`, default 180)
and a shared token. The worker sends lip-sync requests to the persistent renderer when
`AVATAR_WORKER_MUSETALK_SERVER_URL` is configured, otherwise it starts a subprocess per render.

## Speech recognition

- `POST /api/stt` accepts browser audio (`audio/webm`, `wav`, `mpeg`, `mp3`, `ogg`, `mp4`, `aac`,
  `flac`, `video/webm`), size-checked before forwarding to the worker's `/v1/stt`.
- The worker decodes WebM/Opus with PyAV and transcribes with faster-whisper (configurable model,
  device, compute type and language; `large-v3` on GPU in production).
- The Studio never auto-sends a transcript; it inserts the text into the composer draft for review.
- Voice device bridge endpoint (`POST /api/devices/{id}/bridge/voice`) uses the same local STT.

## Speech synthesis and voice consent

- The worker exposes `/v1/voices` (nine presets, ten languages) and `/v1/tts`. The API proxies
  `GET /api/voices`, `GET /api/voice/status`, `POST /api/tts`.
- A persona can use a preset voice or a custom voice sample. Uploading a sample requires an
  explicit consent statement (bilingual English + 中文, including "never used to train models")
  and stores a `ConsentRecord` plus `voice_meta.json` beside the sample. Samples can be replaced or
  deleted. A custom voice is used as zero-shot reference audio for spoken and video replies.
- The browser splits replies into sentence/clause chunks and prefetches the next chunk so the first
  audio starts quickly. `speak()` cancels earlier runs, uses one audio element reused after a tap
  unlock, and reports `Synthesizing…` / `Speaking…`. Every assistant message has **Play reply**.
- `POST /api/tts/stream` is the server-side streaming variant: the text is split into a short first
  chunk and sentence-sized follow-ups, returned as NDJSON `start` → `chunk` (base64 WAV + timing)
  → `done`; a mid-stream failure emits an `error` event. Text chunking helper lives in
  `services/streaming_tts.py`.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/architecture/06-voice-live-dark.svg">
    <img alt="Step 7 live call lane: browser PCM16 frames over WebSocket, API energy VAD endpointing, worker STT, chat and output moderation, worker TTS with watermark, reply event, browser playback and barge-in" src="../assets/architecture/06-voice-live.svg" width="100%">
  </picture>
</p>

## Live calls (current interactive lane)

`WS /api/conversations/{id}/live` is the current two-way voice transport.

1. The browser opens the WebSocket and streams 16 kHz PCM16 mono frames.
2. The API accumulates frames, computes RMS energy and endpoints speech using `AVATAR_LIVE_VAD_THRESHOLD`
   (450), `AVATAR_LIVE_SILENCE_MS` (700), `AVATAR_LIVE_MIN_SPEECH_MS` (250) and
   `AVATAR_LIVE_MAX_UTTERANCE_MS` (15000).
3. On an utterance end the WAV clip goes to the worker's `/v1/stt`; the transcript runs through
   the normal conversation pipeline with output moderation and the wellness claim policy.
4. The reply is synthesized by `/v1/tts` and sent as a `reply` event with text and base64 WAV.
   The Studio plays it and sends `playback_done` when finished; states flow
   `listening → thinking → speaking → listening`.
5. If the user speaks while the assistant is thinking or speaking, barge-in cancels the active
   task, increments the epoch, returns to `listening` within a frame and keeps only the heard
   prefix with `[Interrupted by user]`.

`services/turn_taking.py` documents the turn-taking contract as a deterministic, testable state
machine: 32 ms frames, ~300 ms pre-roll, 200 ms stop window, 30 s cap, thresholds 0.70 idle /
0.85 while speaking plus a 300 ms echo tail, pure backchannel filtering, stop-word helpers and
barge-in epoch advance. `GET /api/live/turn-taking/config` exposes the settings and
`POST/GET /api/live/turn-metrics` publishes stop-to-speech p50/p95 against the 1.2 s target. The
current live loop uses energy endpointing directly; the controller is the contract and regression
oracle. Optional ONNX turn models are not bundled.

`CallPreflightModal` checks the WebSocket echo (`/api/live/ping`), microphone permission, playback
and TURN advice (`/api/webrtc/preflight`, `/api/webrtc/connectivity-check`) before a call.

## Video replies and lip-sync

- `POST /api/personas/{id}/video` (and Presenter jobs/preview) send the persona photo and the WAV
  audio to the worker `/v1/lipsync`. The persistent MuseTalk server caches prepared faces by
  content hash, loads the model once and returns MP4 bytes. Results include a burned-in AI label
  and an audio watermark; provenance/AIGC metadata is added by the API/presenter layer.
- If the persona has no photo or no lip-sync worker, the video route stays hidden or returns a
  clear 400/503; it never fakes a video.
- `services/streaming_lipsync.py` defines the next streaming contract without bundling the worker
  change: emit partial frame batches only when measured FPS is at least 1.15× the target
  (25 → 28.75 fps), otherwise wait for a clause; one worker serves one live session and returns an
  explicit `busy` state with `retry_after_ms`; idle loops reuse the speaking canvas/face bbox with
  `zero_gpu_cost`; live silence uses low-level shaped-noise PCM16 (default amplitude 24) instead
  of zeros, which are out-of-distribution and can cause phantom mouthing.
  Endpoints: `/api/live/lipsync/config`, `/capacity`, `/sessions/{id}/acquire|release`,
  `/idle-spec`, `/plan`. The persistent MuseTalk worker still needs its streaming endpoint enabled.
- `services/avatar_engines.py` keeps MuseTalk as the default engine and adds an optional
  `external-http` adapter (`AVATAR_AVATAR_ENGINE_URL`, optional token/timeout) that posts the same
  multipart photo/audio/captions contract to `/v1/lipsync`. `VoiceClient.lipsync` routes to it and
  falls back to MuseTalk when allowed. An `offline-high-fidelity` slot is reserved but unbundled
  and flagged for licence checks.

## Additive media contracts

These endpoints are implemented and tested as contracts; the current interactive Studio call still
uses the WebSocket PCM lane.

- **WebRTC media gateway (A1)** - `services/media_gateway.py` and the standalone
  `avatar.media_gateway` app expose `POST /api/webrtc/offer` plus DataChannel events over HTTP:
  `chat`, `human` (`chat`/`echo`), `interrupt_talk` (epoch++ and 20 ms idle), `is_speaking`, and
  `action` (queued for on-screen approval only). An injectable answer engine owns the
  PeerConnection; without one the API returns an honest 503. Pacing is 20 ms independent Opus
  packets from one common `t0`; grouped bursts are rejected; PLI returns an immediate IDR request;
  switching persona resets receiver state and clears stale queues. Codec hints: Opus,
  H.264 constrained-baseline, optional VP8.
- **TURN credentials (A12)** - `services/turn_auth.py` mints short-lived HMAC-SHA1 REST credentials
  from server-only `AVATAR_TURN_URLS` / `AVATAR_TURN_SECRET`; the secret and credential never appear
  in responses or audit. `POST /api/webrtc/connectivity-check` recommends `turns-443`,
  `turn-8443`, `udp-preferred` or `blocked`.
- **Media-engine option (A11)** - `/api/webrtc/media-engine` selects the default Python fallback or
  an optional native beta engine (`AVATAR_WRTC_BINARY`, OpenH264 caveat, beta status) and
  `/api/webrtc/media-engine/quality` scores jitter-buffer/pacing samples (loss, jitter, pacing,
  score/grade/issues). No native binary is bundled.
- **Realtime-shaped adapter (A15)** - `/api/realtime/sessions` implements `session.update`,
  `conversation.item.create`, `response.create` and `response.cancel` with `response.text.delta/done`
  and optional local WAV `response.audio.delta/done`. Raw audio events are rejected; the WebSocket
  PCM or future WebRTC lane remains the audio transport.
- **Read-only WHEP lane (A10)** - `/api/presenter/whep/lanes` creates watch-only lanes with
  one-time viewer tokens (hash stored), `whep_url`/`hls_url`, kiosk/overlay flags and revocation;
  `/api/presenter/whep/config` renders relay path YAML without tokens. Interactive calls stay on
  the gateway.
- **OBS/WHIP (A14)** - `services/obs_control.py` implements OBS WebSocket v5 challenge/salt auth,
  probe, scene list/switch and virtual camera control with honest 503/offline results, plus
  `/api/presenter/whip/config` one-time WHIP output settings. OBS is integrated only over
  WebSocket/WHIP and never bundled.

## Failure modes

| Component missing | What still works | What is reported |
| --- | --- | --- |
| LLM provider | Mock chat, Studio exploration | Provider status in `/api/health`/doctor |
| Worker | Text chat, memory, knowledge, Presenter drafting | Voice controls hidden; voice/video routes 503 |
| MuseTalk | Text chat and worker STT/TTS | Video routes 503 / Presenter disabled |
| External engine | Default MuseTalk path (fallback on) | `fallback_active` in engine registry |
| WebRTC engine | WebSocket PCM live call, TURN preflight | `/api/webrtc/offer` returns 503 with reason |
| OBS / relay | Overlay HTML page, WHEP config | Probe `connected:false`; actions 503 |
