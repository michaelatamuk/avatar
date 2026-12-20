# Immersive Venue / Space Studio

Venue Studio (`/studios/venue`, 3D & Venues) builds a guided walkthrough with spot images and an
accessible text version.

## What works today

- Create a venue with title, place, short intro, **access note** (text alternative) and image
  style (Cinematic, Watercolor, Neon, Poster, Portrait).
- Add ordered spots with title, caption and image prompt; remove spots (order renumbers).
- Generate spot images via the local Imagine service at 16:9 (local diffusers worker or
  deterministic Pillow demo renderer); images carry `AI-generated` labels.
- **Filter spots:** the spots shelf has a local **Filter spots** search box matching title,
  caption or image prompt (client-side, with a "No spots match this filter." empty state).
- **Edit spot:** each spot card has **Edit spot** (spot title, caption, image prompt) saved via
  `PUT /api/venue/projects/{id}/spots/{spot_id}`. Changing the title or caption removes the old
  local narration audio and resets narration fields; prompt-only edits keep the narration.
- **Edit venue:** **Edit venue** opens fields for venue title, place, short intro, access note
  and image style and saves via `PUT /api/venue/projects/{id}`; updated title/place/intro/access
  note appear in the HTML and PDF exports.
- **Narration voice:** a **Narration voice (local TTS)** picker lists the voices reported by the
  local voice worker (`GET /api/voices`) and sends the chosen `voice_id` with each spot narration
  request.
- **Optional synthetic narration:** `POST .../spots/{spot_id}/narration` synthesizes title +
  caption with the local TTS helper into a WAV guide track (`GET .../spots/{spot_id}/narration`)
with a **Download narration WAV** link on the spot card.
  It is labelled **Synthetic narration** in the UI and embedded as base64 audio in the exported
  walkthrough (with a `Synthetic narration (local TTS)` badge). Removing the spot or venue removes
  its narration file.
- **Download spots CSV** (`GET .../export?format=csv`): spreadsheet rows `order,title,caption,
  prompt,narration_ready,narration_label`.
- **Download guide JSON** (`GET .../export?format=json`): full venue project JSON with spots,
  captions, prompts and narration fields.
- **Download guide PDF** (`GET .../export?format=pdf`): printable stop-by-stop tour script with
  captions, a note when synthetic narration is available, and the 360/VR-not-applied footer.
- **Keyboard navigation:** in the exported walkthrough the Left/Right arrow keys move to the
  previous/next spot alongside the Previous/Next buttons (footer says so).
- **Open walkthrough page** (`GET /api/venue/projects/{id}/page`) and **Download walkthrough HTML**
  (`GET .../export?format=html`): self-contained page with base64 spot images and narration audio,
  Previous/Next navigation, progress counter and an **Accessible text version** list of every spot.
  No external requests.
- **Honest boundary:** true 360 capture and a VR viewer are not applied
  (`viewer_360_available: false`); the page footer and API say so. No cloud service is called.
- API: `GET /api/venue/info`; `POST/GET /api/venue/projects`; `GET/DELETE
  /api/venue/projects/{id}`; `POST .../spots`; `DELETE .../spots/{spot_id}`; `POST
  .../spots/{spot_id}/image`; `POST/GET .../spots/{spot_id}/narration`; `GET .../page`; `GET
  .../export?format=html|pdf`. Data lives in `<AVATAR_HOME>/venue/`.
- Tests: `backend/tests/test_venue.py`, `web/src/views/studios/Venue.test.tsx`.
