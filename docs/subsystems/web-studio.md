# Web Studio

The Studio is a React 18 + Vite + TypeScript PWA in `web/`. It is one responsive application for
desktop and mobile, plus a few small public pages that share the same bundle.

## Where it lives

| Path | Role |
| --- | --- |
| `web/src/App.tsx` | The studio shell and stateful flows: personas, conversations, sending, voice playback, live call, presenter, and modal wiring. |
| `web/src/api.ts` | Typed HTTP client for the API; re-exports `ApiError` and uses `api/http.ts`. |
| `web/src/api/http.ts` | Shared HTTP core: `ApiError`, `ensureOk`, `jsonBody`, `request`, `requestBlob`, AbortSignal support. |
| `web/src/routes.ts` | Typed route path helpers, app/public route patterns and `isAppRoute`. |
| `web/src/types.ts` | Shared response and entity types. |
| `web/src/ui/` | Phase 1 primitives: `Modal`, `Icon`, `Sheet`/`useMediaQuery`, `Toast`/`useAsyncAction`, design-system primitives. |
| `web/src/shell/` | Phase 1 shell foundation: `AppShell`, `Sidebar`, `MobileTopBar`, `CommandPalette`. |
| `web/src/styles/tokens.css`, `styles/base.css` | Daylight/Evening design tokens and reset/base layer for the new UI. |
| `web/src/media.ts`, `format.ts` | Audio helpers, speech chunking, formatting. |
| `web/src/components/` | Self-contained modal panels, public pages, `OverflowMenu`, `DemoBanner`, `WelcomePanel`, `EmptyConversation` and `MobileSheets` (`RecentsSheet`, `CastSheet`). |
| `web/src/presenterTemplates.ts` | Presenter template definitions and pure template → frame/captions/style/starter mapping. |
| `web/src/test/` | Vitest + Testing Library setup, fetch mock, typed fixtures, copy lint. |
| `web/e2e/` | Playwright smoke flows with a deterministic in-page API mock (`mockApi.ts`, `studio.spec.ts`). |
| `web/src/styles.css` | Night-studio design system, responsive rules, reduced-motion and mobile polish. |
| `web/public/` | Manifest, service worker, icons and embed script. |
| `web/vite.config.ts` | Vite build/dev proxy and Vitest jsdom test environment. |
| `web/playwright.config.ts` | Desktop 1440×900 and mobile 390×844 Playwright projects against `vite preview`. |

## Screens and state

The Studio has one primary workspace and a drawer of modal panels.

- **Left rail** - brand, *New conversation*, *Recents* (mobile), persona list (Nova, Vera, Atlas,
  Lyra and custom personas), recent conversations, and the signed-in account/sign-out controls when
  accounts are enabled. On phones the persona carousel is hidden; the **CastSheet** (opened from the
  header persona button) switches personas and can start a new persona.
- **Stage header** - compact row: persona name (click to edit) and role/tagline on the left, and on
  the right the **Presenter studio** action (always present; draft-only with a setup notice when a
  photo/renderer is missing), a status badge, a truthful context pill and one `⋯` **Studio menu**.
  On phones the header is a single row: persona switcher button, persona title, Presenter action
  and the menu (status/local pills collapse and remain readable under `⋯` → Status).
- **Presence stage** - the persona's photo or an illustrated `CompanionFace`, the spoken video
  reply (when rendered) or the idle presence, and state pills (`Thinking`, `Speaking`). Mood/gesture
  debug labels are not shown in the UI. On phones the stage collapses to a compact presence strip
  unless a video reply plays.
- **Conversation** - room `⋯` menu (Calm mode, Real talk), demo-model banner when the built-in demo
  model is active, transcript of messages, pending approval cards, safety cards, coach cards, and
  the composer.
- **Composer** - text field, send, mic record, optional **Look** one-shot image, **Set up live**,
  **Go live**, one **Spoken replies** toggle (speaker icon, `aria-pressed`) and (on narrow screens)
  a compact tool row. The text field takes its own full-width row on mobile so buttons never
  squeeze it.
- **Welcome, empty states and sheets** - fresh installs show the goal-first `WelcomePanel` inline;
  zero-message conversations use `EmptyConversation`; mobile history/persona switching use
  `RecentsSheet` and `CastSheet`.
