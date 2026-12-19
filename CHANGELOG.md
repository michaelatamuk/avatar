# Changelog

All notable changes to Avatar are documented here. The format follows Keep a Changelog and the
project uses Semantic Versioning.

## [Unreleased]

### Studio redesign 2026 - Photo-first entry and ranked next steps

- **Photo -> lip-sync clip first:** Home hero now leads with **Make a clip from my photo**
  (`/present/quick`), `/welcome` puts the photo clip card first, Present Home leads with the same
  quick action, the Create menu adds **Photo clip**, the command palette adds **Make a clip from my
  photo**, and every existing link/route stays in place.
- **Quick clip flow (`QuickClipStudio`):** two steps (photo -> one line and frame/voice/captions).
  Uploading a photo creates or reuses a **My clip star** presenter persona, attaches the photo via
  the existing persona photo upload, and queues a presenter job with the existing renderer; the
  user lands on the clip result page (Download MP4 / Share / provenance).
- **Ranked `Try next` shelf:** appears on Home once a first clip exists and on the ready clip
  result; ten ordered next steps (add your voice, live call, chat/video replies, Storybook,
  Practice, Ask, Memoir, Docent, Care, Settings/Labs) with the first incomplete step marked
  "Suggested next" and a "Done" state when a persona already has a voice. All studios, Library,
  Settings, Labs and deep links remain one click away.
- **Tests:** `QuickClip.test.tsx` covers the quick flow, persona reuse, file validation and the
  ranked shelf; Welcome/Home/Present Playwright specs updated plus a photo-clip end-to-end flow.
  Verification: Vitest **56 files / 199 tests**; Playwright **53 passed / 3 skipped** (desktop +
  mobile, axe WCAG A/AA, mobile parity, updated Home visual snapshot).

### Studio redesign 2026 - Memoir, Storybook, Docent, care sessions and legacy retirement (plan 255 / 255)

- **Memoir Studio (P2-41...P2-54):** backend audit + gap list in `docs/subsystems/studios.md`;
  chapter ordering (`PUT /api/memoir/sessions/order`), optional photo metadata (caption, added_at,
  index) and private photo endpoint, `transcript_status`/`transcript_source`, real-recording
  `duration_seconds`; read-only family shares (`resource_type: "memoir"`) with explicit
  `Real recording (original voice)` label and public `/api/share/{token}/audio` + `/photo/{index}`;
  asynchronous export jobs with queued/ready/failed states and download; estate consequences and
  validation tests. New `web/src/api/studios.ts` client, `/studios` shelf, `MemoirHome` book shelf
  with weekly prompt, TOC, reorder/delete and export progress, `MemoirRecord` (consent gate before
  first recording, big record control with level meter, pause/stop & keep, Type instead, live
  transcription, review-and-save with title/chapter/photo captions), `MemoirChapter` player
  defaulting to the real recording with photos, family link creation/copy/revoke and opt-in
  separately-labelled synthetic playback, `MemoirLegacySettings` three-step wizard with
  posthumous playback off by default, and a read-only `SharePage` memoir layout. Facilitated
  5-family validation guide in `docs/guides/memoir-family-validation.md`.
- **Storybook Studio (P3-01...P3-05):** backend audit closing gaps (`GET /api/storybook/themes`,
  `PUT /api/storybook/stories/{id}` edits with banned word/value checks and stale narration reset,
  refusal of child voice clones with 403 and consent tests); `StorybookStudio` with parent voice
  upload/recording + exact consent statement, theme/value setup, illustrated child avatar (never
  cloned), story shelf, Listen with word highlighting, draft editing, bedtime player, offline
  copy and HTML/PDF/ZIP exports; desktop/mobile Playwright coverage.
- **Curator Docent (P3-06...P3-10):** backend edits return entries to the curator queue
  (`PUT /api/docent/corpus/{id}`), report adds coverage percent and top unanswered questions,
  unapproved-never-answers tests; `DocentStudio` curator desk (pack form, add/edit/approve/delete,
  preview fallback answers, weekly visitor questions card, transparency download); entry kit with
  QR poster PNG, table tent PNG, printable PDF sheet, kiosk/NFC payload copy and test link;
  visitor kiosk `/kiosk` and `/docent/{pack_id}` now show persistent AI-docent label, suggestion
  chips from approved questions only, sources, staff contact, idle reset and transparency link.
- **Care sessions (P3-11...P3-13):** staff-facilitated `CareRunner` using `/api/reminiscence/*`
  (themes, prompts, optional photo/music, no camera recording, usage stats only by default,
  opt-in transcript/handoff-note retention, handoff card) with ethics/staff-workflow gate and
  accessibility review notes.
- **Legacy retirement + design system (P1-88, P2-60, P2-64, P2-67, P3-17):** removed the legacy
  `Studio()` monolith from `App.tsx` (now ~190 lines; `/chat` renders `TalkView` in the new shell)
  and deleted dead legacy dialogs; self-hosted `@fontsource-variable` Source Serif 4 and Inter
  fonts with no external font CDN; motion pass (page enter, shimmer, reduced-motion guard) and
  Playwright visual snapshots for Home, Present studio, Practice room and Ask; removed legacy
  modal/sheet settings; purged 256 dead CSS rules + 8 empty at-rules (302,342 -> 270,232 bytes of
  source CSS) with before/after recorded in `docs/subsystems/web-studio.md`.
- **Internationalization (P3-21):** externalized navigation, Studios shelf and welcome copy via
  `web/src/i18n/messages.ts` (English, Russian, Simplified Chinese), persisted sidebar language
  selector, CN compliance profile kept under Settings -> Publishing & compliance,
  caregiver/guardian wording review and assistive-technology audit checklist in
  `docs/guides/i18n-and-accessibility.md`.
- **Verification:** Vitest 55 files / 195 tests passing (new `Studios.test.tsx`, `studios.test.ts`,
  `i18n.test.tsx`, `modules.test.ts`); full backend pytest passed including new `test_memoir_v2.py`;
  Playwright 47 passed / 3 skipped on desktop and mobile incl. onboarding, Memoir/Storybook/
  Docent/Care flows, axe WCAG A/AA over the new shell, all Studios routes and 360/390/430 px
  mobile parity, plus visual snapshots; originality guard passed (515 files scanned) and README/
  docs link check found 0 missing links. Plan: **255 / 255** slices.

### Studio redesign 2026 - Ask v2, Practice v2, Present v2 and onboarding (plan 221 / 255)

- **Ask v2 (P2-01...P2-12):** knowledge retrieval returns structured metadata (document_id, title,
  filename, chunk_index, snippet, page, score); assistant messages persist `sources` and
  `grounding` (`documents`, `none`, `general`); a per-message `general_knowledge` flag keeps
  documents and general answers separate; deterministic suggested questions endpoint; in-place
  document replace supersedes chunks while older citations keep titles; Ask UI renders structured
  citations mapped to clickable chips, a keyboard-accessible SourcePanel with passage/file/section,
  a "Your documents don't cover that" state with Add a document / Ask using general knowledge, and
  an explicit general-knowledge badge. Notes and reminders keep provenance links in Library.
- **Practice v2 (P2-13...P2-20):** server-side practice plans (`coach/plans`) with session links,
  completion tracking, next-drill from the latest scorecard, criteria trends and confidence;
  session feedback updates the plan; Home shows Today's 5-min plan card; Practice starts/continues
  a linked plan; Review adds "Confidence & reflection" (1-5 check-in, interview reflection prompt)
  and plan-linked Try drill; Practice room shows inline memory proposals (Accept / Edit / No)
  with the "Things X remembers" link.
- **Present v2 (P2-21, P2-22, P2-24...P2-27, P2-30):** presenter projects with ordered clips and
  shared settings; Shows CRUD with template, persona, voice, frame, captions and cadence;
  multi-aspect variants endpoint and "Also create the other aspect (16:9 + 9:16)" in the studio;
  Present Home Shows with New episode + Set reminder (existing tasks API) and an API-backed
  project view with rename, per-clip status, retry and delete; ClipResult Add another clip uses
  the projects API with local fallback.
- **Onboarding (P2-55...P2-59):** full-screen `/welcome` with five goal-first choices (Practice,
  Present, Ask, Memoir, Explore), quiet trust line and "How your data works"; per-outcome
  first-run flows (Practice plan builder, Present template studio, Ask prefilled question +
  sample document drop, Memoir consent + first prompt saved as a note, Explore Talk & Play);
  SetupChecklist v2 with Check again and Setup guide link; DemoBanner shown across the new shell
  while the demo model is connected; legacy WelcomePanel and old welcome flag removed.
- **API modules (P1-17):** `web/src/api.ts` split into `web/src/api/{persona,conversation,voice,presenter,knowledge,memory,trust,shares,tasks,mcp,channels,coach,core}.ts` behind the same `api` facade; module test guards every method.
- **Theme and packaging (P2-61, P3-14, P3-15, P3-20):** Daylight theme toggle in the sidebar with
  persisted preference and Daylight shell styles; Show cadence reminders; multi-aspect variants
  UI; desktop/mobile packaging and signing checklist in `docs/guides/packaging.md`.
- **Live call fix:** native-rate microphone capture with getUserMedia fallback, 450 ms pre-roll,
  220 VAD floor / 800 ms endpointing and faster-whisper without aggressive VAD filtering; verified
  with server TTS -> STT roundtrip.
- **Verification:** Vitest 51 files / 175 tests passing (new Ask v2, Practice v2, Present v2,
  onboarding, theme and plan tests); Playwright 40 passed / 2 skipped including full onboarding
  paths on desktop and mobile; backend full pytest suite passed (including test_ask_v2,
  test_practice_v2 and test_present_v2); originality guard passed (586 files scanned); README/docs
  links verified (0 missing). Plan: **221 / 255** slices.

### Studio redesign 2026 - capability model, trust UX and 34 plan slices (plan 183 / 255)

- **Persona capabilities (P2-70…P2-78):** new `services/capabilities.py` resolves role label,
  purpose, enabled jobs (Practice, Present, Ask, Talk, Tools) and tools from stored columns or
  legacy `mode`; additive SQLite migration; `GET /api/persona-templates` catalog; workspace-aware
  chat turns (`workspace` on `POST /api/conversations/{id}/messages`) choose the mode addendum and
  openJiuwen tool path from capabilities; coach sessions require Practice capability; Presenter
  endpoints accept any persona with Present capability; persona cards export/import capabilities
  with legacy fallback. Frontend: one-click **"Enable Practice for Nova"** gate
  (`JobCapabilityNotice`) in Practice, Present, Ask and Talk; `PersonaPicker` job checks; tests
  in `test_persona_capabilities.py` and `JobCapabilityNotice.test.tsx`.
- **Trust UX (P2-31…P2-40):** shared `ApprovalCard` (plain intent, summary first, editable note,
  Approve once / Decline, Details, no automatic approval); voice and Look consent copy; reusable
  `ProvenanceChip` on assistant messages, clip results, share and embed footers; backend
  `GET /api/egress/summary` and `GET /api/system/availability`; Truth pill wired to the summary
  with local / cloud / private-server labels; Data & privacy post-forget toast with plain counts
  and receipt list; safety card typography, Real talk explanation copy, break-copy test; Present
  Home Local insights strip and renderer "Check again" + Setup guide; regression suite in
  `test_trust_regression.py`.
- **Quality and polish (P1-87, P1-89, P1-90, P2-23, P2-28, P2-29, P2-62, P2-63, P2-65, P2-66,
  P2-68, P2-69, P3-16, P3-18, P3-19, P3-22, P3-23):** public pages Daylight palette with render
  tests (`PublicPages.test.tsx`); distinct CompanionFace looks/accessories/monograms per persona;
  Labs availability manifest; offline Library metadata cache with tests; full backup download and
  restore API + Settings UI; meta capability reasons; template hint tests; mobile parity e2e at
  360/390/430 px; accessibility audit and local-only measurement plan docs; metrics review and
  December 2026 release notes.
- **Verification:** Vitest 48 files / 164 tests passing; Playwright 38 passed / 2 skipped
  (desktop + mobile, axe WCAG A/AA across Home, Talk & Play, Practice, Present, Ask, Library,
  Settings and Labs, mobile parity at 360/390/430 px); full backend pytest suite passed (100%,
  including new capability, trust regression and backup endpoint tests); originality guard passed
  (554 files scanned); README/docs links verified (0 missing). Plan: **185 / 255** slices.

### Studio redesign 2026 - recovery pass: clear hero, visual tour, feature parity

- **Fun first, tasks on top (Home, sidebar, README):** Home now opens with "Say hi to your
  persona." and a primary **Play with Nova** action to Talk & Play, followed by a **Play with your
  persona** row (Talk & Play — chat, voice, live calls, lip-synced reply videos; Cast a new
  character — Casting Room templates; Make a talking clip) and only then the **When you want to get
  things done** row (Practice, Present, Ask). The sidebar and routes gain a first-class **Talk &
  Play** entry (`/chat`), and the welcome card says "<persona> is ready to play." README and the
  new `docs/assets/banner-hero-v7.png` banner lead with the same fun-first story — "A character you
  can play with — and put to work" — and the audience section became **Made for you — whatever you
  do** instead of addressing only one profession. Fresh Home screenshots in
  `docs/assets/living-stage/`.
- **Present parity:** `PresentStudio` now includes the capabilities that were missing from the new
  UI: script translation with target language and glossary (`translatePresenter`), segment
  translation (`translatePresenterSegments`), editable segments and per-segment preview
  (`Preview segment` renders that segment with `full: true` into the same preview player). New
  hooks methods (`translateScript`) and tests cover the flows; project/batch flow remains via
  "Add another clip" instead of `---` delimiters.
- **Working studio defaults:** `state/studioPreferences.ts` centralizes `avatar.realTalkDefault`
  and `avatar.calm`; Care settings write them, the new shell initializes Calm from them and persists
  toggles, PracticeRoom and legacy `/chat` start with Real talk when the default is on (tested via
  out_of_character request body).
- **Channels & privacy:** Channels list now shows the embed snippet for each channel, offers Copy
  snippet and two-step Rotate token in addition to Pause/Activate/Delete. `POST
  /api/personas/{id}/forget` supports the new `photos` scope (deletes the stored portrait and
  clears photo fields); the Data & privacy "Voice & photos" action sends `['voice','photos']` and
  "All data" includes photos, with backend and frontend tests.
- **Ask notes:** "Save as note" now creates a real note via `POST /api/notes` (`api.createNote`)
  instead of sending a chat instruction; the note appears in Library → Notes and the action is
  covered by tests.
- **Settings consolidation and cleanup (P1-85, P1-86, P1-94):** Local insights moved into Settings
  (`/settings/local-insights`: enable toggle, period, summary, top questions, per-persona activity,
  clear events, CSV export) and the Labs card links there; legacy Studio menu entries for Notes,
  Tasks, Channels, Privacy, Wellbeing, Audit and Local insights now navigate to the corresponding
  new pages; `NotesModal` and the replaced `AnalyticsModal`, `AuditModal`, `ChannelsModal`,
  `PrivacyModal`, `TasksModal`, `WellbeingModal` components were deleted. `PersonaView` Settings
  now has **"What can this persona help with?"** toggles for Practice, Present, Ask, Talk and Tools
  with plain descriptions and a local fallback (`avatar.personaJobs.v1`) plus `enabled_jobs`/
  `tools_enabled` sent to capable backends; legacy mode is under Advanced as "Legacy compatibility
  mode". Plan: **149 / 255** slices checked.
- **Talk & Play gets a Living Stage home (`/talk`):** new `views/talk/TalkView.tsx` replaces the
  hidden legacy chat link as the primary fun surface. It puts the active persona on stage with text
  chat, conversation-starter chips (Tell me a story, Surprise me with a fun fact, Let's brainstorm
  something fun), recent-chat chips, New chat, Hold to speak / audio replies, Hear it, Make a video
  reply (renders through `POST /api/personas/{id}/video` and plays on stage), Remember, Start a
  live call (`LiveCallModal`) and the memory drawer. Home hero, Play cards, the resume card and the
  sidebar's first-class **Talk & Play** item all point to `/talk`; `/chat` stays routable for
  existing deep links. Covered by `TalkView.test.tsx` and a Playwright flow plus axe check. The
  Casting Room now leads with fun characters (Companion, Storybook narrator, Family interviewer,
  Venue docent) under **"Who do you want to bring to life?"**, and Settings copy reads "Your studio,
  your way" with the Models section renamed **Model & connections**.
- **Fun-first README gallery:** new screenshots `talk-play.png`, `library-notes.png` and refreshed
  Home/Casting Room/Persona/Practice/Present/Ask/Library/Settings/Labs captures with the new
  sidebar, populated demo memories/documents/notes/clips/threads and the Present Studio overlap
  fixed; README now shows Home, Talk & Play, Casting Room and the lip-synced demo first, and moves
  Practice, Present, Ask, Library, Settings and Labs into the "Then put your persona to work"
  gallery.
