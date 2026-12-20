# Family Archive / Restoration Studio

Family Archive (`/studios/archive`) keeps family photos with dates, people and written memories,
restores them locally while preserving the untouched original, and exports a slideshow.

## What works today

- Add a photo (JPEG, PNG or WebP) with caption, date label, people and a memory/story text.
- **Edit photo details:** **Edit photo details** updates caption (also used as the title; empty
  caption falls back to "Family photo"), date label, people and memory/story via
  `PUT /api/archive/entries/{id}`; original and restored images are untouched.
- Each entry stores an untouched original PNG under `<AVATAR_HOME>/archive/images/` and keeps
  its original dimensions.
- **Colorize (needs local enhance worker):** worker-only mode; offline the restore request returns
  an honest `422` and the original stays untouched. Worker results are labelled
  **AI-colourised** in the API, UI, HTML and PDF exports.
- **Restore photo** runs the local Enhance service in the chosen mode (Sharpen & restore,
  Upscale A-2, Upscale A-4): a local worker model when available, otherwise the built-in Pillow
  fallback. The archive copies the result into its own `-restored.png` file and removes the
  temporary Enhance gallery record, so the shelf owns both files.
- **Filter photos:** the archive shelf has a local **Filter photos** search box matching title,
  caption, date, people or memory text (client-side, with a "No photos match this filter." empty
  state); the selected preview and export links stay open.
- Originals are never overwritten. Restored copies are always labelled **Local restore** or
  **AI-assisted restore** in the API, UI, HTML and PDF exports.
- Export a **self-contained HTML slideshow** (photos embedded as base64 data URIs, badges and
  memories included), a **multi-page PDF** built with Pillow, **Export archive JSON**
  (`GET /api/archive/export?format=json`) with every entry's metadata and image URLs, or
  **Export archive CSV** (`GET /api/archive/export?format=csv`) with one row per photo
  (id, title, caption, date, people, memory, restored mode/label, created_at).
- Real-voice memories stay in Memoir Studio; the archive stores real photos and written
  memories and says so in the UI. AI colourisation is not applied yet and is not claimed.

## API

- `GET /api/archive/info` - restore modes, labels and local-only note.
- `POST /api/archive/entries` (multipart `image`, `caption`, `date_label`, `people`, `memory`),
  `GET/PUT/DELETE /api/archive/entries/{id}`.
- `GET /api/archive/entries/{id}/original` and `/restored` - PNG files.
- `POST /api/archive/entries/{id}/restore` (JSON `{ "mode": "restore" | "upscale2" | "upscale4" }`).
- `GET /api/archive/slideshow?format=html|pdf` - download the slideshow.

## How it is wired

- Backend service: `backend/src/avatar/services/archive.py`; routes in `backend/src/avatar/api.py`.
- Web client and page: `web/src/api/archive.ts`, `web/src/views/studios/ArchiveStudio.tsx`.
- Tests: `backend/tests/test_archive.py` and `web/src/views/studios/Archive.test.tsx`.
