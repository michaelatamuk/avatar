# 3D Exhibit / Diorama Studio

Exhibit Studio (`/studios/exhibit`, 3D & Venues) is a local curator shelf: object photos with
facts and sources, explicit approval, labelled synthetic guide narration and a self-contained
exhibit page.

## What works today

- Create an exhibit with title, short intro and guide name.
- Add objects (photo + title + curator facts + source). New objects start **pending**; only
  **approved** objects and facts appear on the published page.
- **Filter objects:** the curator shelf has a local **Filter objects** search box matching title,
  caption, facts or source (client-side, with a "No objects match this filter." empty state).
- Edit each object's title, facts and source; approve/unapprove or remove it.
- Generate **synthetic narration** from an object's facts with the local TTS helper (labelled
  `Synthetic narration`, audio player and **Download narration WAV** link in the UI). Facts are
required before narration.
- **Download objects CSV** (`GET .../export?format=csv`): curator checklist rows
  `order,title,caption,facts,source,approved,narration_ready`.
- **Download exhibit JSON** (`GET .../export?format=json`): full exhibit JSON with project
  metadata and every object (photos, captions, facts, approval, narration fields).
- **Captions and narration freshness:** objects accept an optional short **Caption** (add form and
  object card). Changing an object's **Approved facts** removes its old local synthetic narration
  and resets narration fields; title/caption/source/approval edits keep the narration.
- **Edit exhibit:** **Edit exhibit** opens fields for exhibit title, short intro and guide name
  and saves through `PUT /api/exhibit/projects/{id}`; updated title/intro/guide name appear in
  the HTML and PDF exports.
- **Download label sheet PDF** (`GET .../export?format=pdf`): printable gallery labels for
  curator-approved objects only, each with photo thumbnail, title, caption, facts and source,
  plus the "only approved objects are printed" / "3D viewer not applied yet" footer.
- **Open published page** (`GET /api/exhibit/projects/{id}/page`) and **Download exhibit HTML**
  (`GET .../export?format=html`): self-contained HTML with base64 photos and base64 narration
  audio, approved facts, sources and visible synthetic-narration badges. No external requests.
- **Honest boundaries:** a live 3D model viewer is not applied yet (`viewer_available: false`);
  the UI/notes point to the Sculpt tool for GLB files made with the local worker. The page only
  includes curator-approved material.

## API

`GET /api/exhibit/info`; `POST/GET /api/exhibit/projects`; `GET/PUT/DELETE
/api/exhibit/projects/{id}`; `POST /api/exhibit/projects/{id}/objects` (multipart `image`, `title`,
`caption`, `facts`, `source`, `approved`); `PUT/DELETE .../objects/{object_id}`; `GET
.../objects/{object_id}/image`; `POST/GET .../objects/{object_id}/narration`; `GET .../page`; `GET
.../export?format=html`.

Data lives in `<AVATAR_HOME>/exhibit/`.

## How it is wired

- Backend service: `backend/src/avatar/services/exhibit.py`; routes in `backend/src/avatar/api.py`.
- Web client and page: `web/src/api/exhibit.ts`, `web/src/views/studios/ExhibitStudio.tsx`.
- Tests: `backend/tests/test_exhibit.py` and `web/src/views/studios/Exhibit.test.tsx`.