- **Modal panels** - Persona editor/create/import, Presenter studio, Wellbeing, Privacy, Audit,
  Notes, Tasks, Channels, MCP connectors, Local insights, Coach feedback, Export, Share, Live call,
  live call check and Provenance.

### Header and menu inventory

The daily header no longer carries admin/developer pills. Every former header control keeps a
single visible home:

| Former header control | New location |
| --- | --- |
| Edit persona | Click the persona name/title, or `⋯` → Persona → Edit persona |
| Voice selector | `⋯` → Voice (when a persona uses a preset voice) |
| Notes | `⋯` → Tools & records → Notes |
| Audit | `⋯` → Tools & records → Audit log |
| Channels | `⋯` → Tools & records → Channels |
| Privacy | `⋯` → Tools & records → Privacy & data |
| Tasks | `⋯` → Tools & records → Tasks & reminders |
| MCP | `⋯` → Tools & records → MCP connectors |
| Analytics | `⋯` → Tools & records → Local insights |
| Tour | Removed — `FirstRunTour` is replaced by the goal-first `WelcomePanel`; skip stores `avatar.welcome.v1.done` |
| Wellbeing | `⋯` → Tools & records → Wellbeing |
| Coach feedback | `⋯` → Tools & records → Coach feedback (temporary until inline feedback lands) |
| Export / Share | `⋯` → Share & export |
| Sign out | `⋯` → Account → Sign out (accounts mode) |
| Presenter studio | Contextual primary action in the header, always available (draft-only when rendering is not set up) |
| Voice on/off | Single **Spoken replies** control in the composer |
| Calm / Real talk | Conversation `⋯` → Room options (with a one-line Real talk note) |
| Look | Composer **Look** button and `⋯` → Persona → Look at an image |
| Check setup / Live call | Composer **Set up live** / **Go live** |
| New persona | `⋯` → Persona → New persona (rail also keeps *+ New persona*) |

### Welcome, empty states and Presenter draft mode

- **Goal-first welcome** - on a fresh install (`avatar.welcome.v1.done` unset) with no messages,
  `WelcomePanel` asks *"What should your persona help you do first?"* and offers four built paths:
  - **Practice** → selects the coach persona (Vera), focuses the *Job interview* scenario card when
    available and shows the coach scenario grid.
  - **Present** → selects the presenter persona (Lyra), opens Presenter studio with the
    **Course intro** template preloaded (16:9, burned captions, starter script).
  - **Ask** → selects the document persona (Atlas) and opens the persona editor focused on the
    knowledge section.
  - **Talk / Just explore** → selects the companion persona (Nova) and shows text openers.
  - There is a *Skip for now* action and an expandable *How your data works* summary. No microphone
    or camera test happens in onboarding; `getUserMedia` is only called after an explicit user
    action (record, live-call check/start, voice sample).
- **Empty conversation** - `EmptyConversation` shows the persona role line, privacy line, three
  job-oriented starters, the demo banner when the built-in demo model is active, coach scenario
  cards for coach personas and an **Ask about your documents** card for assistant personas
  (with *Add documents* jumping to the knowledge section and *Try a sample question*).
- **Presenter templates and draft-only mode** - the studio always opens from the header. A
  template row (Course intro, Weekly update, Product explainer, Lesson clip, Custom) prefills
  frame, captions, style and starter copy while preserving non-empty user scripts. When a photo or
  renderer/voice helper is unavailable, Presenter studio explains what is missing, links to the
  setup guide, and lets the user draft, polish, save scripts and download SRT/VTT; preview/render
  buttons are replaced by a **Save script** action and queueing is disabled. With rendering
  available, the sticky footer keeps **Preview 3s** and **Generate video**; Brand kit, import
  sources, translate/dub and batch tips live in disclosures. Rendered clips show a result card
  (Download MP4/SRT/VTT, Export pack, Share, Verify provenance, Make another like this) above
  **Recent renders**, and failed jobs show a reason card with Retry and Setup guide.

Key state lives in `App.tsx` with refs for speech runs, audio elements and timers. A speech run
counter invalidates queued TTS chunks when the user changes persona, closes a call or starts a new
reply. The mobile audio trick is small: one reusable `<audio>` element is created and unlocked
inside the tap gesture, then reused for the first synthesized chunk.

## Sending and speaking

