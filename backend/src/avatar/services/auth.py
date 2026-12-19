"""Optional account sessions for hosted Avatar deployments.

Local mode stays account-free; ``AVATAR_AUTH_MODE=accounts`` turns on cookie sessions.
"""

from __future__ import annotations

import hashlib
import re
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, sessionmaker
from starlette.types import Scope

from avatar.models import User, UserSession
from avatar.services.shares import hash_password, verify_password

SESSION_COOKIE = "avatar_session"
USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_.-]{3,32}$")
MIN_PASSWORD_LENGTH = 8


class AuthError(ValueError):
    """User-safe authentication error."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def normalize_username(username: str) -> str:
    value = username.strip().lower()
    if not USERNAME_PATTERN.match(value):
        raise AuthError(
            "Username must be 3–32 characters: letters, numbers, dot, dash or underscore"
        )
    return value


def validate_password(password: str) -> str:
    if len(password) < MIN_PASSWORD_LENGTH:
        raise AuthError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters")
    if len(password) > 200:
        raise AuthError("Password is too long")
    return password


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def register_user(
    session: Session,
    username: str,
    password: str,
    *,
    registration_open: bool = True,
) -> User:
    clean = normalize_username(username)
    validate_password(password)
    existing_count = session.scalar(select(func.count()).select_from(User)) or 0
    if existing_count > 0 and not registration_open:
        raise AuthError("Registration is closed on this Avatar instance", 403)
    duplicate = session.scalars(select(User).where(User.username == clean)).first()
    if duplicate is not None:
        raise AuthError("That username is already taken", 409)
    user = User(
        username=clean,
        password_hash=hash_password(password),
        role="owner" if existing_count == 0 else "member",
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def authenticate(session: Session, username: str, password: str) -> User:
    clean = username.strip().lower()
    user = session.scalars(select(User).where(User.username == clean)).first()
    if user is None or not verify_password(password, user.password_hash):
        raise AuthError("Incorrect username or password", 401)
    return user


def create_session(session: Session, user: User, ttl_hours: int) -> tuple[str, UserSession]:
    token = secrets.token_urlsafe(32)
    row = UserSession(
        token_hash=_token_hash(token),
        user_id=user.id,
        expires_at=datetime.now(UTC) + timedelta(hours=max(1, ttl_hours)),
    )
    session.add(row)
    session.commit()
    return token, row


def user_for_token(factory: sessionmaker[Session], token: str | None) -> User | None:
    if not token:
        return None
    session = factory()
    try:
        row = session.scalars(
            select(UserSession).where(UserSession.token_hash == _token_hash(token))
        ).first()
        if row is None:
            return None
        expires_at = row.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=UTC)
        if datetime.now(UTC) > expires_at:
            session.delete(row)
            session.commit()
            return None
        return session.get(User, row.user_id)
    finally:
        session.close()


def delete_session(session: Session, token: str | None) -> None:
    if not token:
        return
    session.execute(delete(UserSession).where(UserSession.token_hash == _token_hash(token)))
    session.commit()


def token_from_cookie_header(header: str | None) -> str | None:
    if not header:
        return None
    for part in header.split(";"):
        name, _, value = part.strip().partition("=")
        if name == SESSION_COOKIE and value:
            return value
    return None


def token_from_scope(scope: Scope) -> str | None:
    for raw_name, raw_value in scope.get("headers") or []:
        if raw_name.lower() == b"cookie":
            return token_from_cookie_header(raw_value.decode("latin-1"))
    return None
