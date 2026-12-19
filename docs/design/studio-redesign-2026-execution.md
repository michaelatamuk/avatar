# Avatar Studio redesign 2026 — executable slice plan

Companion to [`studio-redesign-2026.md`](studio-redesign-2026.md). The design document holds the
critique, audience map, journeys, IA and visual language; this file is the **execution
breakdown** — one checkbox per shippable slice, with IDs and exit gates.

The design document's roadmap section lists 36 phase-level epics. This plan expands them into
small slices (roughly one PR / 2–8 hours each) so progress is visible and each slice can be
verified on its own. Canonical tracking lives here; the epic list stays in the design document.

## How to use this plan

- **One checkbox = one slice.** A slice touches one concern, ships behind existing behavior, and
  leaves the app runnable. If a slice grows beyond ~1 day, split it rather than checking it off.
- **Order is the default dependency order**, not a hard rule inside a workstream. Do not start a
  slice that depends on an unchecked precondition.
- **Slice IDs** (`P0-01`, `P1-27`, `P2-14`, `P3-08`) are stable; reference them in commits
  (`feat(web): home launchpad (P1-26)`).
- **Status:** `[ ]` not started, `[x]` done. Update on merge.
- **Baseline branch:** all slices start after commit `aacaa4f`.
- Estimates below assume one full-stack developer; parallel work can compress wall-clock time.

### Global Definition of Done (applies to every slice)

A slice is done only when all of these hold where relevant:

1. **Code + states:** loading, empty, error, unavailable/disabled-with-reason and offline states are
   designed, not left to a spinner or a dead button.
2. **Copy:** user-facing wording follows the copy rules in `studio-redesign-2026.md` §11; no
   retired jargon (`Mock model`, `slice`, `milestone`, `FTS5`, `save_note`, `~/.avatar/notes`,
   `preflight`, `private embodied agents`, `zero telemetry` in primary UI).
3. **Trust invariants:** no new telemetry, no hidden egress, microphone/camera permission only
   after an explicit user action, voice consent and on-screen approval gates unchanged and
   covered by tests, human approval still required for side-effect tools.
4. **Accessibility:** keyboard reachable, visible focus, accessible name on icon-only controls,
   body text ≥15px and metadata ≥12px in new UI, focus managed for dialogs/menus, motion respects
   `prefers-reduced-motion` and Calm mode.
5. **Responsive:** checked at 1440×900 desktop, 390×844 mobile (360px minimum width); no
   horizontal overflow.
6. **Tests:** Vitest unit/component tests for new logic; backend pytest for touched endpoints;
   Playwright smoke for changed hero flows once harness exists (P0-01…P0-04).
7. **Gates:** `cd web && npm test && npm run build`; backend suite
   (`backend\.venv\Scripts\python.exe -m pytest backend/tests -q`); link check when docs change;
   `scripts/check_originality.py` before commit.
8. **Honesty:** never advertise or render a Studio/feature card before its UI exists; show
   `Available` / `Needs helper` / `Contract only` in Labs.
9. **Compatibility:** public URLs `/share/:token`, `/embed/:token`, `/verify`, `/kiosk`,
   `/overlay`, `/puppet`, `/traces`, `/accessibility` and existing `/api/*` contracts remain
   working unless a slice explicitly migrates them with tests.

### Verification commands

```powershell
# Frontend unit + build
cd web
npm test
npm run build

# End-to-end (after P0-03/P0-04)
npm run test:e2e

# Backend
backend\.venv\Scripts\python.exe -m pytest backend/tests -q

# Originality guard (repo root)
backend\.venv\Scripts\python.exe scripts\check_originality.py
```

---

## Phase 0 — Quick wins (target: ~3 weeks)

Outcome: the current app immediately stops reading like a developer console — one header, calm
mobile first viewport, honest copy, goal-first welcome, usable Presenter and inline coach
feedback — all without changing backend contracts.

### 0A Test harness and safety net (do first)

- [x] **P0-01** Add a jsdom test environment for component tests (Vitest config/project split) while keeping `format.test.ts` passing; add `@testing-library/react`, `@testing-library/user-event`, `jsdom` dev dependencies in `web/package.json`.
- [x] **P0-02** Add `web/src/test/fetchMock.ts` + `renderWithProviders` helper (mocked `fetch`, no network, cleanup between tests) and a smoke test rendering a component.
- [x] **P0-03** Add Playwright dev dependency, `web/playwright.config.ts` (desktop 1440×900 + mobile 390×844 projects, `vite preview` webServer) and `npm run test:e2e`.
- [x] **P0-04** Baseline Playwright smoke specs using `page.route` API mocks: app boots to studio, text turn sends, composer visible at 390px, Presenter opens; document how to run them.
- [x] **P0-05** Add typed fixtures in `web/src/test/fixtures.ts` for `Meta`, `Persona`, `Conversation`, `Message`, `RenderJob`, `SavedNote`, `CoachScenario`; reuse across component and e2e-style tests.

### 0B Header declutter and navigation hygiene

- [x] **P0-06** Write the header button inventory (current `.stage-header` controls → destination) as a table in `docs/subsystems/web-studio.md`; no JSX changes in this slice.
- [x] **P0-07** Build `OverflowMenu` primitive (`aria-haspopup="menu"`, arrow/Home/End navigation, Escape, outside-click close, focus return) + unit tests.
- [x] **P0-08** Reduce `.stage-header` to: persona name + role, contextual status line, one contextual primary action when relevant, and the `⋯` overflow; move "Edit persona" to clicking the persona name/card.
- [x] **P0-09** Populate `⋯` groups: **Persona** (Edit, Look, Memory, Voice), **Share & export** (Share, Export, Share link), **Tools & records** (Notes, Tasks, Channels, Privacy, Wellbeing, Audit, MCP, Analytics, Coach feedback until P0-54), **Help** (Tour until removed, About); each opens the existing modal unchanged for now.
- [x] **P0-10** Remove the duplicate header voice toggle; keep one speaker control with consistent SVG icon and `aria-label`/`aria-pressed` ("Spoken replies") next to the composer; delete the header `.voice-toggle` for voice.
- [x] **P0-11** Move Calm and Real talk into the conversation `⋯` room menu; show a one-line explanation when Real talk turns on; preserve existing state logic and reset behavior.
- [x] **P0-12** Mobile header: one row with persona switcher, contextual title and `⋯`; no pill cloud; verify 360/390px with no horizontal scroll.
- [x] **P0-13** Add header/menu CSS; remove toolbar-only `.edit-persona-button` rules once unused; Playwright asserts header height ≤64px desktop and mobile first viewport shows a message/composer.

### 0C Copy cleanup (retire developer language)

