"""Storyboard / Animatic Studio: local-only script panels and exports.

Projects persist JSON under <AVATAR_HOME>/storyboard/projects.json. Panel artwork reuses the
Imagine service (local worker model or deterministic Pillow fallback). Exports are self-contained
HTML or multi-page PDF files built on this machine; no cloud service is called.
"""

from __future__ import annotations

import base64
import csv
import html
import io
import json
import os
import re
import textwrap
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont, ImageOps

from avatar.config import Settings
from avatar.services import imagine as imagine_service

STYLES: list[dict[str, str]] = [
    {"id": "cinematic", "title": "Cinematic"},
    {"id": "neon", "title": "Neon"},
    {"id": "poster", "title": "Poster"},
    {"id": "portrait", "title": "Portrait"},
    {"id": "watercolor", "title": "Watercolor"},
]
STYLE_IDS = {item["id"] for item in STYLES}
DEFAULT_DURATIONS = [2, 3, 4, 5, 6, 8, 10, 12]
MAX_PANELS = 12
AI_LABEL = "AI-generated"
SPEAKER_RE = re.compile(r"^([A-Za-z\u0410-\u044f\u0401\u04510-9 _-]{1,30}):\s*(.+)$")


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    text_value = str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    return text_value[:limit]


def _project_path(settings: Settings) -> Path:
    return settings.home / "storyboard" / "projects.json"


def _read_projects(settings: Settings) -> list[dict[str, Any]]:
    path = _project_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("projects") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_projects(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _project_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"projects": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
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


def styles() -> list[dict[str, str]]:
    return [dict(item) for item in STYLES]


def _validate_style(style: str) -> str:
    cleaned = str(style or "cinematic").strip().lower()
    if cleaned not in STYLE_IDS:
        raise ValueError(f"style must be one of {', '.join(sorted(STYLE_IDS))}")
    return cleaned


def list_projects(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_projects(settings), key=lambda item: str(item.get("updated_at", "")), reverse=True
    )


def get_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_projects(settings) if item.get("id") == project_id), None)


def _split_script(title: str, script: str) -> list[dict[str, str]]:
    raw = _clean_multiline(script, 6000)
    chunks = [line.strip() for line in raw.split("\n") if line.strip()]
    if len(chunks) == 1 and len(chunks[0]) > 120:
        sentences = re.split(r"(?<=[.!?])\s+", chunks[0])
        chunks = [part.strip() for part in sentences if part.strip()]
    if not chunks:
        chunks = [f"{title} - opening shot", f"{title} - key moment", f"{title} - closing shot"]
    if len(chunks) > MAX_PANELS:
        head = chunks[: MAX_PANELS - 1]
        head.append(" / ".join(chunks[MAX_PANELS - 1 :]))
        chunks = head
    panels: list[dict[str, str]] = []
    for chunk in chunks:
        speaker = ""
        dialogue = ""
        match = SPEAKER_RE.match(chunk)
        if match:
            speaker = match.group(1).strip()
            dialogue = match.group(2).strip()
        prompt = f"{title}: {chunk}"[:400]
        panels.append({"speaker": speaker[:60], "dialogue": dialogue[:400], "prompt": prompt})
    return panels


def _make_panel(raw: dict[str, Any], order: int) -> dict[str, Any]:
    duration = int(raw.get("duration") or 3)
    if duration not in DEFAULT_DURATIONS:
        duration = max(2, min(12, duration))
    return {
        "id": _new_id("sbp"),
        "order": order,
        "prompt": _clean(str(raw.get("prompt") or ""), 400) or f"Panel {order}",
        "dialogue": _clean(str(raw.get("dialogue") or ""), 400),
        "speaker": _clean(str(raw.get("speaker") or ""), 60),
        "duration": duration,
        "image_id": "",
        "image_url": "",
        "image_generator": "",
        "narration_ready": False,
        "narration_url": "",
        "narration_bytes": 0,
        "narration_language": "",
        "narration_voice_id": "",
        "narration_label": "",
        "narration_note": "",
    }


def _reorder(panels: list[dict[str, Any]]) -> list[dict[str, Any]]:
    for index, panel in enumerate(panels):
        panel["order"] = index + 1
    return panels


