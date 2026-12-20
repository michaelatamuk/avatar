# Adding three Avatar Studios: Dub, Lesson and Podcast / Interview

Status: **implemented** (backend services, FastAPI routes, studio pages, mocks, tests, README and
architecture diagrams).

These three studios sit next to Practice, Storybook Studio and Memoir Studio: they reuse Avatar's
personas, voices, translation/render pipeline and local storage, and every one of them works offline
with a deterministic demo fallback. When an OpenAI-compatible language model is configured, richer
translations, lessons and interview questions are generated; every provider failure falls back to the
demo path.

Shared shape for each studio:

- Service module: `backend/src/avatar/services/creator_studios.py` (JSON files under
  `<AVATAR_HOME>/<studio>/`, atomic writes, newest first, max 200 records).
- REST routes in `backend/src/avatar/api.py`, request schemas in `backend/src/avatar/schemas.py`.
- Web client in `web/src/api/studios.ts`, page in `web/src/views/studios/`, shelf card in
  `StudiosView.tsx`, routes in `App.tsx` and `routes.ts`, i18n keys in `messages.ts`.
- Shared styles in `web/src/styles/creator-studios.css`.
- Voice: pages call the existing `/api/tts` through `useVoice().synthesize`, so audio automatically
  carries the visible/embedded AI label and watermark.
- Video: Dub and Lesson can hand a script to the existing Presenter pipeline
  (`POST /api/presenter/jobs`) and open `/present/:clipId`, keeping the same RenderQueue, AI labels
  and signed provenance.

## 1. Dub Studio (`/studios/dub`)

**Scenario.** You have a video in one language and want to reach people in another → paste the
script, pick the target language and a voice; you get a translated dub script you can hear and edit,
or render as a talking-head video with a persona.

Plan and implementation:

1. **Languages:** `GET /api/dub/languages` returns the ten voice languages (en, es, fr, de, it, pt,
   ru, ja, ko, zh).
2. **Jobs:** `GET/POST /api/dub/jobs`, `PUT/DELETE /api/dub/jobs/{id}`. A job stores source/target
   language, original script, editable dub script, translation mode (`llm` or `demo`), note, voice id
   and timestamps.
3. **Translation:** `POST /api/dub/jobs` calls the configured LLM with a dubbing translator prompt
   when a real provider is available; otherwise it returns an editable demo draft clearly marked
   `Demo translation`.
4. **UI:** form for title, languages and script; saved dubs list; result editor with voice picker,
   “Play dub audio” (WAV, also downloadable), “Save dub”, “Render talking-head video”,
   “Download script PDF” and “Download script JSON” (`GET /api/dub/jobs/{id}/export?format=json`).
5. **Test:** `backend/tests/test_creator_studios.py` covers language list, creation, same-language
   validation, editing, listing and deletion.

## 2. Lesson Studio (`/studios/lesson`)

**Scenario.** You need to learn or explain a topic quickly → give Lesson Studio a topic and optional
notes; it builds a short lesson with a summary, key points and a quick quiz, ready to listen to or
render as a video.

Plan and implementation:

1. **Lessons:** `GET/POST /api/lessons`, `GET/DELETE /api/lessons/{id}`.
2. **Generation:** a real LLM returns strict JSON (title, summary, 2–4 sections, 3 key points,
   3 quiz questions with 4 options, practice task); invalid output or mock mode falls back to a
   deterministic lesson builder that uses the topic and notes.
3. **Narration script:** the stored lesson includes a ≤ 2000-character `narration_script` for TTS and
   Presenter renders.
4. **UI:** form for topic, level and notes; saved lessons list; lesson view with sections, key points,
   interactive quiz with explanations, practice task, voice picker, “Listen to lesson”,
   “Render lesson video”, “Download handout PDF” and “Download lesson JSON”
   (`GET /api/lessons/{id}/export?format=json`).
5. **Test:** creation with notes, validation of level, detail, list and delete.

## 3. Podcast / Interview Studio (`/studios/podcast`)

**Scenario.** You want to record an interview or podcast but have no host → a persona asks the
questions, you answer in your own words, and at the end you get a summary, show notes and clip
ideas.

Plan and implementation:

1. **Episodes:** `GET/POST /api/podcast/episodes`, `GET/DELETE /api/podcast/episodes/{id}`.
2. **Turns:** `POST /api/podcast/episodes/{id}/turns` appends the guest answer and returns the next
   host follow-up question. With a real LLM the follow-up is contextual; otherwise a rotating set of
   short follow-up prompts keeps the interview moving.
3. **Finish:** `POST /api/podcast/episodes/{id}/finish` marks the episode ready with a summary, show
   notes and 2–3 clip ideas (LLM JSON when configured, deterministic extraction otherwise). Finished
   episodes reject further turns.
4. **UI:** start form (topic, host persona, guest name); saved episodes grouped In progress /
   Finished; transcript; “Play latest question” with the host persona's voice; answer box; finish
   action; summary, show notes, clip ideas, Markdown transcript download, “Download notebook PDF”
   and “Download notebook JSON” (`GET /api/podcast/episodes/{id}/export?format=json`).
5. **Test:** opening question, guest answer + follow-up, finish output, rejection after finish, list
   and delete.

## Verification checklist

- `pytest backend/tests/test_creator_studios.py` (all three API flows).
- `npm run build` (TypeScript + Vite) for the new pages and API client.
- `web/e2e/mockApi.ts` exposes the three studio APIs for Playwright, and the studio shelf lists all
  new cards; mobile layouts reuse the existing responsive card/grid styles.
