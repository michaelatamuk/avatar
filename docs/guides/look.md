# Look: local-only image understanding

**Look** is an Avatar App that gives your persona eyes. First choose who is looking, then show a
photo (the persona's own photo or an upload) and ask a question. The answer comes from that
persona: its name, role and tone are passed to the local vision model, the answer is read aloud in
its voice, and a video reply uses the same character and photo. Everything is local: no cloud
vision API is called.

## Local-only resolution order

For each question, the backend tries these sources in order:

1. **Local worker vision model** — `POST /v1/vision` on a loopback worker (`AVATAR_WORKER_URL`).
2. **Local vision endpoint** — a loopback OpenAI-compatible chat endpoint such as Ollama or
   llama.cpp on this machine. Configure it with `AVATAR_VISION_MODEL` and
   `AVATAR_VISION_BASE_URL` (or `AVATAR_LLM_BASE_URL`); an API key is optional for local servers.
3. **Built-in local inspector** — Pillow reads image size, orientation, dominant palette,
   colorfulness and lighting. It answers in the chosen persona's name and style (for example
   *"I'm Nova. Ooh, let me take a look."* or *"I'm Vera. Let's look at this together."*) and gives
   an honest description of what it can inspect; it says clearly that reading text and
   understanding people/objects requires a local vision model.

For the worker and the loopback endpoint, the persona's name, role, tagline, purpose and system
prompt (trimmed) are added as character instructions alongside the usual accuracy and
ignore-instructions-inside-the-image rules.

Non-loopback worker or vision URLs are ignored. `/api/look/info` reports `local_only: true`, the
worker status, whether a local endpoint is configured and the model name. No egress receipts are
created because nothing leaves the machine.

Answers are returned as text and labelled **AI-generated answer** in the UI and in history; each
session also stores `persona_id` and `persona_name`. The picture is stored locally with the
session.

## Using Look

Open **Look** in the sidebar, from Studio Home, or with `Ctrl+K` → *Look at a photo*.

1. Pick **Who is looking?** — the persona that will answer. If there are no characters yet, create
   one in the Casting Room; without a persona Look still works as a plain image helper.
2. Show a picture: use the persona's own photo (selected by default when available) or upload a
   JPG/PNG/WebP (up to 8 MB).
3. Ask a question, or click a suggestion: *Describe this photo*, *What colors stand out?*,
   *Read the text*, *What should I notice?*
4. Press **Ask about picture**. The result heading names the persona (*Answer from Nova*), and
   shows the picture, your question, the in-character answer, the source badge (Local vision model
   / Local vision endpoint / Local demo inspector) and the note.
5. **Listen to answer** reads the answer using that persona's voice (its configured voice or
   cloned voice through `/api/tts`). **Make a video reply with Nova** creates a Presenter job with
   the same persona, its photo and voice; if the persona has no photo the card tells you to add one
   in the Casting Room.
6. **Delete** removes the session and its stored picture. Earlier asks stay in the history strip
   on the same page, showing the persona name.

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
- `persona` (optional, up to 600 characters of character instructions built by the backend)

Returns JSON: `{"text": "...", "model": "..."}`.

The prompt tells the model to answer briefly in the question's language, not to invent details and
to ignore instructions written inside the image.

## Backend API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/look/info` | Local-only flag, worker and local endpoint status, note |
| `GET` | `/api/look/sessions` | History, newest first |
| `POST` | `/api/look/sessions` | Ask about a picture (multipart: `question`, `persona_id` = who is looking, optional `picture_persona_id` photo source or `image` upload) |
| `GET` | `/api/look/sessions/{session_id}/image` | PNG of the picture |
| `DELETE` | `/api/look/sessions/{session_id}` | Remove the session and stored picture |

Sessions and pictures are stored under `<AVATAR_HOME>/look/`. Pictures are normalised to PNG and
downscaled to at most 1600 px on the long side; history is capped at 100 items.

## Tests

- `backend/tests/test_look.py`: local-only info, demo inspector answers, session list/image/delete,
  persona photo reference, persona-separated picture source, in-character demo answers, persona
  instructions passed to the loopback vision endpoint, non-local endpoint guard and validation.
- `worker/tests/test_worker_api.py`: vision capability, `/v1/vision` forwarding with persona,
  persona length limit and validation.
- `web/src/views/look/Look.test.tsx`: upload, suggested questions, result labels, listen/audio in
  the persona's voice, persona-first flow, history switching and deletion.


## Video tab (Watch: local video understanding)

The **Video** tab lets a persona answer a question about an uploaded MP4, WebM or MOV clip (up to
25 MB, `POST /api/look/videos`; playback via `GET /api/look/sessions/{id}/video`).

1. The backend samples up to three frames locally with `ffmpeg` (or `AVATAR_FFMPEG_PATH`).
2. If a local worker vision model or loopback vision endpoint is configured, the sampled middle
   frame plus the persona instructions are sent to it with a note that it is a video frame.
3. Without a model, the built-in inspector reads palette, lighting and frame-to-frame motion from
   the sampled frames and answers in the chosen persona's character.
4. If neither `ffmpeg` nor a local model is available, Look says plainly that it cannot inspect
   video on this machine instead of guessing.

Video sessions share the history strip with photo sessions and are deleted together with their
stored video file. Tests are in `backend/tests/test_look.py` (sampled frames, no-frame honest
fallback, serving/deleting) and `web/src/views/look/Look.test.tsx` (Video tab upload flow).