- [x] **P0-14** Replace `presenceCaption` slice/milestone text in `App.tsx` with honest state copy (ready / thinking / generating video / voice helper offline / demo model).
- [x] **P0-15** Build `DemoBanner` ("Demo model — replies are simulated. [Connect a real model]") and replace the `Mock model` provider label; show banner on fresh conversation and in provider menu.
- [x] **P0-16** Rewrite `NotesModal` user copy: remove `save_note` and `~/.avatar/notes`; explain notes are saved only after approval and where to manage them (temporary modal content).
- [x] **P0-17** Rewrite knowledge status copy in `PersonaEditorModal`: remove `hybrid SQLite FTS5`, `AVATAR_EMBEDDING_URL`; show "Keyword search · on this machine" / "Semantic search · on".
- [x] **P0-18** Replace rail tagline `private embodied agents` with `private persona studio`; align `web/index.html` title/meta and `web/public/manifest` wording.
- [x] **P0-19** Remove user-facing debug strings (mood tooltip "emotion side-channel", "delivery mood", "joy · wave") from message/presence chrome; keep data in state if needed for non-UI uses.
- [x] **P0-20** Sweep user-facing `preflight`, `agent reach`, `slice`, `milestone`, `zero telemetry` strings; rename "Check setup" to contextual "Go live"/"Set up"; keep technical terms only inside Details/Advanced.
- [x] **P0-21** Add a Vitest "copy lint" test scanning user-facing TSX literals in `web/src` for retired strings with an explicit allowlist (technical Details components and tests); fail on new occurrences.
- [x] **P0-22** Align `README.md` and `docs/subsystems/web-studio.md` wording with the new labels (demo model, persona studio) if any conflict appears.

### 0D Goal-first welcome and empty states

- [x] **P0-23** Build `WelcomePanel` ("What should your persona help you do first?") with four built paths (Practice, Present, Ask, Talk/Explore) and an expandable "How your data works" summary; no Studio cards for unbuilt packs.
- [x] **P0-24** Stop auto-opening `FirstRunTour`; render `WelcomePanel` inline when there is no conversation and the new flag `avatar.welcome.v1.done` is unset. No mic/camera checks in onboarding.
- [x] **P0-25** Wire each welcome path: Practice → Vera + coach scenario cards with focus on "Job interview"; Present → open Presenter with Course intro template (draft-only allowed); Ask → Atlas with knowledge panel focused; Talk/Explore → Nova text conversation with openers.
- [x] **P0-26** Audit `getUserMedia` calls and confirm every microphone/camera request happens only after explicit user action inside the relevant flow; add a test stubbing `getUserMedia` to assert no call on first load.
- [x] **P0-27** Replace `SUGGESTIONS_BY_MODE` capability demos ("What time is it?", "Save a note: Buy milk…") with job-oriented starters per persona.
- [x] **P0-28** Build `EmptyConversation` component (persona role line, three job openers, demo notice if mock, privacy line) and use it for all zero-message states.
- [x] **P0-29** Render the Presenter entry whenever a persona is active (remove the `lipsyncReady`-only condition); when unavailable, open the presenter with a setup notice instead of hiding it.
- [x] **P0-30** Presenter draft-only mode: with no photo/lip-sync worker, allow drafting, polishing, saving scripts and downloading subtitles; replace preview/render controls with an explanatory card and link to setup docs.
- [x] **P0-31** Ask empty-state card for knowledge personas without documents: "Drop in the PDFs, notes or slides…", "Add documents" (temporarily jumps to the persona knowledge section), "Try a sample question".
- [x] **P0-32** Delete `FirstRunTour` component/usages/CSS after replacement; set `avatar.welcome.v1.done` when a path is chosen or skipped.
- [x] **P0-33** Update `docs/subsystems/web-studio.md` for header, onboarding, empty states and demo banner.

### 0E Presenter emergency fix (still modal in Phase 0)

- [x] **P0-34** Add a sticky action footer to `PresenterModal` (mobile safe-area aware) so the current primary action is always visible; move main actions out of the bottom of the scroll body.
- [x] **P0-35** Add a template row at the top of Presenter (Course intro 45s/16:9/captions, Weekly update, Product explainer, Lesson clip, Custom) that prefills style, frame, captions and starter brief locally.
- [x] **P0-36** Add a Vitest test for template→settings mapping and for persisted saved scripts loading unchanged.
- [x] **P0-37** Collapse Brand kit, file/URL/audio importers, translation/dubbing, segments/proofreading and batch into a "More options" disclosure; keep existing API calls/state intact.
- [x] **P0-38** Replace the visible `---` batch syntax help in the primary flow; keep batch functionality behind the disclosure if retained.
- [x] **P0-39** Render a result card after preview/render with Download MP4/SRT/thumbnail, Export pack, Share, Verify and "Make another like this"; show the render queue beneath as "Recent renders".
- [x] **P0-40** Add explicit unavailable/error cards for missing photo, offline renderer, failed job (reason + retry/guide), never only a disabled button with tooltip.

### 0F Mobile emergency fixes

- [x] **P0-41** Add a mobile top-bar `Recents` button opening `RecentsSheet` listing conversations (open, new, delete) so history is reachable on phones; reuse existing conversation state.
- [x] **P0-42** Add mobile persona switcher sheet (`CastSheet`) replacing the horizontal persona carousel in the top bar.
- [x] **P0-43** At ≤720px collapse the presence stage to a compact strip (avatar, name, state, voice/video toggle); expand only when a video/live reply is playing; move the conversation above the fold.
- [x] **P0-44** Fix the mobile composer above safe-area with full-width text row + compact icon buttons (mic, send, `⋯`); verify 360px and 390px with no overflow.
- [x] **P0-45** Move nonessential status pills on mobile into the `⋯` menu; verify the first mobile viewport contains top bar, persona strip, last message, composer.
- [x] **P0-46** Extend Playwright mobile smoke: open app, switch persona, open Recents, send a text turn, open overflow menu; assert composer in viewport without scrolling.

### 0G Accessibility patch

- [x] **P0-47** Build shared `Modal` primitive (portal, `role="dialog"`, `aria-modal`, title labelling, focus trap, initial focus, focus restore, Escape unless busy, background `inert`/`aria-hidden`) + unit tests.
- [x] **P0-48** Migrate current dialogs to `Modal`: Notes, Audit, CallPreflight, Channels, CoachFeedback, Connectors, ExportDialog, ImportPersona, LiveCall, Privacy, Provenance, Share, Tasks, Wellbeing, plus inline create/edit/Presenter dialogs.
- [x] **P0-49** Support nested `ShareDialog` inside `PresenterModal` (stacking, inert only the background, Escape closes topmost) + test.
- [x] **P0-50** Add Escape handling and end-call confirmation to `LiveCallModal`; ensure tracks/sockets are released on unmount; test with mocked media.
- [x] **P0-51** Add shared inline SVG `Icon` component and replace Unicode/emoji control glyphs (send, mic, speaker, close, play, check, chevrons, overflow) across shell/composer/modals; status dot only for live/recording.
- [x] **P0-52** Raise metadata text to ≥12px and fix low-contrast muted text on the dark theme; add axe-core checks for the main studio, composer and one modal.
- [x] **P0-53** Add keyboard/focus tests: menu navigation, modal trap/restore, Escape on nested share, composer shortcut behavior.

### 0H Coach flow inline patch

