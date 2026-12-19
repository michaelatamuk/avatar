# Cutout: local background removal

**Cutout** is a local tool in **Other tools** (route `/cutout`). Upload a photo, remove the
background and download a transparent PNG.

## Local-only behaviour

- No cloud image service is called. A non-loopback `AVATAR_WORKER_URL` is ignored.
- **Built-in local fallback (works offline):** a Pillow cutout samples the corner background
  colours, makes pixels close to those colours transparent with a soft edge and keeps the rest.
  It works well for plain or uniform backdrops and is labelled **Local Pillow** / **Local edit**
  with a note saying it removes uniform backgrounds only. Images larger than 1600 px are scaled
  down for the fallback.
- **Optional local worker:** `POST /v1/cutout` (form: `image`) returns a transparent PNG using the
  local `rembg` segmentation model (`AVATAR_WORKER_CUTOUT_MODEL`, default `u2net`; SAM 2 or
  BiRefNet can be substituted in a custom engine later). Result badge **Local cutout model**,
  label **AI-assisted edit**.
- Original and cutout PNGs are stored separately; originals are never overwritten.

## Using Cutout

Open **Other tools** → **Open Cutout**, or `/cutout` / the command palette (`Open Cutout`).

1. Upload a JPG/PNG/WebP (up to 8 MB).
2. Press **Remove background**.
3. The result card shows before/after (the cutout sits on a checkerboard to show transparency),
   the **AI-assisted edit** or **Local edit** label, generator badge, dimensions, note,
   **Download PNG** and **Delete**.
4. Earlier cutouts stay in the gallery strip on the same page.

## Worker configuration

Install the `cutout` extra in `worker/` (also included in `.[all]`):

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[cutout]"
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `AVATAR_WORKER_CUTOUT_BACKEND` | `rembg` | Set to `none` to disable |
| `AVATAR_WORKER_CUTOUT_MODEL` | `u2net` | Local rembg segmentation model |

Model weights download once into the local model cache; check rembg/u2net licences and model
size (CPU works, GPU recommended for batches). `GET /health` reports `capabilities.cutout` and
`models.cutout`.

## Backend API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/cutout/info` | Modes, local-only flag, worker status and note |
| `GET` | `/api/cutout/images` | Gallery, newest first |
| `POST` | `/api/cutout/images` | Remove background from an uploaded image (`image`) |
| `GET` | `/api/cutout/images/{image_id}` | Cutout PNG (RGBA) |
| `GET` | `/api/cutout/images/{image_id}/original` | Original PNG for before/after |
| `DELETE` | `/api/cutout/images/{image_id}` | Remove record and both files |

Storage: `<AVATAR_HOME>/cutout/images/` and `gallery.json` (max 100 items).

## Tests

- `backend/tests/test_enhance_cutout.py`: cutout modes, transparency check on a synthetic plain
  background, original serving, validation, deletion and non-local worker guard.
- `worker/tests/test_worker_api.py`: cutout capability, `/v1/cutout` forwarding and limits.
- `web/src/views/tools/Tools.test.tsx`: upload, result labels, transparency preview and gallery.
