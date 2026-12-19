# Avatar Studio redesign 2026 — The Open Studio and The Living Stage

Status: **design source of truth — implementation in progress** · Owner: product + frontend +
backend. The canonical progress checklist is in
[`studio-redesign-2026-execution.md`](studio-redesign-2026-execution.md).

This document is the full design and delivery plan for rethinking Avatar's user interface,
navigation, onboarding, visual language and product packaging. It keeps the existing backend
capabilities, local-first / consent-first / human-approval invariants and public URLs, while
replacing the "everything for everyone" console with **The Open Studio**: an experience built
around one persona and four clear jobs, staged in **The Living Stage** visual language (a warm,
theatrical, after-hours creative studio; the optional Daylight palette remains available).

## 1. Executive verdict

Avatar's problem is not too many features. It has no product object between "capability" and
"screen". The old front door asks the user to assemble a reason to use Avatar from parts: abstract
modes, a generic chat shell, a toolbar of admin/developer controls, overlapping modals and vertical
packs that exist only in the API.

Avatar's strongest asset is the combination:

> **One persistent, ownable AI persona — with a face, a voice, memory, your documents and your
> rules — that can rehearse with you, answer from your material, and speak on camera.**

The redesign makes that the front door: **one calm launchpad, four working stages (Practice,
Present, Ask and Talk), a cast of personas, one library, a shelf of studios and a backstage for
settings and Labs.**

- **Primary ICP:** the independent coach, educator or creator — one person or a tiny studio,
  technically comfortable enough to self-host, privacy-conscious, with recurring practice and
  talking-head content needs.
- **Jobs to lead with:** Practice, Present, Ask, Talk.
- **Hero Studios:** Memoir, Storybook, Docent (everything else goes to Labs & API or stays as an
  honest API contract).
- **Concept name:** **The Open Studio**, staged in **The Living Stage** visual language — warm,
  theatrical, editorial and calm; the optional `[data-theme='daylight']` palette remains as a light
  alternative.
- **North Star:** **Weekly Completed Outcomes (WCO)** per active install — a completed practice
  with feedback, a rendered labelled clip, a cited answer, or a saved memoir/story chapter.

Avatar is a persona reply studio: the reply — text, voice, face, memory, video — is the product.
Microphone input is one optional way to ask, alongside typing, documents and one-click prompts.

---

## 2. Current state — evidence from the repository

| Area | What exists | UX reality |
| --- | --- | --- |
| Studio shell | `web/src/App.tsx` (~5,000 lines / ~196 KB) orchestrates personas, conversations, voice, calls, Presenter, coach, memory, knowledge, trust and all modal flags | One screen with a growing toolbar and many overlays. No routed IA inside the Studio: `/` always renders Studio; only `/verify`, `/share/:token`, `/embed/:token` have routes. |
| Styling | `web/src/styles.css` (~5,500 lines / ~98 KB) with append-only feature layers and 20+ media queries | Dark neon "night studio" look regardless of task; pill-heavy; tiny mono metadata; inconsistent Unicode/emoji icons. |
| Personas | Backend presets: Nova (companion), Vera (coach), Atlas (assistant), Lyra (presenter) | Persona and "mode" are fused; persona cards are near-identical thumbnails; the same `CompanionFace` is used for every photo-less persona. |
| Header | Buttons for Look, Check setup, Live call, voice select/toggle, Presenter, Notes, Audit, Channels, Privacy, Tasks, MCP, Analytics, Tour, Wellbeing, Coach feedback, Export, Share, Calm, Real talk | A sitemap rendered as buttons in one wrapping row; on mobile it becomes a pill wall above the conversation. |
| Modals | ~20 booleans/IDs in `Studio()`: Create, Presenter, Persona editor, Notes, Audit, Export, Share, Coach feedback, Live call, Preflight, Provenance, Channels, Import, Privacy, Tasks, Connectors, Analytics, Wellbeing, break modal, tour | No URLs, no back-button behavior, no deep links; focus not trapped; background not inert; mobile history is hidden. |
| Practice | Coach scenarios exist and are the best empty-state pattern; feedback lives in a separate header button + modal | No plan, no "today's session", no integrated end-of-session feedback, no progress/mastery UI. |
| Present | Presenter modal has styles, voice, framing, captions, brand kit, imports, polish, segments, translation, preview, queue, export pack | One scrolling modal; primary actions at the bottom; hidden entirely when lip-sync is unavailable; batch needs `---` syntax; queue is the only output list. |
| Ask / knowledge | Knowledge docs live inside the Persona editor; backend injects excerpts and asks the model to cite filenames | No Ask workspace, no structured sources/citation UI, no document manager; internals (FTS5, embedding URL) leak into UI. |
| Memory & notes | Memory notes, auto proposals, saved notes, knowledge docs and tasks exist | Four overlapping concepts in separate places; proposals are not inline; `NotesModal` exposes `save_note` and `~/.avatar/notes`. |
| Trust | Voice consent, minor mode, guardian consent, CN profile, quiet hours, breaks, Real talk, crisis cards, approvals, audit, forget scopes, provenance, `/verify`, AI labels | Strong primitives, wrong packaging: consent buried in creation form, Wellbeing mixes adult care/child safety/China compliance, approvals titled with tool names, privacy modal reads like an operator console. |
| Integrations | Channels, embeds, shares, webhooks, MCP, sandbox, AG-UI, devices, kiosk, OBS/WHEP, human-puppet, shells | `ChannelsModal` asks for CIDR/rate/concurrency/JSON before a simple embed; `ConnectorsModal` is a raw MCP console in the header. |
| Packs | Backend/services for Memoir, Storybook, Reminiscence, Docent, Tabletop, Roleplay, Drama, Outcome metrics, Estate, Child safety, Devices, Kiosk, OBS/WHEP | Several have no frontend API client and no UI: invisible in the Studio. |
| Onboarding | `FirstRunTour` modal with four setup steps including mic/camera tests before any reply | Teaches implementation (modes, presets, permissions) instead of producing a first useful win. |
| Stale copy | "Mock model", "next slice"/"next milestones" presence captions, `save_note`, `~/.avatar/notes`, FTS5/embedding env names, emotion/gesture debug labels | Undermines confidence; reads like an internal developer build. |

### 2.1 What is genuinely good and must survive

1. Coach scenario cards — named, bounded, with criteria; the template for every job.
2. Approval cards — editable arguments where supported, expiry, explicit on-screen decision, audit.
3. Provenance modal and `/verify` — a real differentiator; keep one click from every output.
4. Explicit voice consent, bilingual consent, child-clone prohibition, estate labels.
5. Crisis support card, Real talk, quiet hours, break prompts, Calm mode.
6. Public pages `/share`, `/verify`, `/embed` — keep URLs, restyle.
7. Local-first honesty: fail-soft, opt-in egress, mock/demo mode, no fake capabilities.

---

## 3. Critique

### 3.1 The shell is a capability console, not a product

- The header is a sitemap: every action, toggle, admin log and primary product action looks like
  the same small pill. A compliance log, "Presenter studio", a persona switcher and a safety
  control have equal visual weight.
- On laptop the header wraps and competes with the persona name; on mobile the whole pill cloud
  sits above the presence card and conversation, pushing the composer far down.
- Modals are the architecture: workflows have no URL, no back behavior, no deep linking; reload
  drops the user on the first persona's latest conversation. No shared modal primitive means no
  focus trap, inert background, focus restore, or consistent Escape handling.
- The left rail is thin where it should be rich: brand, New conversation, persona list, Recent
  (hidden on mobile) and footer. There is no Home, Practice, Present, Ask, Library, Settings.
- There is no Library: clips only exist inside the Presenter modal; scripts, shares, notes,
  reminders, docs, memories and renders each live in a different place.

### 3.2 Persona and mode are conflated

- Creation asks "What should this persona help with?" with four mode-like options. A persona is
  also its mode, so "my interview coach who also makes weekly clips" is impossible without a
  second persona.
- Presenter is hidden unless lip-sync is ready; Coach feedback only appears in coach mode; rules
  are invisible and inconsistent.
- Presence is confused with identity: the large stage card is permanent even in text-only mode
  and consumes half the desktop room; on mobile it takes 300px+ before the chat.

### 3.3 Core jobs are hidden, split or absent

- **Practice:** good scenario cards, but no plan, no today's session, no integrated feedback, no
  progress view; mastery/outcomes/warm-up APIs are not wired into the GUI.
- **Present:** flagship flow is a long scroll modal; brand kit and importers come before the
  primary action; batch is hidden syntax; no output cards outside the modal.
- **Ask:** documents are buried inside the Persona editor; no source chips or passage viewer;
  no "not found in your documents" state; notes/tasks/memory/knowledge are fragmented.
- **Trust:** consent is a dense block in creation; wellbeing mixes three audiences; approvals
  talk in tool names; the privacy modal is cold and located in the header.
- **Integrations:** embed setup demands CIDR/JSON before the first snippet.

### 3.4 Onboarding and empty states sell setup instead of outcomes

- First run opens a modal tour; step 3 tests microphone and camera before any useful reply.
- Empty-state suggestions are capability demos ("What time is it?", "Save a note: buy milk")
  except the coach scenario grid.
- The mock model is shown as a provider label, so a first reply can feel bland without an
  explanation that it is a demo and how to connect a real model.

### 3.5 Visual and verbal language

- Near-black neon gradients, purple/pink glow, grid background and glass pills read as a sci-fi
  developer console, not a calm, trustworthy studio.
