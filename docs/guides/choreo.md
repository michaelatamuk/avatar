# Choreo / Dance Studio

Choreo Studio (`/studios/choreo`, Stage & Play) writes a dance routine sheet with counts and
timing.

## What works today

- Create a routine with title, song title, BPM (40–240) and style/level.
- Add moves with name, counts (1–128), instruction and formation; moves stay in order, can be
  removed, up to 200 per routine.
- Live routine sheet shows cumulative counts and estimated timing from BPM (`counts * 60 / bpm`),
  plus total counts and total seconds. For example 16 counts at 120 BPM = ~8.0s.
- **Edit move:** each move card has **Edit move** (move name, counts 1-128, instruction,
  formation) saved through `PUT /api/choreo/projects/{id}/moves/{move_id}`; timing recalculates.
- **Edit routine:** **Edit routine** opens fields for routine title, song title, BPM (40-240)
  and style and saves through `PUT /api/choreo/projects/{id}`; timing and PDF/HTML/JSON exports
  recompute from the new BPM.
- **Copy routine text** copies a plain-text routine sheet (title, song/BPM/style, numbered moves
  with counts, count/time ranges, formation and instruction) to the clipboard; the button changes
  to "Routine copied".
- **Open routine page**, **Download HTML routine**, **Download JSON** and **Download PDF routine**
  (`...?format=pdf`, multi-page routine sheet with counts/time per move, formation/instruction and
  the motion-transfer notice) produce a self-contained routine sheet. No external requests.
- **Honest boundary:** motion transfer, AI dance video and Animate worker composition are not
  applied yet (`motion_transfer_available: false`); the page footer and API say so. No cloud
  service is called.
- API: `GET /api/choreo/info`; `POST/GET /api/choreo/projects`; `GET/DELETE
  /api/choreo/projects/{id}`; `POST .../moves`; `DELETE .../moves/{move_id}`; `GET .../page`;
  `GET .../export?format=html|json`. Data lives in `<AVATAR_HOME>/choreo/`.
- Tests: `backend/tests/test_choreo.py`, `web/src/views/studios/Choreo.test.tsx`.
