"""Isolated browser-automation policy, approvals and evidence sessions (B8).

Actual browser execution requires the optional Playwright runtime; the policy,
session isolation, live-view token, pause/takeover, commitment approvals and
screenshot evidence work without it and return honest 503 when unavailable.
"""

from __future__ import annotations

import hashlib
import importlib.util
import ipaddress
import json
import os
import re
import secrets
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from avatar.config import Settings

READ_ACTIONS = {"navigate", "read_text", "screenshot", "scroll", "click", "type"}
COMMITMENT_ACTIONS = {
    "submit_form",
    "purchase",
    "send_message",
    "post",
    "delete",
    "login",
    "upload",
    "change_settings",
}
ALL_ACTIONS = READ_ACTIONS | COMMITMENT_ACTIONS


class BrowserUnavailable(RuntimeError):
    """Optional browser runtime is not installed or no live view is available."""


def playwright_available() -> bool:
    return importlib.util.find_spec("playwright") is not None


def _root(settings: Settings) -> Path:
    return settings.home / "browser_sessions"


def _read_json(path: Path, default: dict[str, Any]) -> dict[str, Any]:
    if not path.is_file():
        return json.loads(json.dumps(default))
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return json.loads(json.dumps(default))
    return loaded if isinstance(loaded, dict) else json.loads(json.dumps(default))


def _write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _clean_domain(value: str) -> str:
    domain = value.strip().lower().lstrip(".")
    if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{0,251}", domain) or ".." in domain:
        raise ValueError("Domains must be plain hostnames such as example.com")
    return domain


def _load(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_root(settings) / "sessions.json", {"sessions": []})
    items = payload.get("sessions")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save(settings: Settings, sessions: list[dict[str, Any]]) -> None:
    _write_json(_root(settings) / "sessions.json", {"sessions": sessions[-100:]})


def _public(session: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in session.items() if key != "live_view_token_hash"}


def _find(settings: Settings, session_id: str) -> dict[str, Any] | None:
    return next((item for item in _load(settings) if item.get("id") == session_id), None)


def validate_url(url: str, allowlist: list[str]) -> dict[str, Any]:
    """Check a URL against scheme, credential, private-network and domain rules."""
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"}:
        return {"allowed": False, "domain": "", "reason": "Only http and https URLs are allowed"}
    if parsed.username or parsed.password:
        return {
            "allowed": False,
            "domain": parsed.hostname or "",
            "reason": "Credentials in URLs are not allowed",
        }
    host = (parsed.hostname or "").lower()
    if not host:
        return {"allowed": False, "domain": "", "reason": "URL is missing a hostname"}
    domains = [_clean_domain(item) for item in allowlist if item.strip()]
    matched = any(host == domain or host.endswith(f".{domain}") for domain in domains)
    if not matched:
        return {
            "allowed": False,
            "domain": host,
            "reason": "Domain is not in this session's allowlist",
        }
    private = False
    try:
        address = ipaddress.ip_address(host)
        private = not address.is_global
    except ValueError:
        private = host in {"localhost", "localhost.localdomain"} or host.endswith(".local")
    if private and not any(domain in {"localhost", host} for domain in domains):
        return {
            "allowed": False,
            "domain": host,
            "reason": "Private or loopback host is not explicitly allowlisted",
        }
    return {"allowed": True, "domain": host, "reason": "Domain allowlisted"}


