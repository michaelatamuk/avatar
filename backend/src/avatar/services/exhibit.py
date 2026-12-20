"""3D Exhibit / Diorama Studio: local-only exhibit shelf with curator-approved facts.

Projects and objects persist under <AVATAR_HOME>/exhibit/. Each object keeps an uploaded photo
and curator notes; only approved objects/facts appear on the published exhibit page. Optional
guide narration uses the local TTS helper (labelled synthetic). The exported HTML page is
self-contained (base64 images/audio). No cloud service is called. A real 3D model viewer is not
applied yet and the notes say so; Sculpt GLB files can be made separately with the Sculpt tool.
"""

from __future__ import annotations

import base64
import csv
import html
import io
import json
import os
import textwrap
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont, ImageOps

from avatar.config import Settings

AI_LABEL = "Synthetic narration"


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "exhibit"


def _files_dir(settings: Settings) -> Path:
    return _root(settings) / "files"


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
        temp.write_text(
            json.dumps({"projects": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def list_projects(settings: Settings) -> list[dict[str, Any]]:
    return sorted(_read_projects(settings), key=lambda item: str(item.get("updated_at", "")), reverse=True)


def get_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_projects(settings) if item.get("id") == project_id), None)


def _replace(settings: Settings, updated: dict[str, Any]) -> dict[str, Any]:
    items = _read_projects(settings)
    for index, item in enumerate(items):
        if item.get("id") == updated.get("id"):
            items[index] = updated
            break
    _write_projects(settings, items)
    return updated


def create_project(
    settings: Settings,
    *,
    title: str,
    intro: str = "",
    guide_name: str = "Exhibit guide",
) -> dict[str, Any]:
    cleaned = _clean(title, 120)
    if not cleaned:
        raise ValueError("Title cannot be empty")
    now = _now_iso()
    project: dict[str, Any] = {
        "id": _new_id("exh"),
        "title": cleaned,
        "intro": _clean_multiline(intro, 1200),
        "guide_name": _clean(guide_name, 80) or "Exhibit guide",
        "objects": [],
        "label": "Curator-approved exhibit",
        "note": (
            "Exhibit Studio keeps uploaded photos and curator notes on this machine. Only "
            "approved objects and facts appear on the published page. Guide narration is "
            "synthetic and labelled. A live 3D model viewer is not applied yet; make GLB files "
            "with the Sculpt tool when its local worker is available."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": "/api/exhibit/projects/__ID__/page",
        "export_url": "/api/exhibit/projects/__ID__/export?format=html",
    }
    project["page_url"] = f"/api/exhibit/projects/{project['id']}/page"
    project["export_url"] = f"/api/exhibit/projects/{project['id']}/export?format=html"
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    intro: str | None = None,
    guide_name: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Title cannot be empty")
        project["title"] = cleaned
    if intro is not None:
        project["intro"] = _clean_multiline(intro, 1200)
    if guide_name is not None:
        project["guide_name"] = _clean(guide_name, 80) or "Exhibit guide"
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    record = next((item for item in items if item.get("id") == project_id), None)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    if record is not None:
        for obj in record.get("objects", []):
            for key in ("image_filename", "narration_filename"):
                name = str(obj.get(key) or "")
                if name:
                    (_files_dir(settings) / name).unlink(missing_ok=True)
    return True


def object_image_path(settings: Settings, project_id: str, object_id: str) -> Path:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    obj = next((item for item in project.get("objects", []) if item.get("id") == object_id), None)
    if obj is None:
        raise KeyError("Object not found")
    path = _files_dir(settings) / str(obj.get("image_filename") or "")
    if not path.is_file():
        raise KeyError("Object image not found")
    return path


def object_narration_path(settings: Settings, project_id: str, object_id: str) -> Path:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    obj = next((item for item in project.get("objects", []) if item.get("id") == object_id), None)
    if obj is None or not obj.get("narration_ready"):
        raise KeyError("Narration not found")
    path = _files_dir(settings) / str(obj.get("narration_filename") or "")
    if not path.is_file():
        raise KeyError("Narration not found")
    return path


def add_object(
    settings: Settings,
    project_id: str,
    *,
    image_bytes: bytes,
    title: str,
    caption: str = "",
    facts: str = "",
    source: str = "",
    approved: bool = False,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned_title = _clean(title, 120)
    if not cleaned_title:
        raise ValueError("Object title cannot be empty")
    if not image_bytes:
        raise ValueError("Object photo is empty")
    try:
        with Image.open(io.BytesIO(image_bytes)) as source_image:
            source_image.load()
            original = source_image.convert("RGB")
    except Exception as exc:
        raise ValueError("Upload is not a valid image") from exc
    if max(original.size) > 6000:
        raise ValueError("Photo is larger than 6000 px")
    original.thumbnail((2000, 2000), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    original.save(buffer, format="PNG")
    png_bytes = buffer.getvalue()
    objects = project.get("objects") if isinstance(project.get("objects"), list) else []
    if len(objects) >= 100:
        raise ValueError("An exhibit can have at most 100 objects")
    object_id = _new_id("exo")
    filename = f"{project_id}-{object_id}.png"
    directory = _files_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / filename
    temp = directory / f".{filename}.tmp"
    try:
        temp.write_bytes(png_bytes)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    obj: dict[str, Any] = {
        "id": object_id,
        "order": len(objects) + 1,
        "title": cleaned_title,
        "caption": _clean(caption, 200),
        "facts": _clean_multiline(facts, 2000),
        "source": _clean(source, 200),
        "approved": bool(approved),
        "image_filename": filename,
        "image_url": f"/api/exhibit/projects/{project_id}/objects/{object_id}/image",
        "width": original.size[0],
        "height": original.size[1],
        "narration_ready": False,
        "narration_filename": "",
        "narration_url": "",
        "narration_bytes": 0,
        "narration_rendered_at": "",
        "narration_language": "en",
        "narration_voice_id": "default",
        "narration_note": "",
        "sculpt_ready": False,
        "sculpt_model_id": "",
        "sculpt_preview_url": "",
        "sculpt_glb_url": "",
        "sculpt_generator": "",
        "sculpt_label": "",
        "sculpt_note": "",
        "label": AI_LABEL if facts.strip() else "",
        "note": (
            "Uploaded photo kept locally. Facts and sources are shown only after curator approval. Narration is synthesized locally with TTS and labelled."
        ),
    }
    objects.append(obj)
    project["objects"] = objects
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return obj


def update_object(
    settings: Settings,
    project_id: str,
    object_id: str,
    *,
    title: str | None = None,
    caption: str | None = None,
    facts: str | None = None,
    source: str | None = None,
    approved: bool | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    objects = project.get("objects") if isinstance(project.get("objects"), list) else []
    obj = next((item for item in objects if item.get("id") == object_id), None)
    if obj is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Object title cannot be empty")
        obj["title"] = cleaned
    if caption is not None:
        obj["caption"] = _clean(caption, 200)
    if facts is not None:
        cleaned_facts = _clean_multiline(facts, 2000)
        if cleaned_facts != str(obj.get("facts") or "") and obj.get("narration_ready"):
            old_name = str(obj.get("narration_filename") or "")
            if old_name:
                (_files_dir(settings) / old_name).unlink(missing_ok=True)
            obj.update(
                {
                    "narration_ready": False,
                    "narration_filename": "",
                    "narration_url": "",
                    "narration_bytes": 0,
                    "narration_rendered_at": "",
                    "narration_language": "en",
                    "narration_voice_id": "default",
                    "narration_note": "",
                }
            )
        obj["facts"] = cleaned_facts
        obj["label"] = AI_LABEL if obj["facts"].strip() else ""
    if source is not None:
        obj["source"] = _clean(source, 200)
    if approved is not None:
        obj["approved"] = bool(approved)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return obj


def delete_object(settings: Settings, project_id: str, object_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    objects = project.get("objects") if isinstance(project.get("objects"), list) else []
    target = next((item for item in objects if item.get("id") == object_id), None)
    remaining = [item for item in objects if item.get("id") != object_id]
    if len(remaining) == len(objects):
        return False
    for index, item in enumerate(remaining):
        item["order"] = index + 1
    project["objects"] = remaining
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    if target is not None:
        for key in ("image_filename", "narration_filename"):
            name = str(target.get(key) or "")
            if name:
                (_files_dir(settings) / name).unlink(missing_ok=True)
    return True


def render_narration(
    settings: Settings,
    project_id: str,
    object_id: str,
    *,
    voice: Any,
    language: str = "en",
    voice_id: str = "default",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    objects = project.get("objects") if isinstance(project.get("objects"), list) else []
    obj = next((item for item in objects if item.get("id") == object_id), None)
    if obj is None:
        return None
    text = _clean_multiline(str(obj.get("facts") or ""), 2000)
    if not text:
        raise ValueError("Add curator-approved facts before generating narration")
    wav = voice.synthesize(text, language=language or "en", voice_id=voice_id or "default")
    if not wav:
        raise ValueError("Local TTS returned no audio")
    filename = f"{project_id}-{object_id}-narration.wav"
    directory = _files_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / filename
    temp = directory / f".{filename}.tmp"
    try:
        temp.write_bytes(wav)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    obj.update(
        {
            "narration_ready": True,
            "narration_filename": filename,
            "narration_url": f"/api/exhibit/projects/{project_id}/objects/{object_id}/narration",
            "narration_bytes": len(wav),
            "narration_rendered_at": _now_iso(),
            "narration_language": language or "en",
            "narration_voice_id": voice_id or "default",
            "narration_note": ("Synthetic narration generated locally with TTS from this object's facts. Review the facts before publishing."),
        }
    )
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return obj


def _file_b64(settings: Settings, name: str) -> str | None:
    if not name:
        return None
    path = _files_dir(settings) / name
    if not path.is_file():
        return None
    return base64.b64encode(path.read_bytes()).decode("ascii")


def export_html(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    objects = [item for item in project.get("objects", []) if item.get("approved")]
    cards: list[str] = []
    for index, obj in enumerate(objects):
        image_b64 = _file_b64(settings, str(obj.get("image_filename") or ""))
        image_html = (
            f'<img src="data:image/png;base64,{image_b64}" alt="{html.escape(str(obj.get("title") or ""))}" />'
            if image_b64
            else '<div class="placeholder">Photo missing</div>'
        )
        facts = html.escape(str(obj.get("facts") or "")).replace("\n", "<br />")
        source = html.escape(str(obj.get("source") or ""))
        audio_b64 = _file_b64(settings, str(obj.get("narration_filename") or ""))
        audio_html = (
            f'<p class="badge">Synthetic narration (local TTS)</p><audio controls src="data:audio/wav;base64,{audio_b64}"></audio>'
            if audio_b64 and obj.get("narration_ready")
            else ""
        )
        caption = html.escape(str(obj.get("caption") or ""))
        cards.append(
            '<article class="object">'
            f'<div class="frame">{image_html}</div>'
            f'<div class="meta"><p class="eyebrow">Object {index + 1}</p>'
            f"<h2>{html.escape(str(obj.get('title') or ''))}</h2>"
            + (f'<p class="caption">{caption}</p>' if caption else "")
            + (f'<p class="facts">{facts}</p>' if facts else '<p class="caption">No approved facts yet.</p>')
            + (f'<p class="source">Source: {source}</p>' if source else '<p class="source">Source: not provided</p>')
            + audio_html
            + "</div></article>"
        )
    body = "".join(cards) if cards else '<p class="placeholder">No approved objects yet. A curator must approve objects before they appear here.</p>'
    intro = html.escape(str(project.get("intro") or ""))
    guide = html.escape(str(project.get("guide_name") or "Exhibit guide"))
    title = html.escape(str(project.get("title") or "Exhibit"))
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} - Exhibit</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 24px; background: #f6f7f4; color: #1d2a22; }}
.eyebrow {{ text-transform: uppercase; letter-spacing: .08em; font-size: 10px; font-weight: 700; color: #2f6f4e; margin: 0 0 4px; }}
h1 {{ margin: 0 0 6px; font-size: 28px; }}
.intro {{ color: #4c5b51; max-width: 760px; line-height: 1.5; }}
.grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 18px; margin-top: 20px; }}
.object {{ background: #fff; border: 1px solid #dde5dd; border-radius: 16px; overflow: hidden; }}
.frame {{ aspect-ratio: 4/3; background: #edf2ec; display: grid; place-items: center; }}
.frame img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
.placeholder {{ color: #5f6e64; font-size: 13px; padding: 14px; }}
.meta {{ padding: 12px 14px 16px; }}
.meta h2 {{ margin: 0 0 6px; font-size: 18px; }}
.caption {{ color: #5a6a60; font-size: 13px; margin: 4px 0; }}
.facts {{ font-size: 14px; line-height: 1.5; margin: 8px 0; }}
.source {{ color: #55665b; font-size: 12px; margin: 6px 0; }}
.badge {{ display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; background: #e7f4eb; color: #23603f; padding: 2px 8px; border-radius: 999px; margin: 8px 0 4px; }}
audio {{ width: 100%; }}
footer {{ margin-top: 24px; color: #6a7a70; font-size: 12px; }}
</style>
</head>
<body>
<p class="eyebrow">Curator-approved exhibit - local</p>
<h1>{title}</h1>
<p class="intro">{intro}</p>
<p class="intro">Guide: {guide}. Only approved objects and facts are shown. Guide narration is labelled synthetic when present.</p>
<section class="grid">{body}</section>
<footer>Local exhibit page from Avatar Studio - exported on {html.escape(_now_iso())}. No cloud calls.</footer>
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


def export_pdf(settings: Settings, project_id: str) -> bytes | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    width, height = 900, 1200
    pages: list[Image.Image] = []
    page = Image.new("RGB", (width, height), (250, 247, 240))
    draw = ImageDraw.Draw(page)
    margin = 60
    y = 60

    def finish() -> None:
        draw.text(
            (margin, height - 40),
            "Curator-approved exhibit labels - photo and facts kept locally - synthetic narration is labelled - 3D viewer not applied yet.",
            font=_pdf_font(9),
            fill=(110, 100, 86),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (250, 247, 240))
        draw = ImageDraw.Draw(page)
        y = 60

    def lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int = 74, step: int = 21) -> None:
        nonlocal y
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y + step > height - 70:
                    new_page()
                draw.text((margin, y), line, font=font, fill=fill)
                y += step

    draw.text((margin, y), "EXHIBIT LABEL SHEET", font=_pdf_font(12), fill=(146, 64, 14))
    y += 24
    lines(str(project.get("title") or "Exhibit"), _pdf_font(28), (43, 33, 24), wrap=38, step=34)
    y += 4
    approved = [obj for obj in (project.get("objects") or []) if obj.get("approved")]
    total = len(project.get("objects") or [])
    lines(
        f"{len(approved)} approved object(s) of {total} - only approved objects are printed",
        _pdf_font(12),
        (110, 100, 86),
    )
    y += 16
    if not approved:
        lines(
            "No approved objects yet. Approve objects in Exhibit Studio to include them here.",
            _pdf_font(14),
            (110, 100, 86),
        )
    for index, obj in enumerate(approved):
        if y + 150 > height - 75:
            new_page()
        image_bytes = None
        try:
            image_bytes = object_image_path(settings, project_id, str(obj.get("id") or "")).read_bytes()
        except Exception:
            image_bytes = None
        frame_w, frame_h = 300, 210
        if image_bytes:
            try:
                with Image.open(io.BytesIO(image_bytes)) as opened:
                    fitted = ImageOps.fit(
                        opened.convert("RGB"),
                        (frame_w, frame_h),
                        method=Image.Resampling.LANCZOS,
                    )
                    page.paste(fitted, (margin, y))
            except Exception:
                draw.rectangle((margin, y, margin + frame_w, y + frame_h), fill=(228, 220, 205))
        else:
            draw.rectangle((margin, y, margin + frame_w, y + frame_h), fill=(228, 220, 205))
            draw.text((margin + 14, y + 14), "No photo", font=_pdf_font(12), fill=(110, 100, 86))
        tx = margin + frame_w + 24
        draw.text(
            (tx, y + 4),
            f"{index + 1}. {str(obj.get('title') or '')[:46]}",
            font=_pdf_font(18),
            fill=(43, 33, 24),
        )
        ty = y + 34
        caption = str(obj.get("caption") or "")
        if caption:
            for line in (textwrap.wrap(caption, width=36) or [""])[:4]:
                draw.text((tx, ty), line, font=_pdf_font(12), fill=(110, 100, 86))
                ty += 17
            ty += 6
        if obj.get("facts"):
            draw.text((tx, ty), "Facts (curator-approved)", font=_pdf_font(10), fill=(146, 64, 14))
            ty += 15
            for line in (textwrap.wrap(str(obj.get("facts") or ""), width=38) or [""])[:5]:
                draw.text((tx, ty), line, font=_pdf_font(11), fill=(61, 52, 42))
                ty += 16
        if obj.get("source"):
            draw.text(
                (tx, max(ty + 4, y + frame_h - 16)),
                f"Source: {str(obj.get('source') or '')[:34]}",
                font=_pdf_font(10),
                fill=(110, 100, 86),
            )
        y += max(frame_h, 80) + 26
    finish()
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
    objects = project.get("objects") if isinstance(project.get("objects"), list) else []
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["order", "title", "caption", "facts", "source", "approved", "narration_ready"])
    for object in objects:
        writer.writerow(
            [
                object.get("order", ""),
                object.get("title", ""),
                object.get("caption", ""),
                object.get("facts", ""),
                object.get("source", ""),
                "yes" if object.get("approved") else "no",
                "yes" if object.get("narration_ready") else "no",
            ]
        )
    return buffer.getvalue()


def create_object_sculpt(
    settings: Settings,
    project_id: str,
    object_id: str,
    *,
    mode: str = "turntable",
) -> dict[str, Any] | None:
    from avatar.services import sculpt as sculpt_service

    project = get_project(settings, project_id)
    if project is None:
        return None
    objects = project.get("objects") if isinstance(project.get("objects"), list) else []
    obj = next((item for item in objects if item.get("id") == object_id), None)
    if obj is None:
        return None
    try:
        path = object_image_path(settings, project_id, object_id)
    except KeyError as exc:
        raise ValueError("Object photo is missing") from exc
    record = sculpt_service.create_model(settings, image_bytes=path.read_bytes(), mode=mode)
    is_glb = record.get("format") == "glb"
    obj.update(
        {
            "sculpt_ready": True,
            "sculpt_model_id": record.get("id", ""),
            "sculpt_preview_url": record.get("download_url", "") if not is_glb else "",
            "sculpt_glb_url": record.get("download_url", "") if is_glb else "",
            "sculpt_generator": record.get("generator", "local-demo"),
            "sculpt_label": record.get("label", "AI-generated"),
            "sculpt_note": record.get("note", ""),
        }
    )
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return obj
