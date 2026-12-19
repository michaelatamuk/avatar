"""OBS virtual-camera scene collection and transparent browser-source overlay (E7)."""

# ruff: noqa: E501

from __future__ import annotations

from typing import Any
from urllib.parse import quote, urlparse

OVERLAY_GUIDE: tuple[str, ...] = (
    "Install OBS Studio and add a Browser Source using the overlay URL below (1080x1920 for 9:16 or 1920x1080 for widescreen).",
    "Keep the baked AI-generated label visible and say the spoken disclosure at the start of a session.",
    "Start the OBS Virtual Camera and choose it as the camera in Zoom, Teams or Discord.",
    "Send live updates from the studio with window.postMessage({type:'avatar-overlay', speaker, text, speaking}) to drive the lower-third.",
    "Never use the overlay to impersonate a real person or to hide that the host is AI-generated.",
)


def overlay_html() -> str:
    """Standalone transparent overlay page for an OBS browser source."""
    return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Avatar overlay</title>
<style>
  html, body { margin: 0; width: 100%; height: 100%; background: transparent; overflow: hidden;
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #fff; }
  .lower-third { position: absolute; left: 50%; bottom: 4vh; transform: translateX(-50%);
    width: min(92vw, 960px); padding: 18px 22px; border-radius: 18px;
    background: rgba(12, 11, 16, 0.78); border: 1px solid rgba(255, 93, 143, 0.45);
    box-shadow: 0 12px 34px rgba(0, 0, 0, 0.35); box-sizing: border-box; }
  .head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; font-size: 14px; letter-spacing: 0.04em; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: #8fe3c8; flex: none; }
  .lower-third.is-speaking .dot { background: #ff5d8f; animation: pulse 0.9s ease-in-out infinite; }
  .name { font-weight: 700; }
  .label { margin-left: auto; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700;
    background: rgba(255, 93, 143, 0.2); border: 1px solid rgba(255, 93, 143, 0.55); color: #ffd6e2; }
  .caption { font-size: 24px; line-height: 1.35; min-height: 1.35em; }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
</style>
</head>
<body>
<div class="lower-third" id="overlay" aria-live="polite">
  <div class="head">
    <span class="dot" aria-hidden="true"></span>
    <span class="name" id="overlay-name">Avatar</span>
    <span class="label" id="overlay-label">AI-generated</span>
  </div>
  <div class="caption" id="overlay-caption">Ready</div>
</div>
<script>
  (function () {
    var params = new URLSearchParams(window.location.search);
    var nameNode = document.getElementById('overlay-name');
    var labelNode = document.getElementById('overlay-label');
    var captionNode = document.getElementById('overlay-caption');
    var root = document.getElementById('overlay');
    nameNode.textContent = params.get('name') || 'Avatar';
    labelNode.textContent = params.get('label') || 'AI-generated';
    window.addEventListener('message', function (event) {
      var data = event.data || {};
      if (data.type !== 'avatar-overlay') return;
      if (typeof data.speaker === 'string' && data.speaker.trim()) nameNode.textContent = data.speaker.trim().slice(0, 40);
      if (typeof data.text === 'string') captionNode.textContent = data.text.slice(0, 280);
      root.classList.toggle('is-speaking', Boolean(data.speaking));
    });
  })();
</script>
</body>
</html>
"""


def _safe_text(value: str, fallback: str, limit: int = 80) -> str:
    cleaned = " ".join(value.split())[:limit]
    return cleaned or fallback


def build_obs_scene_collection(
    *,
    studio_url: str,
    persona_name: str = "Avatar",
    label: str = "AI-generated",
    width: int = 1080,
    height: int = 1920,
) -> dict[str, Any]:
    """Return an importable OBS scene collection with an overlay browser source."""
    parsed = urlparse(studio_url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("studio_url must be an http:// or https:// URL")
    if width < 320 or width > 3840 or height < 320 or height > 3840:
        raise ValueError("width and height must be between 320 and 3840")
    base = studio_url.strip().rstrip("/")
    name = _safe_text(persona_name, "Avatar", 60)
    badge = _safe_text(label, "AI-generated", 40)
    overlay_url = f"{base}/overlay?name={quote(name, safe='')}&label={quote(badge, safe='')}"
    scene_name = "Avatar Presence"
    overlay_source = "Avatar overlay (browser)"
    scene_collection: dict[str, Any] = {
        "name": "Avatar overlay scene",
        "current_scene": scene_name,
        "current_program_scene": scene_name,
        "scene_order": [{"name": scene_name}],
        "groups": [],
        "sources": [
            {
                "name": overlay_source,
                "id": "browser_source",
                "versioned_id": "browser_source",
                "settings": {
                    "url": overlay_url,
                    "width": width,
                    "height": height,
                    "fps": 30,
                    "shutdown": False,
                    "restart_when_active": False,
                    "css": "body { background-color: rgba(0, 0, 0, 0); margin: 0px auto; overflow: hidden; }",
                },
                "enabled": True,
                "muted": False,
                "volume": 1.0,
            }
        ],
        "scene_items": [
            {
                "name": overlay_source,
                "source_name": overlay_source,
                "scene_name": scene_name,
                "id": 1,
                "visible": True,
                "x": 0,
                "y": 0,
                "bounds_type": 0,
            }
        ],
        "transitions": [{"name": "Fade", "id": "fade_transition"}],
        "quick_transitions": [],
        "modules": {},
        "avatar_overlay": {
            "fictional_or_ai_label": badge,
            "method": "obs",
            "disclosure_required": True,
            "generated_by": "Avatar Presenter",
        },
    }
    return {
        "scene_collection": scene_collection,
        "overlay_path": "/overlay",
        "overlay_url": overlay_url,
        "ai_label": badge,
        "persona_name": name,
        "guide": list(OVERLAY_GUIDE),
    }
