# Animate: local-only image-to-video

**Animate** is an Avatar App that brings a photo to life without speech. Pick a motion, choose a
persona photo or upload your own, and get a short silent clip or living-portrait loop. Like
Imagine, it uses a different model family from the rest of Avatar (image-to-video diffusion) and
runs **only on this machine**.

## Local-only guarantee

- Avatar never calls a cloud video service. The backend ignores `AVATAR_WORKER_URL` for Animate
  unless it points at loopback (`127.0.0.1`, `localhost`, `::1`, `0.0.0.0`); a remote URL is
  reported as unavailable in `/api/animate/presets`.
- When a local worker with the video model is available, Animate sends the photo to the worker's
  `POST /v1/animate` on `127.0.0.1`.
- Without the worker (or if it is unreachable), the backend renders deterministic motion with
  Pillow frames and encodes an MP4 with the local `ffmpeg` binary. If `ffmpeg` is not installed,
  it saves an animated GIF instead, so the app still works offline.
- Every clip carries the burned-in **AI-generated · Avatar Animate** label, the record is marked
  `AI-generated`, and MP4 files include an AI-generated comment in their metadata.

## Using Animate

Open **Animate** in the sidebar, from Studio Home, or with `Ctrl+K` → *Animate a photo*.

1. Pick a **motion**: Alive (breathing / soft sway loop), Nod, Smile, Look around or Cinematic
   push-in.
2. Pick an **aspect**: 1:1 (512×512), 4:5 (512×640), 16:9 (640×360) or 9:16 (360×640).
3. Choose a **persona photo** or upload a JPG/PNG/WebP (up to 8 MB).
4. Press **Animate photo**. Clips are 4 seconds at 12 fps (49 frames, compatible with common
   image-to-video pipelines). The result card plays the clip, shows the AI-generated label, motion,
   aspect and generator, and offers **Download video** / **Download GIF** and **Delete**.
5. Saved clips stay in the gallery strip on the same page.

The built-in local renderer simulates motion with smooth zoom, sway, tilt and warm-light changes
around the face area. Enable the GPU worker for real character animation.

## Optional GPU worker model

Install the `video` extra in `worker/` (also included in `.[all]`):

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[video]"
```

It adds `diffusers`, `torch`, `accelerate`, `safetensors`, Pillow and `imageio[ffmpeg]` on top of
the existing worker dependencies.

| Model (`AVATAR_WORKER_ANIMATE_MODEL`) | Notes | Typical VRAM |
| --- | --- | --- |
| `Lightricks/LTX-Video` (default) | 2B image-to-video model, fast | ~8 GB |
| `Wan-AI/Wan2.2-TI2V-5B` | Higher quality, slower | ~10–12 GB |
| `stabilityai/stable-video-diffusion-img2vid-xt` | Short cinematic clips | ~10–12 GB |

Weights download once into the Hugging Face cache on the worker machine. The engine inspects the
loaded pipeline signature and passes only supported arguments (`num_frames` / `video_length`,
`decode_chunk_size`, `output_type`, `fps`, `generator`, and so on).

Environment variables (see `worker/.env.example`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `AVATAR_WORKER_ANIMATE_BACKEND` | `diffusers` | Set to `none` to disable the animation endpoint |
| `AVATAR_WORKER_ANIMATE_MODEL` | `Lightricks/LTX-Video` | Local image-to-video model |
| `AVATAR_WORKER_ANIMATE_FPS` | `12` | Default frame rate reported to clients |
| `AVATAR_WORKER_ANIMATE_MAX_SIDE` | `768` | Upper bound for generated width/height |

`GET /health` reports `capabilities.animate` and `models.animate`. Generation can take longer than
speech requests on the first run while the model loads; raise `AVATAR_WORKER_TIMEOUT_SECONDS` on the
backend if needed.

### `/v1/animate` contract

`POST /v1/animate` (form data, `X-Avatar-Token` protected):

- `reference` (required JPEG/PNG/WebP upload)
- `prompt` (required, 1–1000 characters after whitespace cleanup)
- `width`, `height` (multiples of 8, clamped to 256–1024; default 512×512)
- `frames` (9–81, default 49), `fps` (4–30, default 12), `seed` (optional)

Returns `video/mp4` bytes.

## Backend API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/animate/presets` | Motions, aspects, local-only flag, worker availability and note |
| `GET` | `/api/animate/videos` | Gallery, newest first |
| `POST` | `/api/animate/videos` | Animate a picture (multipart: `motion`, `aspect`, optional `persona_id`, `reference` file) |
| `GET` | `/api/animate/videos/{video_id}` | MP4 or GIF bytes |
| `DELETE` | `/api/animate/videos/{video_id}` | Remove from gallery and disk |

Clips and `gallery.json` are stored under `<AVATAR_HOME>/animate/`. The gallery is capped at 100
items.

## Tests

- `backend/tests/test_animate.py`: presets, generation, serving/deleting, persona photo reference,
  validation and the non-local worker guard.
- `worker/tests/test_worker_api.py`: animation capability, `/v1/animate` forwarding, clamping and
  limits.
- `web/src/views/animate/Animate.test.tsx`: motion/aspect form, photo upload, result labels,
  gallery switching and deletion.
