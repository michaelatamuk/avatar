# WebRTC media-engine option and quality checks

`services/media_transport.py` exposes the pluggable media-engine choice behind the
shared transport interface (`create_offer`, `set_remote_answer`,
`add_ice_candidate`, `send_audio`, `send_video`, `close`). No native media binary
is bundled.

- `aiortc-fallback` - default Python fallback when the `aiortc` package is present.
- `wrtc-option` - optional native beta media engine. Configure
  `AVATAR_WRTC_BINARY` to an executable path; track beta status, the OpenH264
  binary download / patent-licence caveat and validate jitter-buffer and pacing
  quality on target hardware. If unavailable, the effective engine falls back
  honestly to `aiortc-fallback`.

## Endpoints

- `GET /api/webrtc/media-engine` - selection, effective engine, fallback flag,
  backend availability, beta status and caveats.
- `PUT /api/webrtc/media-engine` - select `aiortc-fallback` or `wrtc-option`
  (the latter returns `422` unless the binary is configured) and tune
  `jitter_buffer_ms` (20-500) and `pacing_ms` (5-100).
- `POST /api/webrtc/media-engine/quality` - score jitter-buffer and pacing samples
  (`packets`, `lost_packets`, `jitter_ms`, `buffer_ms`, `pacing_interval_ms`),
  returning loss ratio, averages, recommended buffer, score/grade and issues such
  as packet loss above 1%, jitter above 50 ms or pacing outside 15-30 ms.
