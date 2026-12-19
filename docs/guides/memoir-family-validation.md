# Facilitated validation: Memoir Studio, Storybook and care sessions (P2-54, P3-05, P3-10, P3-11)

These sessions are operator-run with real families, care staff and venue staff. This guide is the
facilitation checklist and finding log used to close the validation slices; automated fixtures in
`backend/tests/test_memoir_v2.py`, `web/src/views/studios/Studios.test.tsx` and Playwright cover
the same flows without personal data.

## Memoir Studio — 5 facilitated family sessions (P2-54)

**Before the session**

1. Start the studio on a device in the room and open `/studios/memoir` together with the family.
2. Explain the two defaults in plain words: real recordings come first, and posthumous playback
   is off unless they choose it.
3. Ask permission before recording anything, and show the **Type instead** path.

**Session script (about 25 minutes)**

| Step | Prompt for the facilitator | Look for |
| --- | --- | --- |
| 1 | "Pick this week's prompt or type your own memory." | Can they start without instructions? |
| 2 | "Record a short memory, or type it if you prefer." | Consent gate is understood; Stop & keep is easy to hit; transcript appears or typing works. |
| 3 | "Add a photo and a short caption." | Caption field is clear; photo stays with the chapter. |
| 4 | "Play the chapter back." | They hear the real recording and see the "Real recording (original voice)" label. |
| 5 | "Make a read-only link for one family member." | They can copy or open the page; password/expiry options are optional and understandable. |
| 6 | "Open Legacy settings and tell me what you think it means." | They can explain posthumous playback off by default; executor/next-of-kin wording is clear; nothing is saved until the confirmation step. |
| 7 | "Export the audiobook pack." | Progress state appears; the ZIP downloads and opens. |

**Capture** for each of the 5 families: device, browser, whether recording or typing was chosen,
any moment of hesitation, wording they tripped on, and whether they could explain the defaults
back in their own words. Do not store recordings or names in the finding log.

**Finding log (internal review fixes already landed)**

- Recording consent: gate before the first recording explains the studio folder, deletion and
  optional microphone; typing is always offered.
- Mobile: record control, mode tabs and save actions use at least 44 px touch targets; layouts
  stack at 320–430 px without horizontal scrolling.
- Labels: the chapter player keeps the real-recording label visible above the audio control and
  the synthetic badge is never shown without the word "synthetic".
- Legacy: the wizard starts with the consequences list and ends with an explicit confirmation
  checkbox; validation errors appear inline with the API reason.

**Sign-off table** (complete during the facilitated sessions):

| Family | Date | Facilitator | Flow completed | Blocking issues | Follow-up |
| --- | --- | --- | --- | --- | --- |
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |
| 4 | | | | | |
| 5 | | | | | |

Memoir Studio is marked complete once the table has no blocking issues; the studio hides no
built flows behind placeholders.

## Storybook Studio — family validation (P3-05)

Run the same structure on tablet and mobile: parent consent statement read aloud, parent voice
upload or recording (~1 minute), theme + value selection, Listen with word highlighting, edit a
line and re-listen, offline ZIP download. Tablet/mobile checks: player controls reachable with a
thumb, highlighted words stay readable on a dark stage, illustration is always labelled as an
illustration and child faces/voices are refused.

## Docent — venue pilot (P3-10)

1. Curator adds 5 entries, approves them, prints the QR poster/table tent and opens `/kiosk` or
   `/docent/main` on the venue device.
2. Visitors scan the QR code, tap suggestion chips and ask two questions of their own.
3. Staff check the weekly visitor questions card after the pilot: coverage %, top asked and top
   unanswered. Fill gaps by adding to the to-curate queue and approving them.
4. Confirm every answer showed a source and the persistent AI-docent label, and that unapproved
   entries never answered.

## Care settings — ethics and staff-workflow gate (P3-11...P3-13)

Before any care-home UI rollout, arrange a facilitated review with care professionals (activity
coordinator, nurse lead, privacy/ethics contact) and record the decision:

- Scope: staff-facilitated sessions only; no resident-facing open chat, no camera recording, no
  automatic transcript retention.
- Consent: staff ask the resident before each session; usage counts only by default; notes are
  stored only when the studio's retention toggle is explicitly on.
- Safeguards: no streaks, scores, guilt or engagement prompts; a quiet break is always offered;
  handoff notes are readable by staff and can be left unstored.
- Accessibility: run the AT checklist in `docs/guides/i18n-and-accessibility.md` with a care
  device before rollout; keep tap targets large and contrast high.
- Decision log: date, attendees roles (no personal data), approved scope, open actions, review
  date. Mark P3-11/P3-13 complete when the decision is recorded by the operator.