def create_session(settings: Settings, *, goal: str, domains: list[str]) -> dict[str, Any]:
    clean_goal = " ".join(goal.split())[:500]
    if not clean_goal:
        raise ValueError("goal cannot be empty")
    cleaned_domains: list[str] = []
    for item in domains[:12]:
        domain = _clean_domain(item)
        if domain not in cleaned_domains:
            cleaned_domains.append(domain)
    if not cleaned_domains:
        raise ValueError("At least one allowed domain is required")
    now = datetime.now(UTC)
    session_id = f"browser-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
    live_token = secrets.token_urlsafe(24)
    profile_dir = _root(settings) / "profiles" / session_id
    profile_dir.mkdir(parents=True, exist_ok=True)
    session: dict[str, Any] = {
        "id": session_id,
        "goal": clean_goal,
        "domains": cleaned_domains,
        "isolated_profile": True,
        "profile_dir": str(profile_dir),
        "status": "active",
        "live_view_token_hash": hashlib.sha256(live_token.encode("utf-8")).hexdigest(),
        "approvals": [],
        "screenshots": [],
        "events": [],
        "created_at": now.isoformat(timespec="seconds"),
    }
    sessions = _load(settings)
    sessions.append(session)
    _save(settings, sessions)
    return {
        **_public(session),
        "live_view_token": live_token,
        "live_view_url": f"/api/browser/sessions/{session_id}/live?token={live_token}",
        "runtime": {
            "playwright_available": playwright_available(),
            "mode": "policy-and-policy-only-without-runtime",
        },
    }


def list_sessions(settings: Settings) -> list[dict[str, Any]]:
    return [
        _public(item)
        for item in sorted(
            _load(settings), key=lambda session: str(session.get("created_at", "")), reverse=True
        )
    ]


def get_session(settings: Settings, session_id: str) -> dict[str, Any] | None:
    target = _find(settings, session_id)
    return _public(target) if target is not None else None


def _append_event(target: dict[str, Any], event_type: str, details: dict[str, Any]) -> None:
    target.setdefault("events", []).append(
        {
            "type": event_type,
            "at": datetime.now(UTC).isoformat(timespec="seconds"),
            **details,
        }
    )
    target["events"] = target["events"][-200:]


def set_status(settings: Settings, session_id: str, status: str) -> dict[str, Any] | None:
    if status not in {"active", "paused", "taken_over", "ended"}:
        raise ValueError("Unsupported browser session status")
    sessions = _load(settings)
    target = next((item for item in sessions if item.get("id") == session_id), None)
    if target is None:
        return None
    target["status"] = status
    _append_event(target, "status", {"status": status})
    _save(settings, sessions)
    return _public(target)


def delete_session(settings: Settings, session_id: str) -> bool:
    sessions = _load(settings)
    remaining = [item for item in sessions if item.get("id") != session_id]
    if len(remaining) == len(sessions):
        return False
    _save(settings, remaining)
    return True


def check_action(
    settings: Settings,
    session_id: str,
    *,
    action: str,
    url: str = "",
) -> dict[str, Any] | None:
    sessions = _load(settings)
    target = next((item for item in sessions if item.get("id") == session_id), None)
    if target is None:
        return None
    clean_action = action.strip().lower()
    if clean_action not in ALL_ACTIONS:
        raise ValueError(f"action must be one of {', '.join(sorted(ALL_ACTIONS))}")
    if target.get("status") != "active":
        return {
            "allowed": False,
            "requires_approval": False,
            "action": clean_action,
            "reason": (
                f"Session is {target.get('status')}; human takeover/pause blocks agent actions"
            ),
        }
    if url:
        checked = validate_url(url, list(target.get("domains", [])))
        if not checked["allowed"]:
            _append_event(
                target, "action_denied", {"action": clean_action, "reason": checked["reason"]}
            )
            _save(settings, sessions)
            return {
                "allowed": False,
                "requires_approval": False,
                "action": clean_action,
                "reason": checked["reason"],
                "domain": checked["domain"],
            }
    if clean_action in COMMITMENT_ACTIONS:
        approved = [
            item
            for item in target.get("approvals", [])
            if item.get("action") == clean_action and item.get("status") == "approved"
        ]
        if approved:
            decision = {
                "allowed": True,
                "requires_approval": False,
                "action": clean_action,
                "reason": "Commitment action approved by on-screen human approval",
                "approval_available": True,
                "approval_id": approved[-1]["id"],
            }
        else:
            decision = {
                "allowed": False,
                "requires_approval": True,
                "action": clean_action,
                "reason": "Commitment action requires on-screen human approval",
                "approval_available": False,
            }
    else:
        decision = {
            "allowed": True,
            "requires_approval": False,
            "action": clean_action,
            "reason": "Read-only action allowed inside the domain allowlist",
        }
    _append_event(target, "action_checked", {**decision, "url": url[:300]})
    _save(settings, sessions)
    return decision