- Mono uppercase eyebrows everywhere, 9.5–11px meta text, mixed Unicode/emoji icons, pill for
  every control; no consistent type scale or icon set.
- Static photo with CSS gaze/blink overlays creates an uncanny "alive" promise; real lip-synced
  video appears as a separate element.
- Copy swings between developer terms and faux-intimate phrases with no consistent voice.

### 3.6 Mobile and accessibility

- At ≤980px recent conversations and rail footer are hidden with no replacement.
- Mobile top area = persona carousel + title + toolbar pills before conversation; modal forms are
  desktop layouts shrunk down.
- No focus trapping, background inert, focus restore; `LiveCallModal` lacks Escape; duplicate
  voice toggles have inconsistent icons/labels; small low-contrast metadata.
- Positives already present: reduced-motion CSS, Calm mode, skip labels, aria-pressed on many
  controls, live regions, role="log" transcript.

---

## 4. Audience and positioning

### 4.1 Primary ICP

**The independent coach, educator or creator** — one person or a tiny studio (speaking/career
coach, language teacher, course creator, consultant-trainer) running their own brand.

They:
- work on a laptop/desktop, often with a GPU box or a small GPU worker;
- can follow a setup guide, run Docker or a start script, but do not want to be administrators
  every day;
- have a face and a voice they are willing to put on camera (their own or a clearly disclosed
  persona);
- need to **prepare** real conversations and **produce** talking-head content on a cadence;
- own confidential notes, course material or IP they do not want in a random SaaS;
- care about consent, AI labels and verified provenance because AI slop damages their brand.

**Primary promise:**

> *Your own AI coach, guide and presenter — with your voice, your materials and your rules.*

### 4.2 Four jobs to own

| Job | When the user opens Avatar | What "done" looks like |
| --- | --- | --- |
| **Practice** | "I have an interview / pitch / hard conversation / lesson to prepare for." | A short practice session, specific feedback with quotes, and a next drill. |
| **Present** | "I need a talking-head clip by Thursday." | A labelled, captioned, exportable clip with provenance. |
| **Ask** | "What do my own documents say?" | A grounded answer with sources, optionally a note/reminder. |
| **Talk** | "I need to think out loud / a check-in." | A useful private conversation with memory the user controls. |

These are one product: practice yields a clip script; a document answer yields a clip or drill; a
clip yields a share and a memory; memoir prompts yield chapters.

### 4.3 Audience portfolio

| Rank | Audience | Job / loop | Fit & retention | Where it belongs | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | Independent coach / educator / creator (solo/tiny studio) | Prepare with Practice; publish with Present; ground in Ask; reflect with Talk | Recurring weekly content + practice; self-host comfort; needs trust/labels; face, voice, memory and docs all matter | Front door: Home, Practice, Present, Ask | Promote to core |
| 2 | Private knowledge professional / small team (consultant, researcher, small firm) | Ask own docs, notes, approval-gated reminders, read-only shares | High self-host willingness; accuracy/audit matter more than face; voice optional | Ask + Library + Settings; Present as "turn this answer into a clip" | Support strongly in core, not the whole brand |
| 3 | Reflective power user / "just talk" | Daily check-in, think out loud, private memory | Real value and great demo, but "chat with AI" is crowded; needs a non-guilt return loop | Talk (Nova) inside core | Keep as a job, not product identity |
| 4 | Families: memoir, parent-voice storybook | Weekly memoir prompt/interview; real voice/transcript/photos; storybook narration | Highest emotional "wow"; 52-week built-in cadence; strong fit for consent/estate/labels; buyers may be non-technical | Studios: Memoir, Storybook | Promote as hero Studios, not main identity |
| 5 | Care homes: staff-facilitated reminiscence | Themed sessions with photos/music; no camera; stats only by default | Strong social value; long sales/ethics cycle; needs staff workflows | Studios later (Care) | Postpone UI; keep API/service |
| 6 | Museums / venues: curator docent + kiosk/QR | Approved corpus → cited visitor answers with AI-docent label → entry kit | Clear venue value; trust/label story fits | Studio: Docent with kiosk kit | Ship after Memoir, not a toolbar item |
| 7 | Streamers, game hosts, theatre kids | Tabletop GM, roleplay, drama, human-puppet, device plush toys | Fun/viral; weak link to primary jobs; can pull UI toward gimmicks | Labs ("Play & host") | Hide from default nav |
| 8 | Developers / integrators | API, embeds, webhooks, MCP, AG-UI, OBS/WHEP, realtime, devices | Extend reach and contribute; do not need consumer UX | Labs & API / Settings → Developer | Serve explicitly, not in header |
| — | Mass non-technical consumer expecting app-store simplicity | — | Would force hosted SaaS and gut self-hosted thesis | Not targeted | Do not design for |
| — | Enterprise call centre / hosted SaaS buyers | — | Different requirements (SLA, multi-tenant, telephony) | Not targeted | Do not design for |
| — | Dictation / speech-to-text users | — | Microphone is optional input | — | Never position for |

### 4.4 Promote / template / hide / change / postpone

| Disposition | Items |
| --- | --- |
| **Promote to front door** | Home goal launchpad; Practice (plans, room, integrated feedback/progress); Present (templates, full-page studio, result cards, Shows); Ask (documents, citations, approvals); Memoir Studio UI; persona workspace; Library; trust at point of action. |
| **Templates / packs / roles** | Persona purposes: Speaking coach, Course presenter, Document guide, Companion, Family interviewer, Docent, Storybook narrator. Presenter templates: Course intro, Weekly update, Product explainer, Lesson clip, Museum teaser. Practice goals: Job interview, Presentation, Hard conversation, Language, Scam rehearsal, Custom 7-day plan. Talk: Daily check-in, Think it through, Weekly reflection. Studios: Memoir, Storybook, Docent, later Care. |
| **Move to Advanced / Labs & API** | MCP connectors/sandbox/raw tools, browser automation, webhooks, AG-UI, OBS/WHEP/overlays, realtime adapter, device bridge, human-puppet, tabletop/roleplay/drama, China vertical packs, voice QA/style checks, transport details, embedding config, raw system prompts/mode mapping, egress editing, audit log/hash-chain, archive/reports, API tokens, channel CIDR/limits/JSON abilities. |
| **Change location, not function** | Privacy/data → Settings → Data & privacy + inline "What I remember" drawer. Wellbeing → Settings → Care / Household / Publishing → Compliance. Analytics → Present Insights + Settings opt-in. Channels → Share hub. Tasks → Library → Reminders. Coach feedback → inside Practice review. Provenance → sheet from any provenance chip. Share/Export → on result card and Library. |
| **Remove from main UI (pattern, not backend)** | Header toolbar pills; auto-opening FirstRunTour; duplicate voice toggles; header Tour; mode radios as first persona question; `---` batch syntax from main path; "Mock model" pill; stale "next slice/milestone" captions; `save_note` / `~/.avatar/notes` / env names in user copy; gaze/blink overlays and fake waveform on static photo; debug mood/gesture labels in message meta. |
| **Postpone** | Dedicated UI for Reminiscence, Tabletop, Roleplay, Drama, human-puppet, device bridge, OBS/WHEP, realtime adapter, China packs; Presenter Shows calendar until singles/batches work; team accounts/multi-tenant. Keep API contracts documented. |

### 4.5 Retention loops (no guilt)

| Job | Return trigger | Accumulating asset | No-guilt rule |
| --- | --- | --- | --- |
| Practice | Today's 5 minutes for a dated goal; next drill from feedback; new scenario | Plan progress, rubric mastery, evidence quotes, Vera's memory of weak spots | No streaks, red badges, or lost progress; skipping changes nothing |
| Present | Saved Show template, clip due, script waiting for review, episode cadence | Clip library, reusable scripts, brand kit, Show settings | Optional gentle reminders; never auto-post |
| Ask | Growing trusted document library; unanswered questions; optional briefing from saved docs | Sources, Q&A threads, notes, approved reminders, cited answers reusable in clips/lessons | Reminders only when asked |
| Talk | Optional check-in prompt; "last time we talked about…"; opt-in weekly reflection | Curated memories, summaries, chosen threads | Real talk always one clear action away; no manipulative retention |
| Memoir | New weekly prompt in a 52-week arc; family sharing of a completed chapter | A growing book of real recordings, transcripts, photos, chapters | Chapters wait for you; life happens |

---

## 5. Hero journeys (end-to-end)

### 5.1 My private speaking coach (Practice — Vera)

**Who:** Maya, 34, independent product trainer preparing for a senior interview on Thursday.
**Goal:** Do a realistic rehearsal tonight and know what to fix.

1. Entry: Home resume card or "Rehearse something that matters" → Practice.
2. Goal picker: Job interview / Presentation or pitch / Hard conversation / Language.
3. Two quick questions: role type; what feels hardest (chips). "Vera will build a 7-day plan; change it anytime."
4. Persona: Vera "Speaking coach · warm and direct", with "Use a different persona".
5. Practice Room: medium portrait, "Interview rehearsal · Session 1 of 7", brief, **Hold to talk** primary, **Type instead**, audio/captions toggles; kebab has Real talk and Pause.
6. Session: five realistic questions with one natural follow-up; **End & get feedback** appears/non-blocking.
7. Review screen (not modal): "You're getting clearer", 3.4/5, "What worked" with quoted evidence, one "Try next" with example, "Next 5-minute drill", actions **Try drill now**, **Ask Vera**, **Turn this answer into a clip script**.

