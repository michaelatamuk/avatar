# Interactive Story / Visual Novel Studio

Visual Novel Studio (`/studios/visual-novel`, Stories & Memory) writes and publishes a short
illustrated story as a self-contained playable HTML reader.

## What works today

- Create a story with title, premise and a default illustration style (Watercolor, Cinematic,
  Neon, Poster, Portrait).
- Add ordered scenes with title, speaker, scene text and an illustration prompt; remove scenes
  (order renumbers automatically). **Edit scene** opens inline fields for title, speaker, scene
  text and illustration prompt and saves through `PUT .../scenes/{scene_id}` (title and prompt
  are required there).
- **Filter scenes:** the scene list has a local **Filter scenes** search box matching title,
  speaker, text or illustration prompt (client-side, with a "No scenes match this filter." empty
  state).
- **Copy story script** copies a plain-text script (premise, numbered scenes with speaker and
  text, and choice labels with target scene numbers) to the clipboard; the button changes to
  "Story script copied".
- **Download story JSON** (`GET .../export?format=json`): full story JSON with scenes, choices
  and image references.
- **Branching choices:** each scene can hold up to 6 choices (`label` + `target_scene_id`),
  edited in the scene card's **Branching choices** panel and saved with
  `PUT .../scenes/{scene_id}` `{ "choices": [{ "label": ..., "target_scene_id": ... }] }`.
  Targets must be another scene in the same story, labels must be unique within a scene, and
  clearing the list returns the scene to linear Next/Back. Deleting a scene removes any choices
  that pointed to it.
- Generate a scene illustration through the local Imagine service (local diffusers worker or
  deterministic Pillow demo renderer); each image carries the `AI-generated` label.
- **Open playable story** (`GET /api/visual-novel/projects/{id}/page`), **Download story HTML**
  (`GET .../export?format=html`) and **Download story PDF** (`...?format=pdf`): self-contained
  HTML with base64 illustrations; scenes with choices show choice buttons that jump to the target
  scene (Next is hidden, Back still works), while scenes without choices use the linear Next/Back
  reader. The PDF prints scenes in order and lists each scene's choices under its text. Both
  footers state that branch flags, inventory and voice acting are not applied yet. In the HTML
  reader the Left/Right arrow keys move Back/Next on scenes without choices, and number keys
  1-6 pick a choice when the scene has choices.
- **Honest boundary:** branching is simple scene jumps only (`branching_available: true`); state
  flags, inventory, voiced characters and visuals beyond per-scene illustrations remain future
  work. No cloud service is called.

## API

`GET /api/visual-novel/info`; `POST/GET /api/visual-novel/projects`; `GET/PUT/DELETE
/api/visual-novel/projects/{id}`; `POST .../scenes`; `PUT/DELETE .../scenes/{scene_id}`;
`POST .../scenes/{scene_id}/image`; `GET .../page`; `GET .../export?format=html|pdf`.

Data lives in `<AVATAR_HOME>/visual-novel/`; scene images live in the shared Imagine gallery.

## How it is wired

- Backend service: `backend/src/avatar/services/visual_novel.py`; routes in
  `backend/src/avatar/api.py`, schemas in `backend/src/avatar/schemas.py`.
- Web client and page: `web/src/api/visualNovel.ts`,
  `web/src/views/studios/VisualNovelStudio.tsx`.
- Tests: `backend/tests/test_visual_novel.py` and
  `web/src/views/studios/VisualNovel.test.tsx`.
