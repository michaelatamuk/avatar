# Fashion / Lookbook Studio

Lookbook Studio (`/studios/lookbook`, Work/Learning/Commerce) builds an editorial lookbook with
local look illustrations.

## What works today

- Create a collection with title, season, optional intro and illustration style (Cinematic,
  Poster, Watercolor, Neon, Portrait).
- Add looks with title, garment notes (`pieces`), caption and illustration prompt; remove looks
  (order renumbers).
- Generate look artwork through the local Imagine service (local diffusers worker or
  deterministic Pillow demo renderer) at 4:5; images carry the `AI-generated` label.
- **Edit lookbook:** **Edit lookbook** opens collection title, season, short intro and
  illustration style and saves via `PUT /api/lookbook/projects/{id}`; updated title, season and
  intro appear in the HTML/PDF lookbook exports.
- **Filter looks:** the look shelf has a local **Filter looks** search box matching title,
  caption, pieces or prompt (client-side, with a "No looks match this filter." empty state).
- **Copy lookbook text** copies a plain-text lookbook (title, season, intro and numbered looks
  with pieces and captions) to the clipboard; the button changes to "Lookbook copied".
- **Download lookbook JSON** (`GET .../export?format=json`): full collection JSON with looks,
  prompts, captions and image references.
- **Edit look:** each look card has **Edit look** (look title, caption, garments/pieces,
  illustration prompt) saved through `PUT /api/lookbook/projects/{id}/looks/{look_id}`; cards now
  show the caption when present.
- **Open lookbook page** (`GET /api/lookbook/projects/{id}/page`), **Download lookbook HTML**
  (`GET .../export?format=html`) and **Download PDF lookbook** (`...?format=pdf`): self-contained
  editorial HTML with base64 illustrations and AI-generated badges, or a multi-page Pillow PDF
  (one look per page, 4:5 frame, title, pieces, caption and AI-generated/try-on footers).
- **Honest boundary:** garment try-on (a photo of you wearing the outfit) is not applied
  (`try_on_available: false`); the page and API say so. No cloud service is called.
- API: `GET /api/lookbook/info`; `POST/GET /api/lookbook/projects`; `GET/DELETE
  /api/lookbook/projects/{id}`; `POST .../looks`; `DELETE .../looks/{look_id}`; `POST
  .../looks/{look_id}/image`; `GET .../page`; `GET .../export?format=html`. Data lives in
  `<AVATAR_HOME>/lookbook/`.
- Tests: `backend/tests/test_lookbook.py`, `web/src/views/studios/Lookbook.test.tsx`.