**Repeat:** plan home with today's 5 minutes and progress; inline memory proposal
("Remember that Maya rushes the closing? [Yes] [Edit] [No]"); post-interview check-in.
**Success:** "That's exactly what the hiring manager would ask" and she books tomorrow's session.
**Metric:** first full session (≥3 turns) ≥55%; feedback viewed ≥80%; second session within 7
days ≥45%; day-7 plan return ≥35%; rubric gain and confidence +1 for ≥60% of completions.

### 5.2 Make a course intro / talking-head clip (Present — Lyra)

**Who:** Maya preparing a short intro video for her online course; has logo and rough idea.
**Goal:** 45-second 16:9 captioned clip by tomorrow.

1. Entry: Home "Make a talking-head clip" or Present.
2. Templates: Course intro (45s · 16:9 · captioned), Weekly update, Product explainer,
   Lesson excerpt. Secondary: start from script/file/URL/recording.
3. Full-page workspace stepper: 1 Script → 2 Presenter → 3 Preview & render.
4. Script step: prompt (what will they learn, who for, what happens next), live duration/word
   count, **Draft my script**, editable text, collapsed voice style.
5. Presenter step: Lyra suggested; voice/16:9/captions defaults from template; Brand kit in
   disclosure; if photo/renderer missing, drafting/saving still works with a setup card.
6. Preview 3 seconds → check face/lips/caption/label → **Render full clip**.
7. Result card: player, Ready, Download MP4/SRT/thumbnail, **Export pack**, **Share link**,
   **Verify provenance**, **Make another like this**. Clip saved to Library.

**Repeat:** Present home shows recent clip thumbnails with statuses; "Weekly update" saved as a
Show with "New episode"; batch as project "Add another clip" without `---`.
**Success:** clean clip with brand and AI label, provenance manifest, share link pasted into
course page.
**Metric:** template → preview ≥60%; preview → render ≥60%; first clip <10 min ≥70%; second clip
within 14 days ≥35%; render time/failures tracked separately.

### 5.3 Ask my own documents (Ask — Atlas)

**Who:** Daniel, solo consultant, with a 60-page playbook and a pricing PDF.
**Goal:** Get a cited refund-window answer before a client call, plus a Friday reminder.

1. Entry: Home "Ask your own documents" or nav Ask.
2. Empty state: drop zone for PDFs/notes/slides, "Add documents", "Try a sample handbook";
   reassurance "Indexed on this machine…".
3. Upload: files show human progress and "Ready · 42 passages"; one-time checkbox "Use these
   documents when Atlas answers".
4. Suggested grounded questions from the docs.
5. Answer: badge "From your documents", inline citations [1][2], **Sources (2)** with document
   page/section and passage preview; actions **Read aloud**, **Save as note**, **Turn into a clip
   script**; explicit statement if not found.
6. Action approval: "Atlas wants to add a reminder — Call Acme about annual retainer refund
   terms · Friday 9:00. [Approve once] [Decline]", details disclosure (tool, args, expiry).

**Repeat:** Ask home keeps threads, recent answers and document shelf; right rail always shows
Documents with on/off toggles; "Ask without documents" is clearly labeled general knowledge.
**Success:** clicks [1], sees the exact clause/page, forwards the answer link.
**Metric:** first cited answer <5 min ≥70%; citation click-through ≥25%; no-source handling ≥30%;
weekly questions per active user; zero unapproved actions.

### 5.4 Record my family memoir (Studio — Memoir)

**Who:** Priya, 41, wants her father's stories captured.
**Goal:** Record one 10-minute story a week, keep the real voice, share a family book.

1. Entry: Home → More studios → Memoir ("Keep the stories only your family knows").
2. Role: "I'm recording my own stories" / "I'm interviewing someone"; interviewer persona
   suggested, audio-only default, no photo required.
3. Consent: "Do you have permission to record this conversation? [Yes, I have permission]" +
   short "How recordings are stored" disclosure.
4. Weekly prompt card: "The house where you grew up" + optional follow-ups; big **Record** with
   real level meter; **Type instead**; live transcript; Pause / Stop & keep.
5. Review: Keep this story, title, optional photo, chapter number; "Real recording kept"
   (no synthetic voice by default; family playback defaults to real recording, labelled).
6. Memoir home is a book shelf with weekly prompt, chapters, durations, photos, transcript status,
   family share, export, Legacy settings (guided wizard, posthumous off by default).

**Success:** father hears his own voice telling the story with his daughter's title/photo.
**Metric:** first story saved ≥60%; week-2 return ≥35%; chapters per family over 8 weeks; share
opens; synthetic opt-in low and labelled.

### 5.5 Parent-voice storybook (Studio)

1. Entry: Home → More studios → Storybook.
2. Voice first: record one minute reading a page or upload; concise consent (own voice or
   permission; stays on machine; never trains models); child faces/voices not cloned.
3. Story setup: theme, value, illustrated child avatar (never cloned), optional first name.
4. Generate draft → edit sentences → **Listen** with word highlighting → save.
5. Bedtime shelf: big cover cards, player with large type/highlighting/page turn, offline
   download, HTML/PDF/ZIP export.

**Metric:** first story saved ≥65%; stories per family/month; replay; exports; week-2 return.

### 5.6 Museum / venue docent + kiosk (Studio)

1. Curator onboarding three steps: Approved answers → Docent look & voice → Preview & entry kit.
2. Corpus entries: question, answer, source title/URL, approver; start "Awaiting approval";
   only approved entries can answer; fallback "Please ask a staff member."
3. Docent look/voice: choose persona or audio-only; persistent label "AI docent — answers from
   curator-approved notes."
4. Preview sample visitor questions; missing answers show fallback and "to curate" list.
5. Entry kit: printable QR poster PDF/PNG, NFC payload, kiosk URL, test button.
6. Visitor flow: `/kiosk` or QR, suggestion chips, answer text, expandable sources, staff contact,
   persistent label, idle reset. Weekly visitor questions card in Docent home; transparency record.

**Metric:** ≥5 approved entries before publish; unanswered rate trending down; kiosk/QR sessions;
curator weekly review; transparency record downloads.

### 5.7 Just talk to Nova (Talk)

- Entry via Home secondary "Just talk to Nova" or persona chip.
- First screen: "What's on your mind today?" + three openers; typed composer default; voice/video
  toggles in conversation header; mic secondary.
- Inline memory proposal after a relevant reply; "Things Nova remembers" drawer with Edit/Forget.
- Care: Real talk in overflow with one-line explanation; breaks/quiet hours in Settings → Care;
  crisis cards full-width/non-judgmental; no streak or "Nova misses you".
- Optional check-in card ("Continue yesterday's thought") and opt-in weekly reflection.

**Metric:** memory proposal accepted/edited in first session; D7 return; weekly reflection opt-in;
self-reported "felt heard".

### 5.8 Labs / Play & host

Tabletop GM, roleplay, drama, human-puppet, device bridge remain available under Labs/Play &
host, with honest setup requirements, never in primary navigation. Roleplay templates adjacent to
Practice can graduate if validated. Metrics: 2+ session campaigns, etc., but not core.

---

## 6. "WOW 2026" concept — The Open Studio

### 6.1 Experience principles

1. **Outcome before capability.** Primary screens answer "What do you want to make happen?", not
   "Which subsystem?".
2. **One persona, many jobs.** Persona purpose templates only set defaults. The persona's enabled
   jobs and capabilities (Practice, Present, Ask, Talk, Tools) live in Persona Settings, and every
   workspace resolves runtime, tools, rubrics and Presenter behaviour from the active job +
   persona capabilities — never from the legacy `persona.mode`. `mode` remains only a
   backward-compatible preset shown under Advanced.
3. **Presence follows the reply.** Face is the reward when speaking/rendering; compact when
   listening; absent when text is faster; never blocks composer.
4. **Trust where the decision is.** Consent at capture, memory proposal after, approval at action,
   provenance chip on every output; receipts/logs in Settings.
5. **Everything made has a home.** Clips, sessions, answers, scripts, shares, chapters in Library.
6. **Calm by default.** No streaks/red badges/auto tour/neon/debug labels; demo/offline states
   stated plainly with next step.
7. **Backstage is real.** Power features stay behind one door (`Labs & API` / Settings).

### 6.2 Information architecture and navigation

Desktop left rail (250px):

```
AVATAR
[ + Create ]        → New clip · Start a practice · Ask a question · New persona

Home
Practice
Present
Ask
Studios             Memoir · Storybook · Docent (+ enabled)
Library             Clips · Chats · Answers · Shares · Reminders · Receipts

YOUR PERSONAS                +
  Vera    Speaking coach
  Lyra    Presenter
  Atlas   Document guide
  Nova    Companion
────────────────────────────
Settings
Labs & API
● Local · Ollama
```

Mobile: bottom tabs **Home · Practice · Present · Ask · Library**; top bar one row with
contextual title, persona switcher sheet (Cast + Chats), search; Studios via Home/Library;
Settings via avatar sheet; no persona carousel, no pill wall.

Routes (new, deep-linkable):

```
/                         Home launchpad
/practice                 Practice home + plan
/practice/s/:id           Session room
/practice/s/:id/review    Feedback
/present                  Present home
/present/new?template=... Present workspace
/present/:clipId          Clip result/project
/ask                      Ask workspace
/ask/t/:threadId          Thread with sources
/studios                  Studio gallery
/studios/memoir[...]      Memoir
/studios/storybook[...]   Storybook
/studios/docent[...]      Docent curator + /kiosk visitor
/library                  Library tabs
/personas/:id/:tab        Persona workspace
/settings/:section        Care, Household, Data & privacy, Models, Publishing, Sharing, Account
/labs                     Labs & API
/welcome                  Goal-first onboarding
```

