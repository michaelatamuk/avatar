# Signed outbound webhooks

Avatar can notify external workflows (n8n, LMS, automation scripts) about local events with
signed CloudEvents 1.0 envelopes. Subscriptions are explicit: **no webhook endpoint exists or
receives anything until you create one** in the studio API.

## Subscription API

All endpoints require the normal studio authentication (and are protected by Caddy Basic Auth on
the public demo).

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/webhooks` | List endpoints (secrets are never returned) |
| `POST` | `/api/webhooks` | Create `{name, url, events?, enabled?}`; returns the `whsec_…` secret **once** |
| `PATCH` | `/api/webhooks/{id}` | Update `name`, `url`, `events` or `enabled` |
| `DELETE` | `/api/webhooks/{id}` | Delete endpoint and its delivery log |
| `POST` | `/api/webhooks/{id}/rotate` | Rotate and return a new signing secret |
| `POST` | `/api/webhooks/{id}/test` | Send an `avatar.webhook.test` event synchronously and return the delivery record |
| `GET` | `/api/webhooks/{id}/deliveries?limit=50` | Recent delivery log (status, HTTP code, attempts, error, ms) |

`events` is a list of event names or `["*"]` (default). Supported events:

- `chat.reply` — a conversation/approval reply was saved
  (`conversation_id`, `persona_id`, `user_message_id?`, `assistant_message_id`, `reply` ≤ 4000 chars)
- `render.completed` — a Presenter queue job finished (`job_id`, `persona_id`, `title`, `status`,
  `error`)
- `reminder.due` — a local task-centre reminder became due (`task_id`, `persona_id?`,
  `conversation_id?`, `title`, `due_at`)
- `share.viewed` — a public share page was opened (`resource_type`, `resource_id`, `share_id`,
  `persona_id`, `views`)

Example:

```bash
curl -X POST http://127.0.0.1:8787/api/webhooks \
  -H "Content-Type: application/json" \
  -d '{"name":"My n8n","url":"https://hooks.example.com/avatar","events":["chat.reply","render.completed"]}'
```

```json
{
  "id": "…",
  "name": "My n8n",
  "url": "https://hooks.example.com/avatar",
  "events": ["chat.reply", "render.completed"],
  "enabled": true,
  "secret": "whsec_…"
}
```

## Delivery format

Deliveries are `POST` requests with `Content-Type: application/cloudevents+json`, no redirects
followed, a 5-second timeout (`AVATAR_WEBHOOK_TIMEOUT_SECONDS`), one retry on network errors or
5xx responses (never on 4xx), and a per-endpoint delivery log in SQLite. The audit log records
`webhook_delivered` / `webhook_failed` metadata only — never payload content.

Headers:

- `webhook-id` — unique delivery id (same as the CloudEvent `id`)
- `webhook-timestamp` — Unix seconds
- `webhook-signature` — `v1,<base64 HMAC-SHA256>` over `"{id}.{timestamp}.{raw_body}"` using the
  base64 part of the endpoint secret (Standard Webhooks style)
- `X-Avatar-Event` — e.g. `avatar.chat.reply`

Body (CloudEvents 1.0, canonical JSON with sorted keys):

```json
{
  "specversion": "1.0",
  "id": "3f0e…",
  "source": "avatar",
  "type": "avatar.chat.reply",
  "time": "2026-12-19T05:00:00+00:00",
  "data": {
    "conversation_id": "…",
    "persona_id": "…",
    "assistant_message_id": "…",
    "reply": "Hello!"
  }
}
```

## Verifying signatures (Python, stdlib)

```python
import base64, hashlib, hmac, time

def verify(secret: str, headers: dict[str, str], body: bytes, tolerance: int = 300) -> bool:
    h = {k.lower(): v for k, v in headers.items()}
    msg_id = h.get("webhook-id", "")
    timestamp = h.get("webhook-timestamp", "")
    signature_header = h.get("webhook-signature", "")
    if not msg_id or not timestamp or not signature_header:
        return False
    try:
        ts = int(timestamp)
    except ValueError:
        return False
    if abs(int(time.time()) - ts) > tolerance:
        return False
    key = base64.b64decode(secret.removeprefix("whsec_"))
    expected = base64.b64encode(
        hmac.new(key, f"{msg_id}.{ts}.".encode() + body, hashlib.sha256).digest()
    ).decode()
    return any(
        hmac.compare_digest(part[3:], expected)
        for part in signature_header.split()
        if part.startswith("v1,")
    )
```

The same helpers are available in `avatar.services.webhooks` (`verify_signature`,
`verify_webhook`) for local tests.

## URL safety and privacy

- Only `http`/`https` URLs without embedded credentials.
- `localhost`, `.local` and metadata hostnames are refused; private, loopback, link-local,
  multicast and reserved IP literals are refused; `AVATAR_EGRESS_ALLOWLIST` is honoured.
- Chat replies are sent to your configured endpoints only when you subscribe to `chat.reply` (or
  `*`); delivery logs store metadata, not payloads. Secrets are returned only at creation/rotation;
  rotate immediately if leaked.

## OpenAPI

The full machine-readable OpenAPI 3.1 description is available at `/api/openapi.json` (and the
interactive reference at `/docs` on the backend).
