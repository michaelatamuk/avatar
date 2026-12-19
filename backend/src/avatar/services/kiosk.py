"""H5/PWA QR kiosk sessions and entry payloads (I2)."""

# ruff: noqa: E501

from __future__ import annotations

import json
import os
import re
import secrets
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

PERSONA_RE = re.compile(r"^[A-Za-z0-9_.-]{0,80}$")


def _root(settings: Settings) -> Path:
    return settings.home / "kiosk"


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


def _load(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_root(settings) / "sessions.json", {"sessions": []})
    items = payload.get("sessions")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save(settings: Settings, sessions: list[dict[str, Any]]) -> None:
    _write_json(_root(settings) / "sessions.json", {"sessions": sessions[-200:]})


def _parse_time(value: Any) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def _effective(session: dict[str, Any], now: datetime | None = None) -> dict[str, Any]:
    moment = now or datetime.now(UTC)
    data = dict(session)
    if data.get("status") == "ended":
        return data
    expires = _parse_time(data.get("expires_at"))
    last_seen = _parse_time(data.get("last_seen_at"))
    if expires is not None and moment >= expires:
        data["status"] = "expired"
        data["status_reason"] = "max_session_minutes reached"
    elif last_seen is not None:
        idle_seconds = (moment - last_seen).total_seconds()
        if idle_seconds >= int(data.get("idle_timeout_seconds", 120)):
            data["status"] = "idle"
            data["status_reason"] = "idle timeout reached"
        elif idle_seconds >= int(data.get("idle_timeout_seconds", 120)) / 2:
            data["status"] = "active"
            data["idle_warning"] = True
    return data


def create_session(
    settings: Settings,
    *,
    label: str = "Kiosk",
    persona_id: str = "",
    idle_timeout_seconds: int = 120,
    max_session_minutes: int = 30,
    studio_url: str = "",
) -> dict[str, Any]:
    clean_label = " ".join(label.split())[:80] or "Kiosk"
    if persona_id and not PERSONA_RE.fullmatch(persona_id.strip()):
        raise ValueError("persona_id uses letters, digits, '.', '_' or '-'")
    if idle_timeout_seconds < 15 or idle_timeout_seconds > 3600:
        raise ValueError("idle_timeout_seconds must be between 15 and 3600")
    if max_session_minutes < 1 or max_session_minutes > 480:
        raise ValueError("max_session_minutes must be between 1 and 480")
    base = studio_url.strip().rstrip("/")
    if base and not base.startswith(("http://", "https://")):
        raise ValueError("studio_url must be an http:// or https:// URL")
    now = datetime.now(UTC)
    session_id = f"kiosk-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
    pair_code = f"{secrets.randbelow(900000) + 100000}"
    expires = datetime.fromtimestamp(now.timestamp() + max_session_minutes * 60, UTC)
    path = f"/kiosk?session={session_id}"
    entry_url = f"{base}{path}" if base else path
    session: dict[str, Any] = {
        "id": session_id,
        "label": clean_label,
        "persona_id": persona_id.strip() or None,
        "status": "active",
        "pair_code": pair_code,
        "entry_path": path,
        "entry_url": entry_url,
        "qr_payload": entry_url,
        "nfc_ndef_record": {"tnf": 1, "type": "U", "payload": entry_url},
        "idle_timeout_seconds": idle_timeout_seconds,
        "max_session_minutes": max_session_minutes,
        "created_at": now.isoformat(timespec="seconds"),
        "last_seen_at": now.isoformat(timespec="seconds"),
        "expires_at": expires.isoformat(timespec="seconds"),
        "pwa": {
            "manifest": "/manifest.webmanifest",
            "service_worker": "/sw.js",
            "installable": True,
        },
        "offline_intranet": True,
        "ai_label": "AI-generated",
        "spoken_notice_default": "This kiosk host is an AI-generated avatar.",
    }
    sessions = _load(settings)
    sessions.append(session)
    _save(settings, sessions)
    return session


def get_session(settings: Settings, session_id: str) -> dict[str, Any] | None:
    target = next((item for item in _load(settings) if item.get("id") == session_id), None)
    return _effective(target) if target is not None else None


def list_sessions(settings: Settings) -> list[dict[str, Any]]:
    return [
        _effective(item)
        for item in sorted(
            _load(settings), key=lambda s: str(s.get("created_at", "")), reverse=True
        )
    ]


def heartbeat(settings: Settings, session_id: str) -> dict[str, Any] | None:
    sessions = _load(settings)
    target = next((item for item in sessions if item.get("id") == session_id), None)
    if target is None:
        return None
    now = datetime.now(UTC)
    current = _effective(target, now)
    if current.get("status") == "expired":
        target["status"] = "expired"
        _save(settings, sessions)
        return current
    if target.get("status") != "ended":
        target["status"] = "active"
        target["last_seen_at"] = now.isoformat(timespec="seconds")
        _save(settings, sessions)
    return _effective(target, now)


