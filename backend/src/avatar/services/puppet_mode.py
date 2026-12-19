"""Human-puppet VTuber mode: webcam tracking + hotkeys + OBS notes (P4)."""

from __future__ import annotations

import json
import os
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

# ruff: noqa: E501

DEFAULT_HOTKEYS: tuple[dict[str, str], ...] = (
    {"id": "wave", "trigger": "!wave", "action": "gesture:wave", "key": "1"},
    {"id": "smile", "trigger": "!smile", "action": "emotion:happy", "key": "2"},
    {"id": "nod", "trigger": "!nod", "action": "gesture:nod", "key": "3"},
    {"id": "reset", "trigger": "!reset", "action": "reset", "key": "4"},
)
TRACKING_KEYS = ("motion", "yaw", "pitch", "mouth", "hands")


def _root(settings: Settings) -> Path:
    return settings.home / "puppet"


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
    _write_json(_root(settings) / "sessions.json", {"sessions": sessions[-50:]})


def create_session(settings: Settings, *, label: str = "Human puppet") -> dict[str, Any]:
    clean = " ".join(label.split())[:80] or "Human puppet"
    now = datetime.now(UTC)
    session_id = f"puppet-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
    session: dict[str, Any] = {
        "id": session_id,
        "label": clean,
        "status": "active",
        "mode": "human-puppet",
        "creator_voice_used": True,
        "ai_voice": False,
        "label_required": True,
        "ai_label": "Human-puppeteered avatar (creator voice)",
        "tracking": {key: 0.0 for key in TRACKING_KEYS},
        "hotkeys": [dict(item) for item in DEFAULT_HOTKEYS],
        "actions": [],
        "overlay": {
            "transparent_overlay": "/overlay",
            "browser_source_note": "Capture this page or /overlay in OBS; chat hotkeys trigger actions below.",
        },
        "created_at": now.isoformat(timespec="seconds"),
        "updated_at": now.isoformat(timespec="seconds"),
    }
    sessions = _load(settings)
    sessions.append(session)
    _save(settings, sessions)
    return session


def _find(settings: Settings, session_id: str) -> dict[str, Any] | None:
    return next((item for item in _load(settings) if item.get("id") == session_id), None)


def list_sessions(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_load(settings), key=lambda item: str(item.get("created_at", "")), reverse=True)


def get_session(settings: Settings, session_id: str) -> dict[str, Any] | None:
    return _find(settings, session_id)


def update_tracking(
    settings: Settings, session_id: str, tracking: dict[str, Any]
) -> dict[str, Any] | None:
    sessions = _load(settings)
    target = next((item for item in sessions if item.get("id") == session_id), None)
    if target is None:
        return None
    if target.get("status") != "active":
        raise ValueError("Puppet session is not active")
    cleaned: dict[str, float] = {}
    for key in TRACKING_KEYS:
        raw = tracking.get(key, 0.0)
        if isinstance(raw, bool) or not isinstance(raw, (int, float)):
            raise ValueError("tracking values must be numbers between 0 and 1")
        value = float(raw)
        if value < 0 or value > 1:
            raise ValueError("tracking values must be between 0 and 1")
        cleaned[key] = round(value, 3)
    target["tracking"] = cleaned
    target["updated_at"] = datetime.now(UTC).isoformat(timespec="seconds")
    _save(settings, sessions)
    return target


def _apply_hotkey(target: dict[str, Any], hotkey: dict[str, str], source: str) -> dict[str, Any]:
    action = {
        "id": f"act-{uuid.uuid4().hex[:8]}",
        "hotkey_id": hotkey["id"],
        "trigger": hotkey["trigger"],
        "action": hotkey["action"],
        "source": source,
        "at": datetime.now(UTC).isoformat(timespec="seconds"),
    }
    target.setdefault("actions", []).append(action)
    target["actions"] = target["actions"][-100:]
    target["last_action"] = action
    return action