- [x] **P0-54** Show an inline "End & get feedback" card in coach conversations after ≥3 user turns (non-blocking, always reachable in room menu) and remove the header "Coach feedback" button.
- [x] **P0-55** Render coach feedback inline in the session view via the existing scorecard fetch: headline, overall score, What worked with quotes, Try next, next drill; keep `CoachFeedbackModal` only for viewing older sessions.
- [x] **P0-56** Add "Try drill now" (starts/continues a coach turn with the suggested drill) and "Ask Vera about this" (sends feedback context as a user message) actions in the inline feedback card.
- [x] **P0-57** Show active coach session context in the header/context line ("Interview rehearsal · session N") after starting from a scenario card.
- [x] **P0-58** Add "Turn into clip script" action that opens Presenter prefilled with the user's last answer or feedback summary; add unit test for text handoff.

### 0I Phase 0 release gate

- [x] **P0-59** Run frontend tests/build, Playwright smoke, backend pytest, originality guard; fix regressions and record bundle sizes before/after.
- [x] **P0-60** Update `CHANGELOG.md` and `docs/subsystems/web-studio.md`; commit slices with IDs and push to `main`.

---

## Phase 1 — Shell re-architecture (target: ~7–9 weeks)

Outcome: Avatar becomes a routed product with an outcome-first Home, persona workspace, first-class
Practice / Present / Ask / Library views, Settings and Labs — while every existing API capability
stays reachable.

### 1A Router, SPA fallback and public routes

- [x] **P1-01** Add `react-router-dom`; mount `BrowserRouter` in `main.tsx` behind nothing (no feature flag needed after Phase 0) and create `web/src/routes.ts` with typed path helpers.
- [x] **P1-02** Define app routes: `/`, `/welcome`, `/practice`, `/practice/s/:id`, `/practice/s/:id/review`, `/present`, `/present/new`, `/present/:clipId`, `/ask`, `/ask/t/:threadId`, `/studios`, `/studios/:studioId?`, `/library`, `/personas/:id/:tab?`, `/settings/:section?`, `/labs`, and alias `/studio` → `/`.
- [x] **P1-03** Keep public routes outside the app shell: `/verify`, `/share/:token`, `/embed/:token`; keep auth gate redirect logic; add `/login`/`/register` handling around `AuthScreen` when accounts mode is on.
- [x] **P1-04** Backend: add SPA fallback in `app.py` for all non-`/api`, non-asset app routes returning `dist/index.html`; keep existing server-rendered `/kiosk`, `/overlay`, `/puppet`, `/traces`, `/accessibility` behavior; add pytest for each route and for missing assets returning 404.
- [x] **P1-05** Add `NotFound` route and sensible fallback to Home for unknown paths; verify deep-link reload works via Vite dev server and built preview.
- [x] **P1-06** Update service worker navigation fallback (if present) to serve the app shell for new routes while staying API-free; test offline shell boot.

### 1B Shell, navigation, primitives

- [x] **P1-07** Create `web/src/styles/tokens.css` with Daylight light tokens and Evening/Stage dark tokens (colors, spacing, radii, shadows, type ramp, z-index, motion durations); document tokens at top of file.
- [x] **P1-08** Create `styles/base.css` (reset, body typography, link/button resets, focus-visible ring, selection, scrollbar, reduced-motion and Calm overrides, `sr-only`).
- [x] **P1-09** Build UI primitives under `web/src/ui/`: `Button`, `IconButton`, `Icon`, `Card`, `Badge`, `Tabs`, `Stepper`, `Spinner`, `Field`, `Callout`, `EmptyState`, `Avatar`, `ProgressBar`; each with a small test or usage snapshot.
- [x] **P1-10** Build `Toast` provider + `useToast` and `useAsyncAction` hook (loading/error/toast conventions used by all views).
- [x] **P1-11** Build `AppShell` layout: desktop 250px sidebar, main outlet, mobile bottom nav (Home, Practice, Present, Ask, Library), safe-area padding.
- [x] **P1-12** Sidebar: brand mark, `+ Create` outcome menu (New clip, Start a practice, Ask a question, New persona), nav items (Home, Practice, Present, Ask, Studios, Library), personas cast with role labels, divider, Settings, Labs & API, context pill placeholder; active-route states.
- [x] **P1-13** Mobile top bar: contextual title, persona switcher sheet (Cast + Chats), search/command button; remove old rail/carousel from shell; Settings reachable from persona sheet.
- [x] **P1-14** `CommandPalette` (`Ctrl/⌘+K`): navigate to routes/personas/recent threads/clips, run actions (start practice, new clip, ask, toggle Calm, open Data & privacy); full keyboard support; unit tests.
- [x] **P1-15** Add `useMediaQuery`/`useIsMobile` and `Sheet` primitive (focus-managed bottom sheet on mobile, side sheet on desktop) used by mobile docs/memory/share panels.

### 1C State extraction and API split

- [x] **P1-16** Extract HTTP core from `api.ts` into `web/src/api/http.ts` (request, ensureOk, error normalization, JSON/FormData helpers, abort support).
- [ ] **P1-17** Split `api.ts` into domain modules (`api/personas.ts`, `conversations.ts`, `voice.ts`, `presenter.ts`, `coach.ts`, `knowledge.ts`, `memory.ts`, `trust.ts`, `shares.ts`, `tasks.ts`, `mcp.ts`, `channels.ts`, `auth.ts`, `studios.ts` stub); keep `api.ts` as a re-export barrel until migration ends.
- [x] **P1-18** Build `CapabilitiesProvider`/`useCapabilities`: loads `/api/meta`, `/api/voice/status`, `/api/auth/status`, live transport; exposes `mock`, `providerLabel`, `voiceReady`, `lipsyncReady`, `rendererAvailable`, and `whyUnavailable` reasons.
- [x] **P1-19** Build `PersonasProvider`: list/create/update/delete, photo/voice CRUD, active persona selection persisted and reflected in URL where relevant.
- [x] **P1-20** Build `ConversationsProvider`: list/detail/send/approval/delete/rename, optimistic pending state, shared by Talk, Ask and Practice rooms.
- [x] **P1-21** Build `VoiceProvider`: single persisted voice on/off source, voices list, synth/transcribe helpers, error surfacing when voice helper is offline.
- [x] **P1-22** Build `LiveCallProvider`: socket open/close, preflight state, end-call cleanup, callable from any room; mock tests.
- [x] **P1-23** Build `useDraft` (localStorage-backed with size guard) for composer, scripts and present studio settings; unit tests.
- [x] **P1-24** Unit tests for provider selectors/actions with mocked fetch; lint rule/test asserting `web/src/views` does not import `fetch` directly.
- [x] **P1-25** Add route-level error boundary + suspense/loading fallback so a failing view never blanks the shell; test with a throwing view.

### 1D Home Launchpad

