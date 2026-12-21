"""Interactive Story / Visual Novel Studio: local-only illustrated linear stories.

Projects keep ordered scenes under <AVATAR_HOME>/visual-novel/. Scene illustrations reuse Imagine
(local worker or deterministic Pillow demo). Export is a self-contained playable HTML story with
base64 images and a simple Next/Back reader. Branching choices are not applied yet and the notes
say so honestly. No cloud service is called.
"""

from __future__ import annotations

import base64
import html
import io
import json
import os
import textwrap
import uuid
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont, ImageOps

from avatar.config import Settings
from avatar.services import imagine as imagine_service

STYLES = [
    {"id": "watercolor", "title": "Watercolor"},
    {"id": "cinematic", "title": "Cinematic"},
    {"id": "neon", "title": "Neon"},
    {"id": "poster", "title": "Poster"},
    {"id": "portrait", "title": "Portrait"},
]
STYLE_IDS = {item["id"] for item in STYLES}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "visual-novel"


def _narration_dir(settings: Settings) -> Path:
    return _root(settings) / "narration"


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


def styles() -> list[dict[str, str]]:
    return [dict(item) for item in STYLES]


def _validate_style(style: str) -> str:
    cleaned = str(style or "watercolor").strip().lower()
    if cleaned not in STYLE_IDS:
        raise ValueError(f"style must be one of {', '.join(sorted(STYLE_IDS))}")
    return cleaned