def trigger_hotkey(
    settings: Settings, session_id: str, hotkey_id: str, *, source: str = "button"
) -> dict[str, Any] | None:
    sessions = _load(settings)
    target = next((item for item in sessions if item.get("id") == session_id), None)
    if target is None:
        return None
    if target.get("status") != "active":
        raise ValueError("Puppet session is not active")
    hotkey = next((item for item in target.get("hotkeys", []) if item.get("id") == hotkey_id), None)
    if hotkey is None:
        raise ValueError("Unknown hotkey id")
    action = _apply_hotkey(target, hotkey, source[:20])
    _save(settings, sessions)
    return {"session_id": session_id, "action": action, "session": target}


def trigger_chat(settings: Settings, session_id: str, text: str) -> dict[str, Any] | None:
    sessions = _load(settings)
    target = next((item for item in sessions if item.get("id") == session_id), None)
    if target is None:
        return None
    if target.get("status") != "active":
        raise ValueError("Puppet session is not active")
    content = " ".join(str(text).split())[:500]
    if not content:
        raise ValueError("Chat text cannot be empty")
    lowered = content.lower()
    triggered = []
    for hotkey in target.get("hotkeys", []):
        trigger = str(hotkey.get("trigger", "")).lower()
        if trigger and trigger in lowered:
            triggered.append(_apply_hotkey(target, hotkey, "chat"))
    _save(settings, sessions)
    return {"session_id": session_id, "triggered": triggered, "session": target}


def end_session(settings: Settings, session_id: str) -> bool:
    sessions = _load(settings)
    target = next((item for item in sessions if item.get("id") == session_id), None)
    if target is None or target.get("status") == "ended":
        return False
    target["status"] = "ended"
    target["ended_at"] = datetime.now(UTC).isoformat(timespec="seconds")
    _save(settings, sessions)
    return True


def puppet_html() -> str:
    """Standalone webcam-tracking puppet page (local camera processing only)."""
    return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Avatar human puppet</title>