- [x] **P1-26** Build `HomeView` at `/`: welcome/resume card (latest practice session, clip, ask thread or conversation), three job cards (Practice, Present, Ask), "Just talk to Nova" secondary entry, Studios strip rendering only enabled studios.
- [x] **P1-27** Build `SetupChecklist` (connect a real model, add voice helper, add face photo, set up video renderer) with outcome-first descriptions, status from capabilities and action links; collapsible and hidden when all good.
- [x] **P1-28** Build `TruthPill` + `DataDestinationSheet` ("On this device" / "Local studio · cloud model: X" / "Private server") reading capabilities/egress policy; detail sheet lists what leaves the machine.
- [x] **P1-29** Add `useResumeItem` selector combining coach sessions, presenter jobs, conversations and reminders; show correct primary action and empty behavior.
- [x] **P1-30** Home tests: fresh install with demo model, returning user with each resume type, missing voice/renderer checklists, mobile layout.
- [x] **P1-31** Route auth gate so unauthenticated accounts-mode users see `AuthScreen`; after login land on Home; keep logout in Settings → Account.

### 1E Persona workspace

- [x] **P1-32** Build `PersonaView` at `/personas/:id/:tab?`: header (name, role, purpose line, usage counts, Start action), tabs Overview / Look & voice / Memory / Knowledge / Settings; redirect unknown id to Home with toast.
- [x] **P1-33** Overview tab: purpose statement, current plan/next session, recent feedback quote, clips/scripts linked to persona, quick links to jobs.
- [x] **P1-34** Look & voice tab: portrait upload/crop/preview/remove using existing helpers; distinct built-in illustrated avatars/monograms for photo-less personas; voice picker with preview; custom voice entry.
- [x] **P1-35** Custom voice guided flow (record/upload 10–20s → hear sample → confirm permission) with inline consent sentence, expandable "What happens to my sample" and existing consent API call; test blocks upload without consent.
- [x] **P1-36** Memory tab: "Things X remembers" cards (content, source quote, date, Edit/Forget), "Waiting for your OK" proposals on top (Accept/Edit/Dismiss), add memory field, Forget all confirm; reuse `api/memory.ts`.
- [x] **P1-37** Shared `MemoryDrawer` showing saved memories + pending proposals; opened from conversation header chip ("X remembers · N" / "N proposed"), mobile sheet.
- [x] **P1-38** Knowledge tab: document list with plain-language status ("Ready · 42 passages"), upload dropzone, per-document delete, "Use these documents when X answers" toggle; no environment variable names.
- [x] **P1-39** Settings tab: name, role/tagline, language, purpose; Advanced disclosure with capability set (mode), raw instructions, export persona card; danger zone with delete confirmation.
- [x] **P1-40** Replace `PersonaEditorModal` usages with PersonaView; delete modal implementation and unused CSS after parity tests pass.
- [x] **P1-41** Build `CreatePersonaView` at `/personas/new`: purpose gallery (Speaking coach, Course presenter, Document guide, Companion, Family interviewer, Venue docent, Storybook narrator, From scratch) → basics + look/voice with inline consent → route into first value flow; map purpose to backend mode/prompt defaults.
- [x] **P1-42** Move persona card import to `/personas/new` secondary action (sheet using existing import API); delete `ImportPersonaModal` usage from header.
- [x] **P1-43** Persona workspace tests: tabs render, memory edit/forget, consent gate, delete confirm, create-from-purpose mapping, mobile tabs/sheets.

### 1F Practice v1

- [x] **P1-44** Build `PracticeHome` at `/practice`: goal cards (Job interview, Presentation or pitch, Hard conversation, Language, Custom), plan card, recent sessions with feedback snippets, privacy line.
- [x] **P1-45** Build `PlanBuilder` (goal → topic/role question → hardest-part chips → persona pick) that creates a 7-session plan shell (client-side model + localStorage until P2-13 backend) and starts Session 1.
- [x] **P1-46** Build `PracticeRoom` at `/practice/s/:id`: 280px presence panel, transcript, composer; "Hold to speak" primary when mic available with clear listening state, "Type instead" always available; captions/audio toggles; room menu with Real talk, Pause, End.
- [x] **P1-47** Session lifecycle: start session via `startCoachSession`, show "scenario · session N of 7" context, strongly emphasize "End & get feedback" after ≥3 turns, score and navigate to `/practice/s/:id/review`.
- [x] **P1-48** Build `ReviewView` at `/practice/s/:id/review`: headline ("You're getting clearer"), overall score, What worked with quoted evidence, Try next with example, next drill, actions Try drill now / Ask Vera about this / Turn into clip script, loading and error states.
- [x] **P1-49** Extend `api/coach.ts` with scenario/session/feedback methods used by Practice v1 and typed response models; mock-fetch tests.
- [x] **P1-50** Add simple progress visual (criteria trends across sessions) from scorecards or mastery endpoint if shape fits; no streaks/leaderboards/red badges.
- [x] **P1-51** Practice tests: scenario start, 3-turn feedback CTA, review rendering, turn-into-clip navigation, mobile audio-first layout.

### 1G Present v1

- [x] **P1-52** Build `PresentHome` at `/present`: template cards with duration/frame/caption metadata, recent clips grid with statuses and quick actions, drafts/saved scripts section, renderer setup card when unavailable.
- [x] **P1-53** Extract Presenter logic into hooks under `web/src/views/present/hooks/`: draft/polish, source import, brand kit, saved scripts, preview, render jobs polling, subtitles/export; keep API sequences unchanged.
- [x] **P1-54** Build `PresentStudio` at `/present/new?template=...`: stepper 1 Script → 2 Presenter → 3 Preview & render; three-column desktop layout; sticky actions; draft autosave.
- [x] **P1-55** Script step: brief textarea with live duration/word estimate, **Draft my script**, polish, editable script (with segment/proofreading in More options), and one "From a file / link / recording" menu using existing APIs.
- [x] **P1-56** Presenter step: persona picker, voice, captions, frame defaults from template; Brand kit and More options disclosures; inline prerequisites ("Add a photo to put X on camera", "Renderer not connected").
- [x] **P1-57** Preview & render step: Preview 3 seconds, label/caption check, Render full clip, job status polling, failure reason + retry, draft-only behavior without renderer.
- [x] **P1-58** Build `ClipResult` at `/present/:clipId`: player, status, Download MP4/thumbnail/SRT/VTT, Export pack, Share sheet, Verify provenance, Make another like this; back to Present.
- [x] **P1-59** Batch/project v1: "Add another clip" creates additional jobs linked by a client project id (no `---` in primary UI); per-clip status list with retry/remove.
- [x] **P1-60** Present tests: template mapping, draft→preview→job states with mocked API, draft-only mode, result actions, mobile stepper; delete `PresenterModal` after parity.

### 1H Ask v0.5

- [x] **P1-61** Build `AskView` at `/ask` and `/ask/t/:threadId`: threads rail (knowledge-persona conversations), centered thread, Documents rail (sheet on mobile).
- [x] **P1-62** Documents rail: dropzone upload, plain-language indexing status, delete, knowledge toggle, sample files/empty state.
- [x] **P1-63** Grounded-answer v0: detect citation markers in assistant text, render `[1]`-style chips mapped to uploaded document titles and a **Sources (n)** block; label provisional parsing only when markers exist; never fabricate sources.
- [x] **P1-64** Answer actions: Read aloud, Save as note (existing approval/note path), Turn into clip script (routes to Present with prefilled text).
- [x] **P1-65** "Ask without documents" entry that starts a clearly labeled general-knowledge thread (client marker until P2-04 backend flag), with "Not from your files" badge.
- [x] **P1-66** Ask tests: documents upload/list, citation chip parsing (including missing docs), no-answer state copy, actions, mobile docs sheet.

