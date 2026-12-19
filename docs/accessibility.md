# Accessibility conformance statement

Target: **WCAG 2.2 AA** / **EN 301 549** for Studio, embed widget, kiosk and
`/overlay`. Status: **partial conformance** — reviewed locally, not independently
certified. Machine-readable statement: `GET /api/accessibility/conformance`;
human page: `/accessibility`.

## Implemented

- **Captions and transcripts** (1.2.2): Presenter SRT/VTT subtitles, conversation
  export to txt/md/srt/vtt, live-call text captions and kiosk status text.
- **Reduced motion** (2.3.3): `prefers-reduced-motion` CSS disables animations
  and transitions; calm mode hides avatar picture and motion.
- **Keyboard** (2.1.1): native buttons/inputs, Enter sends, Shift+Enter adds a
  line, screen-reader-only labels.
- **Screen reader** (4.1.2): aria-label/aria-pressed on icon buttons, live
  regions for status, labelled forms and channels.
- **Clear speech**: Wellbeing clear-speech mode uses short sentences and one
  question per turn; status never relies on color alone.
- **Mobile touch** (2.5.8): 38-42 px composer buttons and full-width text field
  with safe-area padding.

## Known gaps

- No independent third-party accessibility audit yet.
- Live-call captions are text-only, not word-timed.
- Some Presenter studio panels are dense and need a screen-reader walkthrough.
- Kiosk and embed widget still need a formal keyboard/focus audit.
- WCAG 2.2 AA conformance is a target, not yet certified.

Feedback: open an issue with the page and assistive technology used.

## WCAG 2.2 AA audit (December 2026)

**Automated coverage.** Playwright + axe-core (`@axe-core/playwright`, tags `wcag2a`, `wcag2aa`)
runs on desktop and mobile projects for Home, Talk & Play, Practice, Present, Ask, Library,
Settings Models and Labs; the studio shell and its share dialog are also checked. Result: 0
automated violations on every page. Mobile parity checks confirm no horizontal scroll at 360, 390
and 430 px across the core views and bottom-nav touch targets of at least 40 x 40 px.

**Manual checklist completed locally:**

- Keyboard only: skip link, sidebar and bottom navigation, PersonaPicker, composer send and
  Hold-to-speak, Talk & Play starters, Present step controls, Settings tabs and modal/sheet focus
  return (Escape closes).
- Screen reader names: icon-only buttons carry labels, tabs and tab panels are linked with
  `aria-controls`/`aria-labelledby`, live logs announce new replies.
- Reduced motion: `prefers-reduced-motion` disables stage and shimmer animations; Calm mode hides
  the avatar image and motion.
- Contrast: text and controls checked against the Living Stage tokens; public share, verify, embed
  and auth pages use the Daylight cream/ink palette with labelled AI badges.
- Forms: validation errors are announced with `role="alert"`, approval cards explain consequences
  in plain language and require an explicit **Approve once** click.
- Media: Presenter clips carry visible AI labels, captions are available as SRT/VTT, and Read
  aloud is optional.

**Remaining known gaps** are tracked in the section below; conformance remains a local review
until an independent audit is commissioned.
