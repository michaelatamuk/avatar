"""ASGI middleware for optional accounts and in-memory rate limiting."""

from __future__ import annotations

import threading
import time
from collections import deque

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from avatar.config import Settings
from avatar.models import Channel
from avatar.services.auth import token_from_scope, user_for_token
from avatar.services.channels import origin_allowed

PUBLIC_API_PATHS = {
    "/api/health",
    "/api/meta",
    "/api/auth/status",
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/logout",
    "/api/verify",
}
PUBLIC_API_PREFIXES = ("/api/share/", "/api/auth/", "/api/embed/")


def _is_public(path: str) -> bool:
    if path in PUBLIC_API_PATHS:
        return True
    return any(path.startswith(prefix) for prefix in PUBLIC_API_PREFIXES)


class AuthMiddleware:
    """Require a valid session cookie for /api when ``AVATAR_AUTH_MODE=accounts``."""

    def __init__(
        self,
        app: ASGIApp,
        settings: Settings,
        session_factory: sessionmaker[Session],
    ) -> None:
        self.app = app
        self.settings = settings
        self.session_factory = session_factory

    def _accounts_enabled(self) -> bool:
        return self.settings.auth_mode.strip().lower() == "accounts"

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] not in {"http", "websocket"} or not self._accounts_enabled():
            await self.app(scope, receive, send)
            return
        path = str(scope.get("path", ""))
        if not path.startswith("/api") or _is_public(path):
            await self.app(scope, receive, send)
            return
        token = token_from_scope(scope)
        user = user_for_token(self.session_factory, token)
        if user is None:
            if scope["type"] == "websocket":
                await send({"type": "websocket.close", "code": 1008})
                return
            response = JSONResponse(
                status_code=401, content={"detail": "Sign in to use this Avatar instance"}
            )
            await response(scope, receive, send)
            return
        scope = dict(scope)
        state = dict(scope.get("state") or {})
        state["user_id"] = user.id
        state["username"] = user.username
        scope["state"] = state
        await self.app(scope, receive, send)


class EmbedCorsMiddleware:
    """CORS for public ``/api/embed/{token}/...`` calls, scoped by the channel's origin allowlist.

    The regular CORS list only contains localhost dev origins, so third-party sites embedding a
    visitor channel need their own allow-listed CORS headers and preflight handling.
    """

    def __init__(self, app: ASGIApp, session_factory: sessionmaker[Session]) -> None:
        self.app = app
        self.session_factory = session_factory

    def _channel_rules(self, path: str) -> str | None:
        parts = path.split("/")
        # /api/embed/{token}/...
        if len(parts) < 4 or parts[1:3] != ["api", "embed"]:
            return None
        token = parts[3]
        session = self.session_factory()
        try:
            channel = session.scalars(select(Channel).where(Channel.token == token)).first()
            if channel is None or not channel.active:
                return ""
            return channel.allowed_origins
        finally:
            session.close()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path = str(scope.get("path", ""))
        rules = self._channel_rules(path)
        if rules is None:
            await self.app(scope, receive, send)
            return
        origin = None
        for raw_name, raw_value in scope.get("headers") or []:
            if raw_name.lower() == b"origin":
                origin = raw_value.decode("latin-1")
                break
        method = str(scope.get("method", "GET")).upper()
        if method == "OPTIONS":
            if origin and rules and not origin_allowed(rules, origin):
                denied = JSONResponse(
                    status_code=403, content={"detail": "Origin is not allowed for this channel"}
                )
                await denied(scope, receive, send)
                return
            if not origin:
                empty = Response(status_code=204)
                await empty(scope, receive, send)
                return
            preflight_response = Response(
                status_code=204,
                headers={
                    "Access-Control-Allow-Origin": origin,
                    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                    "Access-Control-Allow-Headers": "Content-Type",
                    "Access-Control-Max-Age": "600",
                    "Vary": "Origin",
                },
            )
            await preflight_response(scope, receive, send)
            return
        if not origin:
            await self.app(scope, receive, send)
            return
        if rules and not origin_allowed(rules, origin):
            # Keep the endpoint's own 403/404 semantics for non-preflight calls.
            await self.app(scope, receive, send)
            return

        async def send_with_cors(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers") or [])
                headers.append((b"access-control-allow-origin", origin.encode("latin-1")))
                headers.append((b"vary", b"Origin"))
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_cors)


class RateLimitMiddleware:
    """Per-IP sliding-window limit for /api requests; disabled when limit is 0."""

    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self.app = app
        self.settings = settings
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def _client_ip(self, scope: Scope) -> str:
        headers = scope.get("headers") or []
        for raw_name, raw_value in headers:
            if raw_name.lower() in {b"x-forwarded-for", b"x-real-ip"}:
                value = raw_value.decode("latin-1").split(",")[0].strip()
                if value:
                    return value
        client = scope.get("client")
        if client:
            return str(client[0])
        return "unknown"

    def _allow(self, key: str) -> bool:
        limit = self.settings.rate_limit_requests
        if limit <= 0:
            return True
        window = max(1, self.settings.rate_limit_window_seconds)
        now = time.monotonic()
        with self._lock:
            bucket = self._hits.setdefault(key, deque())
            while bucket and now - bucket[0] > window:
                bucket.popleft()
            if len(bucket) >= limit:
                return False
            bucket.append(now)
            if len(self._hits) > 5000:
                # Drop the oldest half to keep memory bounded on long-running instances.
                for stale in [k for k, v in self._hits.items() if not v][:1000]:
                    self._hits.pop(stale, None)
            return True

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or self.settings.rate_limit_requests <= 0
            or not str(scope.get("path", "")).startswith("/api")
        ):
            await self.app(scope, receive, send)
            return
        path = str(scope.get("path", ""))
        if path in {"/api/health"}:
            await self.app(scope, receive, send)
            return
        key = self._client_ip(scope)
        if self._allow(key):
            await self.app(scope, receive, send)
            return
        response = JSONResponse(
            status_code=429,
            content={"detail": "Too many requests — please slow down and try again shortly."},
            headers={"Retry-After": str(max(1, self.settings.rate_limit_window_seconds))},
        )
        await response(scope, receive, send)