### 1I Library

- [x] **P1-67** Build `LibraryView` at `/library` with URL-synced tabs: Clips, Chats, Answers, Notes, Shares, Reminders, Receipts; shared header and empty states.
- [x] **P1-68** Clips tab: render jobs across personas as cards (thumbnail/status/template/date) linking to ClipResult; empty state CTA to Present.
- [x] **P1-69** Chats tab: conversations grouped by persona/date with search, open in Talk/Practice/Ask context, rename/delete; canonical history list (mobile bottom-nav target).
- [x] **P1-70** Answers & Notes tab: saved notes with source conversation link and delete; ask threads with grounded badge when known.
- [x] **P1-71** Shares tab: active shares/channels with copy link, revoke, open public page; create share via shared sheet.
- [x] **P1-72** Reminders tab: tasks list with status filter, acknowledge/cancel/create; reuse tasks API; no persona prop confusion.
- [x] **P1-73** Receipts tab: recent audit entries with link to Settings → Security & audit, data archive/deletion report downloads; human labels first.
- [x] **P1-74** Library tests: tab routing, cross-persona aggregation with mock data, empty states, mobile tab overflow/scroll.

### 1J Settings and Labs relocation

- [x] **P1-75** Build `SettingsLayout` at `/settings/:section?` with nav: Care, Household, Models & device, Data & privacy, Publishing & compliance, Sharing, Account, Install app, Security & audit, About.
- [x] **P1-76** Split `WellbeingModal` into `CareSection` (replies aloud, gentle breaks, quiet hours, Real talk default, Calm), `HouseholdSection` (minor mode + plain consequences, guardian, emergency contact), `ComplianceSection` (CN export profile preview) reusing existing API payloads and validations.
- [x] **P1-77** Build `DataPrivacySection`: human scopes (Conversations, Memories, Documents, Clips & renders, Voice & photos, All data) with counts, forget-by-scope + consequences, receipts and advanced archive/report downloads.
- [x] **P1-78** Build `ModelsDeviceSection`: provider/status, demo model explanation + setup steps, voice helper/renderer/GPU status, doctor results if endpoint available, links to guides.
- [x] **P1-79** Build `PublishingSection` (AI-label defaults, CN profile link, share defaults if supported) and `SharingSection` (active shares list, channels entry).
- [x] **P1-80** Build `SecurityAuditSection` (audit list, filters, hash-chain verify, export), `AboutSection` (version, provider, install PWA prompt, docs links), `AccountSection`.
- [x] **P1-81** Build `ChannelsSection`: simple create (name, where it will live, welcome message) → snippet shown immediately; Advanced disclosure for origins/CIDR/rate/concurrency/abilities/voice; keep existing create/update API.
- [x] **P1-82** Build `LabsLayout` at `/labs` with sections: Connectors (MCP), Developer (webhooks, AG-UI, embeds, egress), Streaming & devices (OBS/WHEP, realtime, device bridge, human-puppet), Play & host (tabletop/roleplay/drama/reminiscence only when installed), Experimental; honest `Available / Needs helper / Contract only` badges.
- [x] **P1-83** Move `ConnectorsModal` into Labs → Connectors page (server list, health check, trust/tool allowlist, tool test, approvals) with Modal-free full-page layout.
- [x] **P1-84** Build Labs status/contract cards for webhooks, AG-UI, OBS/WHEP, devices, human-puppet, tabletop/roleplay/drama with honest requirement text and docs links (no dead controls).
- [x] **P1-85** Move analytics settings into Settings (local insights off/on, clear data) and remove `AnalyticsModal`; Present Insights page can be a labeled placeholder until P2-40.
- [x] **P1-86** Delete replaced modals and flags (`PrivacyModal`, `WellbeingModal`, `AuditModal`, `AnalyticsModal`, `TasksModal`, `NotesModal`, `ChannelsModal`, `ConnectorsModal` and related states) after tests confirm parity.
- [x] **P1-87** Verify public pages still render after router/shell changes; Settings/Labs tests + mobile sheet navigation.

### 1K Phase 1 release gate

- [ ] **P1-88** Remove legacy `Studio()` monolith from the render path; delete dead components/CSS; record JS/CSS bundle size vs baseline.
- [x] **P1-89** Full verification: Vitest, Playwright desktop+mobile for Home/Persona/Practice/Present/Ask/Library/Settings/Labs, full backend pytest, originality, link check.
- [x] **P1-90** Docs update (`web-studio.md`, subsystem diagram if needed, README flow screenshots), CHANGELOG; commit/push.

### 1L Persona-vs-job separation — UI and contract follow-ups

These slices close the gap between the product rule "one persona, many jobs" and today's fused
`persona.mode`. Run them alongside the Phase 1 views and re-run the P1-89 gate after this
workstream; the backend capability resolver is in 2I.

- [x] **P1-91** Shared `PersonaPicker` ("Who's helping?") under `web/src/shell/`: shows avatar, name, mandatory role label (`Vera · Speaking coach`) and a one-click switch; switching persona stays in the current workspace/job and preserves the current draft. Used in Practice, Present, Ask and Talk room headers (replacing ad-hoc pickers from P1-45/P1-56); keyboard and mobile tests.
- [x] **P1-92** Add `personaRoleLabel(persona)` helper (backend `role_label`/purpose template, fallback mapping for legacy presets) and roll out `Name · Role` everywhere a persona is shown or selected: Sidebar, MobileTopBar, Home, Welcome/EmptyConversation, Practice/Present/Ask/Talk headers, CommandPalette and share labels; add copy/a11y test that persona controls never show a bare name without role.
- [x] **P1-93** Starter-template framing: extend presets/purpose catalog with template metadata (`role_label`, `purpose`, `default_jobs`, suggested voice/look); label Nova/Vera/Atlas/Lyra as starter templates in create/import surfaces; `CreatePersonaView` (P1-41) maps purpose → purpose + default job set instead of a visible "mode" radio; rename/personalise flow; mapping tests.
- [x] **P1-94** Persona jobs & capabilities settings UI: in `PersonaView` Settings (P1-39) replace the visible "mode" selector with **"What can this persona help with?"** toggles for Practice / Present / Ask / Talk / Tools (approval-gated assistant actions), with plain-language descriptions and defaults; Advanced disclosure shows legacy compatibility mode; save/load capabilities with graceful fallback when the API is absent; tests include one persona with all jobs enabled.

---

## Phase 2 — Purpose loops and hero Studios (target: ~10–14 weeks)

Outcome: the three core jobs have real retention loops and grounded trust UX; daylight visual
system lands; Memoir Studio becomes the first complete vertical Studio.

### 2A Structured citations and Ask v2

