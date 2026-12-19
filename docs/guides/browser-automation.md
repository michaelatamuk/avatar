# Isolated browser automation

Policy and session layer for browser automation with an isolated profile per
session, domain allowlist, one-time live-view token, pause/takeover controls,
on-screen commitment approvals and screenshot evidence. Interactive execution
needs the optional Playwright runtime; without it the API stays policy-only and
returns honest unavailable errors.

## Workflow

1. `POST /api/browser/sessions` with `goal` and `domains`. The response includes
   an isolated profile directory, a one-time `live_view_token` (only a hash is
   stored) and `live_view_url`.
2. `POST /api/browser/sessions/{id}/actions` checks an action:
   - read actions (`navigate`, `read_text`, `screenshot`, ...) are allowed only
     inside the domain allowlist and never for credentials-in-URL or unlisted
     private/loopback hosts;
   - commitment actions (`submit_form`, `purchase`, `send_message`, `post`,
     `delete`, `login`, `upload`, `change_settings`) require an approved on-screen
     approval before they become allowed.
3. `POST .../approvals` creates a pending approval; `POST
   .../approvals/{approval_id}/resolve` with `{"approved": true|false}` records
   the human decision.
4. `POST .../state/pause`, `.../state/takeover`, `.../state/resume`, `.../state/end`
   pause or hand control to a human; paused/taken-over sessions deny agent actions.
5. `POST .../screenshots` stores PNG/JPEG/WebP evidence (max 5 MB) with a SHA-256
   digest and returns the evidence id.
6. `GET /api/browser/status` reports whether the optional runtime is installed.
