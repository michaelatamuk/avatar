# TURN over TLS and connectivity preflight

Avatar keeps interactive live calls on the WebSocket PCM lane and can mint
short-lived TURN credentials for networks where direct UDP or port 8443 is blocked.

## Configure the server

Set these environment variables on the Avatar API process (never in the browser):

- `AVATAR_TURN_URLS` - comma-separated relay URLs, for example
  `turns:relay.example.com:443?transport=tcp,turn:relay.example.com:8443?transport=udp`.
- `AVATAR_TURN_SECRET` - shared REST auth secret for the TURN server.
- `AVATAR_TURN_TTL_SECONDS` - credential lifetime, 60-3600 seconds (default 300).
- `AVATAR_TURN_REALM` - optional realm label (default `avatar`).

Point the TURN server's REST auth secret at the same value and terminate TLS on
port 443. Do not ship static TURN credentials to clients.

## API

- `GET /api/webrtc/turn-status` returns configured URLs, TTL and TLS-443 status
  without the secret.
- `POST /api/webrtc/turn-credentials` with `{"user_id": "viewer-1"}` returns
  `username` (`expiry:user`), `credential`, `urls`, `ttl_seconds` and `expires_at`
  using HMAC-SHA1 REST credentials. Returns `503` when TURN is not configured.
- `GET /api/webrtc/preflight` returns the server checklist.
- `POST /api/webrtc/connectivity-check` accepts browser probe results
  (`udp_allowed`, `tcp_443_allowed`, `tcp_8443_allowed`, `latency_ms`,
  `webrtc_supported`) and recommends `turns-443`, `turn-8443`, `udp-preferred` or
  `blocked` with per-check details. The in-app Call setup modal runs the browser
  side WebSocket/mic/speaker preflight.

Audit logs record credential issuance metadata (username and expiry) but never the
secret or credential value.