- [ ] **P2-01** Backend: refactor knowledge retrieval to return matched chunks with metadata (`document_id`, `title`, `page` when known, `chunk_index`, `snippet`, `score`); keep existing search API behavior.
- [ ] **P2-02** Backend: add `sources` array to assistant message payload and persistence while backward compatible; cover with `test_knowledge.py` / message tests.
- [ ] **P2-03** Backend: add grounding status (`documents` / `general` / `none`) and "no relevant excerpts" behavior when knowledge is on but nothing matches; prompt instructs model not to guess.
- [ ] **P2-04** Backend: per-thread/per-message general-knowledge flag with API parameter; tests confirm no silent blending with documents.
- [ ] **P2-05** Backend: endpoint returning suggested questions extracted from indexed documents (or deterministic chunk-based) + tests.
- [ ] **P2-06** Backend: document replace/update flow so refreshed files supersede old chunks while old citations keep titles; tests.
- [ ] **P2-07** FE: update `Message` types and AnswerCard to render sources from structured payload with inline markers mapped to chips; fallback to P1-63 parser only for old records.
- [ ] **P2-08** FE: SourcePanel/sheet with passage snippet, document title, page/section; keyboard accessible; mobile sheet.
- [ ] **P2-09** FE: "Your documents don't cover that" state with Add a document / Ask using general knowledge actions.
- [ ] **P2-10** FE: explicit general-knowledge badge and thread styling; tests ensure documents mode never shows it and vice versa.
- [ ] **P2-11** FE: saved notes/reminders show provenance (source thread/answer) in Library; delete/link work.
- [ ] **P2-12** Ask v2 tests: structured citations, no-source state, general mode, source sheet, mobile.

### 2B Practice v2

- [ ] **P2-13** Backend: practice plan model + API (`coach/plans`: goal, focus areas, persona, due date, 7 sessions, status) with migration and tests.
- [ ] **P2-14** Backend: link plan sessions to coach sessions/conversations and return next-drill suggestion derived from latest scorecard; tests.
- [ ] **P2-15** Backend: plan progress/outcome summary endpoint (reuse `outcomes` service where possible) exposing per-criteria trend and self-rated confidence; tests.
- [ ] **P2-16** FE: replace client plan shell with plan API; plan card on Home and Practice ("Today · 5 min"), change goal, skipping a day changes nothing copy.
- [ ] **P2-17** FE: post-session "You're getting clearer" trend + optional confidence check-in (1–5) and post-interview reflection prompt.
- [ ] **P2-18** FE: inline memory proposal card after relevant coach replies using memory candidates (Accept/Edit/No) with "Things X remembers" link.
- [ ] **P2-19** FE: "Try drill now" continues plan with suggested drill; "Turn into clip script" carries answer/feedback into Present; cross-action tests.
- [ ] **P2-20** Practice v2 tests (backend + FE) covering plan lifecycle, next drill, no-guilt skip, memory proposal acceptance, progress chart.

### 2C Present v2

- [ ] **P2-21** Backend: Presenter project/batch model (`presenter/projects` with ordered clips and shared settings) + API + tests; per-clip jobs remain render jobs.
- [ ] **P2-22** Backend: Shows model (`presenter/shows`: name, template, persona/voice/frame/captions/brand defaults, optional cadence) + CRUD + tests.
- [x] **P2-23** Backend: expose capability/setup reason (`why unavailable` for renderer/voice) in meta or status endpoints; tests.
- [ ] **P2-24** Backend: evaluate multi-aspect export (16:9 + 9:16) from one script against renderer; if supported implement and test, else publish contract note and skip UI.
- [ ] **P2-25** FE: project view with "Add another clip", per-clip cards, statuses, retry failed and project naming; delete client-only grouping from P1-59.
- [ ] **P2-26** FE: Shows on PresentHome; "New episode" duplicates Show settings and opens studio; optional reminder creation via existing tasks API; tests.
- [ ] **P2-27** FE: ClipResult polish (thumbnail, export progress, share verification, Library update); thumbnails handle missing preview gracefully.
- [x] **P2-28** FE: refine template starter copy/prompts and add tests asserting each template's frame/captions/duration hints.
- [x] **P2-29** FE: renderer setup flow from Present setup card (doctor/status checks, guide link, recheck button); tests for unavailable/available states.
- [ ] **P2-30** Present v2 tests: backend project/show/status tests; FE project batch, Show episode, reminder, failure recovery.

### 2D Trust UX redesign

- [x] **P2-31** Rewrite approval card: plain-intent title map (tool + args → sentence), summary first, editable arguments where supported, **Approve once** / **Decline**, note "Approvals happen on this screen — never by voice or automatically", Details disclosure (tool, risk, expiry, args); tests confirm no auto-approval path.
- [x] **P2-32** Finalize voice consent copy/flow wherever voice is captured (persona workspace, storybook later) with bilingual secondary copy where required; tests assert consent record payload.
- [x] **P2-33** Update Look consent copy to explain one-image, per-request sharing with the vision model and no storage; keep consent gate tests.
- [x] **P2-34** Add provenance chip (`AI-generated · How this was made`) to assistant messages, clip results, shares, kiosk/embed footers; open ProvenanceSheet built from `ProvenanceModal`; `/verify` link on media outputs.
- [x] **P2-35** Backend: egress summary endpoint listing configured external destinations (LLM provider, per-request vision, integrations) for "What leaves this machine?"; tests; no telemetry added.
- [x] **P2-36** FE: wire TruthPill sheet to egress summary; test labels for local/mock, cloud model and remote server contexts.
- [x] **P2-37** Data & privacy polish: post-forget toast with receipt link, plain count wording, archive/report downloads verified.
- [x] **P2-38** Safety/crisis card typography and test-resource links pass; Real talk explanation copy; break prompt copy unchanged and verified no lock.
- [x] **P2-39** Consent/approval/compliance regression suite (backend + FE): voice consent required, minor mode restrictions, approval-required tools never execute automatically, CN profile validation.
- [x] **P2-40** Local insights: opt-in default off, Insights page on Present (or labeled placeholder) using existing analytics API; remove "zero telemetry" phrasing anywhere in UI.

### 2E Memoir Studio UI (first hero vertical)