1. `sendMessage()` calls `POST /api/conversations/{id}/messages` (or creates a conversation first)
   and appends the user/assistant messages returned in the response.
2. If a pending action comes back, the approval card appears instead of automatic speech.
3. Otherwise `speak()` splits the reply into chunks, fetches `/api/tts` for the first chunk,
   prefetches the next, and plays chunks sequentially with `Synthesizing…` / `Speaking…` states.
4. Every assistant message has **Play reply** so a mobile user can replay audio on demand even when
   Voice is off. Autoplay failures show a clear hint instead of a generic error.

## Voice interactions

- **Spoken replies toggle** - one composer control with speaker icon and `aria-pressed`; no duplicate
  header toggle.
- **Record voice message** uses `MediaRecorder`, uploads to `/api/stt`, and inserts the transcript
  into the draft (never auto-sends).
- **Look** attaches one image with explicit consent; the image is sent once to
  `/api/conversations/{id}/look` and never stored.
- **Live call** opens `LiveCallModal` on `WS /api/conversations/{id}/live`: microphone capture,
  16 kHz PCM16 frames, captions, mute, barge-in and end-call controls. `CallPreflightModal` checks
  WebSocket ping, microphone, playback and TURN connectivity advice before a call.

## Routing, shell foundation and accessibility (Phase 1)

- `main.tsx` wraps `App` in `BrowserRouter`. `App` uses a route table from `routes.ts`:
  public routes (`/verify`, `/share/:token`, `/embed/:token`) render outside any shell; migrated
  routes (`/`, `/welcome`, `/login`, `/register`, `/personas/new`, `/personas/:id/:tab?`,
  `/apps`, `/practice`, `/practice/s/:id`, `/practice/s/:id/review`, `/imagine`, `/animate`, `/look`, `/sing`, `/sound`, `/enhance`, `/cutout`) render the new views inside
  `AppProviders` + `AppShell`; `/present`, `/present/new`, `/present/:clipId`, `/ask`,
  `/ask/t/:threadId`, `/studios`, `/studios/:studioId?`, `/library`, `/settings/:section?`, `/labs`
  and `/chat` still render the legacy Studio shell and will be replaced view by view in later
  Phase 1 slices; `/settings/models` renders Models & device; `/studio` redirects to `/`; unknown
  paths render `NotFound` with a Home link. The new routes use the `AuthGate` in `AppProviders`;
  legacy Studio keeps its own auth gate.
- FastAPI serves the built `web/dist/index.html` for app deep links via an SPA fallback (with tests
  for app routes, static assets, missing-asset 404s, `/api` 404s and server-rendered `/kiosk`,
  `/overlay`, `/puppet`, `/traces`, `/accessibility` priority). The service worker cache is bumped
  to `avatar-shell-v2` and falls back to cached `/index.html` or `/` for offline navigation while
  never caching `/api`.
- `AppShell` (used by the new views as they migrate) provides a 250px sidebar, main outlet, mobile
  bottom nav (Home, Practice, Present, Ask, Library), skip link and global `Ctrl/⌘+K` palette.
  `Sidebar` holds the Create outcome menu, primary/backstage nav, personas cast with role labels and
  context pill; `MobileTopBar` shows a contextual title, persona/chat sheet with Settings/Labs links
  and palette button; `CommandPalette` filters pages, actions and personas with arrows/Enter/Escape.
- Design foundation lives in `styles/tokens.css` (default **The Living Stage** dark theatrical
  palette — aubergine canvas, cream ink, rose/gold/mint/violet stage light — with an optional
  `[data-theme='daylight']` light palette), `styles/base.css` (reset, focus-visible,
  reduced-motion/Calm guards, primitive and shell styles) and `styles/creative.css` (imported last:
  the creative visual layer for the shell, Home, Persona atelier, Casting Room, Practice, Review,
  `StagePresence` and dark glass dialogs/inputs). Reusable primitives in `ui/primitives.tsx`:
  Button, IconButton, Card, Badge, Tabs, Stepper, Spinner, Field, Callout, EmptyState, Avatar (now
  mode-tinted), ProgressBar; `ToastProvider`/`useToast`; `useAsyncAction`; `useMediaQuery`/
  `useIsMobile`; `Sheet`; `Icon` SVG set with stage marks (sparkles, masks, book, wave, arrow);
  `shell/StagePresence.tsx` lit portrait/stage hero with listening/thinking/speaking states.
  `creative.css` is the single place to change the visual language of the new views.
