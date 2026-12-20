# Briefing / Meeting Intelligence Studio

Briefing Studio (`/studios/briefing`, Work/Learning/Commerce) turns a pasted transcript or meeting
notes into a local briefing pack.

## What works today

- Create a briefing with title, optional source label and transcript/notes (up to 40,000 chars).
- **Analyze transcript** runs a deterministic local rule-based pass (not an LLM) and labels the
  result **Basic local extractor** (`method: rule-based-local`):
  - summary lines: first meaningful transcript sentences;
  - decisions: lines matching decision/agreed/approved/conclusion/sign-off terms;
  - action items: lines matching action/todo/will need to/follow-up/owner/deadline terms;
  - open questions: lines ending in `?` or starting with question words.
- **Open briefing page**, **Download HTML briefing**, **Download JSON** and **Download PDF
  briefing** (`...?format=pdf`, multi-page Pillow pack with the same sections and extractor
  notice) produce a self-contained briefing pack with no external requests.
- **Honest boundary:** no LLM summary is used (`llm_used: false`); chapters, speaker labels and
  persona summary video remain future work. No cloud service is called.

## API

`GET /api/briefing/info`; `POST/GET /api/briefing/projects`; `GET/DELETE
/api/briefing/projects/{id}`; `POST .../analyze`; `GET .../page`; `GET .../export?format=html|json`.

Data lives in `<AVATAR_HOME>/briefing/`.

## How it is wired

- Backend service: `backend/src/avatar/services/briefing.py`; routes in `backend/src/avatar/api.py`.
- Web client and page: `web/src/api/briefing.ts`, `web/src/views/studios/BriefingStudio.tsx`.
- Tests: `backend/tests/test_briefing.py`, `web/src/views/studios/Briefing.test.tsx`.
