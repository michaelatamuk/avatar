# Read-only WHEP playback lanes

Use a local WHEP relay for watch-only viewers such as share links, kiosks and OBS
browser sources. Interactive calls stay on the WebSocket PCM gateway.

## API

- `GET /api/presenter/whep/settings` and `PUT /api/presenter/whep/settings` manage
  `whep_base_url`, `hls_base_url` and `public_host`.
- `POST /api/presenter/whep/lanes` with `stream_name`, optional `share_token`,
  `label` and `expires_minutes` returns:
  - `lane` metadata (`read_only: true`, `interactive_calls_stay_on_gateway: true`,
    `ai_label_required: true`, `kiosk: true`, `obs_browser_source: true`);
  - a one-time `viewer_token` (only its hash is stored);
  - `whep_url`, optional `hls_url`, and embed snippets.
- `GET /api/presenter/whep/lanes` lists lanes without viewer tokens.
- `DELETE /api/presenter/whep/lanes/{id}` revokes a lane.
- `GET /api/presenter/whep/config` renders a relay path YAML snippet. It is never
  applied automatically and contains no viewer tokens.

## Deployment notes

1. Run your local WHEP relay with WebRTC/WHEP and optional HLS enabled.
2. Apply the generated path configuration and add viewer-token checks at the relay
   edge before exposing the URL publicly.
3. Keep the AI-generated label visible in the overlay/kiosk scene. WHEP lanes are
   read-only: viewers cannot speak to or interrupt the avatar.
