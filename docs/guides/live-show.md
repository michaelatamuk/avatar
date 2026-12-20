# Live Show / Stream Studio

Live Show Studio (`/studios/live-show`, Stage & Play) plans a live show rundown with timed cues
and overlay text.

## What works today

- Create a show with title, host and short intro.
- Add cues with title, offset/duration in seconds, kind (Intro, Segment, Interview, Music, Break,
  Outro), overlay text and notes; cues are kept sorted by offset time and can be removed.
- **Edit cue:** each cue card has **Edit cue** (title, offset, duration, kind, overlay text,
  notes) saved via `PUT /api/live-show/projects/{id}/cues/{cue_id}`; cues re-sort by start time
  after saving.
- **Edit show:** **Edit show** opens show title, host and short intro and saves via
  `PUT /api/live-show/projects/{id}`; updated fields appear in the HTML/PDF/JSON rundown exports.
- **Copy rundown text** copies a plain-text rundown (host, intro and numbered cues with
  `MM:SS - MM:SS` ranges, kind, overlay text and notes) to the clipboard; the button changes to
  "Rundown copied".
- **Download PDF rundown** (`GET .../export?format=pdf`) produces a multi-page cue sheet with
  clocks, kind, title, overlay text, notes and the live-control notice.
- **Open rundown page**, **Download HTML rundown** and **Download JSON** produce a self-contained
  rundown table with start/end clock times, kinds, overlay text and notes.
- **Honest boundary:** live switching, OBS/RTMP control, sound stings and stream overlays are not
  applied yet (`live_control_available: false`); the page footer says so. No cloud service is
  called.
- API: `GET /api/live-show/info`; `POST/GET /api/live-show/projects`; `GET/DELETE
  /api/live-show/projects/{id}`; `POST .../cues`; `PUT/DELETE .../cues/{cue_id}`; `GET .../page`;
  `GET .../export?format=html|json`. Data lives in `<AVATAR_HOME>/live-show/`.
- Tests: `backend/tests/test_live_show.py`, `web/src/views/studios/LiveShow.test.tsx`.
