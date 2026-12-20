# Puppet Theater / Kids Play Studio

Puppet Theater (`/studios/puppet`, Stage & Play) writes short, gentle puppet plays for children.

## What works today

- Create a play with title, a gentle "what we practice" moral and a cast picked from five
  built-in puppet presets (Rusty the Fox, Olive the Owl, Toby the Turtle, Pip the Rabbit, Little
  Star). Custom characters, child faces and child voices are not accepted.
- Add scenes with title, speaker (a cast puppet or Narrator), short text and a **text-only
  sound-effect cue**; remove scenes (order renumbers).
- **Open play reader** (`GET /api/puppet/projects/{id}/page`) and **Download play HTML**
  (`GET .../export?format=html`): self-contained kid-friendly HTML with cast cards, Back/Next
  scene navigation, speaker badges, sound cue chips and a guardian note. No external requests.
- **Honest boundaries:** no child voice or face cloning; audio/video render and voice acting are
  not applied yet (`voice_acting_available: false`). No AI image or cloud call is made.
- API: `GET /api/puppet/info`; `POST/GET /api/puppet/projects`; `GET/DELETE
  /api/puppet/projects/{id}`; `POST .../scenes`; `DELETE .../scenes/{scene_id}`; `GET .../page`;
  `GET .../export?format=html`. Data lives in `<AVATAR_HOME>/puppet/`.
- Tests: `backend/tests/test_puppet.py`, `web/src/views/studios/Puppet.test.tsx`.
