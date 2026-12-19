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
| `web/src/components/` | Self-contained modal panels and public pages. |
| `web/src/styles.css` | Night-studio design system, responsive rules, reduced-motion and mobile polish. |
| `web/public/` | Manifest, service worker, icons and embed script. |

## Screens and state

The Studio has one primary workspace and a drawer of modal panels.

- **Left rail** - brand, *New conversation*, persona list (Nova, Vera, Atlas, Lyra and custom
  personas), recent conversations, and the signed-in account/sign-out controls when accounts are
  enabled.
- **Presence stage** - the persona's photo or an illustrated `CompanionFace`, the spoken video
  reply (when rendered) or the idle presence, state pills (`Listening`, `Thinking`, `Speaking`),
  voice picker and the Presenter shortcut.
- **Conversation** - stage header, transcript of messages with emotion/gesture metadata, pending
  approval cards, safety cards, coach cards, and the composer.
- **Composer** - text field, send, mic record, optional **Look** one-shot image, **Check setup**,
  **Live call**, voice mute/unmute and (on narrow screens) a compact tool row. The text field takes
  its own full-width row on mobile so buttons never squeeze it.
- **Modal panels** - Persona editor/create/import, Presenter studio, Wellbeing, Privacy, Audit,
  Notes, Tasks, Channels, MCP connectors, Analytics, Coach feedback, Export, Share, Live call, Call
  preflight, Provenance and the first-run tour.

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

- **Voice toggle** in the header and mobile composer; `Voice on/off`.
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
- Icon buttons carry `aria-label`/`aria-pressed`, status text uses live regions, and the composer
  has a hidden label. The current conformance statement is at `/accessibility`.

## Build and tests

```bash
cd web
npm install
npm run dev      # Vite dev server on :5173, proxies to the API on :8787
npm run build    # tsc --noEmit && vite build -> web/dist
npm test         # Vitest
```

The built `web/dist` can be served by the API (`avatar serve --web-dist ..\web\dist`), by the
Docker image, or by any static host/reverse proxy in front of the API.
