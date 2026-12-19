# Kiosk / PWA flows and legal-gated WeChat bridge

## Kiosk sessions

- `GET /api/kiosk/config` lists PWA metadata (manifest, service worker,
  installable, offline intranet) and QR flows.
- `POST /api/kiosk/sessions` with `label`, optional `persona_id`,
  `idle_timeout_seconds` (15-3600) and `max_session_minutes` (1-480) returns
  session id, six-digit `pair_code`, `entry_url`, `qr_payload`, NFC NDEF record
  and expiry.
- `GET /api/kiosk/sessions/{id}` reports active / idle / expired / ended status;
  `POST .../heartbeat` keeps an active session awake and `POST .../end` closes it.
- `GET /kiosk?session={id}` serves the touch-friendly H5 kiosk shell with a baked
  `AI-generated` label and automatic status polling.
- All kiosk data stays local; the default spoken notice is
  `This kiosk host is an AI-generated avatar.`

## WeChat bridge (disabled by default, legal gate)

Set `AVATAR_WECHAT_APP_ID`, `AVATAR_WECHAT_APP_SECRET`,
`AVATAR_WECHAT_REDIRECT_URI` (and optionally `AVATAR_WECHAT_MINI_APP_ID`) and
explicitly confirm legality with `AVATAR_WECHAT_LEGAL_CONFIRMED=1`.

- `GET /api/wechat/bridge/status` reports configured / legal_confirmed / enabled
  without exposing the secret.
- `GET /api/wechat/bridge/login-url` returns a QR-connect URL and HMAC-signed
  `state` only when both credentials and legal confirmation are present; otherwise
  `403`.
- `POST /api/wechat/bridge/verify-state` checks a state value (10-minute expiry).

Enable only where legal and appropriate, with user consent and local
data-handling review. No open-platform secret is returned to clients.