- Dialogs use the shared `Modal` primitive: portal layer, `role="dialog"`, `aria-modal`,
  `aria-labelledby`, focus trap and restore, topmost-only Escape (unless busy), background
  `inert`/`aria-hidden` with state restoration, nested-dialog stacking and optional form wrapper.
  All existing modals were migrated. `LiveCallModal` asks for confirmation before ending an active
  call and releases media/socket on end and unmount. Axe-core WCAG A/AA checks run in Playwright for
  the studio and a modal; metadata text has a 12px floor.
- **Coach inline flow:** after 3+ user turns a coach conversation shows an inline *End & get
  feedback* card (also in the room `⋯` menu). `CoachInlineFeedback` renders the headline, overall
  score, What worked with quotes, Try next, next drill and actions *Try drill now*, *Ask Vera about
  this*, *Turn into clip script*, *Score again*. The active coach scenario and session number appear
  in the header context; the old header/menu Coach feedback button is gone.

## Outcome-first views: Home, personas and Practice v1

Routes `/`, `/welcome`, `/login`, `/register`, `/personas/new`, `/personas/:id/:tab?`, `/practice`,
`/practice/s/:id` and `/practice/s/:id/review` now render the new views inside `AppProviders`
(Toast, Capabilities, Personas, Conversations, Voice, LiveCall plus accounts `AuthGate`) and
`AppShell` with a per-view `ViewBoundary`. Legacy `/chat` (legacy Studio), `/present*`, `/ask*`,
`/studios*`, `/library`, `/settings/:section?` and `/labs` still render the previous Studio shell
until their view slices land; `/settings/models` renders the Models & device page and `/studio`
redirects to `/`.

- **Providers and helpers:** `state/` holds `CapabilitiesProvider`, `PersonasProvider`,
  `ConversationsProvider`, `VoiceProvider`, `LiveCallProvider`, `useDraft` and `AppProviders`.
  Views read data only through providers or `api/*` modules (a lint test forbids direct `fetch` in
  `web/src/views`). `shell/personaRole.ts` provides `personaRoleLabel`, `personaDisplayName` and
  job helpers; `shell/personaTemplates.ts` holds the starter templates (`roleLabel`, `purpose`,
  `defaultMode`, `defaultJobs`, suggested voice/look) and the Nova/Vera/Atlas/Lyra examples;
  `shell/PersonaPicker.tsx` is the shared "Who's helping?" one-click switcher; `shell/TruthPill`
  opens the Models & device destination sheet; `shell/SetupChecklist` lists only missing setup
  items and hides when complete.
- **Home (`/`):** `views/home/HomeView.tsx` with `useResumeItem` (practice session, render job,
  conversation/ask thread or reminder), three outcome cards (Practice, Present, Ask), *Just talk to
  Nova*, enabled-Studios strip (empty until Studios ship), setup checklist and truth pill.
- **Personas (`/personas/new`, `/personas/:id/:tab?`):** `views/persona/CreatePersonaView.tsx`
  (purpose gallery + optional look/voice + card import as secondary action) and
  `views/persona/PersonaView.tsx` with Overview, Look & voice (portrait CRUD, preset voice preview,
  consent-gated custom voice), Memory (`MemoryPanel`, `MemoryDrawer` proposals/accept/edit/dismiss,
  add, edit, forget, forget all), Knowledge (upload, status, delete, use-when-answering toggle) and
  Settings (name, role/tagline, language, Advanced capability set and raw instructions, export,
  confirmed delete). Persona photo removal uses `DELETE /api/personas/{id}/photo`. The legacy
  create/edit persona modals and header import are removed.
- **Practice v1 (`/practice`, `/practice/s/:id`, `/practice/s/:id/review`):**
  `views/practice/PracticeHome.tsx` (goal cards, localStorage 7-session plan, recent sessions),
  `PlanBuilder` (topic, hardest-part chips, `PersonaPicker`), `PracticeRoom.tsx` (280px presence
  panel, transcript, draft-persisted composer, hold-to-speak when STT is available, Type instead,
  captions and spoken-reply toggles, room menu Real talk/Pause/End, 3-turn feedback prompt) and
  `ReviewView.tsx` (scorecard, criterion deltas, drill/ask/clip actions). `api/coach.ts` wraps
  scenario/session/feedback endpoints with tests.
