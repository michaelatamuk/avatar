# Human-puppet VTuber mode

The creator speaks in their own voice while local webcam motion drives the avatar
visuals. No AI voice is used in this mode and the page is labelled
`Human-puppeteered avatar (creator voice)`.

## Flow

1. `POST /api/puppet/sessions` creates a session with tracking fields
   (`motion`, `yaw`, `pitch`, `mouth`, `hands`, each 0..1) and four hotkeys:
   `!wave` (key 1), `!smile` (key 2), `!nod` (key 3), `!reset` (key 4).
2. Open `/puppet?session={id}`. The page asks for camera access, computes frame
   motion locally on a small canvas (no frames uploaded), animates the puppet and
   posts tracking values to `POST /api/puppet/sessions/{id}/tracking`.
3. Buttons or number keys call `POST .../hotkeys/{hotkey_id}`. Chat text with
   triggers calls `POST .../chat` and records triggered actions.
4. `POST .../end` closes the session. For OBS, capture `/puppet` or `/overlay`.

All processing is local; tracking updates are not written to the audit log,
while session/hotkey/chat-trigger events are audited without message text.
