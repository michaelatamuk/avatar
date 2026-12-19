# Internationalization, wording and accessibility

## Externalized copy (P3-21)

- Copy lives in `web/src/i18n/messages.ts` with complete dictionaries for `en`, `ru` and `zh`.
  `translate(locale, key, vars)` falls back to English when a key is missing, and a unit test
  enforces that all three dictionaries share the same keys.
- `I18nProvider` (wrapped around the app shell in `AppProviders`) stores the chosen locale in
  `localStorage` (`avatar.locale.v1`) and updates `<html lang>`; the sidebar exposes an
  accessible **Language** selector.
- Externalized today: shell navigation, Backstage, theme toggle, the Studios shelf, and the
  welcome screen headline/subtitle/Explore card. New screens should add keys to all three
  dictionaries instead of hard-coding strings.
- The CN export compliance profile (`cn_gb45438`, notice text, opening banner label) stays
  exactly where it was: **Settings → Publishing & compliance** (`/settings/publishing`), backed
  by `/api/compliance/settings`. The Chinese profile never appears as a separate product
  edition.

## Caregiver / guardian wording review

| Context | Use | Avoid | Why |
| --- | --- | --- | --- |
| Storybook consent | "parent or guardian" | "owner", "user" | Makes the responsible adult explicit. |
| Under-14 consent | "guardian-consent note" | "parental permission checkbox" | Matches the stored consent concept. |
| Care sessions | "staff member", "resident", "next carer" | "patient", "elderly person" | Respectful, role-neutral wording. |
| Child safety copy | "Child faces and voices are never cloned." | "We try not to clone children." | Direct, non-hedged safety rule. |
| Legacy / estate | "executor", "next of kin", "posthumous playback" | "digital immortality" | Plain language without sales framing. |
| AI outputs | "AI-generated", "synthetic, not the real recording" | "realistic", "authentic" | Honest labels that never blur real recordings and synthetic media. |

Russian and Simplified Chinese translations follow the same rules: short sentences, no guilt or
urgency, and the AI/synthetic labels remain visible.

## Assistive technology audit checklist

Automated checks in this repository:

- Playwright + axe-core (`@axe-core/playwright`) runs WCAG 2 A/AA checks across the new shell
  routes (`/`, `/talk`, `/practice`, `/present`, `/ask`, `/library`, `/settings/models`,
  `/labs`, `/studios`, `/studios/memoir`, `/studios/storybook`, `/studios/docent`,
  `/studios/care`), including desktop and mobile projects.
- Keyboard tests cover the tab order of the sidebar, language selector, theme toggle, studio
  forms, share dialogs and the kiosk.
- Reduced motion is respected globally via `@media (prefers-reduced-motion: reduce)` in
  `web/src/styles/studios.css`, including the page transition and shimmer.
- Tap targets for primary controls in the studios are at least 44 px on narrow viewports.

Manual assistive-technology pass (operator-run before a public venue pilot; record date, OS,
browser, AT version and findings):

| # | Assistive tech | Scenario | Pass criteria |
| --- | --- | --- | --- |
| 1 | NVDA + Firefox (Windows) | Memoir: type a chapter, save, create a family link | Every field has a name; status messages are announced; no focus trap. |
| 2 | VoiceOver + Safari (macOS/iOS) | Storybook: save parent voice, create story, Listen | Consent checkbox reads the full statement; word highlighting is not the only cue (audio + text stay visible). |
| 3 | TalkBack + Chrome (Android) | Docent curator desk and visitor kiosk | Persistent AI-docent label is read first; chips are buttons; idle reset announces via status region. |
| 4 | Keyboard only | All studios + kiosk | All actions reachable without pointer; focus ring visible; Escape closes dialogs. |
| 5 | Windows High Contrast / zoom 200% | Studios shelf and Memoir chapter | Text remains legible; no horizontal scrolling at 360 px mobile or 200% zoom. |

Findings from the internal audit pass (2026-12): consent checkboxes are native inputs with full
label text, the record button exposes state through its accessible name, the level meter uses
`role="meter"` with values 0–100, the Docent label banner has `role="status"`, and the kiosk
answer region uses `aria-live="polite"`. Real AT sessions above remain an operator-run gate
before a venue or care pilot.
