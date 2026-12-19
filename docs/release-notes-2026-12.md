# Release notes - December 2026 studio update

## Highlights

- **Fun first, tasks on top:** Home opens with "Say hi to your persona", a large Play button to
  the new **Talk & Play** lounge (`/talk`), Casting Room templates led by Companion, Storybook
  narrator, Family interviewer and Venue docent, and then the Practice / Present / Ask work row.
- **Talk & Play Living Stage screen:** chat, starter chips, recent chats, Hold to speak, spoken
  replies, Make a video reply, Remember, Start a live call and the memory drawer on one stage.
- **Full Present parity:** script and segment translation with a glossary, editable segments and
  per-segment previews, render queue, downloads, export packs and provenance verification.
- **Settings and trust:** Local insights moved into Settings, Channels can copy embed snippets and
  rotate tokens, Data & privacy forgets voice and photo together, Model & connections and the
  Truth pill share one egress summary, approval cards use plain language with Approve once /
  Decline and a Details disclosure, and public pages use the Daylight palette with a verification
  chip.
- **Persona capabilities:** each persona stores a role label, purpose, enabled jobs (Practice,
  Present, Ask, Talk, Tools) and tools flag; legacy modes derive the same jobs, starter templates
  come from `GET /api/persona-templates`, and any room offers a one-click "Enable Practice for
  Nova" path when a persona can take on the job. Export/import cards carry the same fields with
  legacy fallback.
- **Architecture deck:** 11-slide SVG sequence (two user-facing slides first, then nine technical
  steps), each with legend and flow summary; README gallery uses fresh screenshots and the new
  value-led hero banner.

## Verification

- Backend pytest full suite, targeted capability/trust/backup tests, Vitest and Playwright suites
  including axe WCAG A/AA checks and mobile parity at 360/390/430 px.
- Originality guard passes; README and architecture links checked (0 missing).
