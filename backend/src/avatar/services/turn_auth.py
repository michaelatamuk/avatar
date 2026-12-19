"""Short-lived TURN REST credentials and WebRTC connectivity diagnostics (A12)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
from datetime import UTC, datetime
from typing import Any

DEFAULT_TTL_SECONDS = 300
MIN_TTL_SECONDS = 60
MAX_TTL_SECONDS = 3600


def _turn_urls() -> list[str]:
    raw = os.environ.get("AVATAR_TURN_URLS", "")
    urls: list[str] = []
    for part in raw.split(","):
        url = part.strip()
        if url and url not in urls:
            urls.append(url)
    return urls[:12]


def _turn_secret() -> str:
    return os.environ.get("AVATAR_TURN_SECRET", "").strip()


def turn_status() -> dict[str, Any]:
    urls = _turn_urls()
    secret = _turn_secret()
    try:
        ttl = int(os.environ.get("AVATAR_TURN_TTL_SECONDS", str(DEFAULT_TTL_SECONDS)))
    except ValueError:
        ttl = DEFAULT_TTL_SECONDS
    ttl = max(MIN_TTL_SECONDS, min(MAX_TTL_SECONDS, ttl))
    tls_443 = any(url.startswith("turns:") or ":443" in url or ":5349" in url for url in urls)
    return {
        "configured": bool(urls and secret),
        "urls": urls,
        "ttl_seconds": ttl,
        "auth": "rest-hmac-sha1",
        "secret_in_response": False,
        "static_secret_in_client": False,
        "tls_443_available": tls_443,
        "realm": os.environ.get("AVATAR_TURN_REALM", "avatar").strip() or "avatar",
        "note": (
            "Credentials are short-lived and minted per viewer; "
            "the shared secret never leaves the server."
        ),
    }


def mint_credentials(
    *,
    user_id: str = "viewer",
    ttl_seconds: int | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Mint TURN REST credentials: username=expiry:user, credential=base64(HMAC-SHA1)."""
    status = turn_status()
    if not status["configured"]:
        raise RuntimeError("TURN is not configured (set AVATAR_TURN_URLS and AVATAR_TURN_SECRET)")
    secret = _turn_secret()
    clean_user = " ".join(user_id.split())[:64] or "viewer"
    if ":" in clean_user:
        raise ValueError("user_id cannot contain ':'")
    ttl = int(ttl_seconds if ttl_seconds is not None else status["ttl_seconds"])
    if ttl < MIN_TTL_SECONDS or ttl > MAX_TTL_SECONDS:
        raise ValueError(f"ttl_seconds must be between {MIN_TTL_SECONDS} and {MAX_TTL_SECONDS}")
    moment = now or datetime.now(UTC)
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    expiry = int(moment.timestamp()) + ttl
    username = f"{expiry}:{clean_user}"
    credential = base64.b64encode(
        hmac.new(secret.encode("utf-8"), username.encode("utf-8"), hashlib.sha1).digest()
    ).decode("ascii")
    return {
        "urls": status["urls"],
        "username": username,
        "credential": credential,
        "ttl_seconds": ttl,
        "expires_at": datetime.fromtimestamp(expiry, UTC).isoformat(timespec="seconds"),
        "auth": "rest-hmac-sha1",
        "tls_443_available": status["tls_443_available"],
    }


def evaluate_connectivity(report: dict[str, Any]) -> dict[str, Any]:
    """Turn a client-side connectivity probe into transport advice and preflight checks."""
    udp = report.get("udp_allowed")
    tcp_443 = report.get("tcp_443_allowed")
    tcp_8443 = report.get("tcp_8443_allowed")
    webrtc = report.get("webrtc_supported")
    latency = report.get("latency_ms")
    status = turn_status()
    checks: list[dict[str, Any]] = [
        {
            "name": "webrtc_supported",
            "passed": webrtc,
            "detail": "Browser exposes WebRTC peer connections",
        },
        {
            "name": "udp_allowed",
            "passed": udp,
            "detail": "Direct or relay UDP reachability",
        },
        {
            "name": "tcp_443_allowed",
            "passed": tcp_443,
            "detail": "TLS on 443 works through restrictive networks",
        },
        {
            "name": "turn_tls_443_configured",
            "passed": status["tls_443_available"] if status["configured"] else None,
            "detail": "A turns: or :443 relay URL is configured",
        },
        {
            "name": "short_lived_turn_credentials",
            "passed": status["configured"],
            "detail": "Server mints short-lived HMAC credentials; no static secret in the browser",
        },
    ]
    if tcp_443 is True:
        recommendation = "turns-443"
        detail = "Prefer TURN over TLS on port 443; avoid relying on port 8443."
        state = "ok"
    elif tcp_8443 is True:
        recommendation = "turn-8443"
        detail = (
            "Port 8443 works here, but corporate and IoT networks often block it; "
            "keep TLS 443 ready."
        )
        state = "warn"
    elif tcp_443 is False and udp is False:
        recommendation = "blocked"
        detail = (
            "Both UDP and TCP 443 look blocked; use the WebSocket PCM live-call lane "
            "or change network."
        )
        state = "blocked"
    elif udp is True:
        recommendation = "udp-preferred"
        detail = "UDP works; TURN/TLS 443 remains the fallback for restrictive networks."
        state = "ok"
    else:
        recommendation = "unknown"
        detail = "Run the browser preflight from the target network to measure reachability."
        state = "unknown"
    return {
        "status": state,
        "recommended": recommendation,
        "detail": detail,
        "latency_ms": latency,
        "checks": checks,
        "turn": status,
        "interactive_live_call": "websocket-pcm",
        "advice": [
            "Never ship static TURN secrets to the browser.",
            "Mint short-lived credentials per viewer/session.",
            "Load-test TURN over TLS on 443 and keep a direct WebSocket PCM fallback.",
        ],
    }
