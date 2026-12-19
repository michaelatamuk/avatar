"""Signed outbound webhooks: subscriptions, CloudEvents envelopes, Standard Webhooks signatures.

Endpoints are configured explicitly by the owner (local-first: no endpoint exists until created).
Deliveries are JSON CloudEvents envelopes signed with HMAC-SHA256
(``webhook-id``/``webhook-timestamp``/``webhook-signature``, Standard Webhooks style), retried
once on network errors or 5xx responses, never follow redirects, and are logged locally with
metadata only in the hash-chained audit log.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import ipaddress
import json
import secrets
import threading
import time
import uuid
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlsplit

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from avatar.config import Settings
from avatar.models import WebhookDelivery, WebhookEndpoint
from avatar.services.audit import AuditLog
from avatar.services.egress import egress_allowed

ALLOWED_EVENTS = {"chat.reply", "render.completed", "reminder.due", "share.viewed"}
MAX_ATTEMPTS = 2
RETRY_DELAY_SECONDS = 0.05
MAX_ERROR_CHARS = 300
USER_AGENT = "AvatarWebhook/0.1"


class WebhookError(RuntimeError):
    """User-safe webhook configuration error."""


def validate_webhook_url(url: str, settings: Settings) -> str:
    cleaned = url.strip()
    try:
        parsed = urlsplit(cleaned)
    except ValueError as exc:
        raise WebhookError("Webhook URL is not valid") from exc
    if parsed.scheme.lower() not in {"http", "https"}:
        raise WebhookError("Webhook URL must use http or https")
    if parsed.username or parsed.password:
        raise WebhookError("Webhook URLs with embedded credentials are not allowed")
    host = parsed.hostname
    if not host:
        raise WebhookError("Webhook URL is missing a host name")
    lowered = host.lower()
    if lowered in {
        "localhost",
        "metadata.google.internal",
        "metadata",
        "host.docker.internal",
    } or lowered.endswith(".local"):
        raise WebhookError("Refusing local or metadata webhook destinations")
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        address = None
    if address is not None and not address.is_global:
        raise WebhookError("Refusing private, loopback, link-local or reserved webhook addresses")
    if not egress_allowed(settings, cleaned):
        raise WebhookError("Webhook URL is blocked by the outbound egress allowlist")
    return cleaned


def new_webhook_secret() -> str:
    return "whsec_" + base64.b64encode(secrets.token_bytes(32)).decode("ascii")


def _signing_key(secret: str) -> bytes:
    cleaned = secret.strip()
    if cleaned.startswith("whsec_"):
        cleaned = cleaned[len("whsec_") :]
    try:
        key = base64.b64decode(cleaned)
    except ValueError as exc:
        raise WebhookError("Invalid webhook secret") from exc
    if not key:
        raise WebhookError("Invalid webhook secret")
    return key


def _signature(secret: str, message_id: str, timestamp: int, body: bytes) -> str:
    key = _signing_key(secret)
    signed = f"{message_id}.{timestamp}.".encode() + body
    digest = base64.b64encode(hmac.new(key, signed, hashlib.sha256).digest()).decode("ascii")
    return f"v1,{digest}"


def verify_signature(
    secret: str,
    message_id: str,
    timestamp: str | int,
    body: bytes,
    signature_header: str,
) -> bool:
    """Verify a Standard Webhooks-style ``webhook-signature`` header value."""
    try:
        expected = _signature(secret, message_id, int(timestamp), body)
    except (ValueError, WebhookError):
        return False
    expected_value = expected.split(",", 1)[1]
    candidates = []
    for part in signature_header.split():
        if part.startswith("v1,"):
            candidates.append(part.split(",", 1)[1])
    return any(hmac.compare_digest(candidate, expected_value) for candidate in candidates)


def verify_webhook(
    secret: str,
    headers: dict[str, str],
    body: bytes,
    *,
    tolerance_seconds: int = 300,
    now: int | None = None,
) -> bool:
    """Verify id/timestamp/signature headers with a freshness window (for consumers)."""
    lowered = {key.lower(): value for key, value in headers.items()}
    message_id = lowered.get("webhook-id", "")
    timestamp = lowered.get("webhook-timestamp", "")
    signature = lowered.get("webhook-signature", "")
    if not message_id or not timestamp or not signature:
        return False
    try:
        ts_value = int(timestamp)
    except ValueError:
        return False
    current = int(time.time()) if now is None else now
    if abs(current - ts_value) > tolerance_seconds:
        return False
    return verify_signature(secret, message_id, ts_value, body, signature)


def load_events(endpoint: WebhookEndpoint) -> list[str]:
    try:
        raw = json.loads(endpoint.events or '["*"]')
    except ValueError:
        return ["*"]
    if not isinstance(raw, list) or not raw:
        return ["*"]
    events: list[str] = []
    for item in raw:
        if (
            item == "*" or (isinstance(item, str) and item in ALLOWED_EVENTS)
        ) and item not in events:
            events.append(item)
    return events or ["*"]


def dump_events(events: list[str]) -> str:
    cleaned = [item for item in dict.fromkeys(events) if item == "*" or item in ALLOWED_EVENTS]
    return json.dumps(cleaned or ["*"], ensure_ascii=False)


def endpoint_read(endpoint: WebhookEndpoint) -> dict[str, Any]:
    return {
        "id": endpoint.id,
        "name": endpoint.name,
        "url": endpoint.url,
        "events": load_events(endpoint),
        "enabled": endpoint.enabled,
        "last_status": endpoint.last_status,
        "last_delivery_at": endpoint.last_delivery_at,
        "created_at": endpoint.created_at,
        "updated_at": endpoint.updated_at,
    }


def _event_matches(endpoint: WebhookEndpoint, event: str) -> bool:
    events = load_events(endpoint)
    return "*" in events or event in events


def build_envelope(event: str, data: dict[str, Any]) -> dict[str, Any]:
    now = datetime.now(UTC)
    return {
        "specversion": "1.0",
        "id": str(uuid.uuid4()),
        "source": "avatar",
        "type": f"avatar.{event}",
        "time": now.isoformat(timespec="seconds"),
        "data": data,
    }


def _attempt_delivery(
    endpoint: WebhookEndpoint,
    envelope: dict[str, Any],
    settings: Settings,
    transport: httpx.BaseTransport | None,
) -> tuple[int | None, int, str, int]:
    body = json.dumps(envelope, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode(
        "utf-8"
    )
    timestamp = int(time.time())
    message_id = str(envelope["id"])
    signature = _signature(endpoint.secret, message_id, timestamp, body)
    headers = {
        "Content-Type": "application/cloudevents+json",
        "User-Agent": USER_AGENT,
        "webhook-id": message_id,
        "webhook-timestamp": str(timestamp),
        "webhook-signature": signature,
        "X-Avatar-Event": str(envelope["type"]),
    }
    started = time.monotonic()
    status_code: int | None = None
    error = ""
    attempts = 0
    for attempt in range(1, MAX_ATTEMPTS + 1):
        attempts = attempt
        status_code = None
        error = ""
        try:
            with httpx.Client(
                timeout=settings.webhook_timeout_seconds,
                transport=transport,
                follow_redirects=False,
            ) as client:
                response = client.post(endpoint.url, content=body, headers=headers)
            status_code = response.status_code
            if 200 <= status_code < 300:
                error = ""
                break
            error = f"HTTP {status_code}"
            if status_code < 500:
                break
        except httpx.HTTPError as exc:
            error = f"unreachable ({exc.__class__.__name__})"
        if attempt < MAX_ATTEMPTS:
            time.sleep(RETRY_DELAY_SECONDS)
    duration_ms = int(round((time.monotonic() - started) * 1000))
    return status_code, attempts, error[:MAX_ERROR_CHARS], duration_ms


def _send_and_record(
    session: Session,
    settings: Settings,
    endpoint: WebhookEndpoint,
    event: str,
    data: dict[str, Any],
    transport: httpx.BaseTransport | None,
) -> WebhookDelivery:
    envelope = build_envelope(event, data)
    status_code, attempts, error, duration_ms = _attempt_delivery(
        endpoint, envelope, settings, transport
    )
    success = status_code is not None and 200 <= status_code < 300
    now = datetime.now(UTC)
    delivery = WebhookDelivery(
        id=str(envelope["id"]),
        endpoint_id=endpoint.id,
        event=event,
        status="delivered" if success else "failed",
        status_code=status_code,
        attempts=attempts,
        error=error,
        duration_ms=duration_ms,
        created_at=now,
    )
    session.add(delivery)
    endpoint.last_status = "ok" if success else "error"
    endpoint.last_delivery_at = now
    endpoint.updated_at = now
    session.commit()
    session.refresh(delivery)
    AuditLog(settings.home).record(
        "webhook_delivered" if success else "webhook_failed",
        endpoint_id=endpoint.id,
        webhook_event=event,
        delivery_id=delivery.id,
        status_code=status_code,
        attempts=attempts,
    )
    return delivery


def deliver_event(
    session_factory: sessionmaker[Session],
    settings: Settings,
    event: str,
    data: dict[str, Any],
    transport: httpx.BaseTransport | None = None,
) -> list[str]:
    """Deliver one event to all matching enabled endpoints; returns delivery ids."""
    if event not in ALLOWED_EVENTS:
        return []
    session = session_factory()
    delivery_ids: list[str] = []
    try:
        endpoints = list(
            session.scalars(
                select(WebhookEndpoint)
                .where(WebhookEndpoint.enabled.is_(True))
                .order_by(WebhookEndpoint.created_at, WebhookEndpoint.id)
            ).all()
        )
        for endpoint in endpoints:
            if not _event_matches(endpoint, event):
                continue
            delivery = _send_and_record(session, settings, endpoint, event, data, transport)
            delivery_ids.append(delivery.id)
    except Exception:
        session.rollback()
    finally:
        session.close()
    return delivery_ids


def deliver_test(
    session: Session,
    settings: Settings,
    endpoint: WebhookEndpoint,
    transport: httpx.BaseTransport | None = None,
) -> WebhookDelivery:
    return _send_and_record(
        session,
        settings,
        endpoint,
        "webhook.test",
        {"message": "Avatar webhook test", "endpoint_id": endpoint.id},
        transport,
    )


def enqueue_event(
    session_factory: sessionmaker[Session],
    settings: Settings,
    event: str,
    data: dict[str, Any],
    transport: httpx.BaseTransport | None = None,
) -> None:
    """Dispatch an event on a daemon thread so request/render paths never block on webhooks."""
    if event not in ALLOWED_EVENTS:
        return

    def _run() -> None:
        deliver_event(session_factory, settings, event, data, transport)

    threading.Thread(target=_run, name="avatar-webhook-dispatch", daemon=True).start()