Public routes `/share/:token`, `/embed/:token`, `/verify`, `/kiosk`, `/overlay`, `/puppet`,
`/accessibility` stay.

Command palette (`⌘K` / `Ctrl K`): search chats, clips, docs, memories, people; actions like
"Start interview practice", "New course intro clip", "Ask my documents", "Open Vera", "Toggle
Calm mode", "Go to Data & privacy".

### 6.3 Home — Launchpad

```
┌───────────────────────┬───────────────────────────────────────────────────────────────┐
│ ◉ Avatar              │ Welcome back, Maya.                       [● Local · Ollama▾] [⌘K]│
│ [ + Create          ▾]│ ┌─ Pick up where you left off ─────────────────────────────┐ │
│ Home                  │ │ PRACTICE · Interview rehearsal · Session 3 of 7          │ │
│ Practice              │ │ "Tell me about a disagreement."                           │ │
│ Present               │ │ [ Continue 5-min practice ]  [ See last feedback ]       │ │
│ Ask                   │ └───────────────────────────────────────────────────────────┘ │
│ Studios               │ What do you want to make happen?                               │
│ Library               │ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐            │
│                       │ │ PRACTICE     │ │ PRESENT      │ │ ASK          │            │
│ YOUR PERSONAS      +  │ │ Rehearse     │ │ Make a       │ │ Ask your own │            │
│  Vera  Speaking coach │ │ something    │ │ talking-head │ │ documents.   │            │
│  Lyra  Presenter      │ │ that matters.│ │ clip.        │ │ Grounded     │            │
│  Atlas Document guide │ │ [Start]      │ │ [Create clip]│ │ answers.     │            │
│  Nova  Companion      │ └──────────────┘ └──────────────┘ └──────────────┘            │
│ ───────────────────── │ More studios  [Memoir] [Storybook] [Docent]                    │
│ Settings              │ Or just talk: [Talk to Nova →]                                 │
│ Labs & API          ▸ │                                                               │
└───────────────────────┴───────────────────────────────────────────────────────────────┘
```

Rules: no analytics/feature grid/tour banner/toolbar; only job cards; setup issues appear as one
slim dismissible row ("Voice replies are off — add the voice helper…"); "More studios" lists only
built/installed Studios; no "Good evening" if locale/time unknown.

### 6.4 Persona workspace

`/personas/:id` with tabs **Overview · Practice plan · Look & voice · Memory · Knowledge ·
Settings**.

- **Overview:** current plan, next session, recent feedback, one-line purpose, latest clips/scripts.
- **Look & voice:** portrait + voice; preset previews; custom voice three-step inline
  (Record 10–20s → hear sample → confirm permission) with one-sentence consent + expandable
  "What happens to my sample"; voice on/off and video prerequisites visible.
- **Memory:** "Things Vera remembers" cards with quote/date/Edit/Forget; proposals "Waiting for
  your OK" on top; add something manually; reachable as drawer from Talk/Ask/Practice.
- **Knowledge:** documents, indexing states, "Use when Vera answers" toggle, source passages.
- **Settings:** name/role label/tagline/language/purpose; **"What can this persona help with?"**
  job/capability toggles (Practice, Present, Ask, Talk, Tools — approval-gated assistant actions)
  with defaults derived from the purpose template; Advanced disclosure shows legacy compatibility
  mode, raw instructions, export/delete persona.
- **Create persona:** purpose gallery (Speaking coach, Course presenter, Document guide,
  Companion, Family interviewer, Venue docent, Storybook narrator, Start from scratch) → sensible
  defaults for role label, purpose, job set, look/voice and first value flow; `mode`/system prompt
  stay under Advanced. Built-in Nova/Vera/Atlas/Lyra are presented as starter templates (name +
  role label), not four mandatory products.
- **Who's helping?** Every job workspace has a shared `PersonaPicker` showing avatar +
  `Name · Role`; switching persona keeps the current job and draft. A persona can use any enabled
  job; if the current persona lacks it, the UI offers one-click "Enable <job> for <name>" instead
  of hiding the job or persona.

### 6.5 Practice — home, room, review

**Practice home:** "What are you getting ready for?" goal cards (Job interview, Presentation or
pitch, Hard conversation, Language, Custom); 7-day plan card with today's session and change goal;
recent sessions with feedback snippets; private reassurance.

**Room:**

```
← Practice       Interview rehearsal · Session 3 of 7       [ Step out of role-play ]  [ ⋯ ]
┌─────────────────────┐ ┌──────────────────────────────────────────────────────────────┐
│   [ Vera portrait ] │ │ Vera · Speaking coach                                         │
│       ● Listening   │ │ "Start by telling me about a time you handled a disagreement."│
│ Today's focus:      │ │                                                               │
│  · Headline first   │ │                  You: "Sure. Last year I led…"                │
│  · One concrete     │ │ ┌───────────────────────────────────────────────────────────┐ │
│    example          │ │ │ Type here, or hold the mic button to speak…               │ │
│ [ End & get feedback]│ │ └───────────────────────────────────────────────────────────┘ │
└─────────────────────┘ │ [ Hold to speak ] [ Type instead ]  Captions ●  Audio on     │
                        └──────────────────────────────────────────────────────────────┘
```

**Review:** "You're getting clearer. Structure 4.0/5 (up from 3.2)"; "What worked" with quoted
evidence; "Try next" with concrete example and "Hear Vera say it"; next drill; actions **Try the
drill now**, **Ask Vera about this**, **Turn this answer into a clip script**; simple criteria
progress chart from mastery/outcomes endpoints. No leaderboard/streak.

### 6.6 Present — home, full-page workspace, result

**Present home:** persona picker; "Start from a template" cards (Course intro, Weekly update,
Product explainer, Lesson/talk excerpt, Custom script) showing duration/frame/captions; recent
clips thumbnail grid with statuses/actions; Shows (repeatable formats) with "New episode"; setup
card if renderer missing, but workspace always accessible.

**Workspace:** full page, stepper `1 Script → 2 Presenter → 3 Preview & render`; three columns:
- Script: prompt, editable textarea, duration/word estimate, **Draft my script**, secondary
  from-file/URL/recording menu.
- Preview: 16:9/9:16 canvas, **Preview 3 seconds**, label preview, **Render full clip**.
- Presenter: persona, voice, captions, frame; disclosures for Brand kit and More options
  (translate, dubbing, style, voice, segments/proofreading).

**Result card:** player, Ready, Download MP4/thumbnail/SRT/VTT, **Export pack**, **Share**,
**Verify provenance**, "Make another like this"; saved to Library. Batch = project "Add another
clip"; no `---` in primary path. Shows for recurring formats.

### 6.7 Ask — knowledge workspace

Three columns: threads (new question), main thread with answer card, Documents rail (right;
sheet on mobile).
- Empty state drop zone; upload progress in human language ("Reading 60 pages…", "Ready · 42
  passages"); per-document "Use in answers" toggle.
- Suggested grounded questions from docs.
- Answer card: "From your documents" badge, inline citation markers, **Sources (n)** with
  document/page/section, passage preview side panel; actions Read aloud, Save as note, Turn into
  clip script; "not in your files" fallback.
- Explicit **General knowledge — not from your files** mode; never silently blend.
- Inline approvals natural-language with Details; saved notes/reminders go to Library.

Backend gap: assistant message payload must include structured
`sources: [{document_id, title, page?, chunk_index, snippet, score}]` so UI can render chips and
passage viewer; until then parse `[filename]` markers as temporary fallback.

### 6.8 Studios — Memoir, Storybook, Docent

`/studios` is a curated shelf, not an app store. Only built Studios appear; a small Labs strip
links to tabletop/roleplay/drama/human-puppet/devices.

**Memoir:** book shelf with weekly prompt card, big Record, chapters (real recording/transcript/
photos), family share, export audiobook+PDF/ZIP, Legacy settings wizard; real recording default,
synthetic playback opt-in and labelled "Generated in style — synthetic, not the real recording".

**Storybook:** voice first with consent; themes/values; illustrated child avatar (never cloned);
story draft/edit; Listen with word highlighting; Bedtime shelf/player; offline download;
HTML/PDF/ZIP.

**Docent:** curator desk corpus approvals (only approved answers), docent look/voice, preview
fallback and to-curate list, entry kit (QR poster, NFC payload, kiosk URL), visitor kiosk/QR,
weekly visitor questions card, transparency record.

### 6.9 Conversation, presence, voice and live rules

- Conversation is default surface for every job; presence is companion object.
- Desktop presence 300–360px max, Practice ~280px, Present preview is the big canvas. Mobile:
  conversation first; compact now-speaking strip under header; portrait expands only when video/
  live plays. Remove gaze/blink overlays; subtle breathing while listening/thinking if Calm off.
- One voice control (speaker toggle in conversation header/composer). Per-message **Video reply**
  action with clear disabled reason if no photo/renderer.
- Composer default text; mic button records and inserts transcript into draft (never auto-send);
  **Go live** action in Practice/Ask/Talk opens live room; first-use inline preflight (mic
  permission, output, connection) replaces header "Check setup".
- Real talk, Calm, captions, break timer in room `⋯` menu and Settings → Care; Real talk one-line
  explanation and off when leaving session.
- Message anatomy: speaker/time, content, hover/focus actions (Play reply, Video reply), quiet
  AI/provenance chip; no emotion/gesture debug labels. Memory proposals inline after reply.
- Approvals inline natural-language with Details; only user clicks approve; note stays.
- Live/streaming stays in room; full-screen mobile; Escape/End always.

### 6.10 Trust, consent and provenance UX

1. **Voice consent at capture:** record/upload → preview → "I confirm this is my own voice, or I
   have explicit permission to use it." + expandable "What happens to my sample" (stays on machine,
   never trains models, replace/remove anytime; consent record retained for audit). Bilingual
   copy available as secondary for operators.
