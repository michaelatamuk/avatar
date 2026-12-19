# Local companion-device bridge

Pair a plush toy, desk robot or ESP32 speaker with Avatar and let it run offline on
the local network. The bridge uses a per-device token, guardian limits, a growing
pet diary and deterministic local replies with optional local TTS/ASR.

## Pair and manage devices

- `POST /api/devices/pair` with `name`, `kind` (`plush`, `robot`, `esp32`, `speaker`)
  and optional guardian settings (`daily_limit`, `quiet_start`, `quiet_end`,
  `blocked_words`). The response contains the device and a one-time `token`; the
  server stores only its hash.
- `GET /api/devices` lists paired devices without secrets.
- `PUT /api/devices/{device_id}/guardian` updates daily message limits, quiet hours
  (`HH:MM`, supports overnight ranges) and blocked words.
- `DELETE /api/devices/{device_id}` revokes the pairing immediately.
- `GET /api/devices/{device_id}/diary` returns the pet diary, personality traits
  and usage counters.

## Device runtime

Send the token in the `X-Device-Token` header:

```http
POST /api/devices/{device_id}/bridge
X-Device-Token: <token>
Content-Type: application/json

{"text": "Let us play a game!", "want_audio": true}
```

- Replies are generated locally in `offline-local` mode; no cloud call is required.
- Every interaction grows the companion slowly: XP, a stage (seedling, sprout,
  explorer, companion) and curiosity/kindness/playfulness traits. The pet diary
  keeps a short local summary (max 100 entries) for guardians.
- Pair with `POST /api/devices/{device_id}/bridge/voice` (multipart `audio`) for
  local speech recognition first; pass `want_audio=true` to receive a local WAV
  reply in `audio_base64`.
- Guardian limits return `429` for the daily cap, `403` for quiet hours or a blocked
  word, and `401` for a missing, wrong or revoked token.
