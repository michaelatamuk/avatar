# Storyboard / Animatic Studio

Storyboard Studio (`/studios/storyboard`) turns a script or scene beats into a panel board with
local artwork and self-contained HTML/PDF exports.

## What works today

- Create a project with a title, a script (one beat per line, up to 12 panels), a default style
  (Cinematic, Neon, Poster, Portrait, Watercolor) and an optional persona reference for Imagine.
- Lines like `Mara: The road is not safe tonight.` become **speaker + dialogue**; plain lines
  become scene prompts. Without a script the studio creates a three-panel outline.
- **Edit storyboard:** **Edit storyboard** opens the project title, default panel style, optional
  persona reference and original script and saves via `PUT /api/storyboard/projects/{id}`;
  existing panels stay unchanged.
- Edit each panel's prompt, speaker, dialogue/caption and duration (2, 3, 4, 5, 6, 8, 10 or 12 s).
  Add or remove panels.
- Generate panel artwork through the local Imagine service: a local diffusers worker when
  available, otherwise the built-in deterministic Pillow demo renderer. Each image carries the
  `AI-generated` label.
- **Filter panels:** the panel shelf has a local **Filter panels** search box matching speaker,
  dialogue or prompt (client-side, with a "No panels match this filter." empty state).
- **Export CSV** (`GET .../export?format=csv`): shot list spreadsheet rows `order,duration,
  speaker,dialogue,prompt,image_generator`.
- **Copy shot list** copies a plain-text shot list (style, numbered panels with duration,
  speaker/dialogue and image prompt) to the clipboard; the button changes to "Shot list copied"
  and is disabled when there are no panels.
- **Export JSON** (`GET .../export?format=json`): full project JSON (title, script, style,
  persona, panels) for reuse in other local tools.
- Export a **self-contained HTML storyboard** (panel images embedded as base64 data URIs, no
  external requests) or a **multi-page PDF** built with Pillow. Both downloads include the
  `AI-generated - Storyboard / Animatic Studio` label and a footer timestamp.
- Voiced animatic playback is not applied yet and the project note says so honestly.

## API

- `GET /api/storyboard/info` - styles, durations, label and local-only note.
- `POST/GET /api/storyboard/projects`, `GET/PUT/DELETE /api/storyboard/projects/{id}`.
- `POST /api/storyboard/projects/{id}/panels`,
  `PUT/DELETE /api/storyboard/projects/{id}/panels/{panel_id}`.
- `POST /api/storyboard/projects/{id}/panels/{panel_id}/image` - draw the panel with Imagine.
- `GET /api/storyboard/projects/{id}/export?format=html|pdf` - download the storyboard.

Data lives in `<AVATAR_HOME>/storyboard/projects.json`; panel images live in the shared Imagine
gallery. No cloud service is called.

## How it is wired

- Backend service: `backend/src/avatar/services/storyboard.py`; routes in
  `backend/src/avatar/api.py`, schemas in `backend/src/avatar/schemas.py`.
- Web client and page: `web/src/api/storyboard.ts`, `web/src/views/studios/StoryboardStudio.tsx`.
- Tests: `backend/tests/test_storyboard.py` and
  `web/src/views/studios/Storyboard.test.tsx`.
