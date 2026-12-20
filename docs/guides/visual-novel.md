# Interactive Story / Visual Novel Studio

Visual Novel Studio (`/studios/visual-novel`, Stories & Memory) writes and publishes a short
illustrated story as a self-contained playable HTML reader.

## What works today

- Create a story with title, premise and a default illustration style (Watercolor, Cinematic,
  Neon, Poster, Portrait).
- Add ordered scenes with title, speaker, scene text and an illustration prompt; remove scenes
  (order renumbers automatically). Update endpoints exist for title, speaker, text, prompt and
  style.
- Generate a scene illustration through the local Imagine service (local diffusers worker or
  deterministic Pillow demo renderer); each image carries the `AI-generated` label.
- **Open playable story** (`GET /api/visual-novel/projects/{id}/page`), **Download story HTML**
  (`GET .../export?format=html`) and **Download story PDF** (`...?format=pdf`): self-contained
  HTML with base64 illustrations and a simple Next/Back reader, or a multi-page Pillow story PDF
  (one scene per page with 16:9 illustration, speaker, title and text), plus a note that
  branching choices are not applied yet.
- **Honest boundary:** the reader is linear (`branching_available: false`); voiced characters and
  branching choices remain future work. No cloud service is called.

## API

`GET /api/visual-novel/info`; `POST/GET /api/visual-novel/projects`; `GET/PUT/DELETE
/api/visual-novel/projects/{id}`; `POST .../scenes`; `PUT/DELETE .../scenes/{scene_id}`;
`POST .../scenes/{scene_id}/image`; `GET .../page`; `GET .../export?format=html`.

Data lives in `<AVATAR_HOME>/visual-novel/`; scene images live in the shared Imagine gallery.

## How it is wired

- Backend service: `backend/src/avatar/services/visual_novel.py`; routes in
  `backend/src/avatar/api.py`, schemas in `backend/src/avatar/schemas.py`.
- Web client and page: `web/src/api/visualNovel.ts`,
  `web/src/views/studios/VisualNovelStudio.tsx`.
- Tests: `backend/tests/test_visual_novel.py` and
  `web/src/views/studios/VisualNovel.test.tsx`.
