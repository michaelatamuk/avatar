"""Fashion / Lookbook Studio: local-only editorial lookbooks with Imagine illustrations.

Collections keep looks under <AVATAR_HOME>/lookbook/. Look artwork reuses Imagine (local worker or
deterministic Pillow demo) and is labelled AI-generated. Export is a self-contained HTML lookbook.
Garment try-on is not applied yet and is labelled honestly. No cloud service is called.
"""

from __future__ import annotations

import base64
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
from avatar.services import imagine as imagine_service

STYLES = [
    {"id": "cinematic", "title": "Cinematic"},
    {"id": "poster", "title": "Poster"},
    {"id": "watercolor", "title": "Watercolor"},
    {"id": "neon", "title": "Neon"},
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
    return settings.home / "lookbook"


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


def _validate_style(style: str) -> str:
    cleaned = str(style or "cinematic").strip().lower()
    if cleaned not in STYLE_IDS:
        raise ValueError(f"style must be one of {', '.join(sorted(STYLE_IDS))}")
    return cleaned


def create_project(
    settings: Settings,
    *,
    title: str,
    season: str = "",
    intro: str = "",
    style: str = "cinematic",
) -> dict[str, Any]:
    cleaned = _clean(title, 120)
    if not cleaned:
        raise ValueError("Title cannot be empty")
    style_id = _validate_style(style)
    now = _now_iso()
    project_id = _new_id("lb")
    project: dict[str, Any] = {
        "id": project_id,
        "title": cleaned,
        "season": _clean(season, 80),
        "intro": _clean_multiline(intro, 1200),
        "style": style_id,
        "looks": [],
        "scan": None,
        "label": "Local lookbook",
        "note": (
            "Local-only lookbook: look text and garment notes are yours, look illustrations use "
            "the local Imagine service and are labelled AI-generated. Garment try-on (photo of "
            "you wearing the outfit) runs locally through the Dress worker when available (disabled honestly when unavailable). No cloud service is called."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": f"/api/lookbook/projects/{project_id}/page",
        "export_url": f"/api/lookbook/projects/{project_id}/export?format=html",
    }
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    season: str | None = None,
    intro: str | None = None,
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
    if season is not None:
        project["season"] = _clean(season, 80)
    if intro is not None:
        project["intro"] = _clean_multiline(intro, 1200)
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


def add_look(
    settings: Settings,
    project_id: str,
    *,
    title: str,
    caption: str = "",
    pieces: str = "",
    prompt: str = "",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned_title = _clean(title, 120)
    if not cleaned_title:
        raise ValueError("Look title cannot be empty")
    looks = project.get("looks") if isinstance(project.get("looks"), list) else []
    if len(looks) >= 60:
        raise ValueError("A lookbook can have at most 60 looks")
    order = len(looks) + 1
    look = {
        "id": _new_id("lbl"),
        "order": order,
        "title": cleaned_title,
        "caption": _clean(caption, 400),
        "pieces": _clean(pieces, 300),
        "prompt": _clean(prompt, 400) or f"{project.get('title', 'Lookbook')}, look {order}",
        "image_id": "",
        "image_url": "",
        "image_generator": "",
        "cutout_id": "",
        "cutout_url": "",
        "cutout_label": "",
        "cutout_note": "",
        "cutout_generator": "",
        "cutout_source": "",
        "cutout_created_at": "",
    }
    looks.append(look)
    project["looks"] = looks
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return look


def update_look(
    settings: Settings,
    project_id: str,
    look_id: str,
    *,
    title: str | None = None,
    caption: str | None = None,
    pieces: str | None = None,
    prompt: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    looks = project.get("looks") if isinstance(project.get("looks"), list) else []
    look = next((item for item in looks if item.get("id") == look_id), None)
    if look is None:
        return None
    if title is not None:
        cleaned_title = _clean(title, 120)
        if not cleaned_title:
            raise ValueError("Look title cannot be empty")
        look["title"] = cleaned_title
    if caption is not None:
        look["caption"] = _clean(caption, 400)
    if pieces is not None:
        look["pieces"] = _clean(pieces, 300)
    if prompt is not None:
        cleaned_prompt = _clean(prompt, 400)
        if not cleaned_prompt:
            raise ValueError("Look prompt cannot be empty")
        look["prompt"] = cleaned_prompt
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return look


def delete_look(settings: Settings, project_id: str, look_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    looks = project.get("looks") if isinstance(project.get("looks"), list) else []
    remaining = [item for item in looks if item.get("id") != look_id]
    if len(remaining) == len(looks):
        return False
    for index, item in enumerate(remaining):
        item["order"] = index + 1
    project["looks"] = remaining
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return True


def generate_look_image(settings: Settings, project_id: str, look_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    looks = project.get("looks") if isinstance(project.get("looks"), list) else []
    look = next((item for item in looks if item.get("id") == look_id), None)
    if look is None:
        return None
    style = str(project.get("style") or "cinematic")
    if style not in STYLE_IDS:
        style = "cinematic"
    image = imagine_service.generate_image(
        settings,
        prompt=_clean(str(look.get("prompt") or ""), 400) or "Fashion look illustration",
        style=style,
        aspect="4:5",
    )
    look["image_id"] = image["id"]
    look["image_url"] = image["image_url"]
    look["image_generator"] = image["generator"]
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return look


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


def cutout_look(
    settings: Settings,
    project_id: str,
    look_id: str,
    *,
    file_bytes: bytes | None = None,
    filename: str = "",
    media_type: str = "",
) -> dict[str, Any] | None:
    from avatar.services import cutout as cutout_service

    project = get_project(settings, project_id)
    if project is None:
        return None
    looks = project.get("looks") if isinstance(project.get("looks"), list) else []
    look = next((item for item in looks if item.get("id") == look_id), None)
    if look is None:
        return None
    uploaded = file_bytes is not None
    image_bytes = file_bytes if uploaded else _look_image_bytes(settings, look)
    if not image_bytes:
        raise ValueError("Generate a look illustration or upload a look photo before running Cutout")
    result = cutout_service.generate_image(settings, image_bytes=image_bytes)
    look["cutout_id"] = result.get("id", "")
    look["cutout_url"] = result.get("image_url", "")
    look["cutout_label"] = result.get("label", "Local edit")
    look["cutout_note"] = result.get("note", "")
    look["cutout_generator"] = result.get("generator", "local-demo")
    look["cutout_source"] = "uploaded photo" if uploaded else "look image"
    look["cutout_created_at"] = result.get("created_at", "")
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return look


def tryon_look(
    settings: Settings,
    project_id: str,
    look_id: str,
    *,
    garment_bytes: bytes,
    garment_filename: str = "garment.png",
    person_bytes: bytes | None = None,
    person_filename: str = "",
) -> dict[str, Any] | None:
    """Run the worker-gated Dress try-on for a look; raises TryOnUnavailable honestly."""
    from avatar.services import dress as dress_service

    project = get_project(settings, project_id)
    if project is None:
        return None
    looks = project.get("looks") if isinstance(project.get("looks"), list) else []
    look = next((item for item in looks if item.get("id") == look_id), None)
    if look is None:
        return None
    if person_bytes is not None:
        resolved_person = person_bytes
        resolved_person_name = person_filename or "person.png"
    else:
        resolved_person = _look_image_bytes(settings, look)
        if not resolved_person:
            raise ValueError("Upload a person photo or generate the look image before trying on a garment")
        resolved_person_name = "look-image.png"
    result = dress_service.create_tryon(
        settings,
        person_bytes=resolved_person,
        garment_bytes=garment_bytes,
        person_filename=resolved_person_name,
        garment_filename=garment_filename or "garment.png",
    )
    look["tryon"] = result
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return look


def _image_b64(settings: Settings, look: dict[str, Any]) -> str | None:
    image_id = str(look.get("image_id") or "")
    if not image_id:
        return None
    try:
        return base64.b64encode(imagine_service.image_path(settings, image_id).read_bytes()).decode("ascii")
    except Exception:
        return None


def export_html(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cards: list[str] = []
    for index, look in enumerate(project.get("looks") or []):
        encoded = _image_b64(settings, look)
        if encoded:
            image_html = f'<img src="data:image/png;base64,{encoded}" alt="{html.escape(str(look.get("title") or ""))}" />'
            badge = '<span class="badge">AI-generated illustration</span>'
        else:
            image_html = '<div class="placeholder">No look illustration yet</div>'
            badge = ""
        pieces = html.escape(str(look.get("pieces") or ""))
        caption = html.escape(str(look.get("caption") or ""))
        cards.append(
            '<article class="look">'
            f'<div class="frame">{image_html}</div>'
            f'<div class="meta"><span class="num">Look {index + 1}</span> {badge}'
            f"<h2>{html.escape(str(look.get('title') or ''))}</h2>"
            + (f'<p class="pieces">{pieces}</p>' if pieces else "")
            + (f'<p class="caption">{caption}</p>' if caption else "")
            + "</div></article>"
        )
    body = "".join(cards) if cards else '<p class="placeholder">No looks yet. Add a look in Lookbook Studio.</p>'
    title = html.escape(str(project.get("title") or "Lookbook"))
    season = html.escape(str(project.get("season") or ""))
    intro = html.escape(str(project.get("intro") or ""))
    return f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} - Lookbook</title>
<style>
body {{ font-family: Georgia, 'Times New Roman', serif; margin: 0; background: #f7f3ec; color: #1f1b16; }}
main {{ max-width: 1100px; margin: 0 auto; padding: 32px 20px 48px; }}
.eyebrow {{ font-family: 'Segoe UI', Arial, sans-serif; text-transform: uppercase; letter-spacing: .12em; font-size: 11px; color: #7a5c3e; margin: 0 0 6px; }}
h1 {{ margin: 0 0 6px; font-size: 36px; }}
.season {{ font-size: 15px; color: #6b5a48; margin: 0 0 8px; }}
.intro {{ font-size: 15px; line-height: 1.55; max-width: 720px; color: #453b30; }}
.grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 22px; margin-top: 24px; }}
.look {{ background: #fff; border: 1px solid #e6dccd; border-radius: 6px; overflow: hidden; }}
.frame {{ aspect-ratio: 4/5; background: #efe7da; display: grid; place-items: center; }}
.frame img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
.placeholder {{ font-family: 'Segoe UI', Arial, sans-serif; color: #7a6a58; font-size: 13px; padding: 14px; text-align: center; }}
.meta {{ padding: 12px 14px 16px; font-family: 'Segoe UI', Arial, sans-serif; }}
.num {{ font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #7a5c3e; }}
.badge {{ font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; background: #fdf0d8; color: #8a5200; padding: 2px 7px; border-radius: 999px; }}
.meta h2 {{ margin: 8px 0 4px; font-family: Georgia, serif; font-size: 20px; }}
.pieces {{ margin: 6px 0; font-size: 12px; color: #6b5a48; }}
.caption {{ margin: 6px 0 0; font-size: 13px; line-height: 1.45; }}
footer {{ margin-top: 26px; font-family: 'Segoe UI', Arial, sans-serif; font-size: 11px; color: #7a6a58; }}
</style></head>
<body><main>
<p class="eyebrow">Lookbook - local export</p>
<h1>{title}</h1>
{f'<p class="season">{season}</p>' if season else ""}
{f'<p class="intro">{intro}</p>' if intro else ""}
<section class="grid">{body}</section>
<footer>Look illustrations marked AI-generated are made locally with Imagine. Garment try-on runs locally through the Dress worker when available (disabled honestly when unavailable). Exported on {html.escape(_now_iso())}.</footer>
</main></body></html>
"""


def info() -> dict[str, Any]:
    return {
        "styles": [dict(item) for item in STYLES],
        "label": "Local lookbook",
        "local_only": True,
        "try_on_available": False,
        "note": (
            "Lookbook Studio runs on this machine: look illustrations use local Imagine and are "
            "labelled AI-generated; garment try-on runs locally through the Dress worker when available. No cloud service is called."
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


def _look_image_bytes(settings: Settings, look: dict[str, Any]) -> bytes | None:
    image_id = str(look.get("image_id") or "")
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
    looks = project.get("looks") or []
    sources: list[dict[str, Any]] = looks or [{"title": "No looks yet", "prompt": ""}]
    for index, look in enumerate(sources):
        page = Image.new("RGB", (width, height), (247, 243, 236))
        draw = ImageDraw.Draw(page)
        draw.text(
            (56, 44),
            f"{project.get('title', 'Lookbook')} - Look {index + 1}",
            font=_pdf_font(22),
            fill=(31, 27, 22),
        )
        meta = " · ".join(
            part
            for part in (
                str(project.get("season") or ""),
                "AI-generated illustration" if look.get("image_id") else "No illustration yet",
            )
            if part
        )
        draw.text((56, 76), meta, font=_pdf_font(12), fill=(122, 92, 62))
        frame = (56, 108, width - 56, 108 + 880)
        artwork = _look_image_bytes(settings, look)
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
                draw.rectangle(frame, fill=(239, 231, 218), outline=(214, 200, 180))
                draw.text(
                    (frame[0] + 16, frame[1] + 16),
                    "Look image could not be read",
                    font=_pdf_font(14),
                    fill=(107, 90, 72),
                )
        else:
            draw.rectangle(frame, fill=(239, 231, 218), outline=(214, 200, 180))
            draw.text(
                (frame[0] + 16, frame[1] + 16),
                "No look illustration yet",
                font=_pdf_font(14),
                fill=(107, 90, 72),
            )
        y = 1012
        draw.text((56, y), str(look.get("title") or "")[:70], font=_pdf_font(20), fill=(31, 27, 22))
        y += 30
        pieces = str(look.get("pieces") or "")
        if pieces:
            for line in textwrap.wrap(pieces, width=88)[:2]:
                draw.text((56, y), line, font=_pdf_font(12), fill=(107, 90, 72))
                y += 18
        caption = str(look.get("caption") or "")
        if caption:
            for line in textwrap.wrap(caption, width=88)[:2]:
                draw.text((56, y), line, font=_pdf_font(13), fill=(69, 59, 48))
                y += 19
        draw.text(
            (56, height - 34),
            "Local lookbook PDF - garment try-on runs through the local Dress worker when available - illustrations marked AI-generated are local",
            font=_pdf_font(10),
            fill=(122, 106, 88),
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
