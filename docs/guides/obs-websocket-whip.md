# OBS WebSocket scene control and WHIP ingest

Avatar integrates with OBS only over its WebSocket protocol and WHIP ingest. OBS
is never bundled or forked, and all controls are optional.

## OBS WebSocket

- `GET /api/presenter/obs/settings` and `PUT /api/presenter/obs/settings` store the
  WebSocket URL (default `ws://127.0.0.1:4455`), optional password, scene name and
  local WHIP base URL. The password is stored locally and never returned.
- `POST /api/presenter/obs/probe` connects, performs the v5 challenge/salt
  authentication and returns the OBS version and scene. Unreachable OBS returns
  `connected: false` (actions return `503`).
- `GET /api/presenter/obs/scenes` lists scenes and the current program scene.
- `POST /api/presenter/obs/scene` switches the current program scene.
- `POST /api/presenter/obs/virtual-camera` starts or stops the virtual camera.

Enable WebSocket server in OBS: Tools -> WebSocket Server Settings -> Enable.

## WHIP ingest

`POST /api/presenter/whip/config` with `{"stream_name": "avatar-live"}` returns
OBS WHIP output settings (`service: "WHIP"`, server URL, bearer token, H.264/Opus)
for ingesting into your local relay. The token is shown once and is not written to
audit logs. Viewer playback uses a read-only WHEP lane (see `whep-lane.md`).
