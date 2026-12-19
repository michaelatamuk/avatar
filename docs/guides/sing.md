# Sing: local-only song generation

**Sing** is an Avatar App that gives your persona a song. Write a few lines, pick a style and
vocals, and Avatar makes a track with an AI-generated label that you can play, download and turn
into a lip-synced clip with a persona. It uses a music-generation model family (ACE-Step via
diffusers) and runs **only on this machine**.

## Local-only guarantee

- Avatar never calls a cloud music service. The backend ignores `AVATAR_WORKER_URL` for Sing unless
  it points at loopback (`127.0.0.1`, `localhost`, `::1`, `0.0.0.0`); a remote URL is reported as
  unavailable in `/api/sing/presets`.
- When a local worker with the music model is available, Sing sends lyrics, style prompt and
  duration to the worker's `POST /v1/sing` on `127.0.0.1`.
- Without the worker (or if it is unreachable), the backend renders a deterministic local synth
  melody offline: chords, bass, soft kick and a vocal-like lead with vibrato, generated in pure
  Python and saved as a 16 kHz WAV. This is clearly labelled as a local demo melody, not real sung
  vocals.
- Every song record is labelled **AI-generated** in the UI and gallery. The lip-sync clip endpoint
  uses the local voice worker (MuseTalk) and its burned-in AI label.

## Using Sing

Open **Sing** in the sidebar, from Studio Home, or with `Ctrl+K` → *Sing a song*.

1. Optionally type a **song title** (otherwise the first words of the lyrics become the title).
2. Pick a **style**: Pop, Ballad, Anthem, Lullaby, Folk or Synthwave.
3. Pick **vocals**: Any voice, Female vocals or Male vocals.
4. Write **lyrics** (up to 1200 characters) or press **Try sample lyrics**.
5. Press **Sing song**. The result card shows the title, style, vocals, duration, generator,
   AI-generated label, an audio player, the lyrics and the note; you can **Download WAV** or
   **Delete** it. Songs stay in the gallery strip on the same page.
6. With a persona that has a photo, choose the **lip-sync persona** and press **Make a lip-sync
   clip**. Avatar sends the photo and the generated song WAV to the local MuseTalk worker and shows
   the resulting MP4 inline (with **Download clip**). If the lip-sync worker is not configured or
   MuseTalk is unavailable, the result card shows the worker error instead of pretending it
   rendered.

## Optional GPU worker model

Install the `sing` extra in `worker/` (also included in `.[all]`):

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[sing]"
```

It adds `diffusers`, `torch`, `torchaudio`, `transformers`, `accelerate`, `safetensors`, Pillow and
`soundfile` on top of the existing worker dependencies. The engine uses
`diffusers.AceStepPipeline` when available (falling back to `DiffusionPipeline.from_pretrained`),
inspects the pipeline signature and passes supported arguments (`prompt`, `lyrics`,
`audio_duration` / `duration`, `num_inference_steps`, `generator`).

| Model (`AVATAR_WORKER_SING_MODEL`) | Notes | Typical VRAM |
| --- | --- | --- |
| `ACE-Step/ACE-Step-v1-3.5B` (default) | Full songs with vocals from lyrics + style prompt | ~8–12 GB |

Weights download once into the Hugging Face cache on the worker machine. Check the model card
licence before redistributing generated audio. `ACE-Step` support requires a recent `diffusers`
release; if the model or pipeline is unavailable, the backend automatically falls back to the local
demo melody.

Environment variables (see `worker/.env.example`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `AVATAR_WORKER_SING_BACKEND` | `diffusers` | Set to `none` to disable the singing endpoint |
| `AVATAR_WORKER_SING_MODEL` | `ACE-Step/ACE-Step-v1-3.5B` | Local music model |
| `AVATAR_WORKER_SING_STEPS` | `0` | Inference steps; `0` = auto (30) |
| `AVATAR_WORKER_SING_MAX_DURATION` | `90` | Maximum accepted duration in seconds |

`GET /health` reports `capabilities.sing` and `models.sing`. Music generation can take longer
than speech requests on the first run while the model loads; raise
`AVATAR_WORKER_TIMEOUT_SECONDS` on the backend if needed.

### `/v1/sing` contract

`POST /v1/sing` (form data, `X-Avatar-Token` protected):

- `lyrics` (required, 1–2000 characters)
- `prompt` (required, 1–600 characters; style + vocals description)
- `duration` (5–`sing_max_duration`, default 20)
- `seed` (optional)

Returns `audio/wav` bytes.

## Backend API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/sing/presets` | Styles, voices, local-only flag, worker availability and note |
| `GET` | `/api/sing/songs` | Gallery, newest first |
| `POST` | `/api/sing/songs` | Create a song (JSON: `title?`, `style`, `voice`, `lyrics`, `persona_id?`) |
| `GET` | `/api/sing/songs/{song_id}` | WAV bytes |
| `DELETE` | `/api/sing/songs/{song_id}` | Remove from gallery and disk |
| `POST` | `/api/sing/songs/{song_id}/clip` | Lip-sync clip (form: `persona_id`; returns MP4 from the local MuseTalk worker) |

Songs and `gallery.json` are stored under `<AVATAR_HOME>/sing/`. The gallery is capped at 100
items.

## Tests

- `backend/tests/test_sing.py`: presets, generation, WAV serving/deleting, derived title,
  validation, clip validation paths and the non-local worker guard.
- `worker/tests/test_worker_api.py`: singing capability, `/v1/sing` forwarding and limits.
- `web/src/views/sing/Sing.test.tsx`: song form, sample lyrics, WAV player, result labels, gallery
  switching and deletion.
