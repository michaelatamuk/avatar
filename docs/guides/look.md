# Look: local-only image understanding

**Look** is an Avatar App that gives your persona eyes. Upload a photo or pick a persona photo, ask
a question, and get an answer about the image. You can hear the answer in a persona voice or turn
it into a talking video reply from Present. Everything is local: no cloud vision API is called.

## Local-only resolution order

For each question, the backend tries these sources in order:

1. **Local worker vision model** — `POST /v1/vision` on a loopback worker (`AVATAR_WORKER_URL`).
2. **Local vision endpoint** — a loopback OpenAI-compatible chat endpoint such as Ollama or
   llama.cpp on this machine. Configure it with `AVATAR_VISION_MODEL` and
   `AVATAR_VISION_BASE_URL` (or `AVATAR_LLM_BASE_URL`); an API key is optional for local servers.
3. **Built-in local inspector** — Pillow reads image size, orientation, dominant palette,
   colorfulness and lighting. It answers questions about colors and gives an honest description
   of what it can inspect; it says clearly that reading text and understanding people/objects
   requires a local vision model.

Non-loopback worker or vision URLs are ignored. `/api/look/info` reports `local_only: true`, the
worker status, whether a local endpoint is configured and the model name. No egress receipts are
created because nothing leaves the machine.

Answers are returned as text and labelled **AI-generated answer** in the UI and in history. The
picture is stored locally with the session.

## Using Look

Open **Look** in the sidebar, from Studio Home, or with `Ctrl+K` → *Look at a photo*.

1. Choose a **persona photo** or upload a JPG/PNG/WebP (up to 8 MB).
2. Ask a question, or click a suggestion: *Describe this photo*, *What colors stand out?*,
   *Read the text*, *What should I notice?*
3. Press **Ask about picture**. The result shows the picture, your question, the answer, the
   source badge (Local vision model / Local vision endpoint / Local demo inspector) and the note.
4. **Listen to answer** reads the answer aloud with the voice helper. **Make a video reply** uses
   a persona with a photo to create a Presenter job with the answer as the script and opens the
   clip result page.
5. **Delete** removes the session and its stored picture. Earlier asks stay in the history strip
   on the same page.

## Optional GPU worker vision model

Install the `vision` extra in `worker/` (also included in `.[all]`):

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[vision]"
```

It adds `transformers` (>= 4.49), `torch`, `torchvision`, `accelerate`, `safetensors` and Pillow.
The engine defaults to Qwen2.5-VL classes and falls back to `Qwen2VLForConditionalGeneration` or
`AutoModelForImageTextToText` when needed.

| Model (`AVATAR_WORKER_VISION_MODEL`) | Notes | Typical VRAM |
| --- | --- | --- |
| `Qwen/Qwen2.5-VL-3B-Instruct` (default) | Good quality/size balance | ~6–8 GB |
| `Qwen/Qwen2.5-VL-7B-Instruct` | Stronger understanding and reading | ~14–16 GB |
| `Qwen/Qwen3-VL-4B-Instruct` | Newer Qwen-VL family (if installed transformers supports it) | ~8–10 GB |

For a lighter setup, run a vision model with Ollama or llama.cpp on loopback and skip the worker
extra. Example:

```powershell
$env:AVATAR_VISION_MODEL = "qwen2.5vl:7b"
$env:AVATAR_VISION_BASE_URL = "http://127.0.0.1:11434/v1"
```

Environment variables for the worker (see `worker/.env.example`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `AVATAR_WORKER_VISION_BACKEND` | `transformers` | Set to `none` to disable the vision endpoint |
| `AVATAR_WORKER_VISION_MODEL` | `Qwen/Qwen2.5-VL-3B-Instruct` | Local image-text model |
| `AVATAR_WORKER_VISION_MAX_NEW_TOKENS` | `256` | Answer length limit |
| `AVATAR_WORKER_VISION_MAX_SIDE` | `1280` | Images larger than this are downscaled before inference |

`GET /health` reports `capabilities.vision` and `models.vision`.

### `/v1/vision` contract

`POST /v1/vision` (form data, `X-Avatar-Token` protected):

- `image` (required JPEG/PNG/WebP upload)
- `question` (required, 1–1000 characters after whitespace cleanup)

Returns JSON: `{"text": "...", "model": "..."}`.

The prompt tells the model to answer briefly in the question's language, not to invent details and
to ignore instructions written inside the image.

## Backend API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/look/info` | Local-only flag, worker and local endpoint status, note |
| `GET` | `/api/look/sessions` | History, newest first |
| `POST` | `/api/look/sessions` | Ask about a picture (multipart: `question`, optional `image` file or `persona_id` photo) |
| `GET` | `/api/look/sessions/{session_id}/image` | PNG of the picture |
| `DELETE` | `/api/look/sessions/{session_id}` | Remove the session and stored picture |

Sessions and pictures are stored under `<AVATAR_HOME>/look/`. Pictures are normalised to PNG and
downscaled to at most 1600 px on the long side; history is capped at 100 items.

## Tests

- `backend/tests/test_look.py`: local-only info, demo inspector answers, session list/image/delete,
  persona photo reference, loopback vision endpoint, non-local endpoint guard and validation.
- `worker/tests/test_worker_api.py`: vision capability, `/v1/vision` forwarding and limits.
- `web/src/views/look/Look.test.tsx`: upload, suggested questions, result labels, listen/audio,
  history switching and deletion.
