# Briefing / Meeting Intelligence Studio

Briefing Studio (`/studios/briefing`, Work/Learning/Commerce) turns a pasted transcript or meeting
notes into a local briefing pack.

## What works today

- Create a briefing with title, optional source label and transcript/notes (up to 40,000 chars).
- **Upload audio or video to transcribe locally:** `POST /api/briefing/projects/{id}/transcribe`
  sends the uploaded WAV/MP3/M4A/OGG/FLAC/WebM/MP4/MOV file to the local speech helper, stores the
  transcript and fills the source label from the filename when empty; any previous analysis is
  cleared because the transcript changed. Without a local speech helper it returns `503`.
- **Edit briefing:** **Edit briefing** opens title, source label and transcript fields and saves
  via `PUT /api/briefing/projects/{id}`; metadata-only edits keep the current analysis, while a
  changed transcript clears it so Analyze transcript can be run again.
- **Analyze transcript** runs a deterministic local rule-based pass (not an LLM) and labels the
  result **Basic local extractor** (`method: rule-based-local`):
  - summary lines: first meaningful transcript sentences;
  - decisions: lines matching decision/agreed/approved/conclusion/sign-off terms;
  - action items: lines matching action/todo/will need to/follow-up/owner/deadline terms;
  - open questions: lines ending in `?` or starting with question words.
- **Copy Markdown** fetches the same local Markdown briefing (`?format=md`) and copies it to
  the clipboard (button changes to "Markdown copied"); fetch errors show an honest message.
- **Download Markdown** (`GET .../export?format=md`) exports a Markdown briefing with source
  label, extractor metadata, summary/decisions/actions/questions lists, the transcript and the
  "deterministic and rule-based (not an LLM)" footer.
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
