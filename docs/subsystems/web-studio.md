# Web Studio

The Studio is a React 18 + Vite + TypeScript PWA in `web/`. It is one responsive application for
desktop and mobile, plus a few small public pages that share the same bundle.

## Where it lives

| Path | Role |
| --- | --- |
| `web/src/App.tsx` | The studio shell and stateful flows: personas, conversations, sending, voice playback, live call, presenter, and modal wiring. |
| `web/src/api.ts` | Typed HTTP client for the API. |
| `web/src/types.ts` | Shared response and entity types. |
| `web/src/media.ts`, `format.ts` | Audio helpers, speech chunking, formatting. |
| `web/src/components/` | Self-contained modal panels, public pages, `OverflowMenu` and `DemoBanner`. |
| `web/src/test/` | Vitest + Testing Library setup, fetch mock, typed fixtures, copy lint. |
| `web/e2e/` | Playwright smoke flows with a deterministic in-page API mock (`mockApi.ts`, `studio.spec.ts`). |
| `web/src/styles.css` | Night-studio design system, responsive rules, reduced-motion and mobile polish. |
| `web/public/` | Manifest, service worker, icons and embed script. |
| `web/vite.config.ts` | Vite build/dev proxy and Vitest jsdom test environment. |
| `web/playwright.config.ts` | Desktop 1440×900 and mobile 390×844 Playwright projects against `vite preview`. |

## Screens and state

The Studio has one primary workspace and a drawer of modal panels.

- **Left rail** - brand, *New conversation*, persona list (Nova, Vera, Atlas, Lyra and custom
  personas), recent conversations, and the signed-in account/sign-out controls when accounts are
  enabled.
- **Stage header** - compact row: persona name (click to edit) and role/tagline on the left, and on
  the right the contextual **Presenter studio** action when lip-sync is available, a status badge, a
  truthful context pill and one `⋯` **Studio menu**. On phones the header is a single row: persona
  title and the menu (status/local pills collapse).
- **Presence stage** - the persona's photo or an illustrated `CompanionFace`, the spoken video
  reply (when rendered) or the idle presence, and state pills (`Thinking`, `Speaking`). Mood/gesture
  debug labels are not shown in the UI.
- **Conversation** - room `⋯` menu (Calm mode, Real talk), demo-model banner when the built-in demo
  model is active, transcript of messages, pending approval cards, safety cards, coach cards, and
  the composer.
- **Composer** - text field, send, mic record, optional **Look** one-shot image, **Set up live**,
  **Go live**, one **Spoken replies** toggle (speaker icon, `aria-pressed`) and (on narrow screens)
  a compact tool row. The text field takes its own full-width row on mobile so buttons never
  squeeze it.
- **Modal panels** - Persona editor/create/import, Presenter studio, Wellbeing, Privacy, Audit,
  Notes, Tasks, Channels, MCP connectors, Local insights, Coach feedback, Export, Share, Live call,
  live call check, Provenance and the first-run tour.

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
| Tour | `⋯` → Help → Replay tour |
| Wellbeing | `⋯` → Tools & records → Wellbeing |
| Coach feedback | `⋯` → Tools & records → Coach feedback (temporary until inline feedback lands) |
| Export / Share | `⋯` → Share & export |
| Sign out | `⋯` → Account → Sign out (accounts mode) |
| Presenter studio | Contextual primary action in the header when lip-sync is available |
| Voice on/off | Single **Spoken replies** control in the composer |
| Calm / Real talk | Conversation `⋯` → Room options (with a one-line Real talk note) |
| Look | Composer **Look** button and `⋯` → Persona → Look at an image |
| Check setup / Live call | Composer **Set up live** / **Go live** |
| New persona | `⋯` → Persona → New persona (rail also keeps *+ New persona*) |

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

## Public pages

`main.tsx` mounts `App`, which chooses a page by location:

| Path | Component | Purpose |
| --- | --- | --- |
| `/` | Studio | Private workspace. |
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
- `prefers-reduced-motion` disables animations and transitions; **Calm mode** hides the avatar
  picture and motion; `CompanionFace` is the fallback when no photo is present.
- The shared `OverflowMenu` supports arrow/Home/End navigation, Escape with focus return, outside
  click close and disabled-item skipping. Icon buttons carry `aria-label`/`aria-pressed`, status
  text uses live regions, and the composer has a hidden label. The current conformance statement is
  at `/accessibility`.
- Demo mode is stated plainly: the provider pill says **Demo model**, and an expandable
  `DemoBanner` in the conversation explains that replies are simulated and how to connect a real
  model.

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
serves auth, meta, personas, conversations, notes, presenter metadata and message turns entirely
inside the browser page. Install the browser once with `npx playwright install chromium`.

The built `web/dist` can be served by the API (`avatar serve --web-dist ..\web\dist`), by the
Docker image, or by any static host/reverse proxy in front of the API.
