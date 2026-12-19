# WebRTC media-gateway contract

FastAPI keeps auth/persona/agent; a separate media process owns the PeerConnection
and pacing. No WebRTC stack is bundled: inject an answer engine implementing
`create_answer(offer_sdp, ice_servers, persona_id, conversation_id)`.

## API

- `GET /api/webrtc/gateway/config` - DataChannels, codecs, 20 ms pacing, common
  `t0`, epoch rules and PLI policy.
- `POST /api/webrtc/offer` with `sdp`, `persona_id`, optional `conversation_id`
  and `ice_servers` returns `session_id`, `answer_sdp`, `turn_epoch`, `t0_ms`,
  `pacing_ms`, `codecs` (`Opus`, `H.264 constrained-baseline`, optional `VP8`) and
  the DataChannel list. Returns `503` when no media engine is wired and `422` for
  invalid SDP.
- `POST /api/webrtc/sessions/{id}/datachannel` handles:
  - `chat` - agent reply tagged with `turn_epoch`;
  - `human` - switch between `chat` and `echo` mode;
  - `interrupt_talk` - cancels queues, increments `turn_epoch`, restores idle in
    one 20 ms frame;
  - `is_speaking` - assistant speaking flag;
  - `action` - consequential actions are queued only for on-screen approval.
- `POST .../switch-persona` clears queues/pending actions and resets stale
  receiver state; `POST .../audio-plan` returns independent 20 ms packets from a
  common `t0` (grouped audio bursts are rejected); `POST .../pli` returns an
  immediate IDR request; `DELETE ...` closes the session.

## Standalone process

`avatar.media_gateway.build_media_gateway_app(engine=...)` exposes `/health`,
`/config` and `/offer` for a separate media process; without an engine `/offer`
returns honest `503`.