<style>
  body{margin:0;background:#0c0b10;color:#f5f3f7;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
  main{max-width:980px;margin:0 auto;padding:24px 16px 50px}
  h1{font-size:22px;margin:0 0 6px}.sub{color:#9a96a8;font-size:13px;margin-bottom:16px}
  .grid{display:grid;grid-template-columns:1fr 320px;gap:14px}
  .card{background:#17151f;border:1px solid #2c2838;border-radius:16px;padding:14px}
  .badge{display:inline-block;padding:5px 10px;border-radius:999px;background:rgba(255,93,143,.2);border:1px solid rgba(255,93,143,.5);color:#ffd6e2;font-size:12px;font-weight:700}
  #cam{width:100%;border-radius:12px;background:#000;transform:scaleX(-1)}
  .puppet{height:240px;display:grid;place-items:center;background:radial-gradient(circle at 50% 35%,#2a2440,#12101a);border-radius:14px;overflow:hidden}
  .head{width:110px;height:120px;border-radius:52px;background:#ffd9c1;position:relative;transition:transform 80ms linear}
  .eye{position:absolute;top:48px;width:14px;height:16px;border-radius:50%;background:#2c2c34}
  .eye.l{left:26px}.eye.r{right:26px}
  .mouth{position:absolute;left:42px;top:82px;width:26px;height:8px;border-radius:8px;background:#a04a4a;transition:height 60ms linear}
  button{margin:4px 4px 0 0;padding:8px 12px;border-radius:10px;border:1px solid #3b3550;background:#221e30;color:#f5f3f7;font-weight:700;cursor:pointer}
  .status{margin-top:10px;color:#8fe3c8;font-size:13px}
  @media(max-width:760px){.grid{grid-template-columns:1fr}}
</style>
</head>
<body>
<main>
  <span class="badge">Human-puppeteered avatar · creator voice</span>
  <h1>Human puppet mode</h1>
  <div class="sub">Local webcam motion drives the puppet; the creator speaks in their own voice. No AI voice is used.</div>
  <div class="grid">
    <div class="card">
      <video id="cam" autoplay playsinline muted></video>
      <canvas id="diff" width="64" height="48" hidden></canvas>
      <div class="status" id="status">Start camera to track motion locally.</div>
    </div>
    <div class="card">
      <div class="puppet"><div class="head" id="head"><div class="eye l"></div><div class="eye r"></div><div class="mouth" id="mouth"></div></div></div>
      <div id="hotkeys"></div>
      <div class="status" id="action">No action yet</div>
    </div>
  </div>
</main>
<script>
(function () {
  var params = new URLSearchParams(window.location.search);
  var sessionId = params.get('session');
  var statusNode = document.getElementById('status');
  var actionNode = document.getElementById('action');
  var head = document.getElementById('head');
  var mouth = document.getElementById('mouth');
  var video = document.getElementById('cam');
  var canvas = document.getElementById('diff');
  var ctx = canvas.getContext('2d', { willReadFrequently: true });
  var previous = null;
  var hotkeys = [];
  function api(path, body) {
    return fetch('/api/puppet/sessions/' + encodeURIComponent(sessionId) + path, {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(function (r) { return r.json(); });
  }
  function applyTracking(t) {
    var motion = t.motion || 0, yaw = (t.yaw || 0) - 0.5, pitch = (t.pitch || 0) - 0.5;
    head.style.transform = 'translate(' + (yaw * 42).toFixed(1) + 'px,' + (pitch * 26).toFixed(1) + 'px) rotate(' + (yaw * 16).toFixed(1) + 'deg)';
    mouth.style.height = Math.max(8, 8 + (t.mouth || 0) * 26).toFixed(1) + 'px';
    head.style.boxShadow = '0 0 ' + (10 + motion * 28).toFixed(0) + 'px rgba(255,93,143,' + (0.25 + motion * 0.5).toFixed(2) + ')';
  }
  function sendTracking(t) { if (sessionId) api('/tracking', t).catch(function () {}); }
  function loop() {
    if (video.readyState >= 2) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      var frame = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      var motion = 0;
      if (previous) {
        var sum = 0, count = frame.length / 4;
        for (var i = 0; i < frame.length; i += 16) sum += Math.abs(frame[i] - previous[i]);
        motion = Math.min(1, sum / (count / 4) / 90);
      }
      previous = frame;
      var t = { motion: motion, yaw: 0.5, pitch: 0.5, mouth: Math.min(1, motion * 1.6), hands: 0 };
      applyTracking(t);
      sendTracking(t);
      statusNode.textContent = 'Tracking locally · motion ' + motion.toFixed(2);
    }
    window.requestAnimationFrame(loop);
  }
  function trigger(id) {
    api('/hotkeys/' + encodeURIComponent(id)).then(function (data) {
      actionNode.textContent = 'Action: ' + (data.action ? data.action.action : id);
    }).catch(function (e) { actionNode.textContent = 'Action failed: ' + e.message; });
  }
  function load() {
    if (!sessionId) { statusNode.textContent = 'Create a puppet session first, then open /puppet?session={id}'; return; }
    fetch('/api/puppet/sessions/' + encodeURIComponent(sessionId), { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        hotkeys = data.hotkeys || [];
        var box = document.getElementById('hotkeys');
        hotkeys.forEach(function (hk) {
          var b = document.createElement('button'); b.type = 'button'; b.textContent = hk.key + ' ' + hk.trigger;
          b.addEventListener('click', function () { trigger(hk.id); });
          box.appendChild(b);
        });
      }).catch(function (e) { statusNode.textContent = 'Session unavailable: ' + e.message; });
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: true, audio: false }).then(function (stream) {
        video.srcObject = stream; loop();
      }).catch(function (e) { statusNode.textContent = 'Camera unavailable: ' + e.message; });
    } else { statusNode.textContent = 'Camera API not available in this browser'; }
  }
  window.addEventListener('keydown', function (event) {
    var hit = hotkeys.find(function (hk) { return String(hk.key) === event.key; });
    if (hit) trigger(hit.id);
  });
  load();
})();
</script>
</body>
</html>
"""