def end_session(settings: Settings, session_id: str) -> bool:
    sessions = _load(settings)
    target = next((item for item in sessions if item.get("id") == session_id), None)
    if target is None:
        return False
    target["status"] = "ended"
    target["ended_at"] = datetime.now(UTC).isoformat(timespec="seconds")
    _save(settings, sessions)
    return True


def kiosk_config(settings: Settings) -> dict[str, Any]:
    manifest = settings.web_dist / "manifest.webmanifest" if settings.web_dist else None
    return {
        "mode": "kiosk",
        "pwa": {
            "manifest": "/manifest.webmanifest",
            "service_worker": "/sw.js",
            "manifest_present": bool(manifest and manifest.is_file()),
            "installable": True,
            "touch_friendly": True,
            "transparent_overlay_route": "/overlay",
        },
        "offline_intranet": True,
        "data_leaves_site": False,
        "qr_flows": ["entry_url", "qr_payload", "nfc_ndef_record", "pair_code"],
        "session_defaults": {"idle_timeout_seconds": 120, "max_session_minutes": 30},
        "ai_label": "AI-generated",
        "spoken_notice_default": "This kiosk host is an AI-generated avatar.",
    }


def kiosk_html() -> str:
    """Touch-friendly H5 kiosk + visitor Docent shell with chips, sources and idle reset."""
    return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0c0b10">