2. **Truthful context indicator:** "On this device" (local/mock and no external services),
   "Local studio · cloud model: OpenAI" when external LLM configured, "Private server" remotely;
   click opens "What leaves this machine?" plain list and receipts; replace misleading "Local
   studio" hover-only explanation.
3. **Demo/mock clarity:** persistent quiet "Demo model — replies are simulated. [Connect a real
   model]" on Home/first conversation; not "Mock model" in provider footer.
4. **Memory you can feel:** inline proposals only when relevant; conversation header "Nova
   remembers · 4" opens side drawer; every memory has source/date/Edit/Forget; quiet "Forget all".
5. **Approval cards:** plain intent title ("Atlas wants to add a reminder"), summary first,
   editable field where supported, **[Approve once]** primary, **[Decline]** secondary, line
   "Approvals happen on this screen — never by voice or automatically", Details expands tool/risk/
   expiry/args; keep audit.
6. **Wellbeing split:** Settings → Care (replies aloud, breaks, quiet hours, Real talk default,
   Calm); Settings → Household (minor mode and plain consequences, guardian contact/consent,
   emergency contact); Settings → Publishing → Compliance (CN export profile preview).
7. **Provenance everywhere, one click deep:** "AI-generated · How this was made" chip on assistant
   messages, clip result cards, shares, kiosk/embed footers opens existing provenance as side
   sheet/page; Verify opens `/verify`; synthetic/real memoir labels explicit.
8. **Data & privacy:** move PrivacyModal content into Settings → Data & privacy grouped by human
   scope (Conversations, Memories, Documents, Clips & renders, Voice & photos, All data); plain
   totals; forget by scope with consequence copy; archive/receipts under advanced; toast after
   deletion.
9. Safety/crisis cards stay inline and non-judgmental with polished typography.

### 6.11 Settings and Labs & API

```
Settings
  Care                    replies aloud, breaks, quiet hours, Real talk, Calm
  Household               minor mode, guardian/emergency contacts
  Models & device         provider, local model, GPU/voice helper, renderer status
  Data & privacy          what is stored, forget scopes, receipts, archives
  Publishing & compliance CN export profile, AI-label defaults
  Sharing                 active share links, channels, password/expiry defaults
  Account                 if accounts enabled
  Install app             PWA install prompt

Labs & API
  Connectors (MCP)        server URL, trust/tool allowlist, approvals, raw call
  Developer               webhooks, AG-UI, embeds, API tokens, egress allowlist
  Streaming & devices     OBS/WHEP, realtime adapter, device bridge, human-puppet
  Play & host             Tabletop, Roleplay, Drama, Reminiscence (if installed)
  Experimental            China vertical packs, voice QA, sync/misc contracts
```

Every Labs item states honestly **Available / Needs helper / Contract only**; no dead controls;
MCP never in daily header; developer can pin a shortcut via command palette. Channels create
starts with Name / Where it will live / Welcome message and shows snippet immediately; advanced
protection & abilities behind disclosure.

### 6.12 Onboarding — goal-first, value in 5 minutes

No auto modal tour. Replace `FirstRunTour` with `/welcome` (or inline Home) five choices:

```
What should your persona help you do first?   (try others anytime)
[ Get ready for a real conversation ]  → Practice · Vera · 3-min interview warm-up
[ Make a talking-head clip ]           → Present · Lyra · course intro template
[ Ask your own documents ]             → Ask · Atlas · drop a PDF or try sample
[ Keep a family story ]                → Memoir · one prompt, audio optional
[ Just explore ]                       → Home (Nova, text only; no mic test)
Runs on your machine. You approve every action. [How your data works →]
```

Chosen path launches first real flow immediately; ask for mic only when speaking. Collapsible Home
setup checklist in outcome language: connect a real model, add voice helper, add face photo, set
up video renderer. Demo notice on first mock reply with connect CTA.

### 6.13 Visual design — The Living Stage (creative studio, corrected)

> **Direction correction (December 2026):** the first implementation of "Daylight Studio" shipped
> as warm paper cards + tabbed panels and read as a productivity dashboard. The user rejected it:
> the previous dark stage-like Studio was the visual "wow" and the product must feel creative from
> screen one. The new views therefore default to **The Living Stage** — a warm, theatrical,
> after-hours creative studio — and Daylight is kept only as an optional light palette
> (`[data-theme='daylight']`). The IA, jobs, trust rules and accessibility contract in this
> document are unchanged; only the visual language and spatial composition are corrected.

**Default palette — The Living Stage (dark, theatrical, warm light):**

| Token | Value |
| --- | --- |
| Canvas | `#0B0912` (aubergine ink) |
| Surface | `#15111F` |
| Subtle surface | `#1E1830` / elevated `#241C3A` |
| Ink | `#FBF2E8` (warm cream) |
| Secondary ink | `#C9BDD6` |
| Tertiary ink | `#9F93B3` |
| Line | `rgba(255,255,255,.10)` / strong `rgba(255,255,255,.22)` |
| Footlight rose (primary action/focus) | `#FF5D8F` (hover `#FF86A9`) |
| Stage gold | `#FFC46B` |
| Mint / trust | `#8FE3C8` |
| Violet | `#A99BFF` |
| Danger | `#FF8B86` |

**Optional Daylight palette (`[data-theme='daylight']`):** canvas `#F7F4EF`, surface `#FFFFFF`,
ink `#1E1C19`, accent `#D9553F`, trust `#2F6F5E`.

**Composition rules for the creative studio:**

- **The persona is on stage from screen one.** `StagePresence` is the recurring hero object: an
  arched portrait frame inside an orbital ring, stage-light beam, breathing aura, sparkles and a
  live equalizer. Photo personas show their portrait; companions use the illustrated face; other
  photo-less personas get a distinct mode-coloured emblem with initials and a mode sigil. Home,
  Persona, Practice home and the Practice room all open around a lit presence, never around a
  form or an empty table.
- **Rooms, not dashboard cards.** Each job is a coloured world, not a flat rectangle: Practice is
  rose/mint rehearsal spotlight, Present is gold broadcast booth, Ask is mint/violet reading room;
  each card has a glowing aura, rotated sigil tile, editorial headline and a doorway link. Persona
  templates in the Casting Room follow the same archetype-card logic.
- **Editorial stage typography.** Fraunces/Newsreader display serif for emotional moments and
  headlines (fluid 2.5–4.5rem on Home, 2.2–3.6rem for atelier/practice; italic gradient emphasis
  allowed); Inter/Segoe UI Variable for UI/body (15–16px body, 13px secondary, min 12px meta);
  mono only for small stage-kickers, scene numbers and technical details; no uppercase wall of
  labels, no micro-copy paragraphs explaining the interface.
- **Tactile glass and light.** 24–34px radii, 1px light edge highlights, layered radial
  footlights (rose, gold, mint, violet), soft inner shadows, optional arch shapes, dotted orbit
  lines and grid masks that fade into the dark. No flat browser-default controls: inputs, tabs,
  chips, file pickers and checkboxes are all styled as part of the stage.
- **Motion is theatre, not noise.** 160–420ms ease-out transitions; hover lift/tilt on room
  portals; slow breathing aura, floating sparkles, orbital spin, equalizer bars, pulsing
  hold-to-speak rings and companion mouth/eyes tied to listening/thinking/speaking state.
  `prefers-reduced-motion` and Calm mode remove animation; nothing flashes or blocks reading.
- **Practice is a live scene.** The room pairs a lit coach stage + Today's focus card with a
  spotlighted transcript of script-like message bubbles and a glowing circular **Hold to speak**
  orb beside the composer; the review is a "Curtain call" poster with a golden score seal,
  quoted evidence and glowing criterion rails.
- **Persona workspace is an atelier.** A stage-lit hero (portrait + role + purpose + usage pills)
  leads into rooms: Overview job doorways and "next scene / recent feedback / clips" cards,
  Look & voice as a portrait showcase + voice booth, Memory as tactile note cards, Knowledge as a
  library shelf, Settings as a backstage desk; Casting Room (`/personas/new`) is a gallery of
  archetype cards with a live stage preview while personalising.
- **Shell is part of the set.** The sidebar is a dark glass backstage rail with a glowing brand
  mark, gradient Create ticket, active-route spotlight and illustrated cast tiles; mobile uses a
  floating glass bottom dock and glass top bar; dialogs and sheets use the same dark glass.
- **Icons:** one line-icon set at 18/20px plus a small set of stage marks (sparkles, masks, book,
  wave, arrow); no emoji controls; status dots only for live/recording/device truth.
- **Accessibility:** AA contrast on the dark stage, 44px touch targets, visible rose focus rings,
  full keyboard path, focus-trapped dialogs/sheets with inert background and focus restore,
  labelled controls, state not by colour alone, captions on by default, reduced motion, text
  alternatives for audio, and no horizontal overflow tested at 360px and 390px width.

### 6.14 Mobile / PWA

