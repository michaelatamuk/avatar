"""Accessibility conformance statement and page (G11)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

# ruff: noqa: E501

STANDARD = {
    "target": "WCAG 2.2 AA",
    "harmonized": "EN 301 549",
    "reviewed_surfaces": ["Studio", "embed widget", "kiosk", "/overlay"],
}


def conformance_statement() -> dict[str, Any]:
    return {
        "format": "avatar-accessibility-conformance-v1",
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "standard": dict(STANDARD),
        "status": "partial-conformance",
        "implemented": [
            {
                "id": "captions-transcripts",
                "criterion": "1.2.2 Captions (Prerecorded)",
                "detail": "Presenter SRT/VTT subtitles and conversation export (txt/md/srt/vtt), kiosk status text, live call text captions.",
            },
            {
                "id": "reduced-motion",
                "criterion": "2.3.3 Animation from Interactions",
                "detail": "prefers-reduced-motion CSS disables animations and transitions; calm mode hides the avatar picture and motion.",
            },
            {
                "id": "keyboard",
                "criterion": "2.1.1 Keyboard",
                "detail": "Studio controls are native buttons/inputs; Enter sends, Shift+Enter adds a line; skip links and hidden labels use sr-only text.",
            },
            {
                "id": "screen-reader",
                "criterion": "4.1.2 Name, Role, Value",
                "detail": "aria-label/aria-pressed on icon buttons, live regions for status, data-channel labels, form labels.",
            },
            {
                "id": "clear-speech",
                "criterion": "1.4.1 Use of Color / cognitive support",
                "detail": "clear-speech mode in Wellbeing settings uses short sentences and one question per turn; no color-only status.",
            },
            {
                "id": "mobile-touch",
                "criterion": "2.5.8 Target Size (Minimum)",
                "detail": "Mobile composer uses 38-42 px icon buttons and a full-width text field with safe-area padding.",
            },
        ],
        "known_gaps": [
            "No independent third-party accessibility audit yet.",
            "Live-call captions are text-only, not real-time word-timed.",
            "Some Presenter studio panels are dense and need a screen-reader walkthrough.",
            "Kiosk and embed widget still need a formal keyboard/focus audit.",
            "WCAG 2.2 AA conformance is a target, not yet certified.",
        ],
        "feedback": {
            "channel": "Open an issue in the repository issue tracker with the page and assistive technology used.",
            "response_note": "Accessibility reports are triaged with safety bugs.",
        },
        "ai_label": "AI-generated",
        "local_only": True,
    }


def accessibility_html() -> str:
    return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Avatar accessibility</title>
<style>
  body{margin:0;background:#0c0b10;color:#f5f3f7;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.6}
  main{max-width:860px;margin:0 auto;padding:32px 18px 64px}
  h1{font-size:26px;margin:0 0 6px}h2{font-size:18px;margin-top:26px}
  .sub,.meta{color:#9a96a8;font-size:13px}
  .pill{display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(255,93,143,.2);border:1px solid rgba(255,93,143,.5);color:#ffd6e2;font-size:12px;font-weight:700;margin-right:6px}
  .card{background:#17151f;border:1px solid #2c2838;border-radius:14px;padding:14px 16px;margin:10px 0}
  ul{padding-left:20px}li{margin:6px 0}
  a{color:#ff8fb1}
</style>
</head>
<body>
<main>
  <h1>Accessibility conformance statement</h1>
  <p class="sub">Target: <strong>WCAG 2.2 AA</strong> / <strong>EN 301 549</strong> for Studio, embed widget, kiosk and overlay. Reviewed locally; not independently certified.</p>
  <div><span class="pill">partial conformance</span><span class="pill">local only</span><span class="pill">AI-generated</span></div>
  <div class="card"><h2>Implemented features</h2><ul id="implemented"><li>Loading accessibility data…</li></ul></div>
  <div class="card"><h2>Known gaps</h2><ul id="gaps"><li>Loading…</li></ul></div>
  <div class="card"><h2>Feedback</h2><p id="feedback">Loading…</p></div>
  <p class="meta" id="generated"></p>
  <p><a href="/">Back to Studio</a></p>
</main>
<script>
(function () {
  function fill(id, items) {
    var list = document.getElementById(id);
    list.textContent = '';
    items.forEach(function (text) {
      var li = document.createElement('li');
      li.textContent = typeof text === 'string' ? text : (text.criterion ? text.criterion + ': ' + text.detail : text.detail);
      list.appendChild(li);
    });
  }
  fetch('/api/accessibility/conformance', { credentials: 'same-origin' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (data) {
      fill('implemented', data.implemented || []);
      fill('gaps', data.known_gaps || []);
      document.getElementById('feedback').textContent = (data.feedback || {}).channel || '';
      document.getElementById('generated').textContent = 'Statement generated ' + (data.generated_at || '') + ' · status ' + (data.status || '');
    })
    .catch(function (e) {
      document.getElementById('implemented').textContent = 'Could not load statement: ' + e.message;
    });
})();
</script>
</body>
</html>
"""
