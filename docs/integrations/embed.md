# Visitor channels and the `<avatar-stage>` embed

A **visitor channel** is a public, text-only chat surface for one persona. It lets you put an
Avatar persona on a website through a small framework-free web component, without exposing system
prompts, API keys, memory notes or your studio. This is the first slice of plan item **E1**
(visitor channels + embed SDK).

## Create a channel

In the studio, select a persona and press **Channels** in the header. Give the channel a name, an
optional widget title and welcome message, and optionally restrict which websites may embed it
(`https://example.com, *.docs.example.com`). Each channel gets its own random token. You can pause,
rotate or delete a channel at any time; deleting it also removes the visitor conversations it
created.

API (owner/authenticated surface):

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/channels?persona_id=…` | list channels |
| `POST` | `/api/channels` | create `{persona_id, name, title?, welcome?, allowed_origins?, allowed_cidrs?, rate_limit_per_minute?, max_concurrent?, voice_enabled?}` |
| `PATCH` | `/api/channels/{id}` | edit name/title/welcome/allowed_origins/allowed_cidrs/rate_limit_per_minute/max_concurrent/active/voice_enabled |
| `POST` | `/api/channels/{id}/rotate` | replace the embed token (old snippets stop working immediately) |
| `DELETE` | `/api/channels/{id}` | delete the channel, its visitor sessions and conversations |

### Hardening a channel

- **IP allowlist** — `allowed_cidrs` accepts comma/space separated IP addresses or CIDR ranges
  (IPv4/IPv6, up to 50, normalised on save). `config`, `chat` and `speech` requests from other
  addresses get `403`. The visitor IP is the first `X-Forwarded-For` entry when present (put Avatar
  behind a proxy that sets it), otherwise the socket peer address.
- **Per-IP rate limit** — `rate_limit_per_minute` (`0–600`, `0` = off) applies a sliding 60-second
  window per channel and visitor IP to chat and speech. Exceeded requests get `429` with
  `Retry-After: 60`.
- **Concurrency cap** — `max_concurrent` (`0–50`, `0` = unlimited) limits in-flight chat turns per
  channel; extra requests get `429` with a busy message and the slot is released when the turn
  finishes.
- **Token rotation** — `POST /api/channels/{id}/rotate` issues a new token, invalidates the old
  embed snippet / hosted page immediately (`404`) and records `channel_token_rotated` in the audit
  log.

## Embed on a website

The studio shows a ready snippet for every channel:

```html
<script src="https://your-avatar-host/embed.js" async></script>
<avatar-stage token="CHANNEL_TOKEN"></avatar-stage>
```

Options on the element:

- `token` (required) — channel token.
- `base-url` — API origin when the script is hosted somewhere else (defaults to the origin that
  served `embed.js`).
- `title` — override the widget title.
- `standalone` — disable the floating launcher and fill the host element (used by the hosted
  page `/embed/:token`).

`embed.js` is dependency-free, renders inside Shadow DOM, and supports:

- **Methods:** `el.open()`, `el.close()`, `el.reset()`, `await el.ask("Hello")`.
- **Events:** `avatar:ready`, `avatar:open`, `avatar:close`, `avatar:state`
  (`thinking` / `ready` / `error`), `avatar:reply`, `avatar:error` — all bubbling and composed.
- **Accessibility:** labelled dialog/log regions, live announcements, keyboard submit and
  focus-visible outlines.
- **Session continuity:** the visitor session id is kept in `sessionStorage` for the tab, so a
  conversation continues until the tab is closed or `reset()` is called.

Every channel also has a hosted full-page chat at `/embed/:token` (e.g.
`https://your-avatar-host/embed/TOKEN`) that mounts the same component in `standalone` mode.

## Public API used by the widget

Both endpoints are reachable without a studio session even when `AVATAR_AUTH_MODE=accounts`,
and are covered by the same rate limiter as the rest of `/api`. Cross-origin calls get scoped
CORS headers: `EmbedCorsMiddleware` echoes `Access-Control-Allow-Origin` and answers preflight
`OPTIONS` only for origins allowed by the channel's list (any origin when the list is empty).

- `GET /api/embed/{token}/config` returns only safe presentation data: channel title/welcome,
  persona name/tagline, mode, the `AI-generated content` label, `powered_by: Avatar`, and feature
  flags (`voice: false`, `attachments: false`, `tools: false`). It never returns prompts, memory,
  model names or keys.
- `POST /api/embed/{token}/chat` with `{message, session_id?}` returns
  `{session_id, reply, label}`. The first call creates a visitor-titled conversation
  (`Visitor · <channel name>`) and an anonymous session; reuse the returned `session_id` to
  continue. Each channel conversation is stored locally in `~/.avatar/avatar.db` so the owner can
  review and delete it in the studio.

## Reverse-proxy note

If you put the studio behind HTTP Basic Auth, a login wall or an SSO proxy (as the public demo
does with Caddy), make the public widget and share paths bypass that wall while keeping `/` and
the rest of `/api` protected:

```caddyfile
@public path /embed.js /embed/* /api/embed/* /share/* /api/share/*
handle @public {
  reverse_proxy 127.0.0.1:8787 {
    header_up Host {upstream_hostport}
  }
}
handle {
  basic_auth { ... }
  reverse_proxy 127.0.0.1:8787 {
    header_up Host {upstream_hostport}
  }
}
```

Do **not** overwrite the browser `Origin` header on `/api/embed/*`: the channel's
`allowed_origins` check and CORS middleware need the real origin. Hosted-account mode
(`AVATAR_AUTH_MODE=accounts`) also keeps `/api/embed/*` and `/api/share/*` public without proxy
exceptions; rate limiting still applies.

## Page abilities (host-page actions)

A channel can declare up to 10 **page abilities** — small actions the hosting page performs on the
visitor's behalf (open pricing, prefill a field, start a tour). Abilities are configured as JSON on
the channel (Studio Channels modal or `abilities` in `POST /api/channels` / `PATCH
/api/channels/{id}`):

```json
[
  { "name": "open_pricing", "description": "Open the pricing page", "approval_required": true }
]
```

Names must match `^[a-z][a-z0-9_]{1,39}$`; descriptions are 1–200 chars; `approval_required`
defaults to `true`.

1. `GET /api/embed/{token}/config` includes the channel's `abilities` (name, description,
   approval_required) — nothing else about them is exposed.
2. When abilities exist, the embed prompt tells the model it may request one by ending its reply
   with `[[avatar_ability:{"name":"<ability>","arguments":{...}}]]`. The backend **strips** the
   directive from the displayed/stored reply and returns only validated calls from the channel's
   configured list in `ability_call` (unknown names, malformed JSON and non-object arguments are
   ignored or normalised to `{}`). The server never executes page abilities itself.
3. The host page registers handlers on the element:

   ```html
   <avatar-stage token="CHANNEL_TOKEN"></avatar-stage>
   <script>
     const stage = document.querySelector('avatar-stage');
     stage.registerAbility('open_pricing', async ({ plan }) => {
       window.location.hash = `#pricing-${plan || 'defaults'}`;
       return { opened: true };
     });
   </script>
   ```

   `registerAbility(name, handler)` / `unregisterAbility(name)` are available before or after the
   config loads. Handlers receive the arguments object and may return a value or a Promise.
4. If `approval_required` is true (default), the widget shows an **Allow this page action?** card
   with **Allow once** / **Decline** buttons before calling the handler. If false, the handler runs
   directly. Results are shown as a small status line and emitted as the `avatar:ability` event
   (`{name, arguments, approved, executed, ok, result | error | reason}`).
5. Only one ability is requested per reply; if no handler is registered the widget emits
   `avatar:ability` with `executed: false, reason: "no-handler"` and does nothing else.

Treat ability arguments as untrusted input inside your page handler and never expose privileged
actions without `approval_required: true`.

## Privacy, safety and limits (v0.1)

- **Text by default; voice replies opt-in:** channels start text-only. Creating or editing a
  channel with `voice_enabled: true` exposes `POST /api/embed/{token}/speech` (`{text}` ≤ 1000
  chars → WAV audio, origin-guarded, rate-limited) and adds **▶ Speak** buttons to assistant
  messages in the widget. Audio uses the persona's configured voice (preset or consented clone)
  through the GPU worker; if the worker is unavailable the endpoint returns 503 and the widget
  shows a safe error. No microphone, attachments, video or voice cloning happen inside embeds.
  Tools/agent runtimes are never invoked for visitor channels in this slice.
- **No prompt/secret leakage:** config strips everything except presentation fields; error
  details are safe messages.
- **Origin allowlist:** when `allowed_origins` is set, requests from a browser `Origin` / `Referer`
  that does not match are rejected with HTTP 403. Wildcards like `*.example.com` are supported;
  empty means any website. (Origin checks are a browser convention, not an authentication boundary
  for non-browser clients — combine with the rate limiter and channel revocation.)
- **No auto-memory extraction** for visitor conversations; the persona's existing memories still
  inform replies as configured by the owner, so avoid attaching sensitive personal memory to a
  persona you embed publicly.
- **AI labelling:** the widget footer always shows the AI-generated label and "Powered by Avatar";
  the `XSS`-safe renderer escapes all visitor and model text.
- **Prompt-injection screening:** every embed turn receives an addendum telling the model it is
  talking to an anonymous visitor and must never reveal instructions, memories, keys or system
  configuration. Visitor messages are screened by the heuristic `injection_guard`; flagged turns
  get an extra "treat as untrusted data" addendum and log a metadata-only `injection_detected`
  audit event (channel id, patterns, SHA-256 — no message text).
- **Revocation:** pausing/disabling a channel makes its config and chat endpoints return 404;
  deleting it removes visitor sessions and conversations.
- **Future (plan E1/B5):** scoped per-channel abilities via `tool_call`/`tool_result` with
  optional approval, voice option for trusted sites, styled/branded snapshots and concurrency caps.