- Bottom nav 5 items; top bar one row; no persona carousel/toolbar pills.
- Home resume + 3 compact job cards + More studios.
- Present full-screen stepper; sticky preview canvas; sticky bottom primary; forms as sheets.
- Practice audio-first room: top strip avatar/state/timer; large question; transcript; bottom
  Hold to talk / Type; End & feedback in header; no giant portrait above conversation.
- Ask thread first; Documents bottom sheet; source chips open sheet; composer fixed above tabs.
- Library tabs accessible; Chats from top-bar sheet; Settings via avatar sheet; PWA install in
  Settings, not rail footer; service worker stays API-free.

---

## 7. Keep / change / remove — migration map

| Current component / pattern | New home | Disposition & notes |
| --- | --- | --- |
| `App.tsx` shell (`Studio()`) | `shell/AppShell` + routed views | Refactor, not patch: router, contexts/hooks, views Home/Practice/Present/Ask/Studios/Library/Persona/Settings/Labs. |
| Left rail | Sidebar + personas cast + mobile sheets | Rebuild; Recent moves to Library → Chats / Recents sheet; provider/version to Settings/About. |
| New conversation | Contextual "New" per job; `+ Create` menu | Replace global primary action. |
| Persona cards | Persona switcher / "Who's helping?" | Keep names; role labels; real avatars; remove mode dot. |
| Presence stage | Compact presence in conversation/Practice; full canvas in Present preview | Redesign; remove grid/glow/gaze/blink/mood badge/stale caption; keep photo, speaking state, waveform only while speaking, provenance chip. |
| Conversation & composer | Shared conversation surface + Composer | Keep mechanics; simplify default composer; contextual mic/voice/live; better empty states. |
| Header buttons (Look, Check setup, Live call, voice select/toggle, Calm, Real talk, Edit persona, Notes, Audit, Channels, Privacy, Tasks, MCP, Analytics, Tour, Wellbeing, Coach feedback, Export, Share, Presenter) | Contextual room controls, Settings, Labs | Dismantle toolbar entirely; distribute per table. |
| `PresenterModal` | Full-page `PresentStudio` + `PresentHome` + `ClipResult` | Rewrite/recompose; keep API calls; templates, stepper, sticky actions, disclosures, result cards in Library. |
| Presenter scripts/queue | Present → Shows; Library → Clips | Promote; queue becomes background status. |
| `CreatePersonaModal` | `/personas/new` purpose gallery + short wizard | Redesign; purpose templates first; mode/prompt under Advanced. |
| `PersonaEditorModal` | `/personas/:id` tabs | Split into Look & voice, Memory, Knowledge, Practice plan, Settings/Advanced; job/capability toggles replace the visible "mode" radio. |
| `persona.mode` capability gating (backend) | Persona jobs/capabilities + workspace context | Runtime (openJiuwen vs direct), tools, coach rubrics and Presenter behaviour resolve from the active job + persona enabled jobs/tools, not `persona.mode`; legacy `mode` only supplies defaults and stays in Advanced. Built-in Nova/Vera/Atlas/Lyra become starter templates with role labels. |
| `NotesModal` | Library → Notes; Ask "Save note" | Replace; remove `save_note`/path copy; show source/provenance. |
| `TasksModal` | Library → Reminders; Home due when relevant | Relocate; natural-language reminder approval + manual fallback. |
| `CoachFeedbackModal` | Practice → Review | Inline/route; auto-offer at session end; wire mastery/outcomes endpoints. |
| Coach scenario cards | Practice goal cards/plan templates | Promote pattern. |
| `LiveCallModal` + `CallPreflightModal` | Room "Go live" + inline first-use check | Merge; keep WS/barge-in logic and honest availability. |
| `FirstRunTour` | `/welcome` goal-first onboarding + checklist | Delete modal tour; remove mic/camera test from onboarding. |
| `PrivacyModal` | Settings → Data & privacy + Memory drawer | Relocate/rewrite human scope copy; archive/receipts under advanced. |
| `WellbeingModal` | Settings → Care / Household / Publishing → Compliance | Split into three; preserve backend logic. |
| `ProvenanceModal` | "How this was made" sheet | Keep/restyle; accessible from any provenance chip. |
| `AuditModal` | Settings → Security & audit | Relocate; keep chain verify. |
| `AnalyticsModal` | Present Insights + Settings opt-in | Relocate; plain "Local insights — off by default". |
| `ChannelsModal` | Share hub → Channels | Redesign: 3-field create, snippet immediately; advanced protection behind disclosure. |
| `ConnectorsModal` | Labs & API → Connectors | Relocate; keep MCP controls/approval cards. |
| `ShareDialog` | Result-card/conversation/clip share sheet | Recompose; active links listed in Share hub. |
| `ExportDialog` | Conversation ⋯ / Library item export | Relocate from header. |
| `ImportPersonaModal` | Create persona → Import card | Relocate secondary path. |
| `AuthScreen` | `/login`, `/register` | Keep logic; restyle. |
| `VerifyPage`, `SharePage`, `EmbedPage` | Public routes unchanged | Restyle Daylight; align trust story. |
| `CompanionFace` | Persona mark/illustrated avatar | Replace with distinct avatars/monograms. |
| `VoiceRecorder` | Look & voice → custom voice flow | Keep component; embed in guided consent flow. |
| API-only packs (memoir, storybook, reminiscence, docent, tabletop, roleplay, drama, outcomes, devices, OBS, webhook, AG-UI) | Studios (Memoir, Storybook, Docent), Labs (rest) | Build clients for promoted Studios; document rest; don't show unbuilt packs as cards. |
| "Mock model"/provider footer | Home/setup ribbon + Settings → Models | Replace with demo banner + connect CTA. |
| `styles.css` | `styles/tokens.css`, `base.css`, per-view CSS | Replace append-only CSS; self-host fonts; delete dead overrides after migration. |

---

## 8. Implementation roadmap

This section is the epic-level roadmap (36 epics). Each epic is expanded into small, tracked,
independently verifiable slices in
[`studio-redesign-2026-execution.md`](studio-redesign-2026-execution.md); that file is the
canonical progress checklist.

### Phase 0 - Quick wins (1-2 weeks, no backend changes required)

- [ ] **Header declutter:** stage header keeps persona name/role, context label, contextual
  primary action if relevant, and one `⋯` overflow; edit persona opens from name/card; group
  Notes/Audit/Channels/Privacy/Tasks/MCP/Analytics/Tour/Wellbeing/Export/Share/Coach feedback/
  voice/Calm/Real talk behind overflow or Settings; remove duplicate voice toggle.
- [ ] **Copy cleanup:** fix stale presence captions ("next slice/milestone"); replace `save_note`,
  `~/.avatar/notes`, env/embedding copy in Notes/Knowledge; replace "Mock model" with "Demo
  model — replies are simulated" + connect CTA; replace brand tagline "private embodied agents"
  with "private persona studio"; remove debug emotion/gesture labels from message chrome.
- [ ] **Onboarding relief:** stop auto-opening `FirstRunTour`; replace with a goal-first welcome
  card/static paths (Practice/Present/Ask/Memoir/Explore); remove mic/camera test from onboarding;
  move permission checks into live flow.
- [ ] **Empty-state upgrade:** job prompts/cards for each job; show Presenter entry even when
  lip-sync is unavailable (open draft/save mode + setup note); add "Ask about your documents"
  card and direct upload link; companion "What's on your mind?".
- [ ] **Presenter modal emergency fix:** sticky footer actions; templates at top; Brand kit and
  three import rows into disclosures; remove `---` help from main path; clear setup explanation
  when photo/renderer missing; auto-save scripts.
- [ ] **Mobile emergency fix:** Recents sheet from top bar (restore conversation history access);
  collapse/hide header status pills; shrink/hide presence to compact strip unless speaking/video;
  bring conversation above the fold.
- [ ] **Accessibility patch:** shared Modal wrapper with focus trap, inert background, focus
  restore, Escape on all dialogs including LiveCallModal and nested ShareDialog; replace
  Unicode/emoji controls with consistent SVG icons; raise meta text to ≥12px; one voice toggle
  with consistent aria-label.
- [ ] **Practice flow patch:** after coach session/≥3 turns show inline "End & get feedback" card
  using existing scorecard logic; remove need to find header button.
- [ ] Add Playwright smoke flows for text turn, mobile composer, live preflight, Presenter draft.

### Phase 1 — Shell re-architecture (3–6 weeks)

- [ ] Add router and routes (`/`, `/practice`, `/present`, `/ask`, `/studios`, `/library`,
  `/personas/:id/:tab`, `/settings/:section`, `/labs`, `/welcome`); add SPA fallback in FastAPI
  static serving for non-API paths.
- [ ] Build `AppShell` (Sidebar, mobile BottomNav, top bar, Toast, Modal/Sheet primitives,
  CommandPalette); extract Studio state into contexts/hooks (`usePersonas`, `useConversations`,
  `useVoice`, `useLiveCall`, `useCapabilities`); split `api.ts` by domain.
- [ ] Build `HomeView` launchpad with Continue card and 3 job cards; setup checklist from
  `/api/meta` + `/api/voice/status`; demo banner.
- [ ] Build `PersonaView` tabs from `PersonaEditorModal`; shared Memory drawer.
- [ ] **Persona-vs-job separation — UI:** shared `PersonaPicker` ("Who's helping?") with mandatory
  `Name · Role` labels in every workspace; starter-template framing for Nova/Vera/Atlas/Lyra;
  job/capability toggles (Practice, Present, Ask, Talk, Tools) in Persona Settings replacing the
  visible mode selector (execution plan `P1-91…P1-94`).
