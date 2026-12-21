"""Live Show / Stream Studio: local-only show rundowns and overlay cue sheets.

Shows keep timed cues under <AVATAR_HOME>/live-show/. Export is a self-contained HTML or JSON
rundown with overlay text. Streaming/OBS control and live switching are not applied yet and are
labelled honestly. No cloud service is called.
"""

from __future__ import annotations

import html
import io
import json
import os
import textwrap
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from avatar.config import Settings

KINDS = [
    {"id": "intro", "title": "Intro"},
    {"id": "segment", "title": "Segment"},
    {"id": "interview", "title": "Interview"},
    {"id": "music", "title": "Music"},
    {"id": "break", "title": "Break"},
    {"id": "outro", "title": "Outro"},
]
KIND_TITLES = {item["id"]: item["title"] for item in KINDS}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "live-show"


def _projects_path(settings: Settings) -> Path:
    return _root(settings) / "projects.json"


def _read_projects(settings: Settings) -> list[dict[str, Any]]:
    path = _projects_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("projects") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_projects(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _projects_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps({"projects": items[:100]}, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _replace(settings: Settings, updated: dict[str, Any]) -> dict[str, Any]:
    items = _read_projects(settings)
    for index, item in enumerate(items):
        if item.get("id") == updated.get("id"):
            items[index] = updated
            break
    _write_projects(settings, items)
    return updated


def list_projects(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_read_projects(settings), key=lambda item: str(item.get("updated_at", "")), reverse=True)


def get_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_projects(settings) if item.get("id") == project_id), None)


