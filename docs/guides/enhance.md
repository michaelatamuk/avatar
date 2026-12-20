# Enhance: local photo upscaling and restoration

**Enhance** is a local tool in **Other tools** (route `/enhance`). It upscales a photo ×2 or ×4,
or runs a gentle restore pass, and shows a before/after preview with PNG download.

## Local-only behaviour

- No cloud image service is called. A non-loopback `AVATAR_WORKER_URL` is ignored.
- **Built-in local fallback (works offline):** Pillow Lanczos resampling (capped at 4096 px on the
  long side) plus unsharp masking for upscaling; light median denoise, contrast/colour adjustment
  and sharpening for restore. Result badge: **Local Pillow**, label **Local edit**. The note says
  plainly that it is a basic local enhance and points to the worker for neural quality.
- **Optional GPU worker:** `POST /v1/enhance` (form: `image`, `mode` = `upscale2` | `upscale4` |
  `restore` | `colorize`) returns PNG. `colorize` is worker-only: offline it returns an honest
  `422` asking for the local enhance worker instead of faking colourisation; when the worker
  returns a result the label is **AI-assisted colorize**. The worker engine uses a local
  diffusers upscaler (`AVATAR_WORKER_ENHANCE_MODEL`, default
  `stabilityai/stable-diffusion-x4-upscaler`) and resizes the result to the requested target;
  result badge **Local enhance model**, label **AI-assisted edit** (or **AI-assisted colorize**).
- Original and enhanced PNGs are stored separately; originals are never overwritten.

## Using Enhance

Open **Other tools** → **Open Enhance**, or `/enhance` / the command palette (`Open Enhance`).

1. Upload a JPG/PNG/WebP (up to 8 MB).
2. Pick a **mode**: Upscale ×2, Upscale ×4, Sharpen & restore or Colorize (Colorize is disabled
   in the UI unless a local enhance worker is available).
3. Press **Enhance photo**. The result card shows the before/after images with dimensions, mode,
   generator badge, note, **Download PNG** and **Delete**.
4. Earlier results stay in the gallery strip on the same page.

Colourisation is exposed as the worker-gated **Colorize** mode (disabled in the UI when no local
enhance worker is available); offline it never claims colourisation. The local model weights
still need to be supplied to the worker before real colourisation quality can be evaluated.

## Worker configuration

Install the `enhance` extra in `worker/` (also included in `.[all]`):

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[enhance]"
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `AVATAR_WORKER_ENHANCE_BACKEND` | `diffusers` | Set to `none` to disable |
| `AVATAR_WORKER_ENHANCE_MODEL` | `stabilityai/stable-diffusion-x4-upscaler` | Local upscaling model (licence check; heavy VRAM) |
| `AVATAR_WORKER_ENHANCE_STEPS` | `20` | Inference steps |
| `AVATAR_WORKER_ENHANCE_MAX_SIDE` | `2048` | Worker output size cap |

`GET /health` reports `capabilities.enhance` and `models.enhance`.

## Backend API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/enhance/presets` | Modes, local-only flag, worker status and note |
| `GET` | `/api/enhance/images` | Gallery, newest first |
| `POST` | `/api/enhance/images` | Enhance an uploaded image (`image`, `mode`) |
| `GET` | `/api/enhance/images/{image_id}` | Result PNG |
| `GET` | `/api/enhance/images/{image_id}/original` | Original PNG for before/after |
| `DELETE` | `/api/enhance/images/{image_id}` | Remove record and both files |

Storage: `<AVATAR_HOME>/enhance/images/` and `gallery.json` (max 100 items).

## Tests

- `backend/tests/test_enhance_cutout.py`: modes, upscale dimensions, original/result serving,
  validation, deletion and non-local worker guard.
- `worker/tests/test_worker_api.py`: enhance capability, `/v1/enhance` forwarding and limits.
- `web/src/views/tools/Tools.test.tsx`: upload, mode, before/after preview, labels and delete.
