# Sound: local-only sound effects and ambience

**Sound** is the ninth Avatar App. Pick a preset or describe what should be heard — rain, wind,
footsteps, chimes, a room hum or a celebration — and get a short audio clip, all on this machine.

## Local-only guarantee

- Avatar never calls a cloud audio service. The backend ignores `AVATAR_WORKER_URL` for Sound
  unless it points at loopback; a remote URL is reported as unavailable in `/api/sound/presets`.
- When a local worker with the audio model is available, Sound calls `POST /v1/sound` on
  `127.0.0.1`.
- Without the worker (or if it is unreachable), the built-in local synthesizer renders a
  deterministic clip offline: filtered noise for rain/wind/ambience, decaying thumps for
  footsteps, bell harmonics for chimes, layered low sines for a hum and an arpeggio for
  celebration. It is labelled **Local synth** in the UI, not as model output.
- Every clip record is labelled **AI-generated** and can be downloaded as WAV.

## Using Sound

Open **Sound** from `/apps` (Audio & music), the command palette (`Go to Sound`) or a direct link
`/sound`.

1. Pick a **sound preset** (Rain on a roof, Wind in trees, Footsteps, Chimes, Room hum,
   Celebration) — its prompt fills the description and can be edited.
2. Optionally type a **clip title**.
3. Choose a **duration**: 3, 5 or 10 seconds (API accepts 1–30).
4. Press **Create sound**. The result card shows the title, preset, duration, generator badge,
   AI-generated label, audio player, prompt and note; you can **Download WAV** or **Delete** it.
5. Saved clips stay in the gallery strip on the same page.

## Optional GPU worker model

Install the `sound` extra in `worker/` (also included in `.[all]`):

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[sound]"
```

It adds `diffusers`, `torch`, `accelerate`, `safetensors`, Pillow and `soundfile` on top of the
existing worker dependencies. The engine uses `diffusers.StableAudioPipeline` when available
(falling back to `DiffusionPipeline.from_pretrained`), inspects the pipeline signature and passes
supported arguments (`prompt`, `audio_length_in_s` / `duration`, `num_inference_steps`,
`generator`).

| Model (`AVATAR_WORKER_SOUND_MODEL`) | Notes | Typical VRAM |
| --- | --- | --- |
| `stabilityai/stable-audio-open-1.0` (default) | Text-to-audio effects and ambience (check Stability Community Licence) | ~6–8 GB |
| Tango 2 / AudioGen | Alternative local text-to-audio models (check model licences) | ~6–8 GB |

Environment variables (see `worker/.env.example`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `AVATAR_WORKER_SOUND_BACKEND` | `diffusers` | Set to `none` to disable the sound endpoint |
| `AVATAR_WORKER_SOUND_MODEL` | `stabilityai/stable-audio-open-1.0` | Local text-to-audio model |
| `AVATAR_WORKER_SOUND_STEPS` | `0` | Inference steps; `0` = auto (30) |
| `AVATAR_WORKER_SOUND_MAX_DURATION` | `30` | Maximum accepted duration in seconds |

`GET /health` reports `capabilities.sound` and `models.sound`.

### `/v1/sound` contract

`POST /v1/sound` (form data, `X-Avatar-Token` protected):

- `prompt` (required, 1–600 characters after whitespace cleanup)
- `duration` (1–`sound_max_duration`, default 5)
- `seed` (optional)

Returns `audio/wav` bytes.

## Backend API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/sound/presets` | Presets, allowed durations, local-only flag, worker status and note |
| `GET` | `/api/sound/clips` | Gallery, newest first |
| `POST` | `/api/sound/clips` | Create a clip (JSON: `title?`, `prompt?`, `preset?`, `duration`) |
| `GET` | `/api/sound/clips/{clip_id}` | WAV bytes |
| `DELETE` | `/api/sound/clips/{clip_id}` | Remove from gallery and disk |

Clips and `gallery.json` live under `<AVATAR_HOME>/sound/`. The gallery is capped at 100 items.

## Tests

- `backend/tests/test_sound.py`: presets, creation/serving/deletion, custom prompt and title
  derivation, validation and the non-local worker guard.
- `worker/tests/test_worker_api.py`: sound capability, `/v1/sound` forwarding and limits.
- `web/src/views/sound/Sound.test.tsx`: preset flow, duration/title, WAV player, labels, gallery
  switching and deletion.