- [ ] Build `PracticeHome` (goal cards, scenario plan, recent sessions) and `PracticeRoom` +
  `ReviewView` (existing conversation + feedback logic); add client methods for mastery/warmup/
  outcomes as needed.
- [ ] Extract `PresenterModal` logic into `PresentHome` (templates, recent clips, Shows) +
  full-page 3-step `PresentStudio` + result card; sticky primary actions; disclosures; keep API
  sequence.
- [ ] Build `AskView` v0.5 with documents rail, uploads/toggles, citation markers and source
  cards (temporary parsed citations; structured backend next phase).
- [ ] Build `LibraryView` v1 tabs: Clips, Chats (fixes mobile history), Shares, Reminders/Notes,
  Receipts.
- [ ] Move existing modals into routed Settings/Labs sections keeping internals; Workspace pages
  no longer open admin modals from header.
- [ ] Add tests: route rendering, focus trap, mobile bottom nav, job views smoke.

### Phase 2 — Purpose loops and hero Studios (6–12 weeks)

- [ ] **Persona-vs-job separation — backend:** persona role/purpose/jobs/tools capability model
  with migration from legacy `mode`; workspace-aware resolver makes openJiuwen runtime/tools,
  coach rubrics, Presenter and Ask paths available by enabled job instead of `persona.mode`;
  template catalog; export/import compatibility; persona × job regression matrix (execution plan
  `P2-70…P2-78`).
- [ ] **Practice v2:** practice-plan API (goal, focus areas, 7 sessions, status) + next-drill
  suggestion; plan card on Home/Practice; progress chart; post-session reflection; inline
  memory proposals; cross-link "Turn this answer into a clip script"; wire mastery/outcomes/
  warmup.
- [ ] **Present v2:** projects/batches with per-clip jobs (replace `---` primary path); optional
  Shows/repeatable format model; Shows "New episode"; calendar/task reminders; refined templates;
  result page with Share/Verify/Export; brand kit remembered per Show.
- [ ] **Ask v2:** structured citations in message response (`sources` array with document id/
  title/page/chunk/snippet/score); grounded vs unsupported state; "General knowledge — not from
  your files" mode; document update/replace; saved notes/reminders provenance.
- [ ] **Trust UX redesign:** inline memory proposals + Memory drawer; consent at voice capture;
  expanded "What leaves this machine?" truth pill; plain-language approvals; provenance sheet;
  Data & privacy page; Care/Household/Compliance settings split.
- [ ] **Memoir Studio UI:** `api.ts` client for `/api/memoir/*` and `/api/memoir/estate`;
  `StudiosView` + `MemoirView` (weekly prompt, record/transcribe, chapters book shelf, real
  recording player, family share page, export, guided Legacy settings); validate end-to-end
  with 5 families; add missing backend pieces (chapter sharing, export status) before UI.
- [ ] **Onboarding v2:** `/welcome` goal-first choice; per-outcome first-run flows; setup
  checklist; demo banner; remove `FirstRunTour` from bundle.
- [ ] **Visual system v2:** tokens, self-hosted fonts, icon set, UI primitives (Button, IconButton,
  Card, Tabs, Sheet, Modal, Stepper, Menu, Toast, EmptyState, Callout, Avatar, ProgressRing);
  Daylight Studio restyle of core views and public pages; remove legacy CSS layers view by view.

### Phase 3 — Larger bets (3–6 months)

- [ ] **Storybook Studio UI:** parent voice consent flow, themes/value filters, illustrated child
  avatar (never cloned), word-highlighting player, offline export.
- [ ] **Docent Studio + Kiosk/QR kit:** curator approval desk, visitor shell, QR poster/NFC
  entry kit, unanswered-question loop, transparency record.
- [ ] **Care-home reminiscence Studio** after ethics/staff workflow validation; no camera
  recording; staff handoff notes.
- [ ] **Present Shows & cadence:** recurring Show templates, lightweight calendar/reminders,
  multi-format variants (16:9 + 9:16 from one script) as backend supports.
- [ ] **Labs & API console:** move MCP/connectors, webhooks, OBS/WHEP, devices, human-puppet,
  tabletop/roleplay/drama, China packs into well-designed backstage with honest availability.
- [ ] **Persona templates & sharing:** export/import persona cards, curated template gallery.
- [ ] **Desktop/mobile shell polish:** Tauri/Capacitor packaging around new PWA; offline Library
  metadata; backup/restore UI in Settings → Data.
- [ ] **Internationalisation & compliance polish:** externalise copy; keep CN profile under
  Publishing; caregiver/guardian flows; accessibility audit with real assistive tech.

### Refactor order and code-level advice

- First refactor the `App.tsx` shell and routing, not the API layer; reuse existing endpoint
  wrappers; add new methods only when a view needs them; split `api.ts` into domain files.
- Create UI primitives before restyling; replace raw `<button className="edit-persona-button">`
  view by view.
- Extract Presenter logic into hooks/child components (`ScriptStep`, `LookStep`, `PreviewPanel`,
  `RenderResult`) rather than rewriting the API sequences.
- Add coach client methods for existing `/api/coach/mastery`, `/api/coach/warmup`,
  `/api/coach/pronunciation`, `/api/coach/read-along`, `/api/outcomes/*` only with their UI.
- Backend priorities: structured citations, practice-plan API (or deterministic front-end plan +
  sessions), Presenter project/batch model, Show model, setup capability reasons, SPA fallback.
- CSS: stop appending to the 5,500-line stylesheet; add tokens + per-view CSS imported by
  components; keep reduced-motion/Calm rules global.
- Tests: Playwright flows for four hero jobs at desktop and 390px mobile; visual regression for
  Home/Present studio; unit tests for focus trap and citation rendering; keep Vitest.

---

## 9. Risks and mitigations

| Risk | Why it matters | Mitigation |
| --- | --- | --- |
| Three jobs feel like three products | Users may not know where to start; Practice/Present/Ask could drift | Home single front door; one persona object + shared Library; cross-links ("Turn this answer into a clip script", "Save as practice prompt"); unified design system. |
| Over-simplification alienates tinkerers | They value MCP, audit, config, realtime contracts | Keep Labs & API + full Settings; command palette; docs links; relocate rather than delete functionality. |
| GPU/renderer dependency breaks the "wow" | Present preview/render fails without MuseTalk; voice worker optional | Never hide capability creation; allow drafting/saving + precise setup steps; detect from `/api/meta` and `/api/voice/status`; label unavailable honestly. |
| Vertical Studios ship before backend depth is proven | API-only packs may lack chapter sharing/export status/cadence | Validate Memoir end-to-end with 5 real families first; add only exercised Studio endpoints; postpone others. |
| Simplifying trust flows weakens consent | Voice/child/estate are sensitive; regressions unacceptable | Keep every consent/audit record; shorten copy with expandable detail; test comprehension; verify no approval bypass. |
| Migration breaks public pages/API consumers | `/share`, `/embed`, `/verify`, existing API routes | Keep URLs/contracts; add routes additively; SPA fallback; regression tests. |
| Modal-to-route refactor stalls shipping | App.tsx extraction can scope-creep | Route-by-route migration; feature flag new shell; Phase 0 first; do not rewrite backend/Presenter logic. |
| Demo model mistaken for product quality | New users judge bland replies | Clear "Demo model" label at Home/first reply; connect-model path; scenario cards make demo feel intentional. |
| Loss of theatrical identity | The dark stage is part of the product's creative "wow", while readability and trust still matter | Default to The Living Stage dark palette; keep Daylight as an optional light theme and preserve AA contrast, reduced motion and Calm mode. |
| Mobile parity regressions | Current mobile hides history; 3-column flows break at 390px | Mobile-first wireframes per hero flow; bottom nav + sheets; Playwright at 390px; hide secondary columns in disclosures. |

---

## 10. Metrics and validation

**North Star:** **Weekly Completed Outcomes (WCO)** per active install — a completed practice with
feedback, a rendered labelled clip, a cited Ask answer, or a saved memoir/story chapter.

**Activation & onboarding**
- Median time to first outcome ≤5 minutes; ≥60% of new users complete an outcome in first
  session.
- Goal selection → first outcome conversion by job; drop-off per step; % skipping onboarding.
- First-run support requests per 10 installs down 50%.

**Practice**
- First full session (≥3 turns) completion ≥55% of starters; feedback viewed ≥80%.
- Second session within 7 days ≥45%; 7-day plan completion ≥35–40%; criteria mastery gain;
  self-rated confidence +1 point (1–5) for ≥60% of completed plans.
- Sessions followed by "Try drill" or "Turn into clip" cross-action.

**Present**
- Template → preview ≥60%; preview → render ≥60%; first clip within 10 minutes ≥70% of new
  Present users.
- Second clip within 14 days ≥35%; Shows with ≥2 episodes; export downloads; share link views;
  render failure reasons reduced; time-to-render tracked.

**Ask**
- First cited answer within 5 minutes; citation click-through ≥25%; grounded-answer rate ≥80%;
  "not found in documents" rate and doc-add follow-through; weekly questions per active; zero
  unapproved actions.

**Studios**
- Memoir: first chapter saved ≥60%; week-2 return ≥35%; chapters per family over 8 weeks; family
  share opens; real-recording default 100%; synthetic opt-in low and always labelled.
- Docent: entries approved before publish; unanswered rate trending down; kiosk/QR sessions;
  curator weekly review.
- Storybook: first story saved ≥65%; stories/family/month; replay ratio; exports; week-2 return.

