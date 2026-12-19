# Child-mode guardian dashboard and child-clone guard

`services/child_safety.py` exposes the child education policy and guardian
controls.

## Rules

- Child face cloning and child voice cloning are never allowed.
- A parent/guardian must consent before read-along or storybook use; under-14
  use requires a stored guardian-consent note.
- Minor mode disables open-ended companion chat and voice cloning and keeps
  short retention, break reminders and daily minute limits.
- No streaks, guilt, exclusivity or emotional-retention mechanics.
- Illustrated child avatars only; a parent voice may narrate with consent.

## Endpoints

- `GET /api/child-safety/policy` - machine-readable policy and rules.
- `GET /api/child-safety/dashboard?persona_id=...` - guardian dashboard with
  wellbeing settings, guardian/emergency contacts, consent flag, today's local
  conversation/message counts, controls and alerts.
- `POST /api/child-safety/check-clone` - `kind` (`face`, `voice`, `read_along`,
  `storybook`), `subject_is_child`, optional `subject_age`, `guardian_consent`;
  returns allowed/reason and whether guardian consent is required.