def create_project(
    settings: Settings,
    *,
    title: str,
    premise: str = "",
    style: str = "watercolor",
) -> dict[str, Any]:
    cleaned = _clean(title, 120)
    if not cleaned:
        raise ValueError("Title cannot be empty")
    style_id = _validate_style(style)
    now = _now_iso()
    project_id = _new_id("vn")
    project: dict[str, Any] = {
        "id": project_id,
        "title": cleaned,
        "premise": _clean_multiline(premise, 1200),
        "style": style_id,
        "scenes": [],
        "notes": "",
        "scribe": None,
        "scan": None,
        "label": "Illustrated story",
        "note": (
            "Local-only visual novel: scenes are written by you, scene illustrations use the "
            "local image worker or built-in Pillow demo renderer and are labelled AI-generated. "
            "Add choices to a scene for simple branching jumps in the HTML reader; scenes "
            "without choices continue to the next scene in order. Choices can set/require flags "
            "and give/require inventory items in the reader; synthetic scene voice acting can be generated locally with TTS and embedded. No cloud service is called."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": f"/api/visual-novel/projects/{project_id}/page",
        "export_url": f"/api/visual-novel/projects/{project_id}/export?format=html",
    }
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    premise: str | None = None,
    style: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Title cannot be empty")
        project["title"] = cleaned
    if premise is not None:
        project["premise"] = _clean_multiline(premise, 1200)
    if style is not None:
        project["style"] = _validate_style(style)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    return True


def _clean_choices(value: Any, scene_ids: set[str], scene_id: str) -> list[dict[str, Any]]:
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValueError("Choices must be a list")
    if len(value) > 6:
        raise ValueError("A scene can have at most 6 choices")
    cleaned: list[dict[str, Any]] = []
    seen_labels: set[str] = set()
    for item in value:
        if not isinstance(item, dict):
            raise ValueError("Each choice needs a label and target scene")
        label = _clean(str(item.get("label") or ""), 80)
        if not label:
            raise ValueError("Choice label cannot be empty")
        target = str(item.get("target_scene_id") or "").strip()
        if not target or target == scene_id or target not in scene_ids:
            raise ValueError("Each choice must point to another scene in this story")
        if label.lower() in seen_labels:
            raise ValueError("Choice labels must be unique within a scene")
        seen_labels.add(label.lower())
        choice_id = str(item.get("id") or "").strip()
        if not choice_id.startswith("vnc-"):
            choice_id = _new_id("vnc")
        entry: dict[str, Any] = {"id": choice_id, "label": label, "target_scene_id": target}
        for key in ("set_flag", "require_flag", "give_item", "require_item"):
            extra = _clean(str(item.get(key) or ""), 40)
            if extra:
                entry[key] = extra
        cleaned.append(entry)
    return cleaned


def add_scene(
    settings: Settings,
    project_id: str,
    *,
    title: str = "",
    speaker: str = "",
    text: str = "",
    prompt: str = "",
    style: str = "",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    if len(scenes) >= 100:
        raise ValueError("A story can have at most 100 scenes")
    order = len(scenes) + 1
    cleaned_style = _validate_style(style or str(project.get("style") or "watercolor"))
    scene = {
        "id": _new_id("vns"),
        "order": order,
        "title": _clean(title, 120) or f"Scene {order}",
        "speaker": _clean(speaker, 80),
        "text": _clean_multiline(text, 4000),
        "prompt": _clean(prompt, 400) or f"{project.get('title', 'Story')}, scene {order}",
        "style": cleaned_style,
        "image_id": "",
        "image_url": "",
        "image_generator": "",
        "choices": [],
    }
    scenes.append(scene)
    project["scenes"] = scenes
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return scene


def update_scene(
    settings: Settings,
    project_id: str,
    scene_id: str,
    *,
    title: str | None = None,
    speaker: str | None = None,
    text: str | None = None,
    prompt: str | None = None,
    style: str | None = None,
    choices: list[dict[str, Any]] | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    scene = next((item for item in scenes if item.get("id") == scene_id), None)
    if scene is None:
        return None
    if choices is not None:
        scene_ids = {str(item.get("id") or "") for item in scenes}
        scene["choices"] = _clean_choices(choices, scene_ids, scene_id)
    if title is not None:
        scene["title"] = _clean(title, 120) or scene.get("title", "Scene")
    if speaker is not None:
        scene["speaker"] = _clean(speaker, 80)
    if text is not None:
        scene["text"] = _clean_multiline(text, 4000)
    if prompt is not None:
        cleaned = _clean(prompt, 400)
        if not cleaned:
            raise ValueError("Scene prompt cannot be empty")
        scene["prompt"] = cleaned
    if style is not None:
        scene["style"] = _validate_style(style)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return scene


def delete_scene(settings: Settings, project_id: str, scene_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    remaining = [item for item in scenes if item.get("id") != scene_id]
    if len(remaining) == len(scenes):
        return False
    for index, item in enumerate(remaining):
        item["order"] = index + 1
        item["choices"] = [choice for choice in (item.get("choices") or []) if str(choice.get("target_scene_id") or "") != scene_id]
    project["scenes"] = remaining
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return True


def generate_scene_image(settings: Settings, project_id: str, scene_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    scene = next((item for item in scenes if item.get("id") == scene_id), None)
    if scene is None:
        return None
    style = str(scene.get("style") or project.get("style") or "watercolor")
    if style not in STYLE_IDS:
        style = "watercolor"
    image = imagine_service.generate_image(
        settings,
        prompt=_clean(str(scene.get("prompt") or ""), 400) or "Story illustration",
        style=style,
        aspect="16:9",
    )
    scene["image_id"] = image["id"]
    scene["image_url"] = image["image_url"]
    scene["image_generator"] = image["generator"]
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return scene


def scribe_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scribe_analyze

    project = get_project(settings, project_id)
    if project is None:
        return None
    lines: list[str] = []
    for scene in project.get("scenes") or []:
        if not isinstance(scene, dict):
            continue
        text = str(scene.get("text") or "").strip()
        if not text:
            continue
        speaker = str(scene.get("speaker") or "").strip()
        lines.append(f"{speaker}: {text}" if speaker else text)
    if not lines:
        raise ValueError("Add scene text before labeling speakers")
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
    updated_notes = False
    if replace or not str(project.get("notes") or "").strip():
        project["notes"] = text
        updated_notes = True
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
        "updated_notes": updated_notes,
    }
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def render_scene_narration(
    settings: Settings,
    project_id: str,
    scene_id: str,
    *,
    voice: Any,
    language: str = "en",
    voice_id: str = "default",
) -> dict[str, Any] | None:
    """Generate local TTS narration for one scene; labelled synthetic, no voice cloning."""
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    scene = next((item for item in scenes if item.get("id") == scene_id), None)
    if scene is None:
        return None
    text = str(scene.get("text") or "").strip()
    speaker = str(scene.get("speaker") or "").strip()
    if speaker:
        text = f"{speaker}: {text}"
    if not text:
        raise ValueError("Scene text is empty")
    wav = voice.synthesize(text, language=language or "en", voice_id=voice_id or "default")
    if not wav:
        raise ValueError("Local TTS returned no audio")
    directory = _narration_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    filename = f"{project_id}-{scene_id}-narration.wav"
    target = directory / filename
    temp = directory / f".{filename}.tmp"
    try:
        temp.write_bytes(wav)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    old_name = str(scene.get("narration_filename") or "")
    duration = 0.0
    try:
        with wave.open(io.BytesIO(wav), "rb") as reader:
            rate = reader.getframerate()
            duration = round(reader.getnframes() / float(rate), 2) if rate else 0.0
    except Exception:
        duration = 0.0
    scene.update(
        {
            "narration_ready": True,
            "narration_filename": filename,
            "narration_url": f"/api/visual-novel/projects/{project_id}/scenes/{scene_id}/narration",
            "narration_bytes": len(wav),
            "narration_duration_seconds": duration,
            "narration_rendered_at": _now_iso(),
            "narration_note": "Synthetic narration generated locally with TTS from this scene's text; labelled synthetic.",
            "narration_label": "Synthetic narration",
        }
    )
    if old_name and old_name != filename:
        (directory / old_name).unlink(missing_ok=True)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return scene


def narration_path(settings: Settings, project_id: str, scene_id: str) -> Path:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    scene = next((item for item in (project.get("scenes") or []) if item.get("id") == scene_id), None)
    if scene is None or not scene.get("narration_ready"):
        raise KeyError("Narration not found")
    path = _narration_dir(settings) / str(scene.get("narration_filename") or "")
    if not path.is_file():
        raise KeyError("Narration not found")
    return path


def _scene_narration_b64(settings: Settings, scene: dict[str, Any]) -> str | None:
    name = str(scene.get("narration_filename") or "")
    if not name or not scene.get("narration_ready"):
        return None
    try:
        return base64.b64encode((_narration_dir(settings) / name).read_bytes()).decode("ascii")
    except Exception:
        return None


def _scene_image_b64(settings: Settings, scene: dict[str, Any]) -> str | None:
    image_id = str(scene.get("image_id") or "")
    if not image_id:
        return None
    try:
        data = imagine_service.image_path(settings, image_id).read_bytes()
    except Exception:
        return None
    return base64.b64encode(data).decode("ascii")


def export_html(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    scenes = project.get("scenes") if isinstance(project.get("scenes"), list) else []
    index_by_id = {str(scene.get("id") or ""): position for position, scene in enumerate(scenes)}
    story: list[dict[str, Any]] = []
    for position, scene in enumerate(scenes):
        choices: list[dict[str, Any]] = []
        for choice in scene.get("choices") or []:
            if not isinstance(choice, dict):
                continue
            target_index = index_by_id.get(str(choice.get("target_scene_id") or ""))
            if target_index is not None and target_index != position:
                mapped: dict[str, Any] = {"label": str(choice.get("label") or ""), "target": target_index}
                if choice.get("set_flag"):
                    mapped["setFlag"] = str(choice.get("set_flag"))
                if choice.get("require_flag"):
                    mapped["requireFlag"] = str(choice.get("require_flag"))
                if choice.get("give_item"):
                    mapped["giveItem"] = str(choice.get("give_item"))
                if choice.get("require_item"):
                    mapped["requireItem"] = str(choice.get("require_item"))
                choices.append(mapped)
        story.append(
            {
                "title": scene.get("title") or "",
                "speaker": scene.get("speaker") or "",
                "text": scene.get("text") or "",
                "image": _scene_image_b64(settings, scene),
                "hasImage": bool(scene.get("image_id")),
                "audio": _scene_narration_b64(settings, scene),
                "choices": choices,
            }
        )
    if not story:
        story = [
            {
                "title": "Scene 1",
                "speaker": "",
                "text": "No scenes written yet.",
                "image": None,
                "hasImage": False,
                "choices": [],
            }
        ]
    payload = json.dumps(story, ensure_ascii=False).replace("</", "<\\/")
    title = html.escape(str(project.get("title") or "Visual Novel"))
    premise = html.escape(str(project.get("premise") or ""))
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} - Interactive Story</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 0; background: #14121f; color: #f5f2ff; }}
main {{ max-width: 860px; margin: 0 auto; padding: 24px 16px 40px; }}
.eyebrow {{ text-transform: uppercase; letter-spacing: .08em; font-size: 10px; font-weight: 700; color: #b9a8ff; margin: 0 0 4px; }}
h1 {{ margin: 0 0 6px; font-size: 26px; }}
.premise {{ color: #c9c2e6; font-size: 14px; line-height: 1.5; margin: 0 0 16px; }}
.stage {{ background: #201c33; border: 1px solid #3a315c; border-radius: 16px; overflow: hidden; }}
.frame {{ aspect-ratio: 16/9; background: #2a2442; display: grid; place-items: center; }}
.frame img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
.placeholder {{ color: #b9b1d6; font-size: 13px; padding: 16px; text-align: center; }}
.body {{ padding: 16px 18px 20px; }}
.speaker {{ color: #b9a8ff; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }}
.text {{ font-size: 16px; line-height: 1.6; margin: 8px 0 0; white-space: pre-wrap; }}
.bar {{ display: flex; justify-content: space-between; align-items: center; margin-top: 16px; gap: 10px; }}
button {{ background: #7c5cff; color: #fff; border: 0; border-radius: 10px; padding: 9px 16px; font: inherit; font-weight: 700; cursor: pointer; }}
button:disabled {{ opacity: .4; cursor: default; }}
button[hidden] {{ display: none; }}
.choices {{ display: flex; flex-direction: column; gap: 8px; margin-top: 14px; }}
.choices button {{ text-align: left; background: #2f2850; border: 1px solid #5a4b9a; }}
.count {{ color: #b9b1d6; font-size: 12px; }}
.badge {{ display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; background: #fdf0d8; color: #8a5200; padding: 2px 8px; border-radius: 999px; }}
.status {{ color: #b9a8ff; font-size: 12px; margin-top: 10px; min-height: 18px; }}
footer {{ color: #9d96b8; font-size: 11px; margin-top: 18px; }}
</style>
</head>
<body>
<main>
<p class="eyebrow">Illustrated story - local export</p>
<h1>{title}</h1>
<p class="premise">{premise}</p>
<section class="stage">
<div class="frame" id="frame"></div>
<div class="body">
<div class="speaker" id="speaker"></div>
<p class="text" id="text"></p>
<audio id="sceneAudio" controls hidden></audio>
<div class="choices" id="choices"></div>
<div class="status" id="status"></div>
<div class="bar">
<button id="back" type="button">Back</button>
<span class="count" id="count"></span>
<button id="next" type="button">Next</button>
</div>
</div>
</section>
<footer>Scene illustrations marked AI-generated are made locally. Scenes with choices jump to the chosen scene; other scenes continue in order. Arrow keys move Back/Next when there are no choices; number keys 1-6 pick a choice. Branch flags and inventory are applied in this reader; synthetic voice acting can be generated locally with TTS and embedded here.</footer>
</main>
<script>
const story = {payload};
let index = 0;
const frame = document.getElementById('frame');
const speaker = document.getElementById('speaker');
const text = document.getElementById('text');
const count = document.getElementById('count');
const back = document.getElementById('back');
const next = document.getElementById('next');
const choices = document.getElementById('choices');
const sceneAudio = document.getElementById('sceneAudio');
const statusBox = document.getElementById('status');
const state = {{ flags: new Set(), items: new Set() }};
function choiceAvailable(choice) {{
  if (choice.requireFlag && !state.flags.has(choice.requireFlag)) return false;
  if (choice.requireItem && !state.items.has(choice.requireItem)) return false;
  return true;
}}
function applyChoice(choice) {{
  if (choice.setFlag) state.flags.add(choice.setFlag);
  if (choice.giveItem) state.items.add(choice.giveItem);
  if (typeof choice.target === 'number' && story[choice.target]) {{
    index = choice.target;
    render();
  }}
}}
function renderStatus() {{
  const flags = Array.from(state.flags).join(', ') || 'none';
  const items = Array.from(state.items).join(', ') || 'none';
  statusBox.textContent = 'Flags: ' + flags + ' - Inventory: ' + items;
}}
function render() {{
  const scene = story[index];
  frame.innerHTML = '';
  choices.innerHTML = '';
  if (scene.image) {{
    const img = document.createElement('img');
    img.src = 'data:image/png;base64,' + scene.image;
    img.alt = scene.title || 'Scene illustration';
    frame.appendChild(img);
  }} else {{
    const div = document.createElement('div');
    div.className = 'placeholder';
    div.textContent = scene.title + (scene.hasImage ? ' (image missing)' : ' - no illustration yet');
    frame.appendChild(div);
  }}
  speaker.textContent = scene.speaker || scene.title || '';
  text.textContent = scene.text || '';
  if (scene.audio) {{
    sceneAudio.src = 'data:audio/wav;base64,' + scene.audio;
    sceneAudio.hidden = false;
  }} else {{
    sceneAudio.removeAttribute('src');
    sceneAudio.hidden = true;
  }}
  const hasChoices = Array.isArray(scene.choices) && scene.choices.length > 0;
  if (hasChoices) {{
    scene.choices.forEach((choice) => {{
      const btn = document.createElement('button');
      btn.type = 'button';
      const available = choiceAvailable(choice);
      btn.textContent = available ? choice.label : (choice.label + ' (locked)');
      btn.disabled = !available;
      btn.addEventListener('click', () => applyChoice(choice));
      choices.appendChild(btn);
    }});
  }}
  renderStatus();
  count.textContent = 'Scene ' + (index + 1) + ' of ' + story.length + (hasChoices ? ' - choose a path' : '');
  back.disabled = index === 0;
  next.disabled = index === story.length - 1;
  next.hidden = hasChoices;
}}
back.addEventListener('click', () => {{ if (index > 0) {{ index -= 1; render(); }} }});
next.addEventListener('click', () => {{ if (index < story.length - 1) {{ index += 1; render(); }} }});
document.addEventListener('keydown', (event) => {{
  const scene = story[index];
  const hasChoices = scene && Array.isArray(scene.choices) && scene.choices.length > 0;
  if (event.key === 'ArrowLeft' && index > 0) {{ index -= 1; render(); }}
  if (event.key === 'ArrowRight' && !hasChoices && index < story.length - 1) {{ index += 1; render(); }}
  if (/^[1-6]$/.test(event.key) && hasChoices) {{
    const choice = scene.choices[Number(event.key) - 1];
    if (choice && choiceAvailable(choice)) applyChoice(choice);
  }}
}});
render();
</script>
</body>
</html>
"""


def _pdf_font(size: int) -> Any:
    for candidate in ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"):
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def _scene_image_bytes(settings: Settings, scene: dict[str, Any]) -> bytes | None:
    image_id = str(scene.get("image_id") or "")
    if not image_id:
        return None
    try:
        return imagine_service.image_path(settings, image_id).read_bytes()
    except Exception:
        return None


def export_pdf(settings: Settings, project_id: str) -> bytes | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    width, height = 900, 1200
    pages: list[Image.Image] = []
    scenes = project.get("scenes") or [{"title": "No scenes yet", "text": "", "prompt": ""}]
    title_by_id = {str(item.get("id") or ""): str(item.get("title") or "") for item in scenes if isinstance(item, dict) and item.get("id")}
    for index, scene in enumerate(scenes):
        page = Image.new("RGB", (width, height), (20, 18, 31))
        draw = ImageDraw.Draw(page)
        draw.text((56, 40), "Illustrated story", font=_pdf_font(12), fill=(185, 168, 255))
        draw.text(
            (56, 62),
            f"{project.get('title', 'Story')} - Scene {index + 1}",
            font=_pdf_font(22),
            fill=(245, 242, 255),
        )
        frame = (56, 104, width - 56, 104 + 443)
        artwork = _scene_image_bytes(settings, scene)
        if artwork:
            try:
                with Image.open(io.BytesIO(artwork)) as opened:
                    fitted = ImageOps.fit(
                        opened.convert("RGB"),
                        (frame[2] - frame[0], frame[3] - frame[1]),
                        method=Image.Resampling.LANCZOS,
                    )
                    page.paste(fitted, (frame[0], frame[1]))
            except Exception:
                draw.rectangle(frame, fill=(42, 36, 66), outline=(80, 70, 115))
                draw.text(
                    (frame[0] + 16, frame[1] + 16),
                    "Scene image could not be read",
                    font=_pdf_font(14),
                    fill=(200, 190, 225),
                )
        else:
            draw.rectangle(frame, fill=(42, 36, 66), outline=(80, 70, 115))
            draw.text(
                (frame[0] + 16, frame[1] + 16),
                "No illustration yet",
                font=_pdf_font(14),
                fill=(200, 190, 225),
            )
        y = 584
        speaker = str(scene.get("speaker") or "")
        if speaker:
            draw.text((56, y), speaker.upper(), font=_pdf_font(12), fill=(185, 168, 255))
            y += 24
        draw.text((56, y), str(scene.get("title") or "")[:70], font=_pdf_font(20), fill=(245, 242, 255))
        y += 34
        for raw in str(scene.get("text") or "").split("\n"):
            for line in textwrap.wrap(raw, width=74)[:14] or [""]:
                draw.text((56, y), line, font=_pdf_font(15), fill=(222, 216, 240))
                y += 24
        choices = [item for item in (scene.get("choices") or []) if isinstance(item, dict)]
        if choices and y < height - 150:
            y += 8
            draw.text((56, y), "CHOICES", font=_pdf_font(11), fill=(185, 168, 255))
            y += 20
            for choice in choices[:6]:
                if y > height - 80:
                    break
                target_title = title_by_id.get(str(choice.get("target_scene_id") or ""), "?")
                line = f"-> {choice.get('label') or ''}  (scene: {target_title})"
                draw.text((56, y), line[:96], font=_pdf_font(12), fill=(222, 216, 240))
                y += 20
        draw.text(
            (56, height - 36),
            "Local story PDF - scenes printed in order - add choices in the studio for branching in the HTML reader - AI illustrations are made locally",
            font=_pdf_font(10),
            fill=(157, 150, 184),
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
