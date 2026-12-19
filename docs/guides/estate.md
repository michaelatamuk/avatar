# Legacy and estate lifecycle controls

Extends Memoir Studio with incapacity/death triggers, posthumous playback rules
and explicit labels separating real recordings from synthetic generated-in-style
audio.

## Settings (`GET`/`PUT /api/memoir/estate`)

- `trigger`: `none`, `documented_instruction`, `executor_request` or `incapacity`.
- `posthumous_playback_enabled` (default `false`) and `retention_years` (1-100).
- `executor_name` / `executor_contact`, `trusted_contact_name` /
  `trusted_contact_contact`, and `documented_instruction`.
- Enabling posthumous playback or a documented/executor/incapacity trigger
  requires executor name/contact plus a trusted next-of-kin contact and a written
  instruction.
- Labels: `real_recording` = "Real recording (original voice)";
  `generated_in_style` = "Generated in style - synthetic, not the real recording".

## Access evaluation (`POST /api/memoir/estate/access`)

Returns `allowed`, `label`, `real_recording`, `family_default` and `reason` for a
`requester` (`executor`, `next_of_kin`, `staff`, `guest`), `trigger` and
`playback` (`real_recording`, `generated_in_style`). Real recordings stay the
family default; generated-in-style playback always carries its synthetic label.
Estate triggers only work when enabled, when the trigger matches the recorded
instruction and when the requester is the verified executor or next of kin.
