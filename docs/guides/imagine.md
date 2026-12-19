# Imagine: local-only image generation

**Imagine** is the fifth Avatar App. You describe a scene, pick a style and an aspect ratio, and
Avatar draws a picture of your character — optionally using a persona photo or an uploaded photo as
the reference. It is a different model family from the rest of Avatar (diffusion rather than
LLM/TTS/lip-sync), and it runs **only on this machine**.

## Local-only guarantee

- Avatar never calls a cloud image service. The backend ignores `AVATAR_WORKER_URL` for Imagine
  unless it points at loopback (`127.0.0.1`, `localhost`, `::1`, `0.0.0.0`); a remote URL is
  reported as unavailable in `/api/imagine/styles`.
- When a local worker with the image model is available, Imagine calls the worker's
  `POST /v1/image` on `127.0.0.1`.
- Without the worker (or if it is unreachable), the backend renders deterministic demo artwork with
  Pillow on CPU, so the app still works offline in the text-studio setup.
- Every picture is labelled **AI-generated** in the UI, burned into the PNG, and written into the
  PNG metadata (`Comment: AI-generated image`, `Software: Avatar Imagine (local)`).

## Using Imagine

Open **Imagine** in the sidebar, from Studio Home, or with `Ctrl+K` → *Imagine a picture*.

1. Describe the picture (up to 800 characters).
2. Pick a **style**: Portrait, Poster, Neon, Watercolor or Cinematic.
3. Pick an **aspect**: 1:1 (768×768), 4:5 (768×960), 16:9 (1024×576) or 9:16 (576×1024).
4. Optionally choose a persona with a photo, or upload a JPG/PNG/WebP (up to 8 MB) as the
   reference. A reference keeps the person in the picture; without one, Imagine draws from the
   prompt alone.
5. Press **Generate picture**. The result shows the AI-generated label, style, aspect, generator
   and note. You can download the PNG, delete it, or set it as a persona photo from the result
   card. Saved pictures stay in the gallery strip on the same page.

## Optional GPU worker model

The worker image extra is installed with `pip install -e ".[image]"` in `worker/` (already included
in `.[all]`). It adds `diffusers`, `torch`, `transformers`, `accelerate`, `safetensors` and Pillow.

| Model (`AVATAR_WORKER_IMAGE_MODEL`) | Notes | Typical VRAM |
| --- | --- | --- |
| `stabilityai/sd-turbo` (default) | Fast (4 steps), good starting point | ~4–8 GB |
| `stabilityai/stable-diffusion-xl-base-1.0` | Higher quality SDXL | ~8–12 GB |
| `black-forest-labs/FLUX.1-schnell` | Apache-2.0, 1–4 steps, best quality | ~12–24 GB |
| `black-forest-labs/FLUX.1-dev` | High quality, non-commercial licence | ~16–24 GB |

Weights download once into the Hugging Face cache on the worker machine (2–12 GB depending on the
model). CPU generation is possible but slow; a GPU is recommended.

Environment variables (see `worker/.env.example`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `AVATAR_WORKER_IMAGE_BACKEND` | `diffusers` | Set to `none` to disable the image endpoint |
| `AVATAR_WORKER_IMAGE_MODEL` | `stabilityai/sd-turbo` | Local diffusers model |
| `AVATAR_WORKER_IMAGE_STEPS` | `0` | `0` = auto (4 for turbo/schnell, 24 otherwise) |
| `AVATAR_WORKER_IMAGE_GUIDANCE` | `-1` | `< 0` = auto (0 for turbo/schnell, 5 otherwise) |
| `AVATAR_WORKER_IMAGE_MAX_SIDE` | `1024` | Upper bound for generated width/height |

Start the worker as usual (see the README): `.\.venv\Scripts\avatar-worker.exe serve --device cuda`.
`GET /health` reports `capabilities.image` and `models.image`.

### `/v1/image` contract

`POST /v1/image` (form data, same `X-Avatar-Token` protection as the other worker endpoints):

- `prompt` (required, 1–1000 characters after whitespace cleanup)
- `negative_prompt` (optional, trimmed to 600 characters)
- `width`, `height` (multiples of 8, clamped to 256–1024; default 768×768)
- `steps` (0 = auto, max 80), `guidance` (-1 = auto, max 20), `seed` (optional)
- `reference` (optional JPEG/PNG/WebP upload) and `strength` (0–1, default 0.55)

With a reference photo the worker builds an image-to-image pipeline from the same weights with
`AutoPipelineForImage2Image.from_pipe`, fits the reference to the target size and uses `strength`
to balance likeness against the prompt.

## Backend API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/imagine/styles` | Styles, aspects, local-only flag, worker availability and note |
| `GET` | `/api/imagine/images` | Gallery, newest first |
| `POST` | `/api/imagine/images` | Generate a picture (multipart: `prompt`, `style`, `aspect`, optional `persona_id`, `seed`, `reference` file) |
| `GET` | `/api/imagine/images/{image_id}` | PNG bytes |
| `DELETE` | `/api/imagine/images/{image_id}` | Remove from gallery and disk |

Pictures and `gallery.json` are stored under `<AVATAR_HOME>/imagine/`. The gallery is capped at 100
items and lives inside the same local data folder as the rest of Avatar.

## Tests

- `backend/tests/test_imagine.py`: catalog, generation, PNG label, gallery, delete, upload/persona
  reference, validation and the non-local worker guard.
- `worker/tests/test_worker_api.py`: image capability, `/v1/image` forwarding with a reference photo
  and validation limits.
- `web/src/views/imagine/Imagine.test.tsx`: generation form, reference upload, result labels,
  gallery switching and deletion.


## Edit tab (local image editing)

Imagine has two modes: **Create** (text-to-image, works with the built-in Pillow renderer) and
**Edit** (instruction-based image editing). Edit uploads a source photo, an instruction (for
example "make the coat red and add a sunset sky") and a strength (Subtle 0.35, Balanced 0.6,
Strong 0.8).

- Edit is **local-worker only**: the built-in Pillow renderer cannot edit photos, so the Edit tab
  is disabled with an honest note when the worker image model is unavailable
  (`edit_available` / `edit_note` in `/api/imagine/styles`).
- Worker endpoint: `POST /v1/image/edit` (form: `image`, `prompt`, `strength`, `seed`) converts
  the loaded diffusers model to image-to-image and returns PNG.
- Backend endpoint: `POST /api/imagine/images/edit` (multipart: `image`, `instruction`,
  `strength`). Edited images save into the same gallery with `mode: "edit"`, style `Edit`,
  AI-generated label, burned label and PNG metadata. A non-local worker URL is ignored.
- Tests: `backend/tests/test_imagine.py` (disabled without worker, validation, mocked worker
  edit) and `worker/tests/test_worker_api.py` (`/v1/image/edit` forwarding and limits).