- [ ] **P2-41** Audit existing memoir endpoints/prompts/settings/sessions/export against required UI flows; write gap list in the slice PR and add missing backend tests first.
- [ ] **P2-42** Backend: add chapter ordering, optional photo metadata and transcript status if absent; migration + tests.
- [ ] **P2-43** Backend: read-only family share for a memoir chapter via share mechanism, with explicit real-recording label in payload; tests.
- [ ] **P2-44** Backend: asynchronous export status if export is synchronous/blocking; tests for queued/ready/failed states.
- [ ] **P2-45** Backend: validate posthumous/estate settings API defaults (off) and labels; add tests around executor/next-of-kin validation.
- [ ] **P2-46** FE: add `api/studios.ts` memoir client methods + types + mock-fetch tests.
- [ ] **P2-47** FE: `StudiosView` at `/studios` shelf listing only built studios (Memoir first); honest Labs strip; no unbuilt Studio cards.
- [ ] **P2-48** FE: `MemoirHome` book shelf: weekly prompt card, chapters table of contents (number, title, real-recording duration, photo, transcript status), Export, Legacy settings; empty state copy.
- [ ] **P2-49** FE: `MemoirRecord` flow: permission gate before first recording, big record control with level meter, pause/stop & keep, Type instead, live transcript using existing transcription, review-and-save with title/chapter/photo.
- [ ] **P2-50** FE: chapter player defaulting to "Real recording (original voice)" with transcript/photo; family share creation and read-only chapter page; synthetic "Generated in style" playback only as opt-in, separately labeled, or hidden if backend lacks it.
- [ ] **P2-51** FE: `MemoirLegacySettings` guided wizard with plain-language consequences, posthumous off by default, executor/next-of-kin fields, confirmation step.
- [ ] **P2-52** FE: export audiobook + PDF/ZIP from book shelf with progress, download and error handling.
- [ ] **P2-53** Tests: consent gate, record/save with mocked media, ordering, real-vs-synthetic labels, share read-only page, legacy defaults; mobile layouts.
- [ ] **P2-54** End-to-end validation checklist with 5 real families (facilitated), fix findings; mark Memoir Studio complete only after this slice.

### 2F Onboarding v2

- [ ] **P2-55** Build `/welcome` full-screen goal-first onboarding: five choices (Practice, Present, Ask, Memoir, Explore), "try the others anytime", quiet trust line, "How your data works" link; no tour modal.
- [ ] **P2-56** Per-outcome first-run flows: Practice starts plan builder + first session; Present opens template workspace; Ask opens document dropzone with sample; Memoir opens consent + first prompt; Explore opens Nova text.
- [ ] **P2-57** Setup checklist v2 with live status refresh and setup guide links; demo banner persists until a real model is connected; test banner on first mock reply.
- [ ] **P2-58** Remove legacy welcome/FirstRun remnants and stale localStorage keys after migration; update tests.
- [ ] **P2-59** Onboarding Playwright tests desktop + mobile for each welcome path; verify no microphone/camera permission prompt during onboarding.

### 2G Daylight Studio visual system v2

- [ ] **P2-60** Add self-hosted fonts via `@fontsource` packages (editorial serif for display/emotional headings, UI sans for body); no external font CDN; verify offline build and bundle size.
- [ ] **P2-61** Apply Daylight tokens/typography/spacing/radii/icons to AppShell, Home, Persona, Practice, Present, Ask, Library, Settings, Labs; keep Evening/Stage dark theme toggle working.
- [x] **P2-62** Restyle public pages `VerifyPage`, `SharePage`, `EmbedPage` and `AuthScreen` with Daylight language; keep URLs/behavior; add render tests.
- [x] **P2-63** Replace `CompanionFace` single face with distinct persona illustrations/monograms; remove fake gaze/blink overlays; presence motion only while listening/thinking; verify Calm hides it.
- [ ] **P2-64** Motion pass (160–220ms ease-out, page transitions, render shimmer) with reduced-motion guards; add Playwright visual snapshots for Home, Present studio, Practice room, Ask answer.
- [x] **P2-65** Accessibility audit WCAG 2.2 AA on core journeys: automated axe + manual keyboard/screen-reader checklist; fix all blockers and document remaining known caveats.
- [x] **P2-66** Mobile parity pass at 360/390/430px across all core views and sheets; no horizontal scroll; touch targets ≥44px.
- [ ] **P2-67** Delete legacy CSS layers and dead selectors after views migrate; record CSS size before/after.

### 2H Phase 2 release gate

- [x] **P2-68** Full verification (backend, FE unit, Playwright, originality, links); document local-only/opt-in measurement plan for Weekly Completed Outcomes (no telemetry added).
- [x] **P2-69** Docs: update subsystem guides (web studio, knowledge sources, coach plans, presenter projects/shows, memoir), README screenshots/flow, CHANGELOG; commit/push.

### 2I Persona-vs-job separation — backend capability resolution

Outcome: a persona's enabled jobs/capabilities and the active workspace decide runtime, tools,
rubrics and Presenter behaviour; `persona.mode` is only a legacy default/preset field. Any
persona (Vera, Lyra, Atlas, Nova or custom) can use any enabled job without creating a second
persona, while existing clients and stored data keep working.

- [x] **P2-70** Backend: add persona role/purpose/job capability fields (`role_label`, `purpose`, `enabled_jobs` or equivalent JSON/columns for practice/present/ask/talk, `tools_enabled`) with migration/defaults derived from legacy `mode` for existing rows and presets; update schemas and persona CRUD responses while keeping `mode` backward-compatible; tests.
- [x] **P2-71** Backend: introduce workspace/job-aware turn context and capability resolver. `POST /api/conversations/{id}/messages` selects openJiuwen vs direct using the active workspace/job + persona jobs/tools capability (not `persona.mode`) plus runtime/mock/crisis conditions; clients that send no workspace keep today's default mapping (e.g. legacy assistant + tools → openJiuwen); tests across all persona modes and jobs.
- [x] **P2-72** Backend: Practice/coach endpoints (scenarios, sessions, feedback, warmup, mastery record) accept any persona with Practice capability; scenario/rubric prompts and coach addenda are driven by Practice workspace context instead of `persona.mode`; tests for Vera/Lyra/Nova/Atlas-style personas plus legacy-mode fallback.
- [x] **P2-73** Backend: Presenter endpoints (draft, from-source/file/audio, translate, segments, preview, jobs, scripts, brand) accept any persona with Present capability and apply presenter context regardless of legacy `persona.mode`; tests with coach/companion/assistant personas and backward compatibility.
- [x] **P2-74** Backend: Ask/knowledge + tools in workspace context: knowledge addendum, citations and the openJiuwen tool-approval path work for any persona with Ask/Tools capability in Ask/Task workspaces; tests for a grounded answer plus on-screen approval with a non-assistant legacy mode and with an assistant persona.
- [x] **P2-75** Backend: starter-template catalog endpoint (`/api/persona-templates` or meta extension) returning Nova/Vera/Atlas/Lyra as templates with role labels, purpose, default job set, suggested look/voice and starter prompt; applying a template creates/configures a persona jobs/capabilities; mark `mode` as legacy preset/Advanced only; tests.
- [x] **P2-76** FE: wire `PersonaPicker` + job/capability checks into Practice/Present/Ask/Talk rooms; when the chosen persona lacks the current job, show a one-click **"Enable Practice for Vera"** (or choose another persona) instead of hiding the workspace; switching persona keeps that persona's voice/memory and the current draft; tests.
- [x] **P2-77** Regression matrix: persona × job tests (Vera/Lyra/Atlas/Nova/custom) on desktop + mobile verifying every enabled job works, a disabled job shows the enable path, openJiuwen tool approvals remain on-screen, and the same persona's memory/voice persists across Practice/Present/Ask; axe check; no bare persona names.
- [x] **P2-78** Backend/FE compatibility: persona export/import cards include role_label/purpose/jobs/capabilities with legacy fallback; existing presets and custom personas migrate cleanly; old API clients/responses remain valid; tests and docs.

---

