# Access Studio

Access Studio (`/studios/access`, Access & Trust) builds an editable easy-read page.

## What works today

- Paste a source text and give a page title. A deterministic local rule-based pass drafts up to
  24 short lines: one idea per sentence, long clauses cut at commas/conjunctions, lines capped
  around 18 words. It is explicitly labelled **Easy-read draft** / **Basic local rule-based
  shortening (not an LLM)** — review every line before publishing.
- Edit lines, add new ones, remove lines, delete the page.
- **Edit page:** **Edit page** opens page title and source text and saves through
  `PUT /api/access/projects/{id}`; changing the source text keeps the current easy-read lines,
  which are still edited, added or removed individually above.
- **Copy easy-read text** copies the current reviewed lines (one sentence per line) to the
  clipboard for pasting into a document or chat; the button changes to "Easy-read text copied"
  until the lines change.
- **Download easy-read JSON** (`GET .../export?format=json`) exports the full project JSON
  (title, source text, ordered easy-read lines).
- **Open easy-read page** (`GET /api/access/projects/{id}/page`), **Download easy-read HTML**
  (`GET .../export?format=html`) and **Download easy-read PDF** (`...?format=pdf`):
  self-contained high-contrast HTML with 24px line text, or a large-print PDF with one boxed
  short line per row, large heading and a "review before publishing / not an LLM" footer. No
  external requests.
- **Honest boundary:** no LLM is used (`llm_used: false`); captions and signing avatar remain
  future work. No cloud service is called.
- API: `GET /api/access/info`; `POST/GET /api/access/projects`; `GET/DELETE
  /api/access/projects/{id}`; `POST .../lines`; `PUT/DELETE .../lines/{line_id}`; `GET .../page`;
  `GET .../export?format=html`. Data lives in `<AVATAR_HOME>/access/`.
- Tests: `backend/tests/test_access.py`, `web/src/views/studios/Access.test.tsx`.