- **Architecture deck (11 slides):** `docs/assets/architecture/` now holds a numbered SVG deck in
  viewing order — Step 1 `00-what-avatar-does` (user-oriented "You ↔ your AI persona ↔ four jobs ↔
  Library" with no technical terms), Step 2 `01-user-journeys`, then the nine technical slides
  `02-system-overview` through `10-deployment` (light + dark, 24 files; `architecture-overview*.svg`
  kept as aliases of the system overview). Every slide is self-contained with step badge, literal
  labels, flow summary and legend; `docs/architecture.md` embeds each slide with standalone
  captions, Mermaid sources and the verified non-Avatar inventory; `README.md`, `ARCHITECTURE.md`
  and subsystem docs point at the new names.
- **Verification:** Vitest 41 files / 146 tests passing (including `TalkView.test.tsx`); Playwright
  37 passed / 1 skipped including a Talk & Play flow and the axe WCAG A/AA check across the new
  Living Stage views (Home, Talk & Play, Practice, Present, Ask, Library, Settings, Labs) on desktop
  and mobile; backend full suite reaches 100% with no failures (new photos-scope and persona tests
  included); originality guard passes (561 files scanned); README/architecture links verified (0
  missing).

### Studio redesign 2026 - Present, Ask, Library, Settings & Labs v1 (35 slices)

- **Practice follow-through (P1-50, P1-51):** `views/practice/progress.ts` builds simple
  per-criterion trends (chronological points, capped history, latest delta — no streaks or
  leaderboards) shown as sparklines in the Practice review card; Practice tests now cover the
  enabled hold-to-speak control when STT is available, composer draft persistence, criteria trends
  and the turn-into-clip script handoff (`avatar.presentScriptDraft.v1`).
- **Present v1 (P1-52..P1-60):** hooks under `views/present/hooks/` (`usePresenterDraft`,
  `usePresenterSource`, `usePresenterBrand`, `usePresenterScripts`, `usePresenterJobs` including
  single-job polling, `usePresenterPreview`, `usePresenterExport`). `/present` (`PresentHome`)
  shows template cards with duration/frame/caption metadata, cross-persona recent clips with
  statuses/Retry/Remove, saved scripts with "Continue script", and a draft-only renderer setup card
  when the renderer is unavailable. `/present/new` (`PresentStudio`) is a three-column desktop
  stepper (Script → Presenter → Preview & render) with sticky actions and draft autosave: brief with
  live words/duration, Draft my script, Polish, editable script, subtitle downloads, segments in
  More options, one "From a file / link / recording" import menu, PersonaPicker, voice/frame/
  caption controls, Brand kit + More options disclosures, inline prerequisites, 3-second preview,
  label & caption checklist, full render with polling/status/failure retry, and draft-only save when
  no renderer is connected. `/present/:clipId` (`ClipResult`) shows the player, MP4/thumbnail/SRT/
  VTT downloads, export pack, share sheet, provenance verification modal and manifest download,
  "Make another like this", and "Add another clip" with a client-side clip project + per-clip
  status/retry/remove tray. Legacy `PresenterModal` and its test are deleted; the legacy header
  Presenter studio button and coach handoff now navigate into the new studio.
- **Ask v0.5 (P1-61..P1-66):** `/ask` and `/ask/t/:threadId` (`AskView`) with shared
  PersonaPicker, threads rail, centered transcript/composer, full Documents rail (drag/drop +
  choose files, indexing status, delete, "Use these documents when X answers") that becomes a
  Sheet on mobile; grounded-answer parser maps `[1]` markers to uploaded document titles with
  inline chips, `Sources (n)` block, explicit missing-source labels and provisional parsing note
  only when markers exist (no fabricated sources). Answer actions: Read aloud via the voice
  provider, Save as note through the existing approval/note message path, Turn into clip script
  (draft + route state into Present). "Ask without documents" starts a locally marked
  general-knowledge thread with a "Not from your files" badge; no-answer state copy included.
- **Library v1 (P1-67..P1-74):** `/library` (`LibraryView`) with URL-synced tabs: Clips (all
  personas with thumbnails/status/style/date), Chats (grouped by persona, search, open in
  Practice/Ask/Talk context, inline rename and confirmed delete), Answers (grounded/general badges)
  & Notes (source conversation links, delete), Shares (active links, copy, open public page,
  revoke, create via ShareDialog), Reminders (status filter, create, acknowledge, cancel), and
  Receipts (human-readable audit labels, link to Settings → Security & audit, deletion report and
  data archive downloads).
- **Settings (P1-75..P1-81, P1-87):** `/settings/:section?` (`SettingsLayout` + `SettingsSections`)
  with nav for Care, Household, Models & device, Data & privacy, Publishing & compliance, Sharing,
  Account, Install app, Security & audit and About. Care covers replies aloud, Real talk default,
  Calm default, gentle breaks and validated quiet hours; Household covers minor mode, guardian,
  emergency contact and consent; Publishing shows AI-label/share defaults plus the CN GB 45438
  profile preview/save. Data & privacy shows per-persona counts, six human scopes + All data with
  consequences, two-step forget, receipts (downloadable JSON), archive/deletion-report downloads.
  Models & device embeds the destination sheet plus helper/renderer/live status and local doctor
  checks (`GET /api/doctor`). Sharing lists active links and embeds a simple channel creator
  (name, where it will live, welcome → immediate snippet with copy; Advanced origins/CIDR/rate/
  concurrency/voice/abilities) using the existing channels API. Security & audit lists/filter
  audit events with human labels, hash-chain verify and JSONL export; Account handles local vs
  accounts mode and sign out; Install/About expose PWA install prompt, version/provider and guide
  links. `/settings/models` now renders inside the shell; the standalone ModelDestinationPage route
  is removed.
- **Labs & API (P1-82..P1-84):** `/labs` (`LabsLayout`) with URL-synced sections Connectors (MCP),
  Developer, Streaming & devices, Play & host and Experimental using honest
  `Available / Needs helper / Contract only` badges and requirement text (no dead controls). The
  MCP connectors manager was moved into a Modal-free full-page `LabsConnectors` component with
  create, health/tools checks, trust/allowlist, tool calls and approval resolution; legacy Studio's
  MCP menu entry now navigates to `/labs?section=connectors`.
- **Docs and plan:** README hero/product messaging and `docs/architecture.md` were rewritten with a
  numbered presentation walkthrough and a verified inventory of every non-Avatar component/model
  (local and external); design doc §6.13 and the execution plan reflect The Living Stage. Plan:
  **146 of 255 slices checked** (all Phase 0, P1-01…P1-84, P1-91…P1-93). Tests: Vitest 39 files /
  137 tests including new Present, Ask, Library, Settings, Labs and progress suites; Playwright
  35 passed / 1 skipped covering Present → clip result, Ask, Library, Settings, Labs and the
  public Verify page on desktop and mobile; backend plan-progress and SPA-fallback tests remain
  green.

### Studio redesign 2026 - The Living Stage creative visual correction

- **Why:** the first outcome-first pass shipped in the warm-paper "Daylight Studio" style and was
  rejected on review as looking like a generic productivity dashboard — text cards and tabs instead
  of the creative, screen-one "wow" of the previous Studio. The IA, jobs, trust and a11y contracts
  stay; the visual language is replaced by **The Living Stage**, a dark theatrical after-hours
  creative studio. Daylight remains as an optional `[data-theme='daylight']` palette.
- **Design tokens and typography (`tokens.css`, `tokens.test.ts`):** Living Stage is now the
  default (`#0B0912` aubergine canvas, cream ink, rose-coral footlights `#FF5D8F`, stage gold
  `#FFC46B`, mint `#8FE3C8`, violet `#A99BFF`), with fluid editorial serif display scale and a
  glass/pill primitive language. Docs §6.13 and the execution-plan note record the corrected
  direction.
- **Living `StagePresence` component:** an arched portrait frame inside orbital rings with a
  stage-light beam, breathing aura, sparkles, live equalizer and listening/thinking/speaking
  states; portraits for photo personas, the illustrated Companion face for companions, and
  distinct mode-coloured initial emblems with mode sigils for other photo-less personas (unit
  tests cover face, emblem, state classes and portrait).
- **Backstage shell:** glowing gradient brand mark and sub-label, gradient "Create" ticket,
  spotlighted active nav route, illustrated cast tiles with mode-coloured avatars, glass context
  pill, dark glass mobile top bar and floating bottom dock, dark glass dialogs/sheets and styled
  inputs, tabs, chips, file pickers and checkboxes; scroll-to-top on route change.
- **Home as the open stage:** cinematic hero with large serif headline ("What do you want to
  *make happen?*"), gradient CTA, floating Truth Pill and active persona on a lit stage; the
  resume/welcome card becomes an "on the easel" ticket; Practice/Present/Ask become coloured room
  portals with aura glows, rotated sigil tiles, scene notes and doorway links.
- **Persona atelier and Casting Room:** stage-lit persona hero (portrait, name · role, purpose,
  usage pills, Start), job doorways and "next scene / recent feedback / clips" cards, portrait
  showcase + voice booth wave, tactile memory notes and knowledge shelves; `/personas/new` is a
  gallery of archetype cards with accent glows and a live stage preview while personalising.
- **Practice rehearsal stage and Curtain call:** Practice home hero with coach presence and
  scene cards; the room uses a larger stage presence, Today's focus card, spotlighted script-style
  transcript, a glowing circular Hold-to-speak orb with pulse rings, and glass composer/toggles;
  the review is a curtain-call poster with golden score seal, evidence quotes, glowing criterion
  rails and an "Encore" strip.
- **Verification:** Vitest 34 files / 101 tests passing (including StagePresence and updated token
  tests); Playwright 29 passed / 1 skipped on desktop + mobile (Home, Persona, Practice → room →
  review, overflow checks); backend tests, originality and copy guard unchanged and passing.

### Studio redesign 2026 - outcome-first shell, personas and Practice v1 (35 slices)

- **Shared state providers (P1-18..P1-25):** `CapabilitiesProvider` (meta, voice/helper status,
  auth, live transport, `mock`, provider label, voice/lipsync/renderer readiness and plain
  `whyUnavailable` reasons), `PersonasProvider` (CRUD, photo/voice CRUD incl. photo delete, active
  persona persisted in `localStorage`), `ConversationsProvider` (list/detail/send with optimistic
  pending state, approvals, rename, delete), `VoiceProvider` (single persisted spoken-replies
  preference, voices, synth/transcribe with surfaced helper errors), `LiveCallProvider` (preflight,
  socket open/close and unmount cleanup), `useDraft` (localStorage draft with size guard and
  functional updates, wired into the Practice composer), `AppProviders` with accounts-mode
  `AuthGate`, per-view `ViewBoundary` error boundary with fallback and a view data-access lint test.
  New `DELETE /api/personas/{id}/photo` clears the photo file and persona fields, with backend tests.
- **Outcome-first Home (P1-26..P1-31):** new `HomeView` at `/` inside `AppShell`: welcome/resume card
  from `useResumeItem` (latest practice session, clip, ask/chat thread or reminder with the right
  primary action), three job cards (Practice, Present, Ask), *Just talk to Nova* secondary entry,
  enabled-Studios strip (hidden until studios exist), collapsible `SetupChecklist` (real model,
  voice helper, face photo, video renderer) that hides when everything is ready, and `TruthPill`
  opening the Models & device sheet ("On this device" / cloud model / private server). Legacy
  `/chat` (and the other not-yet-migrated app routes) still render the previous Studio shell, and
  `/studio` redirects Home.
- **Persona workspace and creation (P1-32..P1-43):** `/personas/:id/:tab?` (`Overview`, `Look &
  voice`, `Memory`, `Knowledge`, `Settings`) with role-labelled header, usage counts, Start action,
  unknown-id redirect + toast. Overview shows purpose, next session, recent feedback quote, clip and
  script counts and quick job links. Look & voice supports portrait upload/crop/replace/remove,
  preset voice picker + preview, and a guided custom-voice flow (record/upload → hear sample →
  explicit permission checkbox → details disclosure) that stays disabled without consent. Memory
  tab shows pending proposals (Accept/Edit/Dismiss), saved memories (Edit/Forget), add-note field
  and confirmed *Forget all*; shared `MemoryDrawer` ("X remembers") opens as a right sheet from
  persona and Practice headers. Knowledge tab has upload, plain-language "Ready · N passages" status,
  delete and "Use these documents when X answers". Settings edits name, role/tagline, language and
  Advanced capability set + raw instructions, exports a persona card and guards delete with a
  confirmation. `/personas/new` replaces the old create/edit persona modals with a purpose/starter-
  template gallery, optional photo and consented voice sample, routes into the template's first
  value flow and keeps persona-card import as a secondary action. Old `CreatePersonaModal` /
  `PersonaEditorModal` code and dead CSS are removed.
- **Practice v1 (P1-44..P1-49):** `api/coach.ts` typed scenario/session/feedback methods with
  mock-fetch tests. `/practice` (`PracticeHome`) offers five goal cards, a localStorage 7-session
  plan card ("Start today's 5 minutes", "Change goal", no guilt copy), recent sessions with score
  and feedback snippet, privacy line. `PlanBuilder` collects topic/role, hardest-part chips and a
  persona (via `PersonaPicker`) and starts Session 1 with `startCoachSession`. `/practice/s/:id`
  (`PracticeRoom`) has a 280px presence panel with today's focus, transcript, composer with
  draft persistence, Hold to speak (MediaRecorder → transcribe) when mic is available, Type
  instead, Captions and Audio replies toggles, room menu (Real talk, Pause, End & get feedback),
  scenario + "Session N of 7" context, and a strong "End & get feedback" prompt after 3 user turns.
  Scoring navigates to `/practice/s/:id/review` (`ReviewView`) with headline, overall score,
  What worked quotes, Try next, next drill, criterion progress with previous-session delta, and
  *Try drill now* / *Ask [coach] about this* / *Turn into clip script* (also stored as a draft for
  Present) / *Score again*.
- **Persona-vs-job UI contract (P1-91..P1-93):** shared `PersonaPicker` ("Who's helping?") shows
  avatar, name and mandatory role label (`Vera · Speaking coach`) with one-click switching that
  stays in the current workspace and preserves the draft; `personaRoleLabel`/
  `personaDisplayName` roll `Name · Role` labels through Sidebar, MobileTopBar, CastSheet, Home,
  EmptyConversation, CommandPalette, Persona workspace and Practice; tests assert persona controls
  never expose a bare name. Starter-template metadata (`roleLabel`, `purpose`, `defaultJobs`,
  suggested voice/look) and Nova/Vera/Atlas/Lyra as starter examples are surfaced in Create and
  Import; Create sends role/purpose/default job set with the template defaults.
- **Tests and plan progress:** Vitest 33 files / 98 tests passing (new provider, Home, Persona,
  Practice, api/coach, PersonaPicker/role, ErrorBoundary, useDraft and views-lint tests); Playwright
  29 passed / 1 skipped including Home, Persona workspace and full Practice→review flows on desktop
  and mobile; backend persona/photo, plan-progress, SPA-fallback and egress tests pass; originality
  guard passes. Plan: **111 of 255 slices checked** (all Phase 0, P1-01…P1-49, P1-91…P1-93);
  P1-50/P1-51 and P1-94 remain open for the next batch.

### Studio redesign 2026 - Phase 0 complete + Phase 1 foundation (35 slices)

- **Presenter studio (P0-34, P0-37..P0-40):** sticky safe-area action footer; Brand kit, import
  sources, translate/dub and batch help collapsed into disclosures while keeping the API/state
  intact; result card with Download MP4/SRT/VTT, Export pack, Share, Verify and *Make another like
  this*; render queue renamed **Recent renders**; explicit failed-job card with reason, Retry and
  Setup guide; queueing disabled cleanly when rendering is unavailable.
- **Accessibility (P0-47..P0-53):** shared `Modal` portal primitive with focus trap, focus restore,
  inert/aria-hidden background, topmost-only Escape, nested-dialog stacking and busy/backdrop rules,
  with unit tests; all existing dialogs migrated (Notes, Audit, CallPreflight, Channels,
  CoachFeedback, Connectors, Export, ImportPersona, LiveCall, Privacy, Provenance, Share, Tasks,
  Wellbeing, create/edit persona, Presenter, wellbeing break); nested `ShareDialog` inside
  Presenter tested; `LiveCallModal` asks for confirmation before ending an active call, releases
  mic tracks/socket on end and unmount (tested with mocked media); shared SVG `Icon` set replaces
  control glyphs across shell/composer/modals/verify/voice recorder; metadata type floor raised to
  12px with higher-contrast muted tokens; axe-core WCAG A/AA checks added for the studio and a modal
  on desktop and mobile; composer Enter/Shift+Enter keyboard test added.
- **Coach inline flow (P0-54..P0-58):** after 3+ user turns a coach conversation shows an inline
  *End & get feedback* card (and room menu action); inline `CoachInlineFeedback` shows headline,
  overall score, What worked with quotes, Try next, next drill and actions *Try drill now*,
  *Ask Vera about this*, *Turn into clip script*, *Score again*; active coach scenario/session
  number appears in the header context; `coachFeedback.ts` helpers and tests cover handoff into
  Presenter; header/menu Coach feedback button removed.
- **Routing and SPA fallback (P1-01..P1-06):** `react-router-dom` with `BrowserRouter`, typed
  `routes.ts` helpers, all planned app routes, public routes outside the shell, `/login` and
  `/register` handling, `/studio` → Home alias, `NotFound` fallback, and FastAPI SPA fallback for
  app routes while preserving server pages and 404s for missing assets; service worker bumped to
  `avatar-shell-v2` with shell fallback for deep links and tests.
- **Design foundation (P1-07..P1-10, P1-15):** `styles/tokens.css` (Daylight default + Evening/Stage
  dark), `styles/base.css` (reset, focus-visible, reduced-motion/Calm, base primitive styles);
  `ui/primitives.tsx` (Button, IconButton, Card, Badge, Tabs, Stepper, Spinner, Field, Callout,
  EmptyState, Avatar, ProgressBar), `ToastProvider`/`useToast`, `useAsyncAction`,
  `useMediaQuery`/`useIsMobile` and focus-managed `Sheet`; each covered by tests.
- **Shell and command palette (P1-11..P1-14):** `AppShell` (250px sidebar, main outlet, mobile
  bottom nav, skip link, global `Ctrl/⌘+K`), `Sidebar` (brand, Create outcome menu, primary nav,
  personas cast with role labels, Settings/Labs, context pill), `MobileTopBar` (contextual title,
  persona/chat sheet with settings access, palette button), and keyboard-driven `CommandPalette`
  (navigation, actions, personas, filtering, arrows/Enter/Escape) with tests.
- **HTTP core (P1-16):** `api/http.ts` with `ApiError`, `ensureOk`, `jsonBody`, `request`,
  `requestBlob` and AbortSignal propagation; `api.ts` now re-exports `ApiError` and consumes the
  shared core; unit tests cover success/204/errors/abort/blob.
- **Human model status and truthful destination details:** the rail footer no longer prints raw
  provider identifiers such as `openai-compatible`; it shows **Demo model** or **Model connected**
  and is now a button opening **Settings · Models & device → What leaves this machine?**. That
  sheet/page shows the exact model name, endpoint URL, connection type, configured destinations
  (language model, voice helper, JiuwenSwarm bridge), outbound allowlist and redaction state, plus
  what stays local. It is reachable from the footer pill, from the Studio menu → Status → Models &
  device, and as a standalone `/settings/models` page. Backend egress destinations now include the
  exact `endpoint` alongside the host; copy lint guards against raw provider ids in user copy.
- **Plan progress:** all 60 Phase 0 slices checked; Phase 1 foundation P1-01…P1-16 checked
  (76 of 255 total at that point).
- **Plan completion for persona-vs-job separation:** the execution plan now has 36 epics / 255
  slices after adding explicit UI (`P1-91…P1-94`) and backend (`P2-70…P2-78`) workstreams so "one
  persona, many jobs" is real: shared `PersonaPicker` with mandatory role labels, starter-template
  framing for Nova/Vera/Atlas/Lyra, persona jobs/capabilities settings, a workspace/capability
  resolver that replaces `persona.mode` gating for openJiuwen tools, coach rubrics, Presenter and
  Ask, a persona-template catalog, migration/compatibility and a persona × job regression matrix.
  The design document principles, Persona workspace, migration map, roadmap and decisions were
  updated to match.

### Studio redesign 2026 - Phase 0 onboarding, empty states, Presenter draft mode and mobile sheets (17 more slices)

- **Goal-first welcome instead of the tour:** `WelcomePanel` asks *"What should your persona help
  you do first?"* on fresh installs (`avatar.welcome.v1.done`), with Practice (Vera + focused Job
  interview scenario), Present (Lyra + Course intro template), Ask (Atlas + knowledge section) and
  Talk/Just explore (Nova) paths, an expandable *How your data works* note and *Skip for now*.
  `FirstRunTour` and its modal/auto-open/mic-camera check are deleted.
- **No permission prompts on load:** `getUserMedia` is only invoked from explicit record, live-call
  check/start and voice-sample actions; guarded by an App test with a stubbed `mediaDevices`.
- **Empty conversation component:** `EmptyConversation` renders the persona role line, privacy
  line, three job-oriented openers, demo banner when the demo model is active, coach scenario cards
  (with focused-card styling) and an assistant **Ask about your documents** card whose *Add
  documents* action opens the persona editor at the knowledge section.
- **Presenter studio always available, draft-only capable:** the header action shows for every
  active persona; when a photo, voice helper or renderer is missing, Presenter studio shows an
  explanatory setup card with a guide link and keeps drafting, polishing, script saving and
  SRT/VTT downloads, replacing preview/render with **Save script** and disabling queueing.
- **Presenter templates:** a template row (Course intro, Weekly update, Product explainer, Lesson
  clip, Custom) prefills frame, captions, style and starter copy via `presenterTemplates.ts`, with
  pure mapping tests and a PresenterModal test covering persisted saved-script loading unchanged.
- **Mobile history and persona switching:** the mobile top bar adds **Recents** (`RecentsSheet`
  with open, new and delete conversation actions) and a header persona button opening `CastSheet`;
  the horizontal persona carousel is hidden on phones; the header remains one row with switcher,
  context/title and `⋯`. Mobile smoke covers send, cast switch, recents, room/studio menus and
  first-viewport composer/message/presence-strip/rail visibility.
- **Docs/tests:** `docs/subsystems/web-studio.md` documents welcome paths, empty states, Presenter
  draft mode, templates and mobile sheets; Playwright mock now includes Vera/Atlas and a coach
  scenario; plan checkboxes marked (17 more, 41 of 242 done).

### Studio redesign 2026 - Phase 0 quick wins (24 slices done)

- **Test harness:** Vitest now runs a jsdom + Testing Library environment (`vite.config.ts`,
  `web/src/test/setup.ts`) with a recording fetch mock, typed fixtures, a shared render helper and
  Playwright desktop (1440×900), mobile (390×844) and 360px smoke flows against a deterministic
  in-page API mock (`web/e2e/`). New `npm run test:e2e`.
- **Header declutter:** the stage header is now a compact row with the persona name (click to edit),
  a contextual Presenter studio action, status, local badge and one accessible `⋯` Studio menu
  grouping Persona, Voice, Share & export, Tools & records, Help and Account. Admin/developer pills
  are gone from the daily header; unused toolbar CSS is removed.
- **One voice control & room menu:** the duplicate header voice toggle is removed; the composer has
  one speaker-icon **Spoken replies** toggle with `aria-pressed`. Calm mode and Real talk live in the
  conversation `⋯` room menu, with a one-line Real talk note when enabled.
- **Mobile:** stage header stays on one row (status pills collapse), the presence stage collapses to
  a compact strip unless a video reply plays, the conversation moves above the fold, and the
  composer keeps its full-width text row and safe-area padding (verified at 390px and 360px).
- **Honest demo and product copy:** a `DemoBanner` explains simulated replies and how to connect a
  real model; provider label is **Demo model**; presence captions, Notes copy, knowledge search
  status, brand tagline, page title/manifest description and "Agent reach"/"preflight"/"next
  slice/milestone" wording are cleaned; mood/gesture debug labels are removed from presence and
  message chrome; starter suggestions are job-oriented.
- **Copy guard:** `web/src/test/copyLint.test.ts` fails if retired developer phrases return to
  `web/src`.
- **Docs:** `docs/subsystems/web-studio.md` documents the new header/menu inventory, test harness
  and e2e setup. Plan checkboxes marked in
  [docs/design/studio-redesign-2026-execution.md](docs/design/studio-redesign-2026-execution.md)
  (24 of 242 slices done; P0-12 persona switcher sheet still pending with P0-42).

### Docs - Studio redesign 2026 plan saved

- Added [docs/design/studio-redesign-2026.md](docs/design/studio-redesign-2026.md): full critique
  of the current capability-console GUI, audience/ICP reframing, four core jobs (Practice, Present,
  Ask, Talk), hero journeys, "The Open Studio" IA and Daylight Studio design language, migration
  map from current modals/components, phased roadmap with checkboxes, risks, success metrics and
  copy/messaging rules. Linked from README, roadmap and `docs/design/README.md`.
- Added [docs/design/studio-redesign-2026-execution.md](docs/design/studio-redesign-2026-execution.md):
  executable slice plan expanding the roadmap epics (now 36) into granular checkboxes (`P0-*`–`P3-*`)
  with global definition of done, verification commands and traceability matrix.

### Docs - Architecture map, subsystem guides, diagrams and README rewrite

- New root [ARCHITECTURE.md](ARCHITECTURE.md): one-page system map, parts table with code paths,
  text/live/render flows, design invariants, repository map and subsystem index.
- New `docs/subsystems/` guides: Web Studio, API server, conversation engine, voice and media,
  presenter and provenance, trust and safety, data and storage, integrations and packs, deployment
  and operations. [docs/architecture.md](docs/architecture.md) is now a short pointer for old links.
- Seven original SVG diagrams in light and dark variants under `docs/assets/architecture/`:
  system overview, request lifecycle, media pipeline, live-call sequence, trust boundaries, data
  model and deployment topology. The standalone overview diagram was rewritten in plain language
  (who you are, what the studio does, what you get, what stays private, what is optional and the
  built-in safety rules) so it explains the product without any other document open. It leads with
  the persona's spoken/video replies, treats microphone input as optional and states explicitly
  that Avatar is not a dictation or speech-to-text product; README, ARCHITECTURE.md and
  positioning.md repeat the same boundary.
- New hero banner (v4): `docs/assets/banner-hero-v4.svg` source plus 1200x600, 2400x1200 and
  1280x640 social JPEG renders, leading with "Your own AI presence. On your machine." and
  outcome-based pills (`RUNS ON YOUR HARDWARE`, `CONSENT-FIRST VOICE`, `HUMAN-APPROVED ACTIONS`,
  `FACE + VOICE + MEMORY`) instead of the old banner and "no telemetry" badge.
- README rebuilt tightly around one audience and one job: privacy-minded creators, coaches and
  tinkerers who want their own AI presence on their own hardware; "Which parts do I need?" table,
  explicit "not bundled" list and concise docs index. Removed superseded banner, reply-pipeline,
  persona-studio and old hero-concept assets; `THIRD_PARTY_NOTICES.md` and `docs/guides/README.md`
  updated.
- New [docs/reference.md](docs/reference.md), [docs/verification/README.md](docs/verification/README.md);
  refreshed [docs/roadmap.md](docs/roadmap.md), [docs/security.md](docs/security.md) and
  [docs/positioning.md](docs/positioning.md).

### Added - Follow-up hardening: outcomes, wellness wiring, child safety, estate controls and accessibility (D10, F12, F13, F14, G11)

- **D10 Outcome metrics** (`services/outcomes.py`, `docs/guides/outcomes.md`):
  validated outcome records and summary for pre/post skill gains, next-item
  correctness, time-to-competency, retention, inter-rater reliability and
  unaided transfer gap.
- **F12 Wellness guardrail wiring** (`services/chat.py`, `services/moderation.py`,
  `docs/guides/wellness-policy.md`): assistant chat replies with blocked claims are
  replaced with a safe refusal (`wellness_reply_replaced` audit); `moderate_output_text`
  adds the policy to embed speech, Presenter scripts and live-call replies before TTS.
- **F13 Child mode guardian dashboard + clone guard** (`services/child_safety.py`,
  `docs/guides/child-safety.md`): child education policy, guardian dashboard with
  today's usage and alerts, and `check-clone` blocking child face/voice cloning and
  enforcing under-14 guardian consent.
- **F14 Estate lifecycle controls** (`services/estate.py`, `docs/guides/estate.md`):
  estate settings with documented/executor/incapacity triggers, posthumous playback
  opt-in with executor/next-of-kin validation, retention years and access evaluation
  with separate real-recording vs generated-in-style labels.
- **G11 Accessibility conformance statement** (`services/accessibility.py`,
  `/accessibility`, `docs/accessibility.md`): WCAG 2.2 AA / EN 301 549 partial
  conformance page and API with implemented features, known gaps and feedback.
- Tests: `backend/tests/test_outcomes_followup_slice.py`.

### Added - WebRTC gateway, streaming lip-sync, desktop/mobile shells, human puppet and wellness policy (A1, A4, G10, P4, F11)

- **A1 WebRTC media-gateway contract** (`services/media_gateway.py`,
  `media_gateway.py`, `docs/guides/webrtc-gateway.md`): offer/answer endpoint with
  injectable engine (`503` honest unavailable by default), DataChannel events `chat`,
  `human` (chat/echo), `interrupt_talk` (epoch advance, idle in 20 ms), `is_speaking`,
  on-screen-gated `action`, common-t0 independent 20 ms Opus pacing, immediate PLI IDR,
  persona switch receiver reset and standalone media-process app.
- **A4 Streaming lip-sync + idle** (`services/streaming_lipsync.py`,
  `docs/guides/streaming-lipsync.md`): 1.15x FPS gate for partial frames vs clause wait,
  worker pool one-session-per-worker with explicit busy state, same-canvas idle loop
  spec and shaped low-level noise PCM16 for live silence (never zero frames).
- **G10 Desktop/mobile shells** (`shells/tauri/`, `shells/capacitor/`,
  `services/shells.py`, `docs/guides/desktop-mobile-shells.md`): Tauri 2 scaffold with
  tray/pet/global-shortcut/updater config; Capacitor scaffold reusing the PWA; shell
  descriptor endpoint with honest `build_verified: false`.
- **P4 Human-puppet VTuber mode** (`services/puppet_mode.py`, `/puppet`,
  `docs/guides/human-puppet.md`): local webcam motion tracking page, tracking updates,
  hotkeys (`!wave`, `!smile`, `!nod`, `!reset`) and chat-triggered actions, creator voice
  label, no AI voice, audit without message text.
- **F11 Health/wellness claim policy** (`services/wellness_policy.py`,
  `docs/guides/wellness-policy.md`): diagnosis/medication-dosage/cure-therapy/OTP bans,
  "wellness support not therapy" scope notice, crisis/988 escalation with human handoff,
  configurable state-law gating via `AVATAR_WELLNESS_ALLOWED_STATES`, audit without text.
- Tests: `backend/tests/test_gateway_lipsync_shells_puppet_wellness_slice.py`.

### Added - Turn-taking, browser policy, MCP sandbox, kiosk/WeChat and media-engine option (A2, B8, B15, I2, A11)

- **A2 Turn-taking and barge-in** (`services/turn_taking.py`,
  `docs/guides/turn-taking.md`): deterministic frame controller (32 ms frames, 300 ms
  pre-roll, 200 ms stop window, 30 s cap, 0.70/0.85 thresholds with 300 ms echo tail),
  barge-in epoch advance, backchannel/stop-word helpers, `[Interrupted by user]`
  marker and stop-to-speech p50/p95 endpoint against the 1200 ms target.
- **B8 Isolated browser automation** (`services/browser_automation.py`,
  `docs/guides/browser-automation.md`): per-session isolated profile, domain
  allowlist and private-network/credential URL checks, one-time live-view token
  (hash stored), pause/takeover/resume/end, on-screen commitment approvals and
  screenshot evidence with SHA-256; optional Playwright bridge reports honest
  unavailable.
- **B15 Untrusted MCP sandbox** (`services/sandbox.py`,
  `docs/guides/mcp-sandbox.md`): container-gateway / microVM / plain-Windows stdio
  allowlist backends, per-session limits and usage tracker, shell-metacharacter
  rejection and short-lived HMAC approval tokens bound to server + executable.
- **I2 H5/PWA kiosk + legal-gated WeChat bridge** (`services/kiosk.py`,
  `services/wechat_bridge.py`, `docs/guides/kiosk-and-wechat.md`): kiosk session
  create/heartbeat/end with idle/max-duration status, QR/NFC entry payloads,
  six-digit pair code, touch-friendly `/kiosk` page; WeChat bridge disabled by
  default and requires credentials plus explicit legal confirmation before a
  signed login URL/state is issued.
- **A11 WebRTC media-engine option** (`services/media_transport.py`,
  `docs/guides/media-engine.md`): transport interface, default Python fallback,
  opt-in native beta option with `AVATAR_WRTC_BINARY` check, OpenH264 caveat &
  beta status tracking, honest fallback, and jitter-buffer/pacing quality scoring.
- Tests: `backend/tests/test_turn_browser_sandbox_kiosk_slice.py`.

### Added - TURN credentials, realtime adapter, WHEP lanes, OBS control and pluggable engines (A12, A15, A10, A14, H1)

- **A12 TURN/TLS credentials and preflight** (`services/turn_auth.py`,
  `docs/guides/webrtc-turn.md`): HMAC-SHA1 short-lived TURN REST credentials from server-only
  env config, secret never returned or audited, connectivity-check recommendations
  (`turns-443`, `turn-8443`, `udp-preferred`, `blocked`) and server preflight checks.
- **A15 Realtime-shaped adapter** (`services/realtime_adapter.py`,
  `docs/guides/realtime-adapter.md`): `/api/realtime/sessions` + `/events` implement
  session/item/response events, stream text deltas and optional local WAV audio deltas through
  the local LLM/TTS providers; raw audio events are rejected and sessions are bounded.
- **A10 Read-only WHEP playback lanes** (`services/whep_lane.py`,
  `docs/guides/whep-lane.md`): lane creation with one-time viewer tokens (hash stored),
  `whep_url`/`hls_url`/embed snippets, read-only flags, lane revocation and generated relay
  path YAML without tokens; interactive calls stay on the WebSocket gateway.
- **A14 OBS WebSocket control + WHIP ingest** (`services/obs_control.py`,
  `docs/guides/obs-websocket-whip.md`): v5 challenge/salt auth, probe/scenes/scene switch/
  virtual camera requests with honest 503/offline results, masked local password, and WHIP
  output settings with one-time bearer token not written to audit.
- **H1 Pluggable avatar engines** (`services/avatar_engines.py`,
  `docs/guides/avatar-engines.md`): engine registry (MuseTalk default, optional external HTTP
  adapter with fallback, unbundled offline Presenter slot with licence-check flag), selection API
  and routing of `VoiceClient.lipsync` through the external adapter with honest fallback.
- Tests: `backend/tests/test_webrtc_realtime_lane_slice.py`.

### Added - Streaming TTS, turn traces, device bridge, docent pack and China vertical packs (A8, G9, L4, P1, I3)

- **A8 Streaming TTS** (`services/streaming_tts.py`): `POST /api/tts/stream` splits text into a
  short first chunk and sentence-sized follow-ups and streams NDJSON `start`/`chunk`/`done`
  events with base64 WAV chunks, timing metrics and mid-stream error events; 503 when the voice
  worker is not configured.
- **G9 Turn spans + local viewer** (`services/turn_spans.py`, `/traces`): opt-in recording of
  `capture -> vad -> asr -> llm -> tts -> first_frame -> audio_out` spans with validation,
  gaps/durations, p50/p95 stats, OTLP/JSON export and a local viewer page. (Local pytest
  regression contract; the Inspect AI CLI package is not bundled.)
- **L4 Local companion-device bridge** (`services/device_bridge.py`,
  `docs/guides/device-bridge.md`): device pairing with hashed one-time tokens, offline-local
  replies, growing pet diary/personality stages/traits, guardian limits (daily cap, quiet hours,
  blocked words), optional local TTS audio and local ASR voice endpoint.
- **P1 Curator Docent Pack** (`services/docent.py`, `docs/guides/docent-pack.md`): curator
  approval workflow, approved-corpus-only answers with staff-visible citations, fictional
  character and AI labels, top visitor questions report, transparency record and QR/NFC entry
  payloads.
- **I3 Vertical China packs** (`services/china_packs.py`): tourism audio guide, vocational
  training and community elder-care pack plans with CN AI label/spoken notice, prohibited-claim
  checklists, offline LAN deployment notes and rollout checklist.
- Tests: `backend/tests/test_streaming_devices_docent_slice.py`.

### Added - Meeting presence, parent-voice storybook, multi-persona roleplay, tabletop mode and temporal facts (A7, L2, O2, P3, C10)

- **A7 Meeting presence kit** (`services/meeting_presence.py`): presets for Zoom, Teams, Discord
  and Google Meet with labelled display identity, spoken AI disclosure, OBS Virtual Camera steps
  and importable overlay scene; guide in `docs/guides/meeting-presence.md`.
- **L2 Parent-voice storybook** (`services/storybook.py`): consented ~1 minute parent voice sample
  with exact attestation, five story themes, banned word/value filters, deterministic abstract
  child illustration (never a child photo or cloned child face), local narration via the consented
  voice with word-highlight timings, HTML karaoke export, PDF and ZIP pack.
- **O2 Multi-persona roleplay** (`services/multi_roleplay.py`): buying-committee, family-mediation
  and shift-handover scenarios, two or three role cards per session, optional shared slide/demo
  notes injected into each role prompt, turn log, next-role rotation, debrief and close.
- **P3 Tabletop GM/NPC mode** (`services/tabletop.py`): local dice notation (`d20`, `2d6+3`,
  `4d6kh3`, `2d20kl1`), campaign store, shared inventory, notes and campaign log, five NPC presets,
  no per-line cloud calls.
- **C10 Temporal facts** (`services/temporal_facts.py`): opt-in (disabled by default) cited fact
  timeline per persona, automatic supersession with `valid_to`/`superseded_by`, as-of date queries
  and "what changed" history; no value text in audit logs.
- Tests: `backend/tests/test_storybook_roleplay_slice.py` covering all five services and APIs.

### Added - Memoir Studio, reminiscence companion, drama pack, voice QA and OBS overlay (L1, L3, P2, J14, E7)

- **L1 Memoir Studio** (`services/memoir.py`): 52 weekly prompts (`GET /api/memoir/prompts`), local
  session store with real recording/transcript/photos (`POST/GET/DELETE /api/memoir/sessions`),
  consent vault (`GET/PUT /api/memoir/settings`): real recording is the family default, synthetic
  answers off until explicit consent, executor access requires confirmed authority plus name and
  contact; exports `md|html|json|pdf|zip` including audiobook pack with playlist, PDF book, audio
  and photos.
- **L3 Reminiscence companion** (`services/reminiscence.py`): staff-facilitated themes and prompts,
  camera recording rejected, usage stats only and transcripts discarded by default, explicit staff
  opt-in retention, staff handoff card, `/api/reminiscence/themes|settings|sessions|stats`.
- **P2 Short-form dialogue drama pack** (`services/drama.py`): templates and batch 9:16 episodes
  (hook → turn → reveal) with baked AI labels, spoken disclosure and safety text for anti-fraud
  drills, museum teasers and language micro-dramas; rejects OTP/password topics.
- **J14 Voice QA + anti-manipulation prosody** (`services/voice_qa.py`): `POST /api/voice/qa`
  measures loudness, clipping, SNR, silence, speaking rate, normalization gain, RTF and first-audio
  targets with a documented heuristic MOS estimate; `POST /api/voice/style-check` bans pleading,
  crying, guilt-coded and coercive phrasing/styles.
- **E7 OBS overlay and scene** (`services/obs_overlay.py`): transparent `/overlay` lower-third page
  with baked AI label and `postMessage` updates; `GET /api/presenter/overlay-scene` returns an
  importable OBS scene collection plus guide (`docs/guides/obs-virtual-camera.md`).
- Tests: `backend/tests/test_voice_memoir_slice.py`; also fixed the endpointing corpus test helper
  lists so the earlier language-mix slice suite is fully green.

### Fixed - Mobile composer layout and visible voice toggle

- On narrow screens the composer now puts the message field on its own full-width row and collapses Look, Check setup and Live call to compact icon buttons, so the textarea is no longer squeezed to a sliver.
- Added a mobile voice on/off button beside the send button; the reused TTS audio element is attached to the DOM with `playsinline` for more reliable mobile playback.

### Fixed - Mobile spoken replies and replay button

- Sending a message now unlocks one reusable audio element inside the tap gesture, so synthesized replies can start playing after the network round-trip on mobile browsers that block late autoplay.
- Each assistant message has a `Play reply` button that speaks it on demand (even when Voice is toggled off).
- Autoplay rejections show a clear hint instead of a generic failure.

### Added ? Language-mix analysis, presenter chapters, A/V sync SLO, endpointing corpus and visual assist (I1, B9, J10, J11, N3)

- `POST /api/language/mix` returns zh/en/ru token ratios, dominant language, mixed flag and zh-en code-switch score.
- `POST /api/presenter/chapters` splits a script into timestamped chapters (title, text, start/end seconds, total).
- `POST /api/presenter/sync-check` validates an offset against the +/-80 ms A/V sync SLO and +45/-125 ms hard bounds.
- `EndpointDetector` pure VAD state machine (energy threshold, min speech, silence window, 15 s cap) covered by an endpointing corpus test.
- `POST /api/coach/visual-assist` one-shot consented image question via the configured vision model (stores nothing, audited metadata only, 503 when unconfigured).

### Added ? Journal check-ins, read-along coach, mastery map, research interview scenario and warm-up brief (A9, N1, K2, K4, O1, O3)

- `services/journal.py` + `POST /api/journal/check-ins` (text or voice audio transcribed locally) stores opt-in local `note-journal-*.md` entries with mood/source and audit; `GET /api/journal/recap?date=YYYY-MM-DD` returns daily counts and journal previews.
- `services/learning.py`: shared pronunciation comparison; `POST /api/coach/read-along` returns word status, score, praise and next focus; `GET /api/coach/mastery` and `POST /api/coach/mastery/record` maintain a local four-level skill graph with prerequisite locks and error notes.
- Coach scenario `research-interview` (structured adaptive interview with rubric) and `POST /api/coach/warmup` (LLM-generated 3-point warm-up brief + opening question from an agenda/email/mistake, injection-screened, audited).
- Docs/tests: CHANGELOG; new `backend/tests/test_learning_journal_slice.py`; plan checkboxes updated.

### Added ? Code slice: scam rehearsal (M1), pronunciation feedback (K1), clear-speech mode (N2), provider presets (I4)

- **M1/M2** coach scenarios `scam-rehearsal` (escalating safe scammer roleplay with refusal/verification rubric) and `message-verification` (patient digital-safety coach for suspicious messages).
- **K1** `POST /api/coach/pronunciation` (multipart `audio`, `expected_text`): local STT transcription compared word-by-word via `SequenceMatcher`, returning score, matched/total/missing/extra words and language; validates type/size/empty text, maps worker errors to 503.
- **N2** `clear_speech_mode` wellbeing setting: prompt addendum (short sentences, one question per turn) wired through chat/agent/embed/live prompts, returned by `/api/wellbeing` and saved with wellbeing settings.
- **I4** `GET /api/providers/presets` returns DeepSeek, Qwen/DashScope compatible, local Ollama and llama.cpp OpenAI-compatible presets (no keys).
- Docs/tests: CHANGELOG; new `backend/tests/test_new_slice_features.py`; plan checkboxes updated.

### Changed ? Mark 20 more backlog items as done in the plan

- Checked 20 additional items covered by shipped slices/roadmap alignment (A3, A6, B4, B5, B10, B11, C7, C8, E6, F8, J16, J17, J20, J25, J26, J28, J30, K3, M2, N2); `test_plan_progress.py` guards at least 90 checked items.

### Changed ? Mark 22 more backlog items as done in the plan

- Checked agent/guardrail, memory, packaging, rendering, accessibility, transparency and inclusion items already shipped across earlier slices (B6, B13, C5, C6, G7, H2, H5, J6?J9, J12, J13, J15, J18, J19, J21?J24, J27, J29); `test_plan_progress.py` guards 70 items.

### Changed ? Mark ten more backlog items as done in the plan

- Checked G1 (self-hosting/ops tooling incl. compose, doctor, backup/restore, readiness), G3 (mock/offline mode), G8 (CPU/laptop fallback profile), J3/J5 (live captions, Presenter subtitles/transcript/alt thumbnails), D6 (persona export/import cards), C9 (local embeddings/hybrid RAG), D5 (dubbing/transcription flow), F6 (China compliance pack) and H4 (multilingual scripts/languages), with `test_plan_progress.py` guarding 50 items.

### Added ? Notes keyword filter

- `GET /api/notes?q=` filters saved notes by case-insensitive substring of their content.
- Docs/tests: CHANGELOG, README; `backend/tests/test_notes_search.py`.

### Changed ? Mark ten more shipped backlog items as done in the plan

- `docs/plan.md` checks off **B1** durable approvals + audit, **B2** approval card, **B3** risk
  tiers/policy engine, **C1** memory provenance screen, **C3** rolling summaries, **D1** persona
  studio polish (photo crop, in-browser voice recorder, preview, starter prompts), **D3**
  Presenter Studio 2.0 (brand kit, frames, captions, preview, saved scripts, retry, queue,
  atomic publish, label/metadata), **F9** GB 45438-2025 profile (AIGC metadata, visible mark,
  opening banner, spoken notice, persistent label; label-removal is not offered), **F10**
  layered provenance (visible mark, audio watermark, signed manifest, public verification) and
  **G4** published latency/quality benchmarks.
- `backend/tests/test_plan_progress.py` now guards 30 checked items and their evidence files.

### Changed ? Mark eight more shipped backlog items as done in the plan

- `docs/plan.md` checks off **A5** one-shot consented vision with no retention, **A13** iOS/Safari
  audio-resilience (wake lock, visibility/audio state handling, reconnect banner, preflight
  tester), **D2** coach scenarios + scorecards + progress, **E2** password/expiry/view-limit
  read-only share pages with revoke and AI label, **E3** installable PWA studio with manifest,
  icons and service worker, **F5** wellbeing/minor mode/quiet hours/crisis cards/guardian
  consent, **F7** hash-chained audit log with verification/export, and **G5** hosted accounts,
  sessions, rate limits and upload quotas.
- `backend/tests/test_plan_progress.py` now guards 20 checked items and their evidence files.

### Changed ? Mark six more shipped backlog items as done in the plan

- `docs/plan.md` now checks off **C2** memory candidates (Accept/Edit/Forget with provenance),
  **C4** local document RAG (FTS5 + optional embeddings, guarded citations), **B7** MCP connector
  manager with allowlists/approvals, **B12** signed webhooks + OpenAPI, **D4** PDF/PPTX presenter
  drafts and **F4** moderation/guardrails (text gate, injection screening, egress allowlist,
  duplicate-likeness warning).
- `backend/tests/test_plan_progress.py` now guards 12 checked items and their evidence files.

### Changed ? Mark six completed backlog items as done in the plan

- `docs/plan.md` now checks off six fully shipped slices: **D7** emotion/gesture side-channel,
  **D8** guided first run, **D9** conversation export pack, **E4** exports pack (vertical video,
  SRT/VTT, thumbnails, batch export), **E5** local opt-in analytics and **H3** companion face
  decision + implementation.
- New `backend/tests/test_plan_progress.py` guards the checked items and their shipped evidence
  files.

### Added ? Presenter jobs summary endpoint

- `GET /api/presenter/jobs/summary` returns counts of render jobs by status (`total`, `queued`,
  `rendering`, `ready`, `failed`), declared before `/presenter/jobs/{job_id}`.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_presenter_jobs_summary.py`.

### Added ? Doctor report endpoint

- `GET /api/system/doctor?probe=false` exposes the existing `avatar doctor` report (configuration,
  storage and readiness checks) as JSON; pass `probe=true` to include network probes.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_system_doctor.py`.

### Added ? Audit event counts endpoint

- `GET /api/audit/events` returns `{total, events: [{event, count}]}` sorted by count then name,
  backed by `AuditLog.event_counts()`.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_audit_events.py`.

### Added ? Conversation messages list endpoint

- `GET /api/conversations/{conversation_id}/messages` returns all messages of a conversation in
  chronological order (404 for unknown chats).
- Docs/tests: CHANGELOG, README; new `backend/tests/test_message_list.py`.

### Added ? Single knowledge document read

- `GET /api/personas/{persona_id}/knowledge/{document_id}` returns one document's metadata
  (`KnowledgeDocumentRead`), 404 when missing or owned by another persona.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_knowledge_document_read.py`.

### Added ? Conversation summary read endpoint

- `GET /api/conversations/{id}/summary` returns the stored rolling summary, message count and
  update time (empty summary/count 0/`updated_at: null` when none yet), 404 for unknown chats.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_conversation_summary.py`.

### Changed ? Single-memory delete audit metadata

- The existing `DELETE /api/personas/{persona_id}/memories/{memory_id}` now records the deleted
  memory's character count in its `memory_deleted` audit event (still metadata only, no text).
- Docs/tests: CHANGELOG, README; new `backend/tests/test_memory_delete.py`.

### Added ? Single memory read endpoint

- `GET /api/personas/{persona_id}/memories/{memory_id}` returns one memory note with provenance
  (`MemoryRead`), 404 when missing or belonging to another persona.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_memory_read.py`.

### Added ? Single conversation message read

- `GET /api/conversations/{conversation_id}/messages/{message_id}` returns one message scoped to
  its conversation (404 for missing messages or messages from another conversation).
- Docs/tests: CHANGELOG, README; new `backend/tests/test_message_read.py`.

### Added ? Single saved Presenter script read

- `GET /api/presenter/scripts/{script_id}` returns one saved script (404 when missing).
- Docs/tests: CHANGELOG, README; new `backend/tests/test_presenter_script_read.py`.

### Added ? Single webhook endpoint read

- `GET /api/webhooks/{endpoint_id}` returns one webhook configuration (`WebhookEndpointRead`,
  secret not exposed), 404 when missing.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_webhook_read.py`.

### Added ? Single visitor-channel read endpoint

- `GET /api/channels/{channel_id}` returns one channel's configuration (`ChannelRead`), 404 when
  missing.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_channel_read.py`.

### Added ? Rename task-centre items

- `PATCH /api/tasks/{task_id}` (`{title}`, 1?300 chars) normalizes whitespace, keeps schedule and
  status unchanged, returns the task and audits `task_renamed` (id + length only); 422 on
  blank/too-long titles, 404 on unknown ids.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_task_rename.py`.

### Added ? Audit export event filter

- `GET /api/audit/export?event=?` downloads only matching audit entries as JSON Lines (the
  unfiltered export is unchanged).
- Docs/tests: CHANGELOG, README; new `backend/tests/test_audit_export_filter.py`.

### Added ? Single share-link read endpoint

- `GET /api/shares/{share_id}` returns one share link's metadata (`ShareLinkRead`, no password
  hash), 404 when missing.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_share_read.py`.

### Added ? Audit event filter

- `GET /api/audit` accepts an optional `event` query parameter (max 64 chars) and returns only
  matching audit entries (newest first, capped by `limit`); unfiltered behaviour is unchanged.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_audit_filter.py`.

### Added ? Single task read endpoint

- `GET /api/tasks/{task_id}` returns one task-centre item (404 when missing), placed after
  `/api/tasks/notifications` so the static route keeps precedence.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_task_read.py`.

### Added ? Note creation endpoint

- `POST /api/notes` (`{content}`, 1?20000 chars) creates an atomic `note-YYYYMMDD-HHMMSS-xxxxxx.md`
  file, returns `{id, content, created_at}` and audits `note_created` (id + length only); 422 for
  empty/too-long content.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_note_create.py`.

### Added ? Note update endpoint

- `PUT /api/notes/{note_id}` (`{content}`, 1?20000 chars) replaces a saved note atomically
  (temp file + `os.replace`), normalizes whitespace edges, audits `note_updated` (id + length
  only) and keeps strict `note-*.md` filename validation (404 otherwise, 422 empty/too long).
- Docs/tests: CHANGELOG, README; new `backend/tests/test_note_update.py`.

### Added ? Single-note read endpoint

- `GET /api/notes/{note_id}` returns one saved `note-*.md` file as `{id, content, created_at}`
  with strict filename/path validation (404 for invalid names, traversal attempts or missing
  files).
- Docs/tests: CHANGELOG, README; new `backend/tests/test_note_read.py`.

### Added ? Conversation rename endpoint

- `PATCH /api/conversations/{id}` (`{title}`) normalizes whitespace, caps at 120 characters,
  updates `updated_at`, returns the conversation and audits `conversation_renamed` (id + length
  only); 422 on blank/too-long titles, 404 on unknown ids.
- Docs/tests: CHANGELOG, README; new `backend/tests/test_conversation_rename.py`.

### Added ? Conversation message search

- `GET /api/conversations/search?q=&limit=` searches message content case-insensitively and
  returns newest-first hits with `conversation_id`, `persona_id`, title, message id/role,
  normalized 240-character snippet and timestamp (422 for blank queries or invalid limits).
- Docs/tests: CHANGELOG, README; new `backend/tests/test_conversation_search.py`.

### Added — Readiness probe endpoint (plan G1)

- `GET /api/health/ready` checks the database, writes/removes a probe file in the Avatar home and
  reports free/total disk space plus worker configuration; returns `200 ready` or
  `503 not_ready` with a `checks` object.
- Docs/tests: CHANGELOG/README; new `backend/tests/test_readiness.py`.

### Added — Audit log verification and JSON Lines export (plan F7)

- `AuditLog.summary()` returns verified/entries/tail hash; `GET /api/audit/verify` exposes the
  audit chain status (`format: avatar-audit-log-v1`) and `GET /api/audit/export` downloads the
  complete local `audit.jsonl` as an `application/x-ndjson` attachment without appending a new
  entry. Tampered logs report `verified: false`.
- Docs/tests: CHANGELOG/README; new `backend/tests/test_audit_export.py`.

### Added — Local backup and restore commands (plan G1)

- New `services/backup.py`: `create_backup` snapshots the SQLite database consistently via the
  SQLite backup API and writes a ZIP (`manifest.json` with `avatar-backup-v1`, app/version,
  timestamps, per-file bytes/SHA-256 + `avatar.db`, audit log, notes, media, renders, consent
  metadata, brand/compliance settings and keys; skips temp/lock files). `restore_backup`
  validates the manifest, paths (no traversal/absolute paths) and per-file checksums, refuses
  non-empty homes unless `force=True`, keeps an existing home aside as
  `<home>.pre-restore-<time>`, and restores into the target home.
- CLI: `avatar backup [--output PATH] [--home PATH]` (default
  `./avatar-backup-YYYYMMDD-HHMMSS.zip`) and
  `avatar restore --from PATH [--home PATH] [--force]` with clear summaries and exit code 1 on
  backup errors.
- Docs/tests: CHANGELOG/README; new `backend/tests/test_backup_restore.py` (roundtrip into a
  fresh home with restored app seeing personas/memories/photos/notes, force-keeps previous
  home, missing/corrupt/wrong-format/traversal/checksum failures, CLI backup/restore commands).

### Added — AG-UI 1.0 event bridge (plan B10, first slice)

- New `services/agui.py`: AG-UI event helpers (`RUN_STARTED`, `TEXT_MESSAGE_START`,
  `TEXT_MESSAGE_CONTENT`, `TEXT_MESSAGE_END`, `RUN_FINISHED`, `RUN_ERROR`), SSE encoder and
  latest-user-message extraction for plain string or content-part messages.
- `POST /api/agui` accepts an AG-UI-shaped run input (`threadId`, `runId`, `messages`,
  `forwardedProps.persona_id` optional — defaults to the first persona) and streams
  `text/event-stream` lifecycle events with `Cache-Control: no-cache` /
  `X-Accel-Buffering: no`. The turn runs through the normal chat pipeline, persists the
  conversation (`AG-UI session`, user + assistant messages) and strips any page-ability
  directives. Validation: 422 for missing/empty user message or too-long text, 404 for unknown
  persona; provider failures stream `RUN_STARTED` + `RUN_ERROR` and remove the empty
  conversation.
- Docs/tests: CHANGELOG/README; new `backend/tests/test_agui_bridge.py` (event helpers and
  content parts, SSE lifecycle + persistence, default ids/persona, validation, provider-error
  stream and cleanup).

### Added — China compliance pack: bilingual voice consent and guardian/emergency contacts (plan F6, first slice)

- Voice-clone attestation (`VOICE_ATTESTATION_TEXT`) is now bilingual (English + 简体中文) and
  states the sample is never used to train models; new consent records and their evidence hash
  include it. Both voice-upload consent labels in the studio show the bilingual statement.
- Wellbeing settings gain local-only guardian and emergency fields (`guardian_name`,
  `guardian_contact`, `emergency_contact`, `guardian_consent` for a child under 14):
  `GET /api/wellbeing` returns them, `PUT /api/wellbeing/settings` validates that guardian name
  and contact are present when consent is recorded, supports partial updates and audits only
  flags (`guardian_consent`, `has_guardian_contact`, `has_emergency_contact`) — never the raw
  contact values. The Wellbeing modal shows a **Guardian & emergency contacts (stored locally)**
  section with the four controls.
- Docs/tests: CHANGELOG/README; new `backend/tests/test_compliance_consent.py` (guardian fields
  validation/partial update/clear, metadata-only audit, bilingual attestation text) and updated
  `test_wellbeing.py` snapshot expectations.

### Added — China GB 45438-2025 labelling profile: spoken notice and opening-frame banner (plan F9, second slice)

- New `services/compliance.py`: local `compliance.json` (`profile`: `standard` or `cn_gb45438`)
  with validation, atomic writes and corruption-safe defaults. A snapshot exposes the spoken
  notice text (`本内容由人工智能生成。`), opening banner label (`AI 生成` when a CJK font is found,
  otherwise `AI-generated content`) and whether the overlay tools are available.
- `GET /api/compliance` and `PUT /api/compliance/settings` (422 on unknown profile, audit
  `compliance_profile_updated`); Studio **Wellbeing** modal gains a **CN export profile** toggle
  saved together with wellbeing settings.
- Spoken notice: `render_persona_video` accepts `spoken_notice`/`spoken_notice_language`,
  synthesizes the notice with the same voice and concatenates its PCM WAV before the script
  (`concat_wav`, graceful fallback on mismatched/unusable audio) before watermarking and
  lip-sync. Applied to queued Presenter renders, previews and video replies while the CN profile
  is active.
- Opening-frame banner: `apply_opening_banner` draws the label with ffmpeg `drawtext` for the
  first 2 seconds (`enable='lt(t,2.00)'`) on rendered videos after the brand overlay. Previews
  report `X-Avatar-Spoken-Notice: 0/1` and `X-Avatar-Opening-Banner: 0/1`.
- Docs/tests: CHANGELOG/README; new `backend/tests/test_compliance_profile.py` (profile
  validation/snapshot, WAV concatenation, banner filters, API + audit, preview/video/queue
  notice synthesis and merged frames, standard-mode restoration, real ffmpeg banner overlay
  when available).

### Added — Optional local embedding tier for hybrid knowledge retrieval (plan C9, first slice)

- New `services/embeddings.py`: batched (32 texts) HTTP client for local OpenAI-compatible
  `/embeddings` endpoints or Ollama `/api/embed` (with automatic fallback between them), optional
  bearer key, strict vector parsing/finite checks, cosine similarity and JSON encode/decode.
  Any network/HTTP/format failure returns `None` so ingestion and search silently stay on FTS5.
- Settings `AVATAR_EMBEDDING_URL`, `AVATAR_EMBEDDING_MODEL` (default `qwen3-embedding:0.6b`) and
  `AVATAR_EMBEDDING_API_KEY`; documented in `.env.example`.
- `knowledge_chunks.embedding` column (+ additive SQLite migration). Ingestion embeds chunks when
  configured and stores vectors on each chunk; documents still ingest fine when the endpoint is
  down or unset.
- Hybrid retrieval in `search_knowledge(..., settings=...)`: BM25 FTS5 results are normalised and
  blended with cosine similarity over stored chunk embeddings (`0.45 * fts + 0.55 * semantic`,
  similarity threshold 0.05, semantic-only candidates included), each hit tagged
  `retrieval: hybrid | semantic | fts`. Knowledge addenda and the search endpoint pass settings.
- `GET /api/knowledge/status` reports `{configured, model, provider}`; the Persona studio
  Knowledge section shows whether retrieval is hybrid embeddings or SQLite FTS5 keyword search.
- Docs/tests: CHANGELOG/README/`.env.example`; new `backend/tests/test_knowledge_embeddings.py`
  using a local stub embedding server (status, OpenAI-compatible hybrid/semantic search, Ollama
  native fallback, batching, addendum citations, 500-failure FTS fallback, unconfigured default).

### Added — Dubbing-room segment proofreading and per-segment re-render (plan D5, second slice)

- `services/presenter.py` `split_segments`: splits a script into up to 12 sentence-aware chunks
  (adaptive 160–1200 characters) and estimates speaking time per segment.
- `POST /api/presenter/segments` returns `{segments: [{index, text, characters, est_seconds}],
  total_seconds, words_per_minute}` (422 for empty/too long scripts).
- `POST /api/presenter/segments/translate` (`{persona_id, segments[1..12], target_language,
  glossary?}`): validates the persona, language code and each non-empty segment (≤1200 chars),
  translates every segment 1:1 with the existing speakable-dubbing prompt, persona guidance and
  glossary, returns aligned segments, maps LLM failures to 502 and audits
  `presenter_segments_translated` (segment count and characters only).
- `POST /api/presenter/preview` accepts `full: true` to re-render a whole segment (normalized,
  capped at 1200 chars) instead of the ~3-second excerpt; the excerpt remains the default.
- Studio Presenter: **Proofread segments** action opens a segment panel with numbered editable
  textareas and duration estimates, **Translate segments** (uses the selected dub language and
  glossary, updates the script language), **Apply to script**, **Close**, and a per-segment
  **Preview** button that re-renders that segment inline through the preview card.
- Docs/tests: CHANGELOG/README; new `backend/tests/test_dubbing_segments.py` (splitting and
  12-segment cap, segments API validation, aligned translation with glossary + audit + 502
  mapping, full vs excerpt preview).

### Added — Presenter brand kit (plan D3)

- New `services/brand_kit.py`: stores a local `brand_kit.json` (`enabled`, `brand_name` up to 32
  chars, `tagline` up to 48 chars, `accent_color` validated as `#RRGGBB` and upper-cased) with
  atomic writes and corruption-safe defaults. `GET /api/presenter/brand` returns the kit plus
  `overlay_available`; `PUT /api/presenter/brand` validates/normalises, saves and audits
  `presenter_brand_updated` (no brand text in audit).
- Video overlay: `apply_brand_overlay` draws a top-left accent bar and brand name/tagline badge
  with ffmpeg `drawbox`/`drawtext` on Presenter queued renders and previews before hashing and
  provenance signing. ffmpeg is auto-detected (`AVATAR_FFMPEG_PATH`, `FFMPEG_PATH`/PATH, bundled
  MuseTalk static binary) and fonts via the new `AVATAR_BRAND_FONT_PATH` setting,
  `AVATAR_BRAND_FONT` env or common system fonts; when either is missing or the overlay fails the
  original video is kept, and previews report `X-Avatar-Brand-Applied: 0/1`.
- Poster thumbnails (JPEG and `?format=png` with AIGC metadata) draw the same badge with Pillow
  (accent bar + semi-transparent brand/tagline boxes) when the kit is enabled.
- Studio Presenter modal: new **Brand kit** panel with badge toggle, brand name, tagline, accent
  colour picker, **Save brand kit** action with saved state and an ffmpeg availability hint.
- Docs/tests: CHANGELOG/README/`.env.example`; new `backend/tests/test_brand_kit.py`
  (validation/save/load/filter escaping, API save + audit, poster thumbnail accent/name pixels,
  preview header, queue render success with kit enabled, real ffmpeg overlay test when available).

### Added — Local data archive and deletion report (plan F8)

- New `services/data_archive.py`: `build_data_archive` creates a ZIP copy from local storage with
  `manifest.json` (`avatar-data-archive-v1`, app/version, counts, sorted file list, excluded
  secrets list), `personas.json` + copied persona photos/voice samples under
  `media/personas/{id}/`, `memories.json` with provenance, `memory_candidates.json`,
  `conversations.json` (messages, emotions, summaries), `coach_sessions.json`, `notes.json`,
  `tasks.json`, `knowledge.json` plus per-document extracted text under `knowledge/`, channels
  and shares metadata (no tokens/password hashes), render jobs, saved Presenter scripts,
  consents, watermarks, integrations, users (no password hashes), local settings, a settings
  summary without secrets, `audit.jsonl` and `deletion_report.json`.
- `build_deletion_report` parses the hash-chained audit log, reports audit verification/entries/
  tail hash, per-event counts and newest-first deletion events (`data_forgotten`,
  `conversation_deleted`, `note_deleted`, `persona_deleted`, `consent_revoked`,
  `knowledge_document_deleted`, `memory_deleted`, `memories_cleared`, `analytics_cleared`,
  `channel_deleted`, `presenter_script_deleted`, `task_cancelled`, `mcp_connector_deleted`,
  `webhook_deleted`).
- API: `GET /api/data/export` (ZIP download, audits `data_archive_exported`) and
  `GET /api/data/deletion-report` (JSON download, audits `deletion_report_exported`). Deleting a
  note, conversation or persona now records metadata-only audit events (`note_deleted`,
  `conversation_deleted` with message count, `persona_deleted` with related counts).
- Studio **Privacy** modal: new **Data archive & deletion report** panel with **Deletion report
  (.json)** and **Download data archive (.zip)** buttons, busy and error states.
- Docs/tests: CHANGELOG/README; new `backend/tests/test_data_archive.py` (archive layout/content
  assertions, manifest/counts, media copy, secret/token/password exclusion, deletion report event
  tracking for forget/conversation/note/persona deletes, audit-chain verification, export audit
  events).

### Added — Presenter audio/video transcription into the script (plan D5, first slice)

- `POST /api/presenter/from-audio` (multipart `file`, `persona_id`, `style?`,
  `mode=transcript|script`): accepts WebM/WAV/MP3/M4A/MP4/OGG/AAC/FLAC (validates the MIME type
  and infers it from the filename extension when generic), enforces `max_audio_upload_bytes`,
  transcribes locally through the worker `/v1/stt` faster-whisper pipeline, collapses whitespace
  and returns `PresenterSourceRead` with `script` (verbatim transcript capped at 2000 chars, or an
  LLM-drafted script when `mode=script`), `source_chars`, `title` (filename stem), `language` and
  `duration_seconds`. Errors: 415 unsupported type, 413 too large, 400 empty upload, 404 unknown
  persona, 422 empty transcript/invalid mode, 503 worker unavailable. Audits
  `presenter_transcribed` (mode, language, chars, bytes, duration — never transcript text).
- `PresenterSourceRead` now exposes optional `language` and `duration_seconds` (also for
  from-source/from-file where they stay empty).
- Studio Presenter modal: new **Transcribe audio or video** upload row with accepted formats,
  size hint and **Transcribe** button; the transcript replaces the script, sets the detected
  script language for rendering/translation and clears the selected file.
- Docs/tests: CHANGELOG/README; new `backend/tests/test_presenter_audio.py` (transcript mode for
  audio and WebM, extension fallback, truncation, script-draft mode + audit, validation, size
  limit, empty transcript and worker failure).

### Added — Visitor channel hardening: IP allowlist, per-IP rate limit, concurrency cap and token rotation (plan E1)

- New `services/channel_limits.py`: `normalize_cidrs` (validates/normalises up to 50 IPv4/IPv6
  addresses or CIDR ranges), `client_ip_allowed` and an in-memory `ChannelLimiter` with a sliding
  60-second per-IP window and per-channel concurrency counter (`app.state.channel_limiter`).
- `channels` table gains additive columns `allowed_cidrs`, `rate_limit_per_minute` (0–600) and
  `max_concurrent` (0–50) with light migrations; `ChannelCreate`/`ChannelUpdate`/`ChannelRead`
  expose and validate them (422 on malformed CIDRs or out-of-range limits).
- Public embed endpoints enforce the channel policy: `config`, `chat` and `speech` reject
  non-allowlisted visitor IPs with 403 (`X-Forwarded-For` first hop when present); `chat` and
  `speech` apply the per-IP rate limit (429 + `Retry-After: 60`); `chat` applies the concurrency
  cap (429 busy) and always releases its slot. `embed_chat` is split into a thin guard wrapper
  and `_embed_chat_turn`.
- `POST /api/channels/{id}/rotate` replaces the channel token, immediately invalidates old embed
  snippets / hosted pages (404) and audits `channel_token_rotated`.
- Studio **Channels** modal: fields for allowed IPs/CIDR, per-IP messages per minute and
  concurrent visitors; channel cards show the active limits and offer two-step **Rotate token**
  confirmation.
- Docs/tests: CHANGELOG/README/`docs/integrations/embed.md` hardening section; new
  `backend/tests/test_channel_hardening.py` (CIDR/limiter units, validation/normalisation,
  allowlist on config/chat/speech, per-IP window and reset, speech rate limit, concurrency
  busy/release, token rotation and audit).

### Added — GB 45438-2025 Annex E AIGC metadata labels across MP4, PNG and WAV (plan F9, first slice)

- New `services/aigc.py`: builds the seven-key Annex E metadata object (`Label` `"1"` for
  generated content, `ContentProducer`/`ContentPropagator`, `ProduceID`/`PropagateID`,
  `ReservedCode1` holding the manifest signature or stripped-media SHA-256, `ReservedCode2`),
  accepts the flat object or an `{"AIGC": {...}}` wrapper when reading, and embeds/reads the
  label in three container formats:
  - MP4 `uuid` box `avatar-aigc-v1` appended next to the signed provenance box;
  - PNG `iTXt` chunk keyword `AIGC` inserted after IHDR;
  - WAV `aigc` RIFF chunk inserted before `data` (PCM frames stay readable by `wave`).
- Every Avatar-signed MP4 (Presenter jobs, previews, video replies) now carries the AIGC box via
  `embed_manifest_in_mp4`; `video_bytes_without_manifest` and provenance verification strip both
  boxes so existing manifest hash/signature checks keep working. `AVATAR_AIGC_PRODUCER`
  (default `Avatar self-hosted`) sets the producer name/code.
- `/api/tts` WAV responses embed the AIGC metadata chunk (with the speech content ID and hash of
  the watermarked audio) and return `X-Avatar-AIGC-Label: 1`.
- Presenter thumbnails accept `?format=png`: a PNG poster/frame with the AIGC chunk carrying the
  job ID and poster hash, cached beside the JPEG and removed with the job.
- Public `POST /api/verify` now reports `aigc` metadata for MP4/WAV, verifies WAV watermark plus
  AIGC info, verifies AIGC-only WAV/PNG files by `Label` + SHA-256 integrity, and accepts PNG
  uploads (`kind: "image"`, scheme `GB 45438-2025 Annex E`). The `/verify` page accepts PNG and
  shows the AIGC metadata; the studio presence badge now reads **AI-generated · How this was
  made** as a persistent interface label.
- Docs/tests: CHANGELOG/README/`.env.example`; new `backend/tests/test_aigc_metadata.py`
  (builder/parser/hash validation, PNG/WAV roundtrips and chunk replacement, MP4 box roundtrip
  and tamper checks, API video/TTS/PNG-thumbnail verification, forged-label failure, cleanup).

### Added — Presenter 3-second preview (plan D3)

- `services/presenter.py` `preview_excerpt`: strips URLs and Markdown markers, takes at most 8
  words / 72 characters, stops at a sentence boundary once at least 4 words are collected and
  trims dangling punctuation; CJK scripts cut at a short opening sentence or a 16-character cap.
- `POST /api/presenter/preview` (`{persona_id, script, style?, language?, voice_id?, aspect?,
  captions?}`): moderates the excerpt (`moderation_blocked` source `presenter_preview`), requires
  a persona photo, renders synchronously through the same TTS + lip-sync pipeline with the chosen
  framing/captions, and returns an inline MP4 (`Cache-Control: no-store`,
  `X-Avatar-Preview-Text` percent-encoded excerpt). Previews never create a `RenderJob` or
  watermark record but carry a signed provenance manifest (`content.type = presenter_preview`,
  embedded in the MP4 `uuid` box). Errors: 400 without photo, 422 empty/validation/moderation,
  503 when the worker is unavailable, 404 unknown persona.
- Studio Presenter: **Preview 3s** button beside **Generate video**; a dashed preview card shows
  the player, the spoken excerpt and a **Clear** action; object URLs are revoked on clear,
  replacement and close, and Close/Generate are disabled while a preview renders.
- Docs/tests: CHANGELOG/README; `backend/tests/test_presenter_preview.py` (excerpt trimming and
  limits, inline MP4 + manifest signature/structure, aspect/captions/language forwarding,
  no queued jobs, validation, moderation blocklist and worker failure mapping).

### Added — Presenter export pack: thumbnails, per-clip subtitles and batch ZIP (plan E4)

- `services/presenter_export.py`: thumbnails for ready renders (`GET
  /api/presenter/jobs/{id}/thumbnail`, JPEG) extracted from the first video frame with ffmpeg when
  available (`AVATAR_FFMPEG_PATH` setting, `FFMPEG_PATH`/PATH and the bundled
  `third_party/MuseTalk/ffmpeg-static/ffmpeg` probe), with a Pillow fallback poster cropped to the
  clip's framing (original capped at 640px wide, 16:9 640×360, 9:16 360×640) and a burned-in
  **AI-generated content** label. Thumbnails are cached beside the render, invalidated when the
  video changes, refreshed with `?refresh=true`, and removed when the job is deleted.
- `GET /api/presenter/jobs/{id}/subtitles?format=srt|vtt` returns estimated SRT/WebVTT subtitles
  for a clip's script as a download (`application/x-subrip` / `text/vtt`). `RenderJobRead` now
  exposes `thumbnail_url` for ready clips.
- `POST /api/presenter/export` (`{job_ids: [...], include_video: true}`, 1–10 unique ids) builds
  a ZIP pack in memory: `videos/NN-slug-id.mp4` (optional, `include_video=false` skips them),
  `thumbnails/NN-slug-id.jpg`, `subtitles/NN-slug-id.srt` and `.vtt`, signed
  `provenance/NN-slug-id.json` manifests, and `manifest.json` with the AI-generated content label,
  app/version, exported timestamp, sorted file list and per-job metadata (video sha256/bytes,
  thumbnail, subtitle and provenance paths). Unknown ids return 404, non-ready clips 409, missing
  video files 404 when videos are requested; exports are audited as `presenter_exported`.
- Studio Presenter queue: ready jobs show a thumbnail preview with **Thumbnail**, **SRT** and
  **VTT** download actions; **Export pack (.zip)** downloads every ready clip as one pack, with
  busy/error states.
- Docs/tests: CHANGELOG/README; new `backend/tests/test_presenter_export.py` (poster fallback
  sizes/cache/refresh/delete, non-ready conflicts, per-job subtitles, batch ZIP contents,
  signature verification, `include_video=false`, dedupe, validation, missing-video handling and
  audit).

### Added — Conversation export pack: subtitles, summary and media bundle (plan D9)

- `GET /api/conversations/{id}/export` now supports `format=zip`, `srt` and `vtt` alongside
  `md`, `txt` and `json` (still default `md`). JSON/Markdown/text exports gain the rolling
  summary, conversation metadata and per-message mood/gesture tags.
- SRT exports timed cues (`HH:MM:SS,mmm`), WebVTT exports `WEBVTT` cues with `<v Speaker>`
  labels; cues are timed from message timestamps and text length, and empty conversations
  return an empty SRT / bare `WEBVTT` header.
- `format=zip` builds a complete pack in memory: `conversation.md`, `.txt`, `.json`, `.srt`,
  `.vtt`, optional `summary.txt`, per-message recordings stored on disk under the media root
  (`media/audio-message-N.ext`, `media/video-message-N.ext`), and `manifest.json` listing the
  AI-generated content label, app/version, persona, counts and media entries. Media paths are
  resolved under the media root, so missing or path-traversal entries are skipped.
- Studio: the header **Export** button opens an **Export conversation** dialog with six radio
  format cards (complete ZIP pack default, Markdown, plain text, JSON, SRT, WebVTT), a
  Download button, inline status and error handling.
- Docs/tests: CHANGELOG/README; tests in `backend/tests/test_export.py` (subtitles, zip pack
  contents/manifest/media, traversal skip, summary/mood fields, empty conversation).

### Added — Wellbeing settings: minor mode, gentle session limits and quiet hours (plan F5, first slice)

- `services/wellbeing.py` stores settings in `local_settings` (no telemetry): `minor_mode`,
  `daily_minutes` (0–600, 0 = off), `quiet_start`/`quiet_end` (HH:MM, may cross midnight);
  `GET /api/wellbeing` returns the snapshot with `quiet_hours_active`;
  `PUT /api/wellbeing/settings` validates inputs, persists them and audits
  `wellbeing_settings_updated` (flags/minutes only).
- Minor mode safeguards: companion-mode chat, vision, embed chat and live calls for companion
  personas return 403 (WS sends an error and closes), creating a companion persona or switching a
  persona to companion returns 403, and voice-sample uploads return 403 before any worker work;
  each block writes metadata-only `wellbeing_blocked` audit (`action`, `persona_id`).
- Prompt addenda in all chat/agent/live paths: baseline AI identity/wellbeing guidance (no
  claims of feelings, sentience or professional expertise; no guilt/exclusivity/streaks; encourage
  breaks and real-world support) plus an age-appropriate minor-mode addendum while minor mode is on.
- Quiet hours suppress `/api/tasks/notifications` reminder banners (they reappear when quiet hours
  end) and pause the Studio 2-hour break prompt; Studio also supports a gentle session time-limit
  “Time for a break” modal with a fresh-session button.
- Studio: header **Wellbeing** button opens the settings modal (minor mode, session limit options
  Off/30/60/90/120 min, quiet-hours start/end with clear button); minor-mode and quiet-hours
  banners appear in the studio.
- Docs/tests: CHANGELOG/README; tests in `backend/tests/test_wellbeing.py` (quiet-hours helper,
  settings validation/audit, all minor-mode guards + coach prompt addendum + restore after
  disabling, quiet-hours task notification suppression).

### Added — Lightweight illustrated companion face for personas without a photo (plan H3, first slice)

- New original inline SVG `CompanionFace` component replaces the static monogram in the presence
  card for personas without a photo: blinking eyes, idle gaze drift, soft float, talking mouth
  while `is-speaking`, and emotion-driven brows/cheeks/mouth from the existing side-channel
  classes; card gesture animations and calm/reduced-motion rules continue to apply.
- Fully original vector artwork (no third-party assets or rigged 2D/3D runtime runtime); CPU-only and
  accessible (`role="img"`, labelled per persona). Decision and deferred rigged 2D/3D runtime evaluation
  recorded in `docs/decisions/0003-companion-face.md`.
- Frontend build + existing tests; live browser check of the illustrated stage on demo presets.

### Added — Moderation gate before speech/video and duplicate-likeness photo warning (plan F4, first slice)

- `services/moderation.py`: deterministic high-precision moderation gate run before TTS and
  video synthesis — blocks sexual content involving minors (minor + sexual terms in one
  sentence), self-harm encouragement, dangerous weapon/drug instructions, adult sexual-violence
  descriptions and an operator-defined custom blocklist (`AVATAR_MODERATION_BLOCKLIST`,
  comma/newline-separated phrases); can be disabled with `AVATAR_MODERATION_ENABLED=false`.
  Audit `moderation_blocked` stores only source, category, length and SHA-256, never the matched
  text.
- Gates applied at `/api/tts` (422), `/api/embed/{token}/speech` (422), Presenter job creation
  and batch (`_queue_job`, 422), `render_persona_video` (400 for persona video replies and
  failed job guard) and live-call TTS (reply text kept, audio skipped, `moderated: true` in the
  WS payload; live captions show a moderation notice instead of playing audio).
- Duplicate-likeness warning: new additive `personas.photo_fingerprint` column + dHash via
  Pillow (`pillow` added to runtime deps; degrades gracefully when unavailable). On photo
  upload, existing persona portraits within Hamming distance ≤ 6 trigger
  `likeness_warning` in the response and metadata-only audit `photo_likeness_warning`; Studio
  shows a dismissible banner with the warning.
- Docs/tests: CHANGELOG/README/`.env.example`; tests in `backend/tests/test_moderation.py`
  (policy categories, allowed text, custom blocklist, disable toggle, TTS/embed/Presenter/job/
  video gates + audit privacy, live-call skip-audio behavior, identical/different portrait
  duplicates and audit).

### Added — Live-call preflight tester and audio-resilience for app switches (plan A12/A13, first slice)

- Backend: `GET /api/live/transport` reports the WebSocket PCM transport details (mode, 16 kHz
  mono PCM16, energy VAD, barge-in, TURN not required for this transport); new authenticated
  WebSocket `/api/live/ping` answers `{type:"ping","t":…}` with `{type:"pong","t":…,
  "server_time":…}` for low-cost latency preflight without creating a conversation or call.
- Studio composer: new **Check setup** button opens the call preflight modal — transport summary,
  two-ping WebSocket round-trip latency test, microphone permission/input-level test (streams
  stopped immediately, nothing recorded), audio-output test tone, and **Start live call** with
  clear hints when the voice worker, speech recognition or network is unavailable.
- Live call resilience for iOS/Safari app switching: Wake Lock screen request while the call is
  active (released on cleanup and reacquired on return), `visibilitychange` detection,
  `AudioContext` `statechange` handling for `suspended`/`interrupted`, and a **Tap to reconnect
  audio** banner that resumes the context/playback or rebuilds the audio pipeline (reusing live
  tracks or requesting the microphone again) and reports if the WebSocket itself closed. Blocked
  playback due to app switching now keeps the reply pending with the banner instead of dropping
  the turn; helper text explains the foreground/reconnect behaviour.
- Docs/tests: CHANGELOG/README; backend test in `tests/test_live_call.py` for transport metadata
  and ping/pong preflight; frontend build + existing tests and a live browser preflight check.

### Added — Guided first-run tour (plan D8)

- New `FirstRunTour` modal opens automatically once after sign-in/first load and can be replayed
  from the header **Tour** button. Four steps with a progress strip, Back/Next, **Skip tour** and
  Escape to close:
  1. **Choose a persona** — mode/preset cards (clone-free presets listed first) select the active
     persona and show that mode's description; custom personas remain available in the rail.
  2. **Face & voice** — explains optional photo/preset voice, explicit consent for voice cloning,
     stored consent records and on-screen approvals, with a shortcut to open Persona studio.
  3. **Mic & camera** — optional microphone and camera permission tests using
     `getUserMedia`; streams are stopped immediately and nothing is recorded or uploaded, with
     clear unsupported/denied messages and a skip path.
  4. **First reply** — one-click starter prompts for the selected persona's mode that send the
     first message immediately (creating a conversation if needed) or finish the tour to type
     manually.
- Completion is stored locally (`avatar.firstRun.v1.done`); dismissing/skipping also marks it
  done. No telemetry or server-side state is involved.
- Docs/tests: CHANGELOG/README; frontend build and existing tests pass; live browser check covers
  auto-open on a fresh profile, step navigation, finish, persistence across reload and replay via
  the **Tour** button.

### Added — Signed outbound webhooks and OpenAPI 3.1 endpoint (plan B12, first slice)

- New `webhook_endpoints` / `webhook_deliveries` tables (no endpoints exist by default).
  Subscription API: `GET/POST /api/webhooks`, `PATCH/DELETE /api/webhooks/{id}`,
  `POST .../rotate` (returns a new `whsec_…` secret), `POST .../test` (synchronous
  `avatar.webhook.test` delivery), `GET .../deliveries` (metadata log). Secrets appear only at
  creation/rotation; URL validation refuses non-http(s), credentials, localhost/`.local`/metadata
  hosts, non-global IP literals and hosts outside the egress allowlist.
- `services/webhooks.py`: CloudEvents 1.0 envelopes (`avatar.<event>` with event data), Standard
  Webhooks-style `webhook-id` / `webhook-timestamp` / `webhook-signature`
  (`v1,base64 HMAC-SHA256` over `id.timestamp.body`), `X-Avatar-Event`, no redirects, 5s timeout,
  one retry on network errors/5xx (no retry on 4xx), per-endpoint delivery log and metadata-only
  audit events `webhook_created/updated/deleted/secret_rotated/delivered/failed`. Exported
  `verify_signature` / `verify_webhook` helpers for consumers.
- Event dispatch on background daemon threads: `chat.reply` (regular chat, vision and approval
  replies), `share.viewed` (conversation and render share pages), `render.completed` (Presenter
  queue success/failure) and `reminder.due` (task-centre scheduler).
- OpenAPI 3.1 spec also exposed at `/api/openapi.json` in addition to `/openapi.json` and `/docs`.
- Docs/tests: new `docs/integrations/webhooks.md` (API, events, envelope, signature verification
  snippet, URL safety, privacy), CHANGELOG/README; tests in `backend/tests/test_webhooks.py`
  (URL rules, CRUD/secret rotation/audit privacy, signed test delivery verification, retry on
  5xx/network, no retry on 4xx, delivery logs, dispatched chat/share/render/reminder events with
  event filtering, OpenAPI 3.1 endpoint).

### Added — Burned-in video captions for Presenter renders and video replies (plan D3, third slice)

- `render_jobs.captions` (`none` | `burned`, additive SQLite migration) and `captions` on
  Presenter job/batch items, `RenderJobRead`, persona video replies (`VideoRequest`) and signed
  manifests (`content.captions`, `render.captions`); invalid values return 422.
- Backend builds short caption cues from the script (≤44 chars, up to 80 cues) and sends them as
  a JSON `captions` field to `/v1/lipsync` only when burned captions are requested (alongside
  the existing aspect field); `VoiceClient` / `render_persona_video` / queue / retry / manifests
  preserve the choice.
- Worker validates `captions` (JSON list of ≤80 strings, clean/truncate, 422 on bad payload),
  measures the speech WAV duration, distributes cue timing proportionally and overlays each cue
  with ffmpeg `drawtext` (`enable='between(t,start,end)'`, bottom-centre box, `expansion=none`,
  `fontsize='max(16,h/28)'`) in the same post-processing pass as aspect crop and the burned-in
  AI label.
- Studio: Presenter modal adds **Captions** selector (No captions in video / Burn captions into
  video) used by direct renders, queued clips and batches; queue cards show `CC burned in`;
  `/verify` shows manifest captions.
- Docs/tests: CHANGELOG/README; backend tests in `tests/test_presenter_jobs.py` (burned captions
  forwarded + stored in manifest, default no captions field, batch, 422 validation, persona
  video replies, voice client multipart payload); worker tests in `tests/test_worker_api.py`
  (captions forwarded/validated) and `tests/test_lipsync.py` (real ffmpeg render with captions
  and valid audio, plus existing label/aspect tests).

### Added — Opt-in local analytics with zero telemetry, summaries, CSV and cleanup (plan E5, first slice)

- New `local_settings` (toggle) and `analytics_events` tables; analytics is **off by default**
  and records nothing until explicitly enabled. Events stay in the local SQLite database:
  `share_view` (conversation/render share pages), `embed_open` (embed config loads),
  `embed_message` (visitor chat turns, trimmed question text for the top-questions list) and
  `live_call` (duration in seconds when a live-call WebSocket closes).
- `services/analytics.py`: `record_event` (no-op when disabled), 30/7/90-day summaries with
  totals, call seconds/minutes, top questions and per-persona rows, formula-safe CSV export,
  and `clear_events`.
- API: `GET /api/analytics/summary?days=…`, `PUT /api/analytics/settings` (`{enabled}`),
  `GET /api/analytics/export.csv` (attachment), `DELETE /api/analytics/events`. Audit records
  `analytics_toggled` and `analytics_cleared`; events are removed with their channel,
  conversation, render job or persona (channel deletion, conversation forget/delete, render
  cleanup, persona deletion).
- Studio: header **Analytics** button opens the local analytics panel — opt-in toggle, period
  selector, stat cards (share views, embed opens, visitor messages, live calls, call time), top
  visitor questions, per-persona breakdown, **Export CSV** and confirmed **Clear local events**.
- Docs/tests: CHANGELOG/README; tests in `backend/tests/test_analytics.py` (disabled records
  nothing and CSV has only headers; enabled share/embed/live-call events, top questions,
  per-persona breakdown, CSV rows with formula neutralisation, clear + disable; cleanup on
  channel delete, conversation forget and persona delete).

### Added — Opt-in local document RAG with FTS5 citations and guarded excerpts (plan C4, first slice)

- New `knowledge_documents` / `knowledge_chunks` tables plus a SQLite FTS5 virtual table
  (`knowledge_fts`, created at startup); `personas.knowledge_enabled` (additive SQLite migration)
  is the per-persona opt-in toggle, off by default.
- `services/knowledge.py` (pure stdlib): ingests TXT, Markdown, PDF and PPTX (reusing the local
  document extractor with a 50,000-character cap), cleans and chunks text (800 chars, 100
  overlap, word-boundary cuts, up to 200 chunks), rejects duplicate SHA-256 uploads and caps 50
  documents per persona. Search uses local FTS5 BM25 ranking with a case-insensitive LIKE
  fallback; no embeddings or external service required.
- API: `GET/POST /api/personas/{id}/knowledge` (multipart `file`, optional `title`; 415 for
  unsupported types, 413 over 10 MB, 409 duplicate/limit, 400 unreadable/empty),
  `DELETE /api/personas/{id}/knowledge/{document_id}`, and `POST .../knowledge/search`
  (`{query, limit}` → excerpted hits). Audit records `knowledge_document_added` (kind, chars,
  chunks, sha256 — never text) and `knowledge_document_deleted`; FTS rows are removed with each
  document, with `forget` scope `knowledge`, and when a persona is deleted.
- Chat integration: when a persona opts in, `send_message`, openJiuwen assistant turns and live
  call generation add a guarded `<knowledge_excerpts>` system section with source file names and
  a citation instruction; excerpts are screened by the prompt-injection guard (flagged chunks
  wrapped as untrusted data, `INJECTION_ADDENDUM` appended, `injection_detected` audit with
  `source="knowledge"`). Visitor embed chats never receive knowledge documents.
- Privacy: new `knowledge` forget scope and data-summary counts/scopes; deleting a persona and
  scoped forget remove documents, chunks and FTS index rows.
- Studio: persona editor gains a **Knowledge documents** section — opt-in checkbox (saved with
  Save changes), file upload (TXT/MD/PDF/PPTX), indexed document list with chunk counts and
  Delete; Privacy modal adds the knowledge scope card.
- Docs/tests: CHANGELOG/README; tests in `backend/tests/test_knowledge.py` (chunking, TXT/MD/
  PDF/PPTX ingest, duplicate/limit/type/size validation, local search, opt-in chat citations,
  injection flagging, embed exclusion, deletion/forget/persona cleanup and FTS row removal).

### Added — Presenter 16:9 and 9:16 framing (plan D3, second slice)

- `render_jobs.aspect` (`original` | `16:9` | `9:16`, additive SQLite migration) and
  `aspect` on Presenter job/batch items, `RenderJobRead`, persona video replies
  (`VideoRequest`) and manifests (`content.aspect`, `render.aspect`); invalid values return 422.
- Worker `/v1/lipsync` accepts `aspect` (validated), `WorkerService` forwards it to
  `MuseTalkLipsync`, and the post-process ffmpeg pass crops to the requested ratio
  (`crop` with even-dimension `trunc` expressions) in the same pass as the burned-in AI label;
  default original framing is unchanged and does not send the extra form field.
- Backend voice client sends `aspect` only when not `original`; render queue, retry, manifests
  and persona video replies all preserve the requested framing.
- Studio: Presenter modal gains a **Frame** selector (Original photo framing / 16:9 wide /
  9:16 vertical) used by direct renders, queued clips and batch items; queue cards show the
  chosen aspect; `/verify` shows the manifest framing.
- Docs/tests: CHANGELOG/README; backend tests in `tests/test_presenter_jobs.py` (single/batch/
  default aspect forwarding, manifest fields, persona video aspect, voice client multipart
  field, 422 validation); worker tests in `tests/test_worker_api.py` (aspect forwarded +
  validated) and `tests/test_lipsync.py` (real ffmpeg crop to 180×320 / 320×180 with ffprobe).

### Added — Presenter Studio 2.0: saved script library, failed-render retry and atomic publish (plan D3, first slice)

- New `presenter_scripts` table and script library API: `GET /api/presenter/scripts`
  (`persona_id` filter, newest first), `POST /api/presenter/scripts` (title defaults from the
  first words; stores script, style, language and voice; trims input; rejects empty/over-long
  scripts and missing personas) and `DELETE /api/presenter/scripts/{id}`. Audit records
  `presenter_script_saved` (script id, characters, style — never script text) and
  `presenter_script_deleted`; deleting a persona removes its saved scripts.
- Render retry: `POST /api/presenter/jobs/{id}/retry` re-queues failed (or previously ready)
  clips with a clean error state; running/queued clips return 409 without being interrupted;
  audit `presenter_job_retried`. Existing job ids, scripts and manifest/watermark flow are reused.
- Atomic publish: Presenter renders are written to a hidden temp file in the renders folder and
  moved into place with `os.replace`, so readers never see a partially written MP4 and failed
  renders leave no MP4/`.tmp` files behind.
- Studio: Presenter modal gains a **Saved scripts** section with **＋ Save script**, per-item
  **Load** (restores script, style, language and known voice) and **Delete**; failed queue cards
  show **Retry** and continue polling while re-rendering.
- Docs/tests: CHANGELOG/README; tests in `backend/tests/test_presenter_studio.py` (script
  library CRUD/validation/filtering/audit/persona cleanup; failed job retry through ready with
  manifest box, no temp files, re-render of ready jobs, 404/409 queue guards).

### Added — MCP connector manager with allowlist, health checks and on-screen approvals (plan B7, first slice)

- New tables `mcp_connectors` and `mcp_tool_approvals`; connector config stores name, URL,
  enabled/trusted flags, allowed tool names and per-tool policies (`scope` read/write/external,
  `approval_required`), cached server/tools metadata and health status. Local-first defaults:
  connectors start disabled and untrusted with an empty allowlist; effective approval is
  `not trusted or policy.approval_required`.
- `services/mcp.py`: minimal MCP Streamable HTTP JSON-RPC client (`initialize`,
  `notifications/initialized`, `tools/list`, `tools/call`) with `Mcp-Session-Id` propagation,
  JSON and SSE responses, bounded errors/results (max 8 items, 4000-char text), tool-name and
  schema limits, 20 000-char argument cap. URL validation rejects non-http(s) schemes, embedded
  credentials, link-local/multicast/unspecified addresses, cloud metadata hostnames and hosts
  blocked by the outbound egress allowlist while allowing loopback/private local MCP servers.
- API: `GET/POST /api/mcp/connectors`, `GET/PATCH/DELETE /api/mcp/connectors/{id}`,
  `POST /api/mcp/connectors/{id}/check` (initialize + discover tools, records status/server info/
  bounded `last_error`), `POST /api/mcp/connectors/{id}/call` (enabled + cached + allow-listed +
  argument size checks; creates a pending approval when required), `GET /api/mcp/approvals`, and
  `POST /api/mcp/approvals/{id}/resolve` (explicit approve/decline; expiry returns 410; rechecks
  connector enabled + tool still allow-listed; never auto-approves). Changing a connector URL
  resets health/tools cache; deleting a connector removes its approvals.
- Audit: `mcp_connector_created/updated/deleted/checked`, `mcp_call_requested/approved/declined/
  expired/completed/failed` store tool, scope, args SHA-256, approval id, result size and error
  type/class — never raw tool arguments or result content.
- Studio: header **MCP** button opens the connectors manager — add connector (name + URL), check
  health & discover tools, enable/disable, mark trusted/untrusted, delete, per-tool allowlist
  checkbox, scope selector, ask-approval toggle (forced on for untrusted connectors), run an
  allowed tool with JSON arguments, pending approvals cards with `Approve once` / `Decline` (voice
  never approves) and bounded result viewer.
- Docs/tests: CHANGELOG/README; tests in `backend/tests/test_mcp_connectors.py` (URL rules, CRUD/
  check/tools/allowlist/SSE/invalid responses, untrusted approval flow, decline/expiry/reuse/
  disabled/not-allowed/oversized/failing calls, trusted immediate calls, cleanup, audit privacy).

### Added — Presenter drafts from uploaded PDF and PPTX files (plan D4, second slice)

- New `services/doc_extract.py` (pure standard library): extracts readable text from text-based
  PDFs (balanced literal strings, escapes, hex strings, `Tj`/`TJ`/`'`/`"` operators, newlines on
  `Td`/`TD`/`T*`/`ET`/`Tm`, `FlateDecode` or uncompressed content streams, `/Title` metadata) and
  PPTX presentations (slide XML text in numeric slide order). Bounds: 10 MB upload, 6,000 source
  characters, 80 slides, 600 PDF streams, 2,000 ZIP entries / 40 MB uncompressed to reject zip
  bombs. Encrypted PDFs, image-only/scanned PDFs (needs OCR), empty and malformed files return
  user-facing errors.
- `POST /api/presenter/from-file` (multipart: `file`, `persona_id`, `style`): validates PDF/PPTX
  type (415 for unsupported), reads at most 10 MB (413), extracts text locally, then reuses the
  same untrusted-source pipeline as URL/notes drafts (`<source_material>` wrapping, prompt
  injection guard + `INJECTION_ADDENDUM`, persona/style instructions, 502 on LLM failure, 422 on
  empty text). Audit `presenter_source_imported` now records `kind` (`url`/`text`/`pdf`/`pptx`)
  plus `file_kind`/`bytes` for uploads; flagged sources also record `kind` on
  `injection_detected`; no document text is written to audit logs.
- Presenter modal: new **Draft from a PDF or PPTX** row with file input (`.pdf`, `.pptx`) and
  **Draft from file** button; replaces the script and clears any language override, with errors
  shown inline.
- Docs/tests: CHANGELOG/README; tests in `backend/tests/test_presenter_file.py` (compressed and
  plain PDF, title fallback, encrypted/scanned/invalid/oversized rejection, numeric PPTX slide
  ordering, zip-bomb/slide/empty limits, API draft for PDF and PPTX, injection flagging, type /
  persona / size / LLM error handling).

### Added — Layered export provenance kit: burned-in label, audio watermark, signed manifest and public verifier (plan F10, first slice)

- **Burned-in visible label (worker):** `MuseTalkLipsync` overlays the configured label
  (`AVATAR_WORKER_LABEL_TEXT`, default “AI-generated content”) onto every rendered video frame
  with ffmpeg `drawtext` (bottom-right boxed badge, font auto-detected or
  `AVATAR_WORKER_LABEL_FONT`; `AVATAR_WORKER_BURN_IN_LABEL=false` disables). Applies to both
  persistent-server and subprocess renders.
- **Audio watermark (`services/watermark.py`):** pure-stdlib spread-spectrum watermark in PCM16
  WAV speech (32-bit registry token + 8-bit CRC; deterministic chips per bit, amplitude relative
  to block RMS, up to 3 repeats, block sizes 512/384/256 for short clips). Tokens are stored in
  the new `watermark_records` table (`content_type` = `speech`, `video_reply`, `presenter_render`,
  `live_reply`, `embed_speech`). Embedded into `/api/tts`, embed speech, live-call replies,
  persona video replies and Presenter jobs before lip-sync. Records are removed with renders,
  conversations, voice revocation and persona deletion.
- **Signed provenance manifest (`services/provenance.py`):** manifests now include `format`,
  `version`, `content_id`, `consent_id`, `content` (`type`, `id`, `sha256`), `layers`
  (visible mark, audio watermark token/scheme, manifest signature info, C2PA reference note) and
  C2PA-shaped `assertions` (`c2pa.actions`, `avatar.ai_disclosure`, `avatar.consent`,
  `avatar.audit`). Signed with HMAC-SHA256 using a per-install key at `~/.avatar/provenance.key`
  (`signature: {alg, key_id, value}`); verification is local to the issuing instance.
  Presenter renders are packaged with the signed manifest in a top-level ISO BMFF `uuid` box
  (`avatar-prov-v1`); persona video replies also carry it.
- **Verification API + public page:** `POST /api/verify` (public in accounts mode) accepts an
  MP4 (verifies embedded manifest signature + content hash, ignoring/tampering with bytes) or a
  WAV (extracts watermark and looks up the registered token). Returns `{verified, kind, label,
  content_type, content_id, signature_valid, hash_valid, reasons, manifest}`; never exposes
  contents of an invalid signature. Web route `/verify` (`VerifyPage.tsx`): upload MP4/WAV and
  inspect label, layers, consent ID, render info, audit chain and download the manifest.
  Presenter queue cards gain a **Manifest** download button and the result view links to
  **Verify export**.
- **Docs/tests:** CHANGELOG/README; tests in `backend/tests/test_export_provenance.py` (WAV
  roundtrip/scale/noise/stereo/limits; TTS watermark + verify; video manifest/signature/hash/
  tamper; Presenter queue layering and provenance; public verify in accounts mode) and
  `worker/tests/test_lipsync.py` (ffmpeg drawtext burn-in when available). Existing tests that
  asserted the raw MP4 suffix were updated for the appended provenance box.

### Added — Candidate facts with Accept / Edit / Forget (plan C2)

- New `memory_candidates` table and `services.memory.propose_memories` / `accept_candidate`:
  automatic extraction from companion/coach chats now proposes facts as pending candidates
  instead of saving them directly. Candidates are deduplicated against existing memories and
  other pending proposals, capped at 20 pending per persona, and store the source quote,
  conversation ID and message ID. Setting `AVATAR_MEMORY_PROPOSALS=false` restores legacy direct
  auto-save; `AVATAR_AUTO_MEMORY=false` still disables extraction entirely.
- API: `GET /api/personas/{id}/memory-candidates` (pending only), `POST .../memory-candidates/{cid}
  /accept` (optional `{content}` edit; creates a memory with `source_type="auto"` provenance,
  links to an existing identical memory instead of duplicating, 409 if already resolved, 422 on
  blank edit), `DELETE .../memory-candidates/{cid}` (forget without saving). Audit events
  `memory_candidates_proposed` (count only), `memory_candidate_accepted` (characters/edited flag)
  and `memory_candidate_dismissed` never include fact text. `/api/meta` exposes
  `capabilities.memory_proposals`; data summary includes pending candidate count.
- Privacy: "Forget all memories", scoped forget `memories`, conversation deletion/forget, visitor
  channel cleanup and persona deletion all remove pending/resolved candidates; forget receipts
  report `memory_candidates` when present.
- Studio: Persona studio shows a **Proposed from chats** review block above the memory list with
  each proposal's text, timestamp and source quote, plus **Accept**, **Edit** → **Accept edited**
  and **Forget** buttons; accepted facts appear in the memory list immediately. Privacy modal
  mentions pending proposals in the memories scope.
- Tests in `backend/tests/test_memory_candidates.py`; existing auto-save provenance test pins
  `memory_proposals=False`.

### Added — Emotion/gesture side-channel for replies, speech and avatar presence (plan D7, first slice)

- `services/sidechannel.py`: the model may append at most one hidden directive
  `[[avatar_state:{"emotion":"warm","intensity":0.6,"gesture":"smile","pause":300}]]` to a reply.
  Every directive (including malformed or repeated ones) is stripped before the reply is stored,
  shown or spoken; the parsed delivery is validated against small allowlists (`emotions`:
  neutral/warm/happy/playful/calm/concerned/serious/excited/sad; `gestures`: none/smile/nod/wave/
  lean_in/think/tilt; intensity 0–1; pause 0–3000 ms) and falls back to neutral/none with no pause.
  An inner `text` field is used only when the visible reply would otherwise be empty.
- `messages` table gains additive columns `emotion`, `intensity`, `gesture`, `pause_ms` (SQLite
  light migration for existing databases); `MessageRead` exposes them with neutral defaults.
- Chat orchestration (regular chat, vision `send_message`, openJiuwen assistant turns, approval
  follow-ups, live call and embed chat) appends a short delivery prompt and persists the stripped
  reply with its metadata; side-channel never leaks into transcripts, memory extraction or TTS.
- Voice style mapping: emotion + intensity become a short TTS style instruction (e.g. “Speak
  happily with a bright smile, with pronounced expression.”) sent as `instruct` on `POST /api/tts`
  and video replies (`/api/personas/{id}/video`); neutral sends no instruction. The worker accepts
  and validates `instruct` (≤240 chars) and forwards it to Qwen3-TTS `generate_custom_voice` for
  preset voices (cloned voices ignore it). Live call replies include the delivery fields and use
  the same style instruction.
- Studio: the presence card shows the last reply’s mood/gesture chip and emotion-tinted glow, small
  gesture animations (`nod`, `wave`, `smile`, `lean_in`, `think`, `tilt`), a subtle idle gaze
  drift, breathing portrait and periodic blink (disabled while speaking and by reduced-motion);
  speech waits for the reply’s `pause` before starting; **▶ Video reply** forwards the message mood;
  each assistant message shows a small mood tag; live-call captions show the same tag. Calm mode
  still hides the presence panel entirely.
- Tests in `backend/tests/test_sidechannel.py`, an agent-side test in
  `tests/test_openjiuwen_agent.py`, and worker `instruct` forwarding/validation tests in
  `worker/tests/test_worker_api.py`.

### Added — Local task centre with reminders and approval-gated `set_reminder` tool (plan B6, first slice)

- `background_tasks` table and `services/tasks.py` (`TaskScheduler` daemon polling SQLite, plus
  synchronous `process_due`): due reminders are marked `done`, recorded as metadata-only
  `reminder_due` audit events and surfaced until acknowledged; scheduler starts on boot when
  scheduled tasks exist and on new task creation.
- Task API: `GET /api/tasks` (filter by status/persona), `GET /api/tasks/notifications` (due,
  unacknowledged reminders), `POST /api/tasks` (`{title, due_at, persona_id?, conversation_id?}`;
  validates persona/conversation ownership), `POST /api/tasks/{id}/acknowledge`,
  `DELETE /api/tasks/{id}` (cancel scheduled only). Audit: `task_created`, `task_cancelled`,
  `task_acknowledged`, `reminder_due`.
- openJiuwen tool **`set_reminder(text, minutes)`** (`risk=confirm`, approval required via the
  existing confirmation rail; 1–10080 minutes; defaults 30): approving creates a scheduled
  reminder linked to the conversation/persona; declining creates nothing; durable post-restart
  recovery supported; TOOLS_PROMPT/policy/docs updated.
- Studio: **Tasks** header button opens the task centre (create reminder with title + local
  datetime, list scheduled/due/cancelled, cancel or dismiss); due reminders appear as a banner
  above the chat (auto-refreshed after approvals and every 15 s) with **Dismiss** (acknowledge).
- Tests in `backend/tests/test_tasks.py` and new agent-tool tests in
  `tests/test_openjiuwen_agent.py`.

### Added — Visitor-channel page abilities with approval (plan E1 / B5, first slice)

- `channels.abilities` (JSON list, additive SQLite column migration): up to 10 host-page actions
  per channel with validated slug names, descriptions and `approval_required` (default true);
  exposed read-only via `/api/channels` and `/api/embed/{token}/config`.
- Embed chat: when abilities exist the model prompt advertises them and allows one directive
  `[[avatar_ability:{"name":"…","arguments":{…}}]]`; the backend strips directives from the
  displayed/stored reply and returns only validated `ability_call` objects for configured ability
  names (unknown names/malformed JSON ignored, non-object arguments normalised to `{}`). The
  server never executes page abilities.
- `<avatar-stage>` widget: `registerAbility(name, handler)` / `unregisterAbility(name)`, inline
  **Allow this page action?** approval card (Allow once / Decline) for actions marked
  `approval_required`, auto-run for non-approval abilities, status line and `avatar:ability`
  event with result/error; safe error handling; `avatar:reply` now also carries `abilityCall`.
- Studio Channels modal: "Page abilities (optional JSON)" field with validation errors and ability
  count in the channel metadata; docs in `docs/integrations/embed.md`; tests in
  `backend/tests/test_channels.py` (schema limits, config, directive parsing/stripping, stored
  transcript cleanup, unknown/malformed calls, channel without abilities).

### Added — Presenter draft from a public URL or pasted notes (plan D4, first slice)

- `services/web_extract.py`: hardened source fetching — only `http`/`https`, no embedded
  credentials, hostnames must resolve exclusively to global unicast addresses (loopback, private,
  link-local, multicast and reserved ranges are refused), redirects followed manually up to 3
  hops with the same validation, 1.5 MB body cap, HTML (`text/html`, `application/xhtml+xml`) or
  plain-text only, boilerplate stripping (script/style/nav/header/footer/aside/form/svg…) with
  title extraction, readable text capped at 6000 chars, `AVATAR_EGRESS_ALLOWLIST` enforced and a
  metadata-only `egress_sent` receipt with `component="web_fetch"`, `purpose="presenter_source"`.
- `POST /api/presenter/from-source` (`{persona_id, url? | text?, style?}`): turns a fetched page
  or pasted notes into a short speakable presenter script using the configured LLM and chosen
  script style; source material is always wrapped as `<source_material>` untrusted reference text
  (prompt-injection screened; flagged sources log `injection_detected` and add the injection
  addendum); audit `presenter_source_imported` records only host, character count and flagged
  flag. Exactly one of `url`/`text` is required; fetch/validation errors → 400, empty/failed model
  replies → 502.
- Studio Presenter modal: **Draft from a public URL or notes** input + **Draft from source**
  button (URL detected by `http(s)://`, otherwise treated as pasted notes), replaces the script
  editor content and resets language override; safe error display.
- Tests in `backend/tests/test_presenter_source.py`; CHANGELOG/README updated.

### Added — Presenter dubbing: translate scripts into 19 speakable languages (plan D5, first slice)

- `POST /api/presenter/translate` (`{persona_id, text, target_language, glossary?}`) translates a
  presenter script with the configured LLM into a speakable target language: enforces language
  codes (`ru`, `zh`, `es-MX`, …), keeps names/numbers/tone, preserves paragraph breaks, applies an
  optional `source = translation` glossary (newline/semicolon separated, up to 40 entries),
  includes persona guidance, returns `{text, target_language}` (≤ 2000 chars) and records a
  metadata-only `presenter_translated` audit event. Empty/failed model replies map to 502.
- Studio Presenter modal: **Dub / translate into** selector (19 languages Qwen3-TTS can speak,
  including Russian, English, Mandarin, Spanish, French, German, Japanese, Korean, Arabic, Hindi…),
  optional glossary input, **Translate script** button. The chosen language is remembered and used
  for direct renders and queued/batch clips (with a note + "Use automatic language" reset), so a
  persona's own or cloned voice and lip-sync can produce translated clips.
- Docs/README Presenter highlights updated; tests in `backend/tests/test_dub.py`.

### Added — Data & privacy controls with scoped deletion and receipts (plan J19 / F5 / F1)

- `GET /api/personas/{id}/data-summary`: content-free counts and byte sizes per deletable scope —
  conversations, messages, memories, renders + render bytes, active share links, visitor channels,
  coach sessions, pending approvals, photo/voice sample bytes and voice consent status.
- `POST /api/personas/{id}/forget` with `{scopes: ["memories" | "conversations" | "renders" |
  "voice" | "shares"]}` deletes exactly those scopes and returns a timestamped receipt
  (`receipt_id`, scopes, deleted counts). Voice revocation marks consent records revoked, deletes
  the sample and any clips rendered with the persona's voice; conversations scope also removes
  visitor-channel chats, messages, summaries, scorecards, pending approvals and chat share links;
  renders scope deletes clip files and clip share links. Audit records a metadata-only
  `data_forgotten` event (scopes, counts, receipt id) plus `consent_revoked` when applicable.
- Studio **Privacy** modal (header button): per-scope cards with counts/sizes, plain-language
  consequences, two-step confirmation, live summary refresh and downloadable deletion receipts;
  parent studio state refreshes persona, conversations and clears the active chat when it was
  deleted. Docs/README privacy section updated; tests in `backend/tests/test_privacy.py`.

### Added — CycloneDX SBOM generator and CI artifact (plan G2 / G7)

- `scripts/generate_sbom.py` builds a CycloneDX 1.5 JSON SBOM: declared Python dependencies from
  `backend/pyproject.toml` and `worker/pyproject.toml` (optionally replacing constraints with
  installed versions and adding every installed distribution via `--include-installed`), the full
  resolved npm tree from `web/package-lock.json` (prod/dev/optional properties), and external
  engines/model weights/binaries with licence notes (Qwen3-TTS, Whisper large-v3, MuseTalk 1.5,
  FFmpeg static, openJiuwen).
- CI job `sbom` installs backend runtime deps, generates the SBOM and uploads it as the
  `avatar-sbom` artifact; a local run produced 222 components (14 Python, 203 npm, 5 external).
  The v0.1.0 SBOM is also attached to the GitHub release.
- `THIRD_PARTY_NOTICES.md` cross-references the generator; no new runtime dependencies.

### Added — `search_notes` and approval-gated `delete_note` agent tools (plan B3 / B5)

- New safe read-only tool `search_notes(query, limit?)`: case-insensitive, all-terms search over
  `~/.avatar/notes/note-*.md` with newest-first results (1–10) and short excerpts; runs without
  approval; validated/bounded query; output passes the injection guard.
- New dangerous tool `delete_note(file)`: removes one local `note-*.md` file only after explicit
  on-screen approval via the confirmation rail; policy enforces the note filename pattern, the
  handler resolves paths inside the notes directory (traversal rejected) and records a
  `tool_executed` audit event. Not user-editable; durable post-restart recovery supported;
  `risk=dangerous` makes the studio approval card show **high risk**.
- TOOLS_PROMPT, tool allowlist defaults (`AVATAR_ALLOWED_TOOLS`), UI assistant starter suggestion
  and docs updated (`docs/integrations/openjiuwen.md`); tests in `tests/test_openjiuwen_agent.py`
  (safe search flow + snippets, decline keeps file, approve deletes file + audit, invalid/path
  traversal rejected).

### Added — "Look at this" one-shot vision with explicit consent (plan A5 / F4)

- `services/vision.py` (`VisionClient`): OpenAI-compatible vision request to
  `/chat/completions` with a `data:` image URL. Configured by `AVATAR_VISION_MODEL` (optional
  `AVATAR_VISION_BASE_URL` / `AVATAR_VISION_API_KEY`, falling back to the LLM credentials;
  `AVATAR_VISION_TIMEOUT_SECONDS`). Offline mock provider returns a clearly-labelled placeholder
  description. Requests respect `AVATAR_EGRESS_ALLOWLIST` and write an `egress_sent` receipt with
  `component="vision"`; `/api/meta` exposes `capabilities.vision`.
- `POST /api/conversations/{id}/look` (multipart `image`, `prompt`, `consent`): accepts one
  JPEG/PNG/WebP ≤ 8 MB for a single turn, requires explicit consent (`400` without it), validates
  type/size (`415`/`413`), returns `ChatResponse`, and **never writes the image bytes to disk or
  the database**. The vision description is always wrapped as untrusted data and screened by the
  prompt-injection guard (`injection_detected` source `vision`, extra injection addendum); crisis
  keywords in the prompt reuse the support card; audit logs a metadata-only `image_shared` event
  (content type, byte count, vision model, flagged flag).
- Studio: **Look** button in the composer opens a one-image panel with thumbnail preview, the
  explicit consent checkbox, editable prompt and a persistent red **"Sharing one image — sent once
  for this request, never stored"** indicator; **Look at this** sends once and auto-stops sharing
  (panel clears), **Stop sharing** cancels; safe errors for missing vision model/unavailable
  provider. Button is hidden when no vision model is configured (except offline mock mode).
- `.env.example` vision settings; README privacy note; tests in `backend/tests/test_vision.py`.

### Added — `avatar doctor` diagnostics and VRAM preflight (plan G1)

- New `avatar doctor [--json] [--no-probe]` CLI command and `GET /api/doctor?probe=true|false`
  diagnostics endpoint. Checks: runtime/Python, writable home, free disk space, SQLite
  readability, LLM provider configuration and egress allowlist, accounts mode/owner/rate-limit
  settings, GPU worker `/health` (token auth, capabilities, model states; fails if configured but
  unreachable), optional JiuwenSwarm reachability, and an `nvidia-smi` GPU preflight with a VRAM
  guide (~10 GB voice-only, ~17 GB voice + lip-sync). Human-readable output with
  `[ok]/[warn]/[fail]/[skip]` or JSON; exit code 1 only when a check fails.
- README "Check your setup" section and `install.ps1` hint; tests in
  `backend/tests/test_doctor.py` (mock local report, worker+LLM ok via mock transport,
  unreachable worker/lipsync missing/egress blocked, accounts warnings, API + CLI JSON).

### Added — Opt-in voice replies in visitor channels (plan E1 extension)

- `channels.voice_enabled` (default `false`; additive SQLite column migration for existing
  databases) and `POST /api/embed/{token}/speech` (`{text}` ≤ 1000 chars → `audio/wav`) using the
  persona's configured preset/consented voice via the GPU worker. Origin-guarded, rate-limited,
  returns 403 when voice is disabled and 503 when the worker is unavailable.
- `GET /api/embed/{token}/config` now sets `features.voice` from the channel flag; the
  `<avatar-stage>` widget renders **▶ Speak / ■ Stop** buttons on assistant messages when voice is
  enabled (one clip at a time, stops on close/reset/new message, safe error display).
- Studio **Channels** modal: "Speak replies aloud" checkbox when creating, per-channel
  Enable/Disable voice action and voice status in the metadata; docs updated in
  `docs/integrations/embed.md`; tests in `backend/tests/test_channels.py`.

### Added — Prompt-injection screening and egress receipts/allowlist (plan B13 / B14)

- `services/injection_guard.py`: heuristic en/ru/zh prompt-injection screen (instruction override,
  system-prompt extraction, jailbreak/role override, secret exfiltration, hidden instructions,
  special model tokens). Flagged text is wrapped as clearly delimited untrusted data; helper
  `guard_tool_payload` scans tool result strings, wraps flagged values and writes metadata-only
  `injection_detected` audit events (patterns + SHA-256, never the text).
- Public visitor channels always add an embed safety addendum (anonymous visitor, never reveal
  instructions/memories/keys); flagged visitor messages additionally receive the injection
  addendum and log `injection_detected` with `source=embed_message`, channel id and patterns.
- Agent tool outputs (`get_current_time`, `save_note`) pass through the tool-output guard.
- `AVATAR_EGRESS_ALLOWLIST` (comma-separated hosts, `*.example.com` wildcards) acts as a kill
  switch for cloud LLM and JiuwenSwarm calls; blocked calls raise safe errors before any request.
  Every attempted LLM/swarm request appends a metadata-only `egress_sent` receipt to the audit
  chain (component, host, character count, purpose, redacted flag).
- `GET /api/egress/policy` returns configured destinations, allowlist, redaction flag and recent
  receipts; the studio **Audit** modal shows an **Outbound connections** panel with destinations,
  allowlist state and latest receipts.
- Docs: `docs/integrations/embed.md`; tests in `backend/tests/test_injection_egress.py`.

### Added — Portable persona cards and safe Character Card import (plan D6 / J29)

- `GET /api/personas/{id}/export?include_memories=true|false` downloads an `avatar-persona` v1
  JSON card with configuration, flags (`has_photo`, `has_custom_voice`) and optional memories
  (content, source type, quote). Photos, voice samples, ids and media never leave the server.
- `POST /api/personas/import` imports an Avatar card **or** a Character Card V2/V3 JSON
  (`chara_card_v2`/`chara_card_v3`) as untrusted data into a new persona: fresh id, `is_preset`
  forced false, strict field limits, mode/voice-id normalization, up to 200 deduped memories with
  provenance, unknown fields ignored. Character Cards keep only `name`, `description` and
  `personality`; their own `system_prompt`, greetings, lorebook, regex/extensions, assets and tool
  grants are stripped. Metadata-only audit event `persona_imported`.
- Studio: **Personas → Import** modal with JSON file/paste, live preview (kind, name, mode,
  memories, what is kept/stripped) and import action; **Edit persona → Export card** downloads the
  card. Docs: [`docs/integrations/persona-cards.md`](docs/integrations/persona-cards.md); tests in
  `backend/tests/test_persona_cards.py`.

### Added — Wellbeing guardrails, Real talk and opt-in cloud redaction (plan J21 / J22 / J23 / C6)

- **Crisis support flow (J21):** a narrow, multilingual (en/ru/zh) phrase screen detects explicit
  self-harm/crisis messages; the reply receives a safety prompt addendum (warm brief
  acknowledgement, no diagnosis/role-play, encourage local crisis/emergency contact), and the chat
  response returns a localized `safety` support card (title, message + helplines: 988 US/Canada,
  Samaritans 116 123, China 12356, Russia 112 / 8-800-2000-122, findahelpline.com) rendered in the
  studio with an "I'm safe right now" dismiss. The event `crisis_support_shown` is logged without
  message text; auto-memory extraction and agent tool runs are skipped for that turn. Live calls
  add the same safety addendum to the reply prompt. The screen is a conservative keyword aid, not
  a clinical assessment or a replacement for emergency services.
- **Real talk / out-of-character switch (J22):** companion and coach chats have a **Real talk**
  toggle (sent as `out_of_character: true`) that instructs the model to step out of role, speak
  plainly as an AI, avoid guilt/exclusivity/pressure and accept a goodbye or stop request in one
  step. The composer hint shows when Real talk is on.
- **2-hour companion break reminder (J23):** after two hours of continuous companion/coach chat a
  non-blocking banner suggests a break (localized en/ru/zh) with **Take a break** / **Keep going**
  actions; no streaks or guilt mechanics.
- **Opt-in cloud redaction (C6):** `AVATAR_REDACT_CLOUD=true` redacts obvious API keys/tokens and
  Luhn-valid payment-card numbers from copies sent to external OpenAI-compatible providers; the
  locally stored transcript is unchanged and mock/Ollama providers are untouched.
- Docs/UI copy updated in README privacy section; tests in `backend/tests/test_safety.py`.

### Added — Visitor channels and `<avatar-stage>` web component (plan E1, first slice)

- New `channels` and `embed_sessions` tables with owner APIs `GET/POST /api/channels`,
  `PATCH/DELETE /api/channels/{id}` (list/create/edit/pause/delete, random channel token,
  optional `allowed_origins` with wildcard support). Deleting a channel removes its visitor
  sessions and conversations; deleting a persona cleans up channels too. `EmbedCorsMiddleware`
  provides scoped CORS/preflight headers for `/api/embed/*` based on the channel allowlist.
- Public widget API (account-free even in `accounts` auth mode, still rate-limited):
  `GET /api/embed/{token}/config` (safe presentation fields only — no prompts/keys/memory) and
  `POST /api/embed/{token}/chat` (text-only turn, anonymous persistent `session_id`, origin guard,
  visitor-titled conversation `Visitor · <channel>`, AI-generated label, no tools/voice/auto-memory).
- `web/public/embed.js`: dependency-free `<avatar-stage token="…" base-url="…" standalone>`
  custom element (Shadow DOM, night-studio styling, floating launcher or inline panel, session
  continuity in `sessionStorage`, methods `open/close/reset/ask`, events `avatar:ready/open/close/
  state/reply/error`, accessible live regions and keyboard submit).
- Studio **Channels** modal: create/pause/delete channels, copy the embed snippet, open the
  hosted page; new `/embed/:token` page mounts the standalone widget. SPA fallback routes for
  `/share/{token}` and `/embed/{token}` now serve `index.html` on direct load.
- Docs: [`docs/integrations/embed.md`](docs/integrations/embed.md); backend tests in
  `backend/tests/test_channels.py`.

### Added — Rolling conversation summary for long chats (plan C3)

- When a conversation exceeds `AVATAR_CONTEXT_MESSAGES`, older turns are compacted into a rolling
  `conversation_summaries` record (previous summary + newly aged-out messages, max ~120 words) and
  injected into the system prompt as "Summary of earlier conversation"; only the most recent
  `context_messages` turns are sent verbatim, keeping token usage bounded. Best-effort: a failed
  summarization keeps the previous summary and never blocks a reply; mock-provider chats skip
  summarization. Summaries are deleted with their conversation/persona and covered by tests
  (`tests/test_summary.py`).

### Added — Calm (low-stimulus) mode and accessibility semantics (plan J1 / J4 / J9)

- **Calm mode** toggle in the studio header (persisted in `localStorage`): hides the avatar
  presence picture and animations while keeping text and voice replies; a short note explains the
  mode. `prefers-reduced-motion` styling continues to disable animations globally.
- Status badge is a polite live region (`role="status" aria-live="polite" aria-atomic="true"`);
  the transcript is annotated as a `role="log"` region; live-call captions add a screen-reader-only
  polite region for the latest caption alongside the already-live call state.
- Desktop/mobile CSS keeps calm mode single-column; existing 24 px minimum target and focus-visible
  outlines remain in force.

### Added — Consent vault and "How this was made" provenance panel (plan F1 / F2 / J18)

- `consent_records` table stores voice-cloning consent evidence: subject attestation text, scopes
  (`tts`, `lipsync`, `presenter`), sample SHA-256, evidence hash, creation/expiry/revocation times;
  a new voice upload revokes the previous active consent record, and revocation is auditable
  (`consent_granted` / `consent_revoked` events, no sample bytes in the audit log).
- Revoking a custom voice now also deletes the persona's rendered clips, their files and render
  share links, removes the voice sample/metadata, and keeps the consent evidence marked revoked;
  expired consent is automatically ignored (preset voice is used instead of an expired clone).
- `GET /api/personas/{id}/provenance` and `GET /api/presenter/jobs/{id}/provenance` return a
  downloadable manifest: AI label, app version, persona, photo SHA-256, voice type + consent
  evidence, model/processing descriptions, memory/render/share counts, tool risk tiers, and audit
  chain verification + tail hash. Render manifests add job id, title, script SHA-256 and length.
- Studio: the **AI** badge is now a **“AI · How this was made”** button opening a provenance panel
  (AI label, voice consent details or preset voice, face/media hashes, models, audit verification)
  with a **Download manifest (.json)** action.

### Added — Memory provenance and control (plan C1 / C5)

- `memory_provenance` table records where each memory came from: source type (`manual`, `auto`,
  `chat`), a quote from the source message, and optional conversation/message ids. Existing
  memories without provenance serialise as manual notes with empty quote.
- Auto-memory extraction now stores the quote and conversation/message ids for every extracted
  fact; `MemoryRead` exposes `source_type`, `source_quote`, `conversation_id`, `message_id`.
- Studio persona editor shows provenance under each memory ("Learned from chat … — quote"),
  supports inline editing (`PATCH /api/personas/{id}/memories/{memory_id}`) and a two-step
  "Forget all memories" action (`DELETE /api/personas/{id}/memories`).
- Chat user messages have a **＋ Remember this** action (`POST
  /api/conversations/{id}/messages/{message_id}/remember`) that saves the message with its source
  quote and message id (idempotent for identical memories).
- Audit events `memory_added`, `memory_edited`, `memory_deleted`, `memories_cleared` (metadata
  only, no memory text); `/api/meta` capabilities expose `auto_memory`.

## [0.1.0] - 2026-12-19

### Added

- Foundation milestone for the new Avatar product: private, self-hosted embodied AI agents.
- FastAPI backend with SQLite storage, settings via `AVATAR_*`, and `avatar serve` CLI.
- Persona library with four built-in modes (companion, coach, assistant, presenter), custom
  personas, memory notes, conversations, messages, and safe custom photo uploads.
- Provider layer: deterministic offline `mock`, OpenAI-compatible endpoints, and Ollama.
- Responsive React studio with a new night-studio visual identity, persona switcher, chat,
  persona creation modal, and mobile layout.
- Apache-2.0 license, architecture/roadmap/security docs, foundation ADR, tests and CI.

### Added in M1 audio slice

- Separate GPU worker (`worker/`) with token-protected FastAPI service, health/voices/TTS/STT
  endpoints, lazy model loading and serialized GPU access.
- Speech recognition with faster-whisper `large-v3` on GPU; direct PyAV decoding for browser
  WebM/Opus uploads; auto language detection.
- Speech synthesis with Qwen3-TTS CustomVoice (`1.7B`, 10 languages, 9 preset voices); other
  local TTS engines were evaluated and set aside after weaker Russian/Chinese output.
- API proxy endpoints `/api/voice/status`, `/api/tts`, `/api/stt`; `/api/meta` voice capabilities.
- Studio: spoken replies with Voice on/off toggle, speaking status, mic recording and transcript
  editing; mock/real provider and mobile layout preserved.
- Deployment scripts `deploy/avatar-worker-start.sh` and `deploy/avatar-api-start.sh` with CUDA
  library path setup; public demo behind Basic Auth on the H100 server.
- Worker tests and CI job; end-to-end verification in English, Russian and Chinese.
- Optional model preload at worker startup (`AVATAR_WORKER_PRELOAD=1`).
- MuseTalk 1.5 lip-sync integration: `deploy/setup-musetalk.sh`, worker `POST /v1/lipsync`,
  API `POST /api/personas/{id}/video`, and studio `Video reply` playback for personas with a
  custom photo (verified end-to-end on the H100 server, ~20–25 s per short reply). Playback now
  returns to the persona photo when finished or on error.
- Consented voice cloning: `POST/DELETE /api/personas/{id}/voice`, local STT transcription of the
  sample, consent metadata, Qwen3-TTS Base voice clone in worker `/v1/tts` via `reference_audio` +
  `reference_text`, used by TTS and video replies. Verified end-to-end in Russian.
- Voice selector for presets: worker `/v1/voices` (9 Qwen3 voices, male and female) proxied as
  `GET /api/voices`; selectable in the persona creator and studio header; per-persona `voice_id`
  used for TTS and video.
- Chunked speech playlist with prefetch and honest `Synthesizing voice…` / `Speaking…` states;
  fixes long silence on long LLM replies and keeps the composer responsive while speaking.
- User-facing persona type cards (Just talk, Practice & feedback, Get a task done, Speak or
  present) replacing internal mode names in the creator.
- Presenter studio modal: edit a script (seeded from the latest reply), pick a preset voice, render
  a lip-synced MP4 on the GPU worker, preview it and download the file.
- Hosted UI badge now reads "Self-hosted demo" on public hosts and "Local studio" only on
  localhost/127.0.0.1, with a tooltip explaining where data lives.
- Persona editor modal: edit name/tagline/mode/language/instructions/voice, replace photo,
  add/replace/remove custom voice sample, manage memory notes (list/add/delete), delete persona
  with inline confirmation.
- Mode-aware empty-conversation suggestions for companion, coach, assistant and presenter.
- Video replies now cross-fade back to the original photo (360 ms) instead of jumping.
- Presenter AI polish: `POST /api/presenter/draft` rewrites a brief or rough script into 2–5
  speakable sentences using the configured LLM; `✦ Polish with AI` button in Presenter studio.
- Persistent MuseTalk 1.5 renderer server (`deploy/musetalk_server.py`,
  `deploy/avatar-musetalk-start.sh`): models load once at startup, faces are prepared/cached by
  SHA-256, renders are serialized. Worker calls it via `AVATAR_WORKER_MUSETALK_SERVER_URL` (with
  subprocess fallback). Live H100 measurement: short video reply ~13 s (down from ~24 s).
- openJiuwen assistant mode wired in: real `ReActAgent` with `get_current_time` and `save_note`
  tools, `ConfirmInterruptRail` approval flow, dedicated asyncio loop, `/approvals` API and studio
  Approve/Decline card. Optional `agent` extra (`pip install -e ".[agent]"`); scripted real-runtime
  tests + `openjiuwen-contract` CI job. Verified live with DeepSeek; approval required and honoured.
- Saved notes viewer modal in the studio (`Notes` button, `GET /api/notes`, `DELETE /api/notes/{id}`)
  with safe filename validation; assistant starter prompts now include tool examples.
- Approval hardening: configurable TTL (`AVATAR_APPROVAL_TTL_SECONDS`, default 600 s) with
  expiry error and `expires_at` in the approval card; hash-chained append-only audit log
  (`~/.avatar/audit.jsonl`, `AuditLog.verify()`, `GET /api/audit`) recording approval request,
  resolution, expiry and executed tool metadata (no note content); AI badge in the presence footer;
  tests cover hash-chain tamper detection and approval expiry.
- Automatic companion/coach memory extraction (`backend/src/avatar/services/memory.py`): after a real
  LLM reply, a background task extracts up to 2 durable facts, dedupes them against existing
  memories, caps at 40 per persona, and stores them for review/edit/delete in the persona editor.
  Skips mock providers, assistant/presenter modes and `AVATAR_AUTO_MEMORY=false`; never blocks or
  breaks chat. Tests cover parsing, extraction, dedupe and mode gating.
- README rewritten user-first with a new night-studio hero banner, presentation diagram and real
  persona-studio screenshot; architecture/integration docs refreshed for Qwen3-TTS, MuseTalk server,
  openJiuwen agent mode and consent-based cloning.
- `Edit persona` modal, memory notes management, mode-aware starters and per-mode suggestion
  cards; `/api/voices` preset list for male/female voice selection.

### Added in v0.1.0 release (M1–M4 completion)

- **Live call mode:** WebSocket streaming of PCM16 16 kHz audio with server energy VAD, speech
  recognition, LLM reply and synthesized audio; speaking or thinking turns are cancelled by
  barge-in, interrupted turns leave no conversation trace, audio-first playback with live
  captions, mute and "talk to interrupt". Configurable via `AVATAR_LIVE_*` settings. (A full
  WebRTC media gateway with TURN/ICE remains on the roadmap in `docs/plan.md`.)
- **Presenter studio:** seven script styles, SRT/WebVTT subtitle export, sequential background
  render queue (`/api/presenter/jobs`, `/batch`), polling job list with download/share/remove and
  batch scripts separated by `---`.
- **Coach mode:** five built-in scenarios (café order, directions, interview, hard conversation,
  pitch) with opening lines, starters and rubrics; `POST /api/coach/conversations/{id}/feedback`
  returns evidence-quoted scorecards (with a deterministic fallback when a model returns non-JSON)
  and `GET /api/coach/sessions` exposes progress history. Scenario prompts are injected into
  coach chat turns.
- **Conversation export:** Markdown, plain text and JSON downloads with AI-generated label.
- **Share links:** read-only `/share/:token` pages for conversations and rendered clips with
  optional password (PBKDF2), expiry, max views, revoke, and an AI-generated label; presenter
  queue items can be shared from the studio.
- **Persona studio polish:** client-side photo validation (type, 8 MB cap, minimum 200×200 px)
  with in-browser square crop, in-browser voice sample recording (MediaRecorder) and voice
  preview for both preset and custom voices.
- **PWA / mobile:** web manifest, generated maskable icons and apple-touch-icon, service worker
  offline app shell (API never cached), safe-area layout, install prompt in the rail,
  offline/online banner, `prefers-reduced-motion` support.
- **Durable approvals and tool policy:** `approval_records` table lets pending approvals survive
  API restarts (policy-checked tool recovery for `save_note`); editable arguments before approval
  via a custom confirmation rail; risk tiers (`safe` / `confirm`), tool allowlist
  (`AVATAR_ALLOWED_TOOLS`), expiry (`AVATAR_APPROVAL_TTL_SECONDS`); audit UI modal showing the
  hash-chained log (`GET /api/audit`).
- **JiuwenSwarm bridge:** opt-in `/api/swarm/status` and `/api/swarm/chat` forwarding to a
  separately operated JiuwenSwarm service's OpenAI-compatible endpoint, metadata-only
  `swarm_forwarded` audit event, documented contract in `docs/integrations/openjiuwen.md`.
- **Hosted mode:** optional accounts (`AVATAR_AUTH_MODE=accounts`) with PBKDF2-SHA256 password
  hashing, HttpOnly/SameSite/Secure cookie sessions, owner bootstrap and registration switch;
  local mode remains account-free. Per-IP sliding-window rate limiter (`AVATAR_RATE_LIMIT_*`),
  `Retry-After` responses, health exempt.
- **Packaging & operations:** multi-stage `Dockerfile` serving API + web studio, `Dockerfile.worker`
  with optional extras, `docker-compose.yml` (`gpu` profile), Windows `install.ps1`, static web
  bundle and `avatar-runtime` wheel build instructions, `scripts/benchmark.py` plus
  `docs/benchmarks.md` (H100 NVL TTS/STT/video-reply numbers).
- **Trust, licensing & originality:** `THIRD_PARTY_NOTICES.md`, clean-room decision
  `docs/decisions/0002-clean-room-and-licensing.md`, `docs/positioning.md`,
  `scripts/check_originality.py` CI guard, `docs/security-review.md` threat model and dependency
  audit; presenter preset persona renamed to "Lyra" to avoid engine-name closeness.
- **Hero & docs:** owner-approved "A Room of Your Own" README hero baked as
  `docs/assets/banner-hero-v2.jpg` (plus 2× and 1280×640 social crops) with a real lip-synced
  speaking frame; research-backed `docs/plan.md`, refreshed architecture/openJiuwen docs and
  integration guide.

### Known follow-ups (tracked in `docs/plan.md`)

- WebRTC media gateway with TURN/ICE, streaming lip-sync frames and idle motion (A1, A2, A4).
- Richer JiuwenSwarm session observation/task monitoring (B6).
- Upgrade dev-only `pytest` to >=9.0.3 and track upstream fixes for transitive `filelock`/`orjson`
  advisories in the optional agent stack; app-level encryption at rest (F8).
- The long research backlog in `docs/plan.md` (consent vault, provenance/C2PA, memory screen, MCP,
  embeds, vertical packs, China compliance, etc.).
