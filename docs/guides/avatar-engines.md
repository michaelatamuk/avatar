# Pluggable avatar engines

The default lip-sync engine stays MuseTalk behind the persistent worker. Other
engines are opt-in adapters with honest fallbacks; no third-party engine weights
are bundled.

## Registry

`GET /api/presenter/avatar-engines` returns the engine registry and the current
selection:

- `musetalk` - default, bundled live and Presenter engine.
- `external-http` - optional HTTP lip-sync adapter. Configure
  `AVATAR_AVATAR_ENGINE_URL` (and optional `AVATAR_AVATAR_ENGINE_TOKEN`,
  `AVATAR_AVATAR_ENGINE_TIMEOUT`). The adapter sends multipart `photo` and `audio`
  plus optional `aspect`/`captions` to `POST /v1/lipsync` and expects video bytes.
  If it fails, rendering falls back to MuseTalk unless fallback is disabled.
- `offline-high-fidelity` - reserved Presenter-only slot for an operator-supplied
  offline engine. It is not bundled; verify weights and licences before packaging.

## Selection

`PUT /api/presenter/avatar-engines` with `{"selected": "external-http",
"fallback_to_musetalk": true}` stores the preference. Selecting an unconfigured
engine without fallback returns `422`. `effective` shows the engine actually used;
`fallback_active` is true when the selection falls back to MuseTalk.

All shipped engines keep the AI-generated label, watermark and provenance rules
unchanged. Adding an engine never removes the visible label or disclosure.