def create_project(settings: Settings, *, title: str, host: str = "", intro: str = "") -> dict[str, Any]:
    cleaned = _clean(title, 120)
    if not cleaned:
        raise ValueError("Title cannot be empty")
    now = _now_iso()
    project_id = _new_id("lvs")
    project: dict[str, Any] = {
        "id": project_id,
        "title": cleaned,
        "host": _clean(host, 120),
        "intro": _clean_multiline(intro, 1200),
        "cues": [],
        "scribe": None,
        "scan": None,
        "label": "Local show rundown",
        "note": (
            "Local-only show rundown: cues, timings and overlay text are yours. Live switching, "
            "OBS/RTMP control and stream overlays are not applied yet; export is a self-contained "
            "HTML/JSON rundown. No cloud service is called."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": f"/api/live-show/projects/{project_id}/page",
        "export_url": f"/api/live-show/projects/{project_id}/export?format=html",
        "json_url": f"/api/live-show/projects/{project_id}/export?format=json",
    }
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    host: str | None = None,
    intro: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Title cannot be empty")
        project["title"] = cleaned
    if host is not None:
        project["host"] = _clean(host, 120)
    if intro is not None:
        project["intro"] = _clean_multiline(intro, 1200)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    return True


def _sort_cues(cues: list[dict[str, Any]]) -> list[dict[str, Any]]:
    ordered = sorted(cues, key=lambda item: float(item.get("offset_seconds") or 0))
    for index, cue in enumerate(ordered):
        cue["order"] = index + 1
    return ordered


def add_cue(
    settings: Settings,
    project_id: str,
    *,
    title: str,
    offset_seconds: float,
    duration_seconds: float = 60.0,
    kind: str = "segment",
    overlay_text: str = "",
    notes: str = "",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned_title = _clean(title, 120)
    if not cleaned_title:
        raise ValueError("Cue title cannot be empty")
    kind_id = str(kind or "segment").strip().lower()
    if kind_id not in KIND_TITLES:
        raise ValueError(f"kind must be one of {', '.join(KIND_TITLES)}")
    offset = float(offset_seconds)
    duration = float(duration_seconds)
    if offset < 0 or duration <= 0 or duration > 86400:
        raise ValueError("Cue timing must satisfy offset >= 0 and 0 < duration <= 86400")
    cues = project.get("cues") if isinstance(project.get("cues"), list) else []
    if len(cues) >= 200:
        raise ValueError("A show can have at most 200 cues")
    cue = {
        "id": _new_id("lsc"),
        "order": len(cues) + 1,
        "title": cleaned_title,
        "kind": kind_id,
        "kind_title": KIND_TITLES[kind_id],
        "offset_seconds": round(offset, 2),
        "duration_seconds": round(duration, 2),
        "overlay_text": _clean(overlay_text, 160),
        "notes": _clean_multiline(notes, 1000),
    }
    cues.append(cue)
    project["cues"] = _sort_cues(cues)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return cue


def update_cue(
    settings: Settings,
    project_id: str,
    cue_id: str,
    *,
    title: str | None = None,
    offset_seconds: float | None = None,
    duration_seconds: float | None = None,
    kind: str | None = None,
    overlay_text: str | None = None,
    notes: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cues = project.get("cues") if isinstance(project.get("cues"), list) else []
    cue = next((item for item in cues if item.get("id") == cue_id), None)
    if cue is None:
        return None
    offset = float(cue.get("offset_seconds") or 0) if offset_seconds is None else float(offset_seconds)
    duration = float(cue.get("duration_seconds") or 60) if duration_seconds is None else float(duration_seconds)
    if offset < 0 or duration <= 0 or duration > 86400:
        raise ValueError("Cue timing must satisfy offset >= 0 and 0 < duration <= 86400")
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Cue title cannot be empty")
        cue["title"] = cleaned
    if kind is not None:
        kind_id = str(kind).strip().lower()
        if kind_id not in KIND_TITLES:
            raise ValueError(f"kind must be one of {', '.join(KIND_TITLES)}")
        cue["kind"] = kind_id
        cue["kind_title"] = KIND_TITLES[kind_id]
    if overlay_text is not None:
        cue["overlay_text"] = _clean(overlay_text, 160)
    if notes is not None:
        cue["notes"] = _clean_multiline(notes, 1000)
    cue["offset_seconds"] = round(offset, 2)
    cue["duration_seconds"] = round(duration, 2)
    project["cues"] = _sort_cues(cues)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return cue


def delete_cue(settings: Settings, project_id: str, cue_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    cues = project.get("cues") if isinstance(project.get("cues"), list) else []
    remaining = [item for item in cues if item.get("id") != cue_id]
    if len(remaining) == len(cues):
        return False
    project["cues"] = _sort_cues(remaining)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return True


def set_sound(settings: Settings, project_id: str, *, sound_id: str = "") -> dict[str, Any] | None:
    """Attach a local Sound clip as the show stinger; empty sound_id clears it."""
    from avatar.services import sound as sound_service

    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned = str(sound_id or "").strip()
    snapshot: dict[str, Any] | None = None
    if cleaned:
        try:
            snapshot = sound_service.clip_snapshot(settings, cleaned)
        except KeyError as exc:
            raise ValueError("Sound clip not found") from exc
    project["sound"] = snapshot
    project["sound_id"] = snapshot["id"] if snapshot else ""
    project["sound_title"] = snapshot["title"] if snapshot else ""
    project["sound_audio_url"] = snapshot["audio_url"] if snapshot else ""
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def scribe_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scribe_analyze

    project = get_project(settings, project_id)
    if project is None:
        return None
    lines: list[str] = []
    for cue in project.get("cues") or []:
        if not isinstance(cue, dict):
            continue
        text = str(cue.get("notes") or "").strip() or str(cue.get("overlay_text") or "").strip() or str(cue.get("title") or "").strip()
        if text:
            lines.append(text)
    if not lines:
        intro = str(project.get("intro") or "").strip()
        if intro:
            lines.append(intro)
    if not lines:
        raise ValueError("Add show cues or notes before labeling speakers")
    project["scribe"] = scribe_analyze("\n".join(lines))
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def scan_into_project(
    settings: Settings,
    project_id: str,
    *,
    file_bytes: bytes,
    filename: str,
    media_type: str,
    replace: bool = False,
) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scan_document

    project = get_project(settings, project_id)
    if project is None:
        return None
    result = scan_document(file_bytes, filename, media_type, settings=settings)
    text = _clean_multiline(str(result.get("text") or ""), 12000)
    if not text:
        raise ValueError("No readable text found in this document")
    updated_intro = False
    if replace or not str(project.get("intro") or "").strip():
        project["intro"] = _clean_multiline(text, 1200)
        updated_intro = True
    project["scan"] = {
        "filename": result.get("filename", ""),
        "source": result.get("source", ""),
        "text": str(result.get("text") or "")[:20000],
        "chars": result.get("chars", 0),
        "words": result.get("words", 0),
        "tables": result.get("tables", []),
        "label": result.get("label", "Local document scan"),
        "note": result.get("note", ""),
        "created_at": result.get("created_at", ""),
        "updated_intro": updated_intro,
    }
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def _clock(seconds: float) -> str:
    total = int(round(max(0.0, seconds)))
    hours, rem = divmod(total, 3600)
    minutes, secs = divmod(rem, 60)
    return f"{hours:02d}:{minutes:02d}:{secs:02d}" if hours else f"{minutes:02d}:{secs:02d}"


def export_html(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    esc = html.escape
    rows: list[str] = []
    for cue in project.get("cues") or []:
        offset = float(cue.get("offset_seconds") or 0)
        duration = float(cue.get("duration_seconds") or 0)
        overlay = esc(str(cue.get("overlay_text") or ""))
        notes = esc(str(cue.get("notes") or "")).replace("\n", "<br />")
        rows.append(
            "<tr>"
            f'<td class="clock">{_clock(offset)}</td>'
            f"<td>{_clock(offset + duration)}</td>"
            f'<td><span class="kind">{esc(str(cue.get("kind_title") or ""))}</span>'
            f"<strong>{esc(str(cue.get('title') or ''))}</strong>"
            + (f'<div class="overlay">Overlay: {overlay}</div>' if overlay else "")
            + (f'<div class="notes">{notes}</div>' if notes else "")
            + "</td></tr>"
        )
    table = (
        "<table><thead><tr><th>Start</th><th>End</th><th>Cue</th></tr></thead><tbody>" + "".join(rows) + "</tbody></table>"
        if rows
        else '<p class="hint">No cues yet. Add cues in the studio.</p>'
    )
    return f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{esc(str(project.get("title") or "Show"))} - Rundown</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 24px; background: #15131f; color: #f4f1ff; }}
h1 {{ margin: 0 0 4px; font-size: 26px; }}
.meta {{ color: #b9b2d4; font-size: 13px; margin: 0 0 16px; }}
table {{ border-collapse: collapse; width: 100%; max-width: 960px; background: #201c33; border-radius: 12px; overflow: hidden; }}
th, td {{ text-align: left; padding: 10px 12px; border-bottom: 1px solid #332c52; vertical-align: top; font-size: 13px; }}
th {{ color: #b9a8ff; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; }}
td.clock {{ font-variant-numeric: tabular-nums; color: #b9a8ff; white-space: nowrap; }}
.kind {{ display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; background: #3b3260; color: #d9ceff; padding: 2px 7px; border-radius: 999px; margin-right: 8px; }}
.overlay {{ margin-top: 6px; font-size: 12px; color: #ffd98a; }}
.notes {{ margin-top: 4px; font-size: 12px; color: #c9c2e0; line-height: 1.45; }}
.hint {{ color: #b9b2d4; font-size: 13px; }}
footer {{ margin-top: 18px; color: #9d96b8; font-size: 11px; max-width: 960px; }}
</style></head>
<body>
<p class="meta">Show rundown - local export on {esc(_now_iso())}</p>
<h1>{esc(str(project.get("title") or "Show"))}</h1>
<p class="meta">{("Host: " + esc(str(project.get("host") or "")) + " · ") if project.get("host") else ""}{len(project.get("cues") or [])} cue(s)</p>
{f'<p class="meta">{esc(str(project.get("intro") or ""))}</p>' if project.get("intro") else ""}
{table}
<footer>Live switching, OBS/RTMP control and stream overlays are not applied yet. Review this rundown before going live.</footer>
</body></html>
"""


def overlay_html(settings: Settings, project_id: str) -> str | None:
    """Self-contained OBS browser-source overlay that cycles overlay text by cue timings."""
    project = get_project(settings, project_id)
    if project is None:
        return None
    cues = [
        {
            "offset": float(cue.get("offset_seconds") or 0),
            "duration": float(cue.get("duration_seconds") or 0),
            "text": str(cue.get("overlay_text") or "").strip() or str(cue.get("title") or "").strip(),
            "title": str(cue.get("title") or "").strip(),
        }
        for cue in project.get("cues") or []
    ]
    import json as _json

    payload = _json.dumps(cues)
    title = html.escape(str(project.get("title") or "Show"))
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<title>{title} overlay</title>
<style>
html, body {{ margin: 0; background: transparent; color: #fff; font-family: 'Segoe UI', Arial, sans-serif; }}
#overlay {{ position: fixed; left: 4%; right: 4%; bottom: 5%; text-align: center; font-size: 34px; font-weight: 700; line-height: 1.25; text-shadow: 0 2px 8px rgba(0,0,0,.85); padding: 12px 18px; border-radius: 14px; background: rgba(20,16,40,.42); }}
#overlay.empty {{ display: none; }}
#clock {{ position: fixed; right: 2%; top: 2%; font-size: 16px; opacity: .75; }}
</style></head>
<body>
<div id="overlay" class="empty"></div>
<div id="clock">00:00</div>
<script>
const cues = {payload};
const started = Date.now();
const overlay = document.getElementById('overlay');
const clock = document.getElementById('clock');
function tick() {{
  const t = (Date.now() - started) / 1000;
  let active = cues.find(c => t >= c.offset && t < c.offset + Math.max(c.duration, 0.5));
  if (cues.length && !active && t > cues[cues.length - 1].offset + Math.max(cues[cues.length - 1].duration, 0.5)) {{
    // Loop the rundown for previewing; OBS operators can refresh to restart.
    const total = Math.max(...cues.map(c => c.offset + Math.max(c.duration, 0.5)), 1);
    const loopT = t % total;
    active = cues.find(c => loopT >= c.offset && loopT < c.offset + Math.max(c.duration, 0.5));
  }}
  if (active && active.text) {{ overlay.textContent = active.text; overlay.classList.remove('empty'); }}
  else {{ overlay.classList.add('empty'); }}
  const m = Math.floor(t / 60).toString().padStart(2, '0');
  const s = Math.floor(t % 60).toString().padStart(2, '0');
  clock.textContent = `${{m}}:${{s}}`;
  requestAnimationFrame(tick);
}}
tick();
</script>
</body></html>
"""


def obs_scene_collection(settings: Settings, project_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    title = str(project.get("title") or "Show")
    overlay_url = f"http://127.0.0.1:8787/api/live-show/projects/{project_id}/overlay"
    scene_name = "Avatar Studio Overlay"
    return {
        "label": "Local OBS scene collection draft",
        "local_only": True,
        "overlay_url": overlay_url,
        "rtmp_control_available": False,
        "note": (
            "Import this scene collection JSON into OBS and add the local browser-source overlay URL; "
            "OBS/RTMP start-stop control is not automated by the server. No cloud service is called."
        ),
        "scene_collection": {
            "current_scene": scene_name,
            "current_program_scene": scene_name,
            "name": title,
            "scene_order": [{"name": scene_name}],
            "sources": [
                {
                    "id": "browser_source",
                    "name": "Avatar Studio Overlay",
                    "settings": {
                        "url": overlay_url,
                        "width": 1280,
                        "height": 720,
                        "css": "body { background: transparent; }",
                        "shutdown": False,
                    },
                    "versioned_id": "browser_source",
                }
            ],
            "scene": {"name": scene_name},
            "groups": [],
            "quick_transitions": [],
            "transitions": [],
            "saved_projectors": [],
            "current_transition": "Fade",
            "transition_duration": 300,
        },
    }


def live_state(settings: Settings, project_id: str, *, elapsed_seconds: float = 0.0) -> dict[str, Any] | None:
    """Return the active cue for a given elapsed time (local automated rundown switching)."""
    project = get_project(settings, project_id)
    if project is None:
        return None
    cues = []
    for cue in project.get("cues") or []:
        if not isinstance(cue, dict):
            continue
        offset = float(cue.get("offset_seconds") or 0)
        duration = max(0.5, float(cue.get("duration_seconds") or 0))
        cues.append((offset, offset + duration, cue))
    cues.sort(key=lambda item: item[0])
    active = None
    for start, end, cue in cues:
        if start <= elapsed_seconds < end:
            active = cue
            break
    if active is None and cues and elapsed_seconds >= cues[-1][1]:
        # Loop the rundown for preview/automation; total duration is the last cue end.
        total = max(end for _, end, _ in cues)
        loop_t = elapsed_seconds % total
        for start, end, cue in cues:
            if start <= loop_t < end:
                active = cue
                break
    return {
        "project_id": project_id,
        "elapsed_seconds": elapsed_seconds,
        "active_cue_id": str(active.get("id") or "") if active else "",
        "active_cue_title": str(active.get("title") or "") if active else "",
        "active_overlay_text": str(active.get("overlay_text") or "") if active else "",
        "cue_count": len(cues),
        "local_only": True,
        "note": "Computed locally from rundown cue offsets/durations; no cloud service is called.",
    }


def _obs_ws_call(action: str, *, scene_name: str = "") -> dict[str, Any]:
    """Send one real OBS WebSocket v5 request (StartStream/StopStream/SetCurrentProgramScene)."""
    import base64
    import hashlib
    import json as _json
    import os

    url = os.environ.get("AVATAR_OBS_WS_URL", "").strip() or "ws://127.0.0.1:4455"
    password = os.environ.get("AVATAR_OBS_WS_PASSWORD", "")
    try:
        from websockets.sync.client import connect
    except Exception as exc:
        raise ValueError("OBS WebSocket control needs the 'websockets' Python library") from exc
    try:
        with connect(url, open_timeout=4, close_timeout=2) as ws:
            hello = _json.loads(ws.recv(timeout=4))
            if hello.get("op") != 0:
                raise ValueError("OBS WebSocket did not send Hello")
            identify: dict[str, Any] = {"rpcVersion": 1, "eventSubscriptions": 0}
            auth = hello.get("d", {}).get("authentication")
            if auth:
                if not password:
                    raise ValueError("OBS WebSocket authentication is required; set AVATAR_OBS_WS_PASSWORD")
                secret = base64.b64encode(hashlib.sha256((password + str(auth.get("salt") or "")).encode()).digest()).decode()
                auth_value = base64.b64encode(hashlib.sha256((secret + str(auth.get("challenge") or "")).encode()).digest()).decode()
                identify["authentication"] = auth_value
            ws.send(_json.dumps({"op": 1, "d": identify}))
            identified = _json.loads(ws.recv(timeout=4))
            if identified.get("op") != 2:
                raise ValueError("OBS WebSocket rejected identification")
            request_type = {
                "start": "StartStream",
                "stop": "StopStream",
                "switch": "SetCurrentProgramScene",
            }.get(action)
            if request_type is None:
                raise ValueError("action must be start, stop or switch")
            data: dict[str, Any] = {}
            if request_type == "SetCurrentProgramScene":
                data = {"sceneName": scene_name}
            ws.send(_json.dumps({"op": 6, "d": {"requestType": request_type, "requestId": "avatar-1", "requestData": data}}))
            response = _json.loads(ws.recv(timeout=5))
            status = response.get("d", {}).get("requestStatus", {})
            if not status.get("result"):
                raise ValueError(f"OBS rejected {request_type}: {status.get('comment') or 'unknown error'}")
            return {
                "action": action,
                "request_type": request_type,
                "ok": True,
                "obs_url": url,
                "local_only": True,
                "note": "Sent to local OBS WebSocket; OBS performs the actual stream/scene action.",
            }
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(
            f"OBS WebSocket is not reachable at {url} ({exc.__class__.__name__}); configure OBS WebSocket locally and set AVATAR_OBS_WS_URL/PASSWORD"
        ) from exc


def obs_control(settings: Settings, project_id: str, *, action: str, scene_name: str = "") -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if action == "switch" and not scene_name:
        scene_name = str(project.get("title") or "Avatar Studio Overlay")
    result = _obs_ws_call(action, scene_name=scene_name)
    result["project_id"] = project_id
    return result


def info() -> dict[str, Any]:
    import os

    obs_configured = bool(os.environ.get("AVATAR_OBS_WS_URL", "").strip() or os.environ.get("AVATAR_OBS_WS_PASSWORD", ""))
    return {
        "kinds": [dict(item) for item in KINDS],
        "label": "Local show rundown",
        "local_only": True,
        "live_control_available": False,
        "automated_rundown_available": True,
        "overlay_source_available": True,
        "obs_scene_export_available": True,
        "obs_websocket_configured": obs_configured,
        "obs_websocket_available": True,
        "note": (
            "Live Show Studio builds a local rundown with cues, timings and overlay text and "
            "exports HTML/JSON plus a local OBS browser-source overlay and scene-collection draft. "
            "Local live-state switching by elapsed time and OBS WebSocket start/stop/switch requests "
            "are available when local OBS is configured (AVATAR_OBS_WS_URL/PASSWORD); without OBS the "
            "server does not fake live control. No cloud service is called."
        ),
    }


def _pdf_font(size: int) -> Any:
    for candidate in ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"):
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def export_pdf(settings: Settings, project_id: str) -> bytes | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    width, height = 900, 1200
    pages: list[Image.Image] = []
    page = Image.new("RGB", (width, height), (21, 19, 31))
    draw = ImageDraw.Draw(page)
    margin = 56
    y = 60

    def finish() -> None:
        draw.text(
            (margin, height - 40),
            "Live switching, OBS/RTMP control and stream overlays are not applied yet. Review this rundown before going live.",
            font=_pdf_font(9),
            fill=(157, 150, 184),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (21, 19, 31))
        draw = ImageDraw.Draw(page)
        y = 60

    def lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int = 80, step: int = 19) -> None:
        nonlocal y
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y + step > height - 70:
                    new_page()
                draw.text((margin, y), line, font=font, fill=fill)
                y += step

    lines(str(project.get("title") or "Show"), _pdf_font(28), (244, 241, 255), wrap=40, step=34)
    y += 4
    meta = f"{len(project.get('cues') or [])} cue(s)"
    if project.get("host"):
        meta = f"Host: {project.get('host')}  |  {meta}"
    lines(meta, _pdf_font(12), (185, 178, 212))
    if project.get("intro"):
        lines(str(project.get("intro") or ""), _pdf_font(12), (201, 194, 224))
    y += 16
    cues = project.get("cues") or []
    if not cues:
        lines("No cues yet. Add cues in Live Show Studio.", _pdf_font(13), (185, 178, 212))
    for index, cue in enumerate(cues):
        offset = float(cue.get("offset_seconds") or 0)
        duration = float(cue.get("duration_seconds") or 0)
        if y + 95 > height - 70:
            new_page()
        clock = f"{_clock(offset)} - {_clock(offset + duration)}"
        draw.text((margin, y), clock, font=_pdf_font(12), fill=(185, 168, 255))
        draw.text(
            (margin + 170, y),
            f"{index + 1}. [{str(cue.get('kind_title') or '').upper()}] {str(cue.get('title') or '')}"[:78],
            font=_pdf_font(15),
            fill=(244, 241, 255),
        )
        y += 25
        if cue.get("overlay_text"):
            lines(f"Overlay: {cue.get('overlay_text')}", _pdf_font(11), (255, 217, 138), wrap=76)
        if cue.get("notes"):
            lines(str(cue.get("notes") or ""), _pdf_font(11), (201, 194, 224), wrap=82)
        y += 14
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()