## Phase 3 — Larger bets (target: 3–6 months, prioritized by validation)

Outcome: the remaining promise of the portfolio is delivered honestly — additional Studios, full
backstage, ecosystem and packaging — without bloating the primary navigation.

### 3A Storybook Studio

- [ ] **P3-01** Backend audit `/api/storybook/*` (voices consent, stories, narrate, illustration, audio, export) and close gaps with tests, including child face/voice clone refusal.
- [ ] **P3-02** FE: storybook client methods/types in `api/studios.ts` + tests.
- [ ] **P3-03** FE: Storybook setup flow: parent records/uploads ~1 minute voice with consent, picks theme and value, illustrated child avatar (never cloned) and optional name.
- [ ] **P3-04** FE: story draft/edit, Listen with word highlighting, Bedtime shelf/player, offline download, HTML/PDF/ZIP export.
- [ ] **P3-05** Tests + validation with families; tablet/mobile player polish.

### 3B Docent Studio and kiosk/QR kit

- [ ] **P3-06** Backend audit `/api/docent/*` (pack, corpus approvals, ask, report, transparency, entry); add tests that unapproved entries can never answer.
- [ ] **P3-07** FE: `api/studios.ts` docent client + curator desk (corpus add/edit/approve, to-curate list, preview fallback, persistent AI-docent label).
- [ ] **P3-08** FE: entry kit generation — printable QR poster/table tent (PNG/PDF), NFC payload copy, kiosk URL, test-on-this-device button.
- [ ] **P3-09** FE: visitor kiosk/QR experience integrated with `/kiosk` (suggestion chips, sources, staff contact, persistent label, idle reset) + transparency record download.
- [ ] **P3-10** FE: weekly visitor questions card (top asked, top unanswered, coverage) + tests + validation with a venue pilot.

### 3C Care reminiscence (conditional on validation)

- [ ] **P3-11** Ethics/staff-workflow validation gate with care professionals; document decision and scope before starting UI.
- [ ] **P3-12** FE: staff-facilitated session runner (themes, photos/music, no camera recording by default, handoff notes) using existing reminiscence APIs.
- [ ] **P3-13** Tests + accessibility review for care settings; usage stats only by default; documentation.

### 3D Cadence, Labs & API console

- [ ] **P3-14** FE: optional Show cadence reminders via existing tasks (never auto-post); tests.
- [ ] **P3-15** FE: multi-aspect variants UI if P2-24 backend supports it; otherwise keep a documented contract page only.
- [x] **P3-16** Labs & API full console pass: availability manifest from backend capabilities, setup links, contract-only pages documented, no dead controls.
- [ ] **P3-17** Move any remaining legacy modal/sheet settings into Labs pages; delete obsolete component code; tests.

### 3E Ecosystem, packaging and polish

- [x] **P3-18** Persona export/import cards and curated template gallery (no marketplace); validation tests.
- [x] **P3-19** Offline Library metadata cache + backup/restore UI in Settings → Data; service worker stays API-free.
- [ ] **P3-20** Desktop/mobile packaging around the PWA (Tauri/Capacitor): build scripts, signing checklist, docs; release remains operator-run.
- [ ] **P3-21** Internationalization: externalize copy, keep CN profile under Publishing/compliance, caregiver/guardian wording review, accessibility audit with real assistive tech.
- [x] **P3-22** Product metrics review against WCO targets; document keep/iterate/retire decisions per Studio/job.
- [x] **P3-23** Final docs, CHANGELOG, originality and link checks; release notes.

---

## Traceability: 36 epics → slice IDs

Total slices: 255 (`P0` 60 · `P1` 94 · `P2` 78 · `P3` 23). The two persona-vs-job separation epics
(#35–#36) were added after 76 slices were complete to make "one persona, many jobs" explicit in
both UI and backend contracts.

Progress: 185 / 255 slices checked (all Phase 0, P1-01...P1-90 except P1-88, P1-91...P1-94; P2-23, P2-28, P2-29, P2-31...P2-40, P2-62, P2-63, P2-65, P2-66, P2-68...P2-78; P3-16, P3-18, P3-19, P3-22, P3-23).

Visual direction correction (after user review): the new views now use **The Living Stage** ?
dark theatrical creative-studio canvas, stage-lit persona presence, room portals and editorial
serif display, with Daylight retained only as an optional light palette. See design doc ?6.13.
Slices that build or touch new UI (P1-50 onward, P2/P3 views) follow this corrected language.

| # | Design-doc epic (section 8) | Slices |
| --- | --- | --- |
| 1 | Header declutter | P0-06…P0-13 |
| 2 | Copy cleanup | P0-14…P0-22 |
| 3 | Onboarding relief | P0-23…P0-26, P0-32…P0-33, P2-55…P2-59 |
| 4 | Empty-state upgrade | P0-27…P0-31 |
| 5 | Presenter modal emergency fix | P0-34…P0-40 |
| 6 | Mobile emergency fix | P0-41…P0-46 |
| 7 | Accessibility patch | P0-47…P0-53 |
| 8 | Practice flow patch | P0-54…P0-58 |
| 9 | Router/routes + SPA fallback | P1-01…P1-06 |
| 10 | AppShell + contexts + api split | P1-07…P1-25 |
| 11 | HomeView launchpad | P1-26…P1-31 |
| 12 | PersonaView tabs + memory drawer | P1-32…P1-43 |
| 13 | Practice v1 | P1-44…P1-51 |
| 14 | Present v1 | P1-52…P1-60 |
| 15 | Ask v0.5 | P1-61…P1-66 |
| 16 | Library v1 | P1-67…P1-74 |
| 17 | Settings/Labs relocation | P1-75…P1-87 |
| 18 | Phase 1 cleanup/tests/docs | P1-88…P1-90 |
| 19 | Practice v2 | P2-13…P2-20 |
| 20 | Present v2 | P2-21…P2-30 |
| 21 | Ask v2 structured citations | P2-01…P2-12 |
| 22 | Trust UX redesign | P2-31…P2-40 |
| 23 | Memoir Studio UI | P2-41…P2-54 |
| 24 | Onboarding v2 | P2-55…P2-59 |
| 25 | Visual system v2 | P2-60…P2-67 |
| 26 | Phase 2 release gate | P2-68…P2-69 |
| 27 | Storybook Studio UI | P3-01…P3-05 |
| 28 | Docent Studio + kiosk kit | P3-06…P3-10 |
| 29 | Care reminiscence Studio | P3-11…P3-13 |
| 30 | Present Shows/cadence | P3-14…P3-15 |
| 31 | Labs & API console | P3-16…P3-17 |
| 32 | Persona templates/sharing | P3-18 |
| 33 | Desktop/mobile shell polish | P3-19…P3-20 |
| 34 | Intl/compliance + audit + final review | P3-21…P3-23 |
| 35 | Persona-vs-job separation — UI contract | P1-91…P1-94 |
| 36 | Persona-vs-job separation — backend capability resolution | P2-70…P2-78 |

Phase 0 QA slices P0-01…P0-05 and release gate P0-59…P0-60 are enabling/verification work not tied
to a single design-doc epic.