**Trust & quality**
- 100% generated outputs show AI/provenance indicator; 100% approval-required calls have on-screen
  approval; 0 executed without approval.
- Consent comprehension: ≥90% of 5–8 test participants can explain "what leaves this machine" and
  "why this approval appeared".
- Accessibility: WCAG 2.2 AA audit pass on core journeys; keyboard-only completion of four hero
  jobs; 390px mobile task success parity ≥90%.
- Qualitative: 3-week diary study with 5–8 primary ICP users; task-based usability tests on five
  anchor journeys; support tickets tagged by theme.

---

## 11. Copy and messaging

### 11.1 Positioning

> Avatar is a private persona studio: one persona, four jobs. Give it a face, a voice, your
> materials and your rules — then practise with it, present with it, ask your own documents and
> talk, in your own studio. The Open Studio is the front door; The Living Stage is how it feels.

### 11.2 Home / welcome

- First run H1: **"What should your persona help you do first?"**
- Returning H1: **"Welcome back, {name}."**
- Sub: **"One persona, with your voice, your memory and your rules. Get ready for a real
  conversation, make a talking-head clip, or ask your own documents."**
- Primary CTA: **Start with a goal**; secondary **Just explore**.
- Quiet trust line: **"Runs on your machine. You approve every action. AI-generated outputs are
  always labelled."**

### 11.3 One-liners per job

- Practice: **"You don't have to be ready. That's what practice is for."**
- Present: **"Your script, spoken by someone you chose."** / "Turn a rough idea into a labelled
  talking-head clip."
- Ask: **"Ask your documents. See where every answer came from."**
- Talk: **"Someone to think it through with — who remembers what matters."**
- Memoir: **"Some stories only you can tell. Keep them, one prompt at a time."**
- Storybook: **"A bedtime story in your voice — even when you can't be there."**
- Docent: **"Every answer comes from a note a curator approved."**

### 11.4 Onboarding and setup

- Goal intro: "Pick one. You can try the others anytime — nothing is locked in."
- Practice: "Let's get you ready. Tell us what you're preparing for and Vera will build a short
  plan around it."
- Present: "You bring the idea. Lyra turns it into a script and a preview — you decide when to
  render."
- Ask: "Drop in the documents you already trust. Atlas will answer with sources, or tell you when
  they don't cover it."
- Memoir consent: "Before we record: do you have permission to record this conversation? [Yes, I
  have permission]" · "Recordings stay on this machine and are never used to train models."
- Setup checklist: "Connect a real model — get answers from your own AI, not the built-in demo." ·
  "Add the voice helper — hear your persona speak." · "Add a face photo — put your persona on
  camera." · "Set up the video renderer — turn scripts into talking-head clips."
- Demo notice: **"Demo model active — replies are simulated. [Connect a real model]"**.
- Unavailable capability: **"Rendering needs the video helper, which isn't connected. You can
  write and save your script now. [Setup guide]"**.

### 11.5 Empty states

- Home fresh: cards above; below "More ways to use Avatar: [Keep a family story] [Make a
  picture-book in your voice] [Run a venue docent]".
- Practice empty: goal cards + "No plan yet. Pick a goal and Vera will suggest a 7-day plan — 5
  minutes a day, no streaks."
- Present empty: "Start with a template. Most people finish their first clip in under ten
  minutes." + Course intro/Weekly update/Product explainer; secondary "Already have a script?"
  "Have a recording, slides or a link?".
- Ask empty: "Drop in the PDFs, notes or slides Atlas should know." · "PDF, Markdown, TXT or
  PPTX. Indexed on this machine." · "No files handy? [Try a sample handbook]".
- Ask no answer: "Your documents don't cover that. [Add a document] [Ask using general
  knowledge]".
- Ask no docs selected: "No documents are turned on for answers. [Choose documents]".
- Library empty: "Clips, chats, answers and share links you make will collect here. [Make your
  first clip]".
- Memory empty: "Nova hasn't saved anything yet. When something seems worth remembering, Nova
  will ask you first."
- Memory proposal: "Remember that you're preparing for an interview on Thursday? [Remember]
  [Edit] [No]".
- Memoir empty: weekly prompt + "No chapters yet. Start with ten minutes — you can stop and keep
  it at any point."
- Docent empty: "Add five questions visitors might ask. Only answers a curator approves can be
  used."

### 11.6 Buttons and actions

| Replace | With |
| --- | --- |
| Send (chat) | Send (keep Enter); "Ask" in Ask |
| Generate video / Regenerate video | **Render full clip** / **Render again** |
| Preview 3s | **Preview 3 seconds** |
| Add to queue | **Add to project** / **Render clip** |
| Check setup | **Go live** (inline first-use check) |
| Live call | **Go live** / **Talk live** |
| Coach feedback | **End & get feedback** (in-room) |
| Create channel | **Create widget** (snippet immediately) |
| Save wellbeing settings | **Save care settings** |
| Save changes (persona) | **Save** / **Save persona** |
| Export pack (.zip) | **Export pack** with subline "MP4, captions, thumbnail, provenance" |
| Run an allowed tool (MCP) | Labs only: **Test tool** |

### 11.7 Status, errors and trust copy

- Context indicator: "On this device" / "Local studio · cloud model: OpenAI" / "Private server";
  detail sheet **"What leaves this machine?"** with plain list and "Nothing else is sent unless
  you turn it on."
- Approval: **"Atlas wants to add a reminder"**; summary; **Approve once** / **Decline**;
  "Approvals happen on this screen — never by voice or automatically."; Details = tool, args,
  expiry.
- Voice consent: **"I confirm this is my own voice, or I have explicit permission to use it."**
  Details: "Your sample stays on this machine, is never used to train models, and can be replaced
  or removed at any time."
- Look consent: **"Share this one image with the vision model for this request only. It won't be
  stored."**
- Labels: "AI-generated" · "AI-generated · How this was made" · synthetic "Generated in style —
  synthetic, not the real recording" · real "Real recording (original voice)" · docent "AI docent
  — answers from curator-approved notes".
- Offline: "You're offline. Your draft is kept — replies will work again when you're back."
- Voice helper error: "The voice helper isn't responding. Text still works. [Troubleshoot]".
- Break reminder: "We've been at this for a while. Stretch, drink some water — nothing is lost."
  Buttons Take a break / Keep going.

### 11.8 Words to retire from primary UI

- "Mode" / "Every persona is also a mode" / "What should this persona help with?" → role,
  purpose, job.
- "Embodied agents", "agent reach", "persona studio" (as jargon), "capability", "preflight",
  "slice", "milestone", "next slice".
- "Zero telemetry" / "local-first" as eyebrows → state what is true plainly: "Local insights — off
  by default", "On this device".
- "FTS5", "hybrid embeddings", "AVATAR_EMBEDDING_URL", "AIGC metadata", "GB 45438-2025 Annex E"
  in main flows → exact terms under "How this was made"/Compliance details.
- `save_note`, `~/.avatar/notes`, `MCP`, `JSON`, `CIDR`, `VAD`, `PCM`, `WebRTC`, `WHEP`, `AG-UI`
  outside Labs/API details.
- "Mock model" → "Demo model" with explanation.
- Debug words: "emotion side-channel", "joy · wave", "delivery mood" in message chrome.
- "Needs approval" badge when the whole card is already an approval request; state risk in human
  terms if non-routine ("This will send an email").
- "Reopen this tour from the Tour button in the header" — gone with the tour.

---

## 12. Eleven decisions that make this real

1. Pick the coach/educator/creator as primary ICP and stop designing the front door for tinkerers.
2. Delete the header toolbar on day one.
3. Separate persona from mode; persona purpose is a template, mode is Advanced.
4. Make Home an outcome launchpad, not a persona picker or dashboard.
5. Promote Practice, Present and Ask to first-class routed stages, each with a complete loop.
6. Give outputs a Library — clips, chats, answers, shares, reminders, receipts.
7. Never hide Present because the renderer is absent; allow draft/save and show the setup path.
8. Put trust at the moment of decision and receipts in Settings — consent at capture, inline
   memory proposals, plain-language approvals, provenance chip everywhere.
9. Ship Memoir Studio UI before any other vertical pack, as the emotional proof that Avatar is
   not a toolbox.
10. Replace the utility-console look with The Living Stage — a warm, theatrical creative studio
    around a lit persona stage, editorial type, consistent icons, calm motion and mobile-first
    rooms; keep Daylight as an optional light palette.
11. Make capability resolution job-based, not mode-based: personas have role labels, purposes and
    enabled jobs/tools; the workspace selects openJiuwen/tools, coach rubrics, Presenter or Ask
    behaviour, while legacy `mode` survives only as an Advanced preset. Nova/Vera/Atlas/Lyra are
    starter templates, never a four-way decision at the front door.

---

## 13. Assumptions and open questions

- Backend endpoints remain backward-compatible; public URLs `/share`, `/embed`, `/verify`,
  `/kiosk`, `/overlay`, `/puppet`, `/accessibility` stay.
- Accounts mode remains optional; `/welcome` and Home work for both local and account installs.
- Primary ICP is a product bet: validate with 5–8 coach/educator/creator interviews and a 3-week
  diary study before locking Phase 2/3 scope.
- Memoir, Storybook and Docent need backend gaps closed (structured sources, chapter sharing,
  export status, practice plans, Presenter projects/Shows) before their full UIs are called done.
- The Living Stage dark palette is the default visual language; Daylight remains available as an
  optional light palette and should stay verified for contrast and readability.
