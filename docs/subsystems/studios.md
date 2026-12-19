# Studios: Memoir, Storybook, Docent and Care sessions

`/studios` is the shelf for longer projects. Each card opens a studio that is built in this
build; anything else stays in **Labs & API** with an honest status instead of a placeholder card.

## Memoir Studio (P2-41...P2-54)

### Audit of the existing backend and gap list (P2-41)

The Memoir backend already existed before the Studio UI. The audit compared the endpoints,
prompts, settings, sessions and exports with the flows required by the redesign:

| Flow needed by the UI | Before | Gap closed |
| --- | --- | --- |
| Weekly prompt | `GET /api/memoir/prompts` | none |
| Book shelf with chapter order | sessions sorted by `created_at` only | explicit `order`, `PUT /api/memoir/sessions/order` |
| Chapter title | prompt only | `title` field, defaults to the prompt |
| Optional photo metadata | filename/type/bytes only | caption, `added_at`, `index`, `GET .../photos/{index}` |
| Transcript status | free-form transcript | `transcript_status` (`none`/`typed`/`transcribed`), `transcript_source` |
| Real-recording duration | not stored | `duration_seconds` from the WAV recording |
| Legacy settings | estate defaults existed | plain-language `consequences` labels, defaults covered by tests |
| Family share | only conversation/render shares | `resource_type: "memoir"`, read-only chapter payload with `real_recording` label, `/api/share/{token}/audio` and `/photo/{index}` |
| Export progress | synchronous only | `POST /api/memoir/export/jobs` (queued), `GET .../jobs/{id}` (ready/failed), `GET .../download` |

Backend tests first: `backend/tests/test_memoir_v2.py` covers ordering, photo metadata,
transcript status, shares (including passwords and revocation), export job states, legacy
defaults/validation and the sibling Storybook/Docent gaps. Existing
`test_voice_memoir_slice.py` and `test_outcomes_followup_slice.py` continue to pass.

### FE client and views

- `web/src/api/studios.ts` contains Memoir, Storybook, Docent and Reminiscence types and client
  methods; `web/src/api/studios.test.ts` covers them with a mock fetch.
- `StudiosView` (`/studios`) lists built studios and the Labs strip.
- `MemoirHome` (`/studios/memoir`) shows the weekly prompt, chapters table of contents, export
  buttons with queued/ready/failed progress, and the Legacy settings entry.
- `MemoirRecord` (`/studios/memoir/record`) enforces a consent gate before the first recording,
  records with a level meter, pause/resume and **Stop & keep**, supports **Type instead**, sends
  the kept clip to `/api/stt` for transcription, and saves title, prompt, transcript, photos and
  captions.
- `MemoirChapter` (`/studios/memoir/:chapterId`) plays the **Real recording (original voice)** by
  default, shows transcript and photo captions, and manages read-only family links (label,
  optional password, expiry, copy, revoke). Generated-in-style playback is hidden unless legacy
  synthetic consent is on, and even then it is labelled separately as synthetic and never
  replaces the real recording.
- `MemoirLegacySettings` (`/studios/memoir/legacy`) is a three-step wizard: plain-language
  consequences, executor/next-of-kin fields and trigger, then a confirmation checkbox. Posthumous
  playback starts off.