- **Tests:** Vitest covers providers, `useDraft`, `ErrorBoundary`, `PersonaPicker`/role helpers,
  Home, Persona workspace and Practice; Playwright covers Home, Persona tabs/consent and the
  Practice goal → room → 3-turn feedback → review flow on desktop and mobile.

## Present, Ask, Library, Settings and Labs (Phase 1 continuation)

Routes `/present`, `/present/new`, `/present/:clipId`, `/ask`, `/ask/t/:threadId`, `/library`,
`/settings/:section?` and `/labs` now also render inside `AppProviders` + `AppShell` using the
Living Stage visual layer (`styles/studio-views.css`). Only `/chat`, `/studios` and
`/studios/:studioId?` still render the legacy Studio shell.

- **Practice progress (`views/practice/progress.ts`):** per-criterion trend points/deltas for the
  review card; no streaks or leaderboards.
- **Present (`views/present/`):** `PresentHome`, `PresentStudio` (3-step Script → Presenter →
  Preview & render with sticky actions and draft autosave), `ClipResult`, `presentUtils.ts`
  (timing estimates, project localStorage) and hooks under `hooks/` for drafts, source import,
  brand kit, saved scripts, job polling, preview and exports. Legacy `PresenterModal` is deleted;
  `/chat` opens the new studio through navigation. `api.ts` adds `presenterJob(jobId)`.
- **Ask (`views/ask/`):** `AskView`, `citations.ts` (`parseGroundedAnswer` / `citationSummary` —
  maps `[n]` markers to documents, keeps missing sources explicit, never fabricates sources) and
  `askMarkers.ts` (local general-thread marker until the backend flag exists). Documents rail is a
  full rail on desktop and a Sheet on mobile; answer actions are Read aloud, Save as note and Turn
  into clip script.
- **Library (`views/library/`):** `LibraryView` with URL-synced Clips, Chats, Answers, Notes,
  Shares, Reminders and Receipts tabs; `libraryUtils.ts` has audit labels/summaries, persona
  grouping and conversation workspace mapping.
- **Settings (`views/settings/`):** `SettingsLayout` + `SettingsSections` implement Care,
  Household, Models & device, Data & privacy, Publishing & compliance, Sharing (with visitor
  channels), Account, Install app, Security & audit and About; `api.ts` adds `auditVerify`,
  `auditExport` and `doctor`. `/settings/models` is now a section inside the shell.
- **Labs (`views/labs/`):** `LabsLayout` (Connectors, Developer, Streaming & devices, Play & host,
  Experimental) with honest `Available / Needs helper / Contract only` cards and no dead controls;
  `LabsConnectors` is the Modal-free full-page MCP manager. Legacy Studio's MCP menu entry links to
  `/labs?section=connectors`.
- **Docs:** `README.md`, `docs/architecture.md` (numbered presentation walkthrough with Mermaid
  diagrams and exhaustive non-Avatar component/model inventory), design doc §6.13 and
  `docs/design/README.md` refreshed alongside the new views.
