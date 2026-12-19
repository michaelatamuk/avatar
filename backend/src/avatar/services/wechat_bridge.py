"""Legal-gated WeChat login / mini-program bridge helpers (I2)."""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import time
from typing import Any
from urllib.parse import quote

LEGAL_NOTICE = (
    "WeChat login and mini-program bridges must only be enabled where legal and "
    "appropriate, with user consent and local data-handling review."
)


def _env(name: str) -> str:
    return os.environ.get(name, "").strip()


def _redirect_uri() -> str:
    return _env("AVATAR_WECHAT_REDIRECT_URI")


def wechat_status() -> dict[str, Any]:
    app_id = _env("AVATAR_WECHAT_APP_ID")
    secret = _env("AVATAR_WECHAT_APP_SECRET")
    redirect = _redirect_uri()
    mini_app_id = _env("AVATAR_WECHAT_MINI_APP_ID")
    legal = _env("AVATAR_WECHAT_LEGAL_CONFIRMED") == "1"
    configured = bool(app_id and secret and redirect)
    return {
        "configured": configured,
        "legal_confirmed": legal,
        "enabled": configured and legal,
        "app_id_configured": bool(app_id),
        "mini_program_configured": bool(mini_app_id),
        "secret_in_response": False,
        "legal_notice": LEGAL_NOTICE,
        "default_disabled": True,
    }


def build_login_url(*, studio_url: str = "") -> dict[str, Any]:
    """Build a QR-connect URL and signed state once configured AND legally confirmed."""
    status = wechat_status()
    if not status["enabled"]:
        raise PermissionError(
            "WeChat bridge is disabled; configure credentials and confirm legality first"
        )
    app_id = _env("AVATAR_WECHAT_APP_ID")
    secret = _env("AVATAR_WECHAT_APP_SECRET")
    redirect = _redirect_uri()
    base = studio_url.strip().rstrip("/")
    if base and not base.startswith(("http://", "https://")):
        raise ValueError("studio_url must be an http:// or https:// URL")
    timestamp = int(time.time())
    nonce = secrets.token_hex(8)
    payload = f"{timestamp}.{nonce}"
    signature = hmac.new(
        secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256
    ).hexdigest()[:24]
    state = f"{payload}.{signature}"
    url = (
        "https://open.weixin.qq.com/connect/qrconnect"
        f"?appid={quote(app_id, safe='')}"
        f"&redirect_uri={quote(redirect, safe='')}"
        "&response_type=code&scope=snsapi_login"
        f"&state={quote(state, safe='')}#wechat_redirect"
    )
    return {
        "login_url": url,
        "state": state,
        "state_expires_in_seconds": 600,
        "redirect_uri": redirect,
        "qr_payload": url,
        "mini_program": {
            "configured": status["mini_program_configured"],
            "note": "Use the mini-program bridge only when legally reviewed and configured.",
        },
        "legal_notice": LEGAL_NOTICE,
        "secret_in_response": False,
    }


def verify_state(state: str, *, secret: str | None = None) -> bool:
    parts = state.split(".")
    if len(parts) != 3:
        return False
    timestamp_raw, nonce, signature = parts
    try:
        timestamp = int(timestamp_raw)
    except ValueError:
        return False
    if int(time.time()) - timestamp > 600 or not nonce:
        return False
    secret_value = secret if secret is not None else _env("AVATAR_WECHAT_APP_SECRET")
    if not secret_value:
        return False
    expected = hmac.new(
        secret_value.encode("utf-8"), f"{timestamp_raw}.{nonce}".encode(), hashlib.sha256
    ).hexdigest()[:24]
    return hmac.compare_digest(expected, signature)