<title>Avatar Kiosk</title>
<style>
  body{margin:0;min-height:100vh;background:#0c0b10;color:#f5f3f7;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box}
  main{width:min(94vw,760px);padding:28px;border-radius:28px;background:#17151f;border:1px solid #2c2838;text-align:center}
  h1{font-size:30px;margin:0 0 8px}.sub{color:#9a96a8;margin-bottom:18px}
  .code{font-size:42px;letter-spacing:8px;font-weight:800;margin:16px 0}
  .badge{display:inline-block;padding:6px 12px;border-radius:999px;background:rgba(255,93,143,.2);border:1px solid rgba(255,93,143,.5);color:#ffd6e2;font-weight:700;font-size:13px}
  .status{margin-top:14px;color:#8fe3c8;font-weight:700}
  .hint{margin-top:18px;color:#9a96a8;font-size:13px}
  a.btn,button.btn{display:inline-block;margin-top:12px;padding:14px 22px;border-radius:14px;background:#ff5d8f;color:#1a0910;text-decoration:none;font-weight:800;border:0;font-size:16px;cursor:pointer}
  .chips{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:16px 0}
  .chip{padding:10px 16px;border-radius:999px;border:1px solid #3b344f;background:#221d31;color:#f5f3f7;font-size:14px;cursor:pointer;min-height:44px}
  .ask-row{display:flex;gap:10px;margin:14px 0}
  .ask-row input{flex:1;min-height:48px;border-radius:14px;border:1px solid #3b344f;background:#100e17;color:#f5f3f7;padding:0 14px;font-size:16px}
  .answer{text-align:left;margin-top:16px;padding:18px;border-radius:18px;background:#1e1a2b;border:1px solid #332c47;display:none}
  .answer.show{display:block}
  .sources{margin:10px 0 0;padding-left:18px;color:#c9bdd6;font-size:14px}
  .sources a{color:#ffb1c7}
  .staff{margin-top:14px;color:#8fe3c8;font-weight:700}
  .idle{position:fixed;left:12px;bottom:12px;font-size:12px;color:#9a96a8;background:rgba(23,21,31,.9);padding:6px 10px;border-radius:999px;border:1px solid #2c2838}
  .transparency{display:inline-block;margin-top:14px;color:#9a96a8;font-size:12px}
</style>
</head>
<body>
<main>
  <span class="badge" id="ai-label">AI-generated</span>
  <h1 id="title">Avatar Kiosk</h1>
  <div class="sub" id="subtitle">Touch to begin. Sessions end automatically after idle time.</div>
  <div class="code" id="pair-code" hidden>------</div>
  <div class="status" id="status">Connecting…</div>
  <div class="hint" id="expiry"></div>
  <section id="docent" aria-label="Visitor questions" hidden>
    <div class="sub" id="docent-disclosure"></div>
    <div class="chips" id="chips"></div>
    <form class="ask-row" id="ask-form">
      <input id="ask-input" type="text" maxlength="300" placeholder="Ask a question about this place" aria-label="Your question" autocomplete="off">
      <button class="btn" type="submit" id="ask-button">Ask</button>
    </form>
    <div class="answer" id="answer" role="status" aria-live="polite">
      <strong id="answer-label">AI-generated</strong>
      <p id="answer-text"></p>
      <ul class="sources" id="sources"></ul>
      <div class="staff" id="staff-contact"></div>
    </div>
    <a class="transparency" id="transparency-link" href="/api/docent/transparency" download="docent-transparency.json">Download transparency record</a>
  </section>
  <a class="btn" href="/" id="studio-link">Open Avatar</a>
  <div class="idle" id="idle-note" hidden></div>
</main>
<script>
(function () {
  var params = new URLSearchParams(window.location.search);
  var id = params.get('session');
  var statusNode = document.getElementById('status');
  var codeNode = document.getElementById('pair-code');
  var expiryNode = document.getElementById('expiry');
  var idleNote = document.getElementById('idle-note');
  var IDLE_MS = 120000;
  var lastActivity = Date.now();
  function markActivity() { lastActivity = Date.now(); }
  ['pointerdown', 'keydown', 'input', 'touchstart'].forEach(function (evt) {
    window.addEventListener(evt, markActivity, { passive: true });
  });
  if (id) {
    statusNode.textContent = 'Kiosk session active.';
    function tick() {
      fetch('/api/kiosk/sessions/' + encodeURIComponent(id), { credentials: 'same-origin' })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (data) {
          codeNode.hidden = false;
          codeNode.textContent = data.pair_code || '------';
          statusNode.textContent = 'Status: ' + data.status;
          expiryNode.textContent = 'Refreshed: ' + (data.last_seen_at || '') + ' · AI-generated host';
          document.body.dataset.status = data.status;
        })
        .catch(function (e) { statusNode.textContent = 'Session unavailable: ' + e.message; });
    }
    tick();
    window.setInterval(tick, 15000);
  } else {
    statusNode.textContent = '';
  }
  var pack = null;
  function resetDocent() {
    var input = document.getElementById('ask-input');
    var answer = document.getElementById('answer');
    if (input) input.value = '';
    if (answer) answer.classList.remove('show');
    window.scrollTo(0, 0);
    idleNote.hidden = false;
    idleNote.textContent = 'Session reset after idle time. Touch to ask again.';
    lastActivity = Date.now();
  }
  window.setInterval(function () {
    var remaining = Math.max(0, IDLE_MS - (Date.now() - lastActivity));
    if (remaining === 0) { resetDocent(); }
    else if (!idleNote.hidden) { idleNote.hidden = true; }
  }, 1000);
  function addChip(text) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'chip';
    button.textContent = text;
    button.addEventListener('click', function () {
      document.getElementById('ask-input').value = text;
      ask(text);
    });
    document.getElementById('chips').appendChild(button);
  }
  function ask(question) {
    var value = String(question || '').trim();
    if (!value) return;
    var answer = document.getElementById('answer');
    var textNode = document.getElementById('answer-text');
    var sourcesNode = document.getElementById('sources');
    answer.classList.add('show');
    textNode.textContent = 'Looking through approved sources…';
    sourcesNode.innerHTML = '';
    document.getElementById('staff-contact').textContent = '';
    fetch('/api/docent/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ question: value }),
    }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        document.getElementById('ai-label').textContent = data.ai_label + ' · ' + data.fictional_character_label;
        textNode.textContent = data.answer;
        (data.citations || []).forEach(function (citation) {
          var li = document.createElement('li');
          var label = citation.source_title || 'Curator-approved source';
          if (citation.source_url) {
            var link = document.createElement('a');
            link.href = citation.source_url;
            link.target = '_blank';
            link.rel = 'noreferrer';
            link.textContent = label;
            li.appendChild(link);
          } else { li.textContent = label; }
          sourcesNode.appendChild(li);
        });
        var staff = pack && (pack.curator_name || pack.venue) ? 'Questions? Ask a member of staff' + (pack.curator_name ? ': ' + pack.curator_name : '') : 'Questions? Ask a member of staff.';
        document.getElementById('staff-contact').textContent = staff;
      })
      .catch(function () {
        textNode.textContent = 'The AI docent is unavailable right now. Please ask a member of staff.';
      });
  }
  fetch('/api/docent/pack', { credentials: 'same-origin' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (data) {
      pack = data;
      document.getElementById('docent').hidden = false;
      document.title = data.title + ' · AI docent';
      document.getElementById('title').textContent = data.title;
      document.getElementById('subtitle').textContent = data.venue || 'Ask a question below';
      document.getElementById('ai-label').textContent = 'AI-generated · ' + data.fictional_label;
      document.getElementById('docent-disclosure').textContent = data.ai_disclosure;
      return fetch('/api/docent/corpus?approved_only=true', { credentials: 'same-origin' });
    })
    .then(function (r) { return r.ok ? r.json() : { items: [] }; })
    .then(function (data) { (data.items || []).slice(0, 4).forEach(function (item) { addChip(item.question); }); })
    .catch(function () { document.getElementById('docent').hidden = true; });
  document.getElementById('ask-form').addEventListener('submit', function (event) {
    event.preventDefault();
    ask(document.getElementById('ask-input').value);
  });
})();
</script>
</body>
</html>
"""