- **Recovery pass (feature parity and user-first docs):**
  - Fun-first Home and docs: `HomeView` leads with "Say hi to your persona.", a primary Play CTA
    to `/talk`, and a **Play with your persona** row (Talk & Play, Cast a new character, Make a
    talking clip) before the **When you want to get things done** row (Practice, Present, Ask); the
    sidebar has a first-class `Talk & Play` entry pointing at `/talk` and the brand tag reads "your
    AI character studio".
  - `views/talk/TalkView.tsx` (`/talk`, new Living Stage route): active persona on stage, text chat
    through `ConversationsProvider`, starter chips, recent-chat chips, New chat, Hold to speak /
    audio replies via `VoiceProvider`, Hear it, Make a video reply (`api.renderVideo`), Remember
    (`api.rememberMessage`), Start a live call (`LiveCallModal`) and `MemoryDrawer`. `/chat` stays
    on the legacy Studio route for existing tests and deep links. Casting Room (`CreatePersonaView`)
    reorders starter templates fun-first (Companion, Storybook narrator, Family interviewer, Venue
    docent) under the heading "Who do you want to bring to life?"; Settings hero reads "Your studio,
    your way" and the Models panel is titled "Model & connections".
  - `README.md` uses the fun-first hero banner `docs/assets/banner-hero-v7.png`, the Living Stage
    screenshot gallery in `docs/assets/living-stage/`, the 11-slide architecture deck (two
    user-oriented slides then nine technical slides) and the `Made for you — whatever you do`
    audience section; `ARCHITECTURE.md` points at the same deck.
  - `state/studioPreferences.ts` wires Real talk and Calm defaults into `NewShellLayout`,
    `PracticeRoom` and legacy `/chat`.
  - `PresentStudio` restores script translation with glossary, segment translation and per-segment
    preview; `usePresenterSource.translateScript` and `usePresenterPreview.runPreview({full})` carry
    the API calls.
  - Channels support per-channel embed snippets, Copy snippet and Rotate token; Data & privacy
    "Voice & photos" sends `['voice','photos']`; backend `ForgetRequest` accepts `photos` and removes
    the stored portrait.
  - Ask "Save as note" calls `api.createNote` (`POST /api/notes`).
  - Settings has a Local insights section (`/settings/local-insights`); legacy Studio menu entries
    route to new pages and the replaced modals (`NotesModal`, `AnalyticsModal`, `AuditModal`,
    `ChannelsModal`, `PrivacyModal`, `TasksModal`, `WellbeingModal`) are removed.
  - Persona Settings includes "What can this persona help with?" toggles for Practice, Present,
    Ask, Talk and Tools with a localStorage fallback (`avatar.personaJobs.v1`); `personaEnabledJobs`
    reads stored jobs first.
  - Tests include the new Present translation/segment flows, working preferences, channel
    rotation/snippet, photos forget scope, analytics section, persona capabilities and axe checks
    for the new views (desktop and mobile).

## Public pages

`main.tsx` mounts `App` inside `BrowserRouter`; routes choose the public page or the app shell:

| Path | Component | Purpose |
| --- | --- | --- |
| `/` (and app routes) | Studio | Private workspace; app routes are handled by the React router. |
| `/share/{token}` | `SharePage` | Read-only conversation or clip share with password/expiry/limit handling and AI label. |
| `/embed/{token}` | `EmbedPage` | Visitor chat widget and `<avatar-stage>` host page. |
| `/verify` | `VerifyPage` | Upload MP4, PNG or WAV to check provenance, AIGC metadata and watermark. |
| `/kiosk` | API HTML shell | Touch kiosk session status and pair code. |
| `/overlay` | API HTML shell | Transparent labelled OBS browser-source lower-third. |
| `/puppet` | API HTML shell | Local webcam motion-tracking human-puppet page. |
| `/traces` | API HTML shell | Opt-in local turn-span viewer. |
| `/accessibility` | API HTML shell | WCAG 2.2 AA / EN 301 549 partial-conformance statement. |

## PWA, mobile and accessibility

- `manifest.webmanifest` and generated icons make the studio installable; `sw.js` caches only the
  offline app shell and never caches `/api` responses.
- Safe-area padding, viewport-fit and mobile-friendly modals keep the composer usable on phones.
  On ≤720px the mobile top bar keeps *New conversation* and **Recents** (`RecentsSheet` with open,
  new and delete), the persona carousel is replaced by **CastSheet**, status/local pills collapse,
  the presence stage becomes a compact strip and the composer keeps a full-width text row.
- `prefers-reduced-motion` disables animations and transitions; **Calm mode** hides the avatar
  picture and motion; `CompanionFace` is the fallback when no photo is present.
- The shared `OverflowMenu` supports arrow/Home/End navigation, Escape with focus return, outside
  click close and disabled-item skipping. Icon buttons carry `aria-label`/`aria-pressed`, status
  text uses live regions, and the composer has a hidden label. The current conformance statement is
  at `/accessibility`.
- Demo mode is stated plainly: the provider pill says **Demo model** (or **Model connected**),
  clicking it opens **Models & device → What leaves this machine?** with the exact model name,
  endpoint URL, configured destinations, outbound allowlist and redaction state; the same content
  is available at `/settings/models` and from Studio menu → Status → Models & device, and an
  expandable `DemoBanner` in the conversation explains how to connect a real model.

## Build and tests