def create_project(
    settings: Settings,
    *,
    title: str,
    script: str = "",
    style: str = "cinematic",
    persona_id: str = "",
) -> dict[str, Any]:
    cleaned_title = _clean(title, 120)
    if not cleaned_title:
        raise ValueError("Title cannot be empty")
    style_id = _validate_style(style)
    panels = _reorder(
        [
            _make_panel(item, index + 1)
            for index, item in enumerate(_split_script(cleaned_title, script))
        ]
    )
    now = _now_iso()
    project: dict[str, Any] = {
        "id": _new_id("sb"),
        "title": cleaned_title,
        "script": _clean_multiline(script, 6000),
        "style": style_id,
        "persona_id": _clean(persona_id, 80),
        "status": "draft",
        "label": AI_LABEL,
        "note": (
            "Local-only storyboard: panel images use the local image worker or the built-in "
            "Pillow demo renderer; HTML and PDF exports are generated on this machine. Voiced "
            "animatic playback is not applied yet."
        ),
        "panels": panels,
        "created_at": now,
        "updated_at": now,
    }
    items = _read_projects(settings)
    items.insert(0, project)
    _write_projects(settings, items)
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    style: str | None = None,
    persona_id: str | None = None,
    script: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Title cannot be empty")
        project["title"] = cleaned
    if style is not None:
        project["style"] = _validate_style(style)
    if persona_id is not None:
        project["persona_id"] = _clean(persona_id, 80)
    if script is not None:
        project["script"] = _clean_multiline(script, 6000)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    return True


