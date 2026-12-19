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