```bash
cd web
npm install
npm run dev      # Vite dev server on :5173, proxies to the API on :8787
npm run build    # tsc --noEmit && vite build -> web/dist
npm test         # Vitest (jsdom + Testing Library; includes the retired-copy lint)
npm run test:e2e # Playwright smoke flows against vite preview with mocked /api
```

The test harness lives in `web/src/test/`: `fetchMock.ts` records calls and returns deterministic
JSON, `fixtures.ts` provides typed entity factories, `render.tsx` is the shared render helper and
`copyLint.test.ts` fails if retired developer phrasing returns to `web/src`. Playwright covers
desktop and mobile (390×844) plus a 360px narrow-phone check; its mock in `web/e2e/mockApi.ts`
serves auth, meta, personas, conversations, notes, coach scenarios, presenter metadata and message
turns entirely inside the browser page. Install the browser once with
`npx playwright install chromium`.

The built `web/dist` can be served by the API (`avatar serve --web-dist ..\web\dist`), by the
Docker image, or by any static host/reverse proxy in front of the API.

## Legacy retirement, fonts, motion and CSS budget (P1-88, P2-60, P2-64, P2-67)

- **Legacy `Studio()` monolith removed (P1-88):** `web/src/App.tsx` now only mounts the new shell
  routes; `/chat` renders `TalkView` inside the shell, `/studio` redirects home, and
  `/studios/...` paths render the Studios views. Dead legacy components (`CallPreflightModal`,
  `EmptyConversation`, `CoachFeedbackModal`, `ExportDialog`) were deleted. `App.tsx` dropped from
  ~2,490 lines to ~190 lines.
- **Self-hosted fonts (P2-60):** `@fontsource-variable/source-serif-4` (display) and
  `@fontsource-variable/inter` (body) are imported from `main.tsx`; the bundles ship inside
  `web/dist/assets` with no external font CDN requests. Tokens use
  `'Source Serif 4 Variable'` / `'Inter Variable'` with system fallbacks.
- **Motion pass (P2-64):** page-enter transition and render shimmer use 160–220 ms ease-out
  tokens; `prefers-reduced-motion` collapses animations and transitions. Playwright stores
  visual snapshots for Home, Present studio, Practice room and the Ask answer state.
- **Legacy CSS cleanup (P2-67):** dead selector rules were purged from the legacy layers after
  the views migrated. Source CSS before/after: `styles.css` 111,947 → 81,030 bytes,
  `styles/creative.css` 88,186 → 88,186 bytes, `styles/studio-views.css` 75,916 → 74,723 bytes,
  `styles/base.css` 26,293 → 26,293 bytes (total 302,342 → 270,232 bytes; 256 dead rules and 8
  empty at-rules removed). Dynamic class prefixes (`ui-button-${variant}`, `ui-badge-${tone}`,
  `labs-badge-${status}`) are retained deliberately.
- **Labs cleanup (P3-17):** no legacy modal/sheet settings remain in the shell; backstage,
  kiosk and device tools live in Labs & API with honest statuses, and deleted legacy dialogs
  were removed with `Studio()`. The settings sections remain on `/settings/*` inside the shell.
- **Photo-first entry:** the fastest new-user path is **Home -> Make a clip from my photo**
  (`/present/quick`) -> upload photo -> one line -> Create my clip. `QuickClipStudio` creates or
  reuses a `My clip star` presenter persona, uploads the photo through the existing persona photo
  endpoint and queues a normal presenter job, then opens the standard clip result page. `/welcome`
  lists the photo clip first while keeping Practice, Present, Ask, Memoir and Explore; Present
  Home leads with the quick action and keeps the full studio/templates as **New clip**. After the
  first clip, `NextStepsShelf` ranks ten next things (voice, live call, chat/video replies,
  Storybook, Practice, Ask, Memoir, Docent, Care, Settings/Labs), promoting the first incomplete
  step as "Suggested next". No routes or existing controls were removed.
- **Bundle record (P1-88):** baseline before this batch: JS 604.19 kB (gzip 171.80 kB), CSS
  236.47 kB (gzip 39.50 kB). After removing the legacy Studio, purging dead CSS, adding the
  Studios views/i18n and self-hosting fonts (13 woff2 files): JS 639 kB raw, CSS 228 kB raw.
  The removed Studio code was offset by four new studios and the i18n dictionaries.
