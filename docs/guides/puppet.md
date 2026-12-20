# Puppet Theater / Kids Play Studio

Puppet Theater (`/studios/puppet`, Stage & Play) writes short, gentle puppet plays for children.

## What works today

- Create a play with title, a gentle "what we practice" moral and a cast picked from five
  built-in puppet presets (Rusty the Fox, Olive the Owl, Toby the Turtle, Pip the Rabbit, Little
  Star). Custom characters, child faces and child voices are not accepted.
- Add scenes with title, speaker (a cast puppet or Narrator), short text and a **text-only
  sound-effect cue**; remove scenes (order renumbers).
- **Filter scenes:** the scene list has a local **Filter scenes** search box matching title,
  text or sound effect (client-side, with a "No scenes match this filter." empty state).
- **Copy play script** copies a plain-text script (cast names, numbered scenes with speaker
  names, dialogue and sound cues, plus the practice line) to the clipboard; the button changes
  to "Play script copied".
- **Download play JSON** (`GET .../export?format=json`): full play JSON with cast, scenes,
  speakers, sound cues and narration fields.
- **Edit play:** **Edit play** opens fields for play title and "What we practice" and saves via
  `PUT /api/puppet/projects/{id}` (`title`, `moral`); empty title → `422`.
- **Edit scene:** **Edit scene** opens inline fields for title, speaker (built-in cast or
  Narrator), scene text and sound effect, saved via `PUT .../scenes/{scene_id}`. Changing the
  speaker or text removes the old local narration audio and resets narration fields; a
  sound-effect-only edit keeps existing narration.
- **Narration voice:** a **Narration voice (local TTS)** picker lists the voices reported by the
  local voice worker (`GET /api/voices`) and sends the chosen `voice_id` with each scene narration
  request.
- **Optional synthetic scene narration:** `POST .../scenes/{scene_id}/narration` synthesizes the
  scene line (with the puppet's name when a speaker is chosen) using the local TTS helper into a
  WAV (`GET .../scenes/{scene_id}/narration`), labelled **Synthetic narration** in the UI with a
**Download narration WAV** link and
  embedded as base64 audio in the exported reader. No child voice cloning is used.
- **Download script PDF** (`GET .../export?format=pdf`): printable script with title, practice
  line, cast list and every scene (speaker, title, text, sound cue) plus the built-in-cast and
  render-not-applied notice.
- **Open play reader** (`GET /api/puppet/projects/{id}/page`) and **Download play HTML**
  (`GET .../export?format=html`): self-contained kid-friendly HTML with cast cards, Back/Next
  scene navigation, speaker badges, sound cue chips, synthetic narration audio player and a
  guardian note. No external requests.
- **Honest boundaries:** no child voice or face cloning; audio/video render and full voice acting
  are not applied yet (`voice_acting_available: false`; synthetic narration is labelled). No AI
  image or cloud call is made.
- API: `GET /api/puppet/info`; `POST/GET /api/puppet/projects`; `GET/DELETE
  /api/puppet/projects/{id}`; `POST .../scenes`; `DELETE .../scenes/{scene_id}`; `GET .../page`;
  `GET .../export?format=html`. Data lives in `<AVATAR_HOME>/puppet/`.
- Tests: `backend/tests/test_puppet.py`, `web/src/views/studios/Puppet.test.tsx`.