def request_approval(
    settings: Settings,
    session_id: str,
    *,
    action: str,
    summary: str,
    details: str = "",
) -> dict[str, Any] | None:
    sessions = _load(settings)
    target = next((item for item in sessions if item.get("id") == session_id), None)
    if target is None:
        return None
    clean_action = action.strip().lower()
    if clean_action not in COMMITMENT_ACTIONS:
        raise ValueError("Only commitment actions require approval")
    clean_summary = " ".join(summary.split())[:300]
    if not clean_summary:
        raise ValueError("summary cannot be empty")
    approval = {
        "id": f"appr-{uuid.uuid4().hex[:10]}",
        "action": clean_action,
        "summary": clean_summary,
        "details": " ".join(details.split())[:1000],
        "status": "pending",
        "requested_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "resolved_at": None,
    }
    target.setdefault("approvals", []).append(approval)
    _append_event(
        target, "approval_requested", {"approval_id": approval["id"], "action": clean_action}
    )
    _save(settings, sessions)
    return approval


def resolve_approval(
    settings: Settings,
    session_id: str,
    approval_id: str,
    *,
    approved: bool,
) -> dict[str, Any] | None:
    sessions = _load(settings)
    target = next((item for item in sessions if item.get("id") == session_id), None)
    if target is None:
        return None
    approval = next(
        (item for item in target.get("approvals", []) if item.get("id") == approval_id), None
    )
    if approval is None:
        return None
    if approval.get("status") != "pending":
        raise ValueError("Approval was already resolved")
    approval["status"] = "approved" if approved else "denied"
    approval["resolved_at"] = datetime.now(UTC).isoformat(timespec="seconds")
    _append_event(
        target, "approval_resolved", {"approval_id": approval_id, "approved": bool(approved)}
    )
    _save(settings, sessions)
    return approval


def add_screenshot(
    settings: Settings,
    session_id: str,
    *,
    data: bytes,
    content_type: str,
) -> dict[str, Any] | None:
    sessions = _load(settings)
    target = next((item for item in sessions if item.get("id") == session_id), None)
    if target is None:
        return None
    if content_type not in {"image/png", "image/jpeg", "image/webp"}:
        raise ValueError("Screenshot must be PNG, JPEG or WebP")
    if not data:
        raise ValueError("Screenshot is empty")
    if len(data) > 5 * 1024 * 1024:
        raise ValueError("Screenshot is larger than 5 MB")
    digest = hashlib.sha256(data).hexdigest()
    evidence_id = f"shot-{uuid.uuid4().hex[:10]}"
    extension = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}[content_type]
    directory = _root(settings) / "screenshots" / session_id
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / f"{evidence_id}{extension}"
    path.write_bytes(data)
    record = {
        "id": evidence_id,
        "sha256": digest,
        "bytes": len(data),
        "content_type": content_type,
        "filename": path.name,
        "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
    }
    target.setdefault("screenshots", []).append(record)
    _append_event(target, "screenshot", {"evidence_id": evidence_id, "sha256": digest})
    _save(settings, sessions)
    return record


def run_playwright_action(
    settings: Settings, session_id: str, *, action: str, url: str = ""
) -> dict[str, Any]:
    """Optional Playwright bridge; honest unavailable error when runtime is absent."""
    if not playwright_available():
        raise BrowserUnavailable(
            "Playwright is not installed in this environment; "
            "configure the optional browser runtime"
        )
    session = _find(settings, session_id)
    if session is None:
        raise BrowserUnavailable("Browser session not found")
    if session.get("status") != "active":
        raise BrowserUnavailable("Session is paused or under human takeover")
    raise BrowserUnavailable(
        "Interactive browser execution is not enabled in this offline build; "
        "use policy checks or a local runtime"
    )