- The public share page (`/share/:token`) renders a read-only chapter with the real recording,
  transcript, photos and a permanent "Real recording (original voice)" label (no AI-generated
  badge, because the chapter is the person's own voice).

### Validation (P2-53, P2-54)

Automated coverage: `web/src/views/studios/Studios.test.tsx` exercises the consent gate, typed
save, mocked-media recording + transcription, ordering, export progress, real-vs-synthetic
labels, family share read-only page and legacy defaults; Playwright covers desktop and mobile
flows (no horizontal overflow at 360/390/430 px). The facilitated 5-family validation checklist
is in `docs/guides/memoir-family-validation.md`.

## Storybook Studio (P3-01...P3-05)

Backend additions: `GET /api/storybook/themes`, `PUT /api/storybook/stories/{id}` (edits clear
stale narration timings and re-run the banned word/value checks), and refusal of child voice
clones on `POST /api/storybook/voices` (`subject_is_child`, `subject_age < 18`,
`narrator_is_parent=false` return 403). Parent consent requires the exact statement printed in
the UI (`STORYBOOK_CONSENT_PROMPT`).

`StorybookStudio` (`/studios/storybook`) records or uploads a parent voice sample with a consent
checkbox, picks a theme and value, creates a draft, shows the illustrated child avatar (never a
cloned face), narrates with word highlighting, edits title/lines, exports HTML/PDF/ZIP and keeps
an offline copy in `localStorage`. Playwright covers the flow on desktop and mobile; the family
validation protocol is part of `docs/guides/memoir-family-validation.md`.

## Curator Docent (P3-06...P3-10)

Backend additions: `PUT /api/docent/corpus/{id}` edits an entry and always sends it back to the
curator queue (`approved=false`), so an edited entry can never answer visitors until it is
re-approved; `GET /api/docent/report` adds `coverage_percent` and `top_unanswered`. Every answer
still carries the fictional AI-docent label, citations and the staff fallback sentence.

`DocentStudio` (`/studios/docent`) is the curator desk: pack settings, add/edit/approve/delete
corpus entries, preview visitor answers (including the staff fallback), entry kit generation
(QR poster PNG, table tent PNG, printable PDF sheet, kiosk/entry URL copy, NFC payload copy and
"Test on this device"), weekly visitor questions card with coverage and top unanswered, and a
transparency record download. The visitor kiosk (`/kiosk` and `/docent/{pack_id}`) is served by
the backend and now shows the persistent AI-docent label, suggestion chips built only from
approved questions, sources, staff contact, idle reset and the transparency download link.

## Care sessions (P3-11...P3-13)

`CareRunner` (`/studios/care`) is a staff-facilitated reminiscence session runner built on the
existing `/api/reminiscence/*` endpoints. Camera recording is always off, transcripts/handoff
notes are not kept unless staff opt in (usage counts only by default), prompts come from the
chosen theme, and the handoff card can be copied for the next carer. The ethics/staff-workflow
gate and accessibility review notes live in `docs/guides/i18n-and-accessibility.md`.

## Creator studios: Dub, Lesson and Podcast / Interview

Added in `docs/design/avatar-studios-2026.md` and implemented in
`backend/src/avatar/services/creator_studios.py`:

- **Dub Studio** (`/studios/dub`) — translate a spoken script into one of ten voice languages, edit
  the dub script, play or download the dub in a persona voice, or hand it to Presenter
  (`/api/presenter/jobs`) for a talking-head video. Jobs are stored under `~/.avatar/dub/jobs.json`.
- **Lesson Studio** (`/studios/lesson`) — build a short lesson (summary, sections, key points, quiz
  with explanations and a practice task) from a topic and optional notes; listen with TTS or render a
  lesson video. Lessons live under `~/.avatar/lessons/lessons.json`.
- **Podcast / Interview Studio** (`/studios/podcast`) — a persona host opens the episode, asks a
  follow-up after every answer, and finish produces a summary, show notes, clip ideas and a Markdown
  transcript. Episodes live under `~/.avatar/podcast/episodes.json`.

All three work offline with deterministic demo output; a configured real LLM upgrades translation,
lesson JSON, follow-up questions and summaries, and every provider error falls back safely. Backend
coverage is in `backend/tests/test_creator_studios.py`; component coverage is in
`web/src/views/studios/CreatorStudios.test.tsx`; Playwright mock routes are in `web/e2e/mockApi.ts`.

## Internationalization and accessibility (P3-21)

Copy for navigation, the Studios shelf and onboarding highlights is externalized in
`web/src/i18n/messages.ts` (English, Russian and Simplified Chinese) with `useI18n()` and a
persisted language selector in the sidebar. The CN compliance profile stays under
**Settings → Publishing & compliance**. The caregiver/guardian wording review and assistive
technology audit checklist are in `docs/guides/i18n-and-accessibility.md`.