def add_panel(
    settings: Settings,
    project_id: str,
    *,
    prompt: str = "",
    dialogue: str = "",
    speaker: str = "",
    duration: int = 3,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    panels = project.get("panels") if isinstance(project.get("panels"), list) else []
    if len(panels) >= MAX_PANELS:
        raise ValueError(f"A storyboard can have at most {MAX_PANELS} panels")
    order = len(panels) + 1
    panel = _make_panel(
        {
            "prompt": prompt or f"{project.get('title', 'Storyboard')}: panel {order}",
            "dialogue": dialogue,
            "speaker": speaker,
            "duration": duration,
        },
        order,
    )
    panels.append(panel)
    project["panels"] = _reorder(panels)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return panel


def update_panel(
    settings: Settings,
    project_id: str,
    panel_id: str,
    *,
    prompt: str | None = None,
    dialogue: str | None = None,
    speaker: str | None = None,
    duration: int | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    panels = project.get("panels") if isinstance(project.get("panels"), list) else []
    panel = next((item for item in panels if item.get("id") == panel_id), None)
    if panel is None:
        return None
    if prompt is not None:
        cleaned = _clean(prompt, 400)
        if not cleaned:
            raise ValueError("Panel prompt cannot be empty")
        panel["prompt"] = cleaned
    if dialogue is not None:
        cleaned_dialogue = _clean(dialogue, 400)
        if cleaned_dialogue != str(panel.get("dialogue") or "") and panel.get("narration_ready"):
            try:
                panel_narration_path(settings, project_id, panel_id).unlink(missing_ok=True)
            except KeyError:
                pass
            panel.update({"narration_ready": False, "narration_url": "", "narration_bytes": 0,
                          "narration_language": "", "narration_voice_id": "", "narration_label": "",
                          "narration_note": ""})
        panel["dialogue"] = cleaned_dialogue
    if speaker is not None:
        panel["speaker"] = _clean(speaker, 60)
    if duration is not None:
        if duration < 2 or duration > 12:
            raise ValueError("Panel duration must be between 2 and 12 seconds")
        panel["duration"] = int(duration)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return panel


def delete_panel(settings: Settings, project_id: str, panel_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    panels = project.get("panels") if isinstance(project.get("panels"), list) else []
    remaining = [item for item in panels if item.get("id") != panel_id]
    if len(remaining) == len(panels):
        return False
    project["panels"] = _reorder(remaining)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return True


def generate_panel_image(
    settings: Settings, project_id: str, panel_id: str
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    panels = project.get("panels") if isinstance(project.get("panels"), list) else []
    panel = next((item for item in panels if item.get("id") == panel_id), None)
    if panel is None:
        return None
    style = str(project.get("style") or "cinematic")
    if style not in STYLE_IDS:
        style = "cinematic"
    image = imagine_service.generate_image(
        settings,
        prompt=_clean(str(panel.get("prompt") or ""), 400) or "Storyboard panel",
        style=style,
        aspect="16:9",
        persona_id=str(project.get("persona_id") or ""),
    )
    panel["image_id"] = image["id"]
    panel["image_url"] = image["image_url"]
    panel["image_generator"] = image["generator"]
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return panel


def _panel_image_bytes(settings: Settings, panel: dict[str, Any]) -> bytes | None:
    image_id = str(panel.get("image_id") or "")
    if not image_id:
        return None
    try:
        path = imagine_service.image_path(settings, image_id)
        return path.read_bytes()
    except Exception:
        return None


def export_html(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    panels = project.get("panels") if isinstance(project.get("panels"), list) else []
    cards: list[str] = []
    for index, panel in enumerate(panels):
        artwork = _panel_image_bytes(settings, panel)
        if artwork:
            encoded = base64.b64encode(artwork).decode("ascii")
            image_html = (
                f'<img src="data:image/png;base64,{encoded}" '
                f'alt="{html.escape(str(panel.get("prompt") or ""))}" />'
            )
        else:
            image_html = (
                '<div class="placeholder">No panel image yet '
                f'({html.escape(str(panel.get("image_generator") or "generate it in Imagine"))})'
                "</div>"
            )
        speaker = html.escape(str(panel.get("speaker") or ""))
        dialogue = html.escape(str(panel.get("dialogue") or ""))
        prompt = html.escape(str(panel.get("prompt") or ""))
        line = (
            f'<p class="dialogue"><strong>{speaker}:</strong> {dialogue}</p>'
            if dialogue
            else ""
        )
        cards.append(
            '<article class="panel">'
            f'<div class="frame">{image_html}</div>'
            f'<div class="meta"><span class="num">Panel {index + 1} - '
            f'{int(panel.get("duration") or 3)}s</span>'
            f'<p class="prompt">{prompt}</p>{line}</div>'
            "</article>"
        )
    title = html.escape(str(project.get("title") or "Storyboard"))
    note = html.escape(str(project.get("note") or ""))
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} - Storyboard</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 24px;
  background: #f8f7fb; color: #18152a; }}
h1 {{ margin: 0 0 4px; font-size: 26px; }}
.eyebrow {{ text-transform: uppercase; letter-spacing: .08em; font-size: 11px;
  font-weight: 700; color: #6b5ce7; margin: 0 0 6px; }}
.note {{ color: #5b5670; font-size: 13px; margin: 0 0 18px; }}
.grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }}
.panel {{ background: #fff; border: 1px solid #e4e0f0; border-radius: 14px; overflow: hidden; }}
.frame {{ aspect-ratio: 16/9; background: #eeeafb; display: grid; place-items: center; }}
.frame img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
.placeholder {{ color: #6b6685; font-size: 12px; padding: 12px; text-align: center; }}
.meta {{ padding: 10px 12px 12px; }}
.num {{ font-size: 11px; font-weight: 700; color: #6b5ce7; }}
.prompt {{ margin: 6px 0; font-size: 13px; line-height: 1.45; }}
.dialogue {{ margin: 6px 0 0; font-size: 13px; line-height: 1.45; }}
footer {{ margin-top: 20px; font-size: 11px; color: #6b6685; }}
</style>
</head>
<body>
<p class="eyebrow">{AI_LABEL} - Storyboard / Animatic Studio</p>
<h1>{title}</h1>
<p class="note">{note}</p>
<section class="grid">
{''.join(cards)}
</section>
<footer>{AI_LABEL} - exported locally from Avatar Studio on {html.escape(_now_iso())}</footer>
</body>
</html>
"""


def _font(size: int) -> Any:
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
    panels = project.get("panels") if isinstance(project.get("panels"), list) else []
    width, height = 960, 620
    pages: list[Image.Image] = []
    sources = panels or [{"prompt": "No panels yet", "duration": 0}]
    for index, panel in enumerate(sources):
        page = Image.new("RGB", (width, height), (248, 247, 251))
        draw = ImageDraw.Draw(page)
        draw.rectangle([0, 0, width, 60], fill=(255, 255, 255))
        heading = f"{project.get('title', 'Storyboard')} - Panel {index + 1}"
        draw.text((28, 16), heading, font=_font(20), fill=(24, 21, 42))
        draw.text(
            (width - 250, 22),
            f"{AI_LABEL} - local export",
            font=_font(12),
            fill=(107, 92, 231),
        )
        artwork = _panel_image_bytes(settings, panel)
        frame = (28, 78, width - 28, 78 + 360)
        if artwork:
            try:
                with Image.open(io.BytesIO(artwork)) as opened:
                    size = (frame[2] - frame[0], frame[3] - frame[1])
                    fitted = ImageOps.fit(
                        opened.convert("RGB"), size, method=Image.Resampling.LANCZOS
                    )
                    page.paste(fitted, (frame[0], frame[1]))
            except Exception:
                draw.rectangle(frame, fill=(234, 230, 250), outline=(196, 188, 230))
                draw.text(
                    (frame[0] + 16, frame[1] + 16),
                    "Panel image could not be read",
                    font=_font(14),
                    fill=(80, 74, 104),
                )
        else:
            draw.rectangle(frame, fill=(234, 230, 250), outline=(196, 188, 230))
            draw.text(
                (frame[0] + 16, frame[1] + 16),
                "No panel image yet",
                font=_font(14),
                fill=(80, 74, 104),
            )
        y = 456
        prompt_lines = textwrap.wrap(str(panel.get("prompt") or ""), width=95)[:3]
        for line in prompt_lines:
            draw.text((28, y), line, font=_font(14), fill=(40, 36, 66))
            y += 20
        speaker = str(panel.get("speaker") or "").strip()
        dialogue = str(panel.get("dialogue") or "").strip()
        if dialogue:
            spoken = f"{speaker}: {dialogue}" if speaker else dialogue
            for line in textwrap.wrap(spoken, width=95)[:2]:
                draw.text((28, y), line, font=_font(13), fill=(90, 84, 118))
                y += 18
        draw.text(
            (28, height - 28),
            f"Panel {index + 1} of {len(sources)} - {int(panel.get('duration') or 0)}s",
            font=_font(11),
            fill=(110, 104, 138),
        )
        pages.append(page)
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def export_json(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    return json.dumps(project, ensure_ascii=False, indent=2)


def export_csv(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    panels = project.get("panels") if isinstance(project.get("panels"), list) else []
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["order", "duration", "speaker", "dialogue", "prompt", "image_generator"])
    for index, panel in enumerate(panels):
        writer.writerow(
            [
                panel.get("order", index + 1),
                panel.get("duration", 0),
                panel.get("speaker", ""),
                panel.get("dialogue", ""),
                panel.get("prompt", ""),
                panel.get("image_generator", ""),
            ]
        )
    return buffer.getvalue()


def panel_narration_path(settings: Settings, project_id: str, panel_id: str) -> Path:
    if not re.fullmatch(r"sb-[a-z0-9-]+", project_id) or not re.fullmatch(r"sbp-[a-z0-9-]+", panel_id):
        raise KeyError(panel_id)
    return settings.home / "storyboard" / project_id / "narration" / f"{panel_id}.wav"


def render_panel_narration(
    settings: Settings,
    project_id: str,
    panel_id: str,
    *,
    voice: Any,
    language: str = "en",
    voice_id: str = "default",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    panels = project.get("panels") if isinstance(project.get("panels"), list) else []
    panel = next((item for item in panels if item.get("id") == panel_id), None)
    if panel is None:
        return None
    text = str(panel.get("dialogue") or "").strip()
    if not text:
        raise ValueError("Add dialogue to this panel before making narration")
    voice_key = (voice_id or "default").strip() or "default"
    lang = (language or "en").strip() or "en"
    wav = voice.synthesize(text[:1000], language=lang, voice_id=voice_key)
    if not wav:
        raise ValueError("Local TTS returned no audio")
    path = panel_narration_path(settings, project_id, panel_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.tmp")
    try:
        temp.write_bytes(wav)
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)
    panel.update({
        "narration_ready": True,
        "narration_url": f"/api/storyboard/projects/{project_id}/panels/{panel_id}/narration",
        "narration_bytes": len(wav),
        "narration_language": lang,
        "narration_voice_id": voice_key,
        "narration_label": "Synthetic narration",
        "narration_note": "Synthetic narration generated locally with TTS; labelled wherever it appears.",
    })
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return panel
