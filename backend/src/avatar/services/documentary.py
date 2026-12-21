"""Documentary / Biopic Studio: local-only real sources and labelled narration chapters.

Projects keep real interview/archive source notes (labelled "Real source") and narration chapters
(labelled editor-written or synthetic) under <AVATAR_HOME>/documentary/. Export is a self-contained
HTML treatment with real-vs-synthetic badges and source citations. No cloud service is called.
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

SOURCE_KINDS = {
    "interview": "Interview transcript",
    "archive": "Archive material",
    "note": "Research note",
}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "documentary"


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


def create_project(settings: Settings, *, title: str, subject: str = "", intro: str = "") -> dict[str, Any]:
    cleaned = _clean(title, 120)
    if not cleaned:
        raise ValueError("Title cannot be empty")
    now = _now_iso()
    project: dict[str, Any] = {
        "id": _new_id("doc"),
        "title": cleaned,
        "subject": _clean(subject, 120),
        "intro": _clean_multiline(intro, 1200),
        "sources": [],
        "chapters": [],
        "scribe": None,
        "scan": None,
        "label": "Documentary treatment",
        "note": (
            "Local-only documentary planning: interview and archive notes stay labelled 'Real "
            "source'; narration chapters are labelled 'Editor-written narration' or 'Synthetic "
            "narration' by you. Audio/video render is not applied yet."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": "",
        "export_url": "",
    }
    project["page_url"] = f"/api/documentary/projects/{project['id']}/page"
    project["export_url"] = f"/api/documentary/projects/{project['id']}/export?format=html"
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    subject: str | None = None,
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
    if subject is not None:
        project["subject"] = _clean(subject, 120)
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


def add_source(
    settings: Settings,
    project_id: str,
    *,
    title: str,
    kind: str = "interview",
    date_label: str = "",
    transcript: str = "",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned_title = _clean(title, 120)
    if not cleaned_title:
        raise ValueError("Source title cannot be empty")
    cleaned_kind = str(kind or "interview").strip().lower()
    if cleaned_kind not in SOURCE_KINDS:
        raise ValueError(f"kind must be one of {', '.join(sorted(SOURCE_KINDS))}")
    sources = project.get("sources") if isinstance(project.get("sources"), list) else []
    if len(sources) >= 100:
        raise ValueError("A project can have at most 100 sources")
    source = {
        "id": _new_id("dcs"),
        "order": len(sources) + 1,
        "title": cleaned_title,
        "kind": cleaned_kind,
        "kind_title": SOURCE_KINDS[cleaned_kind],
        "date_label": _clean(date_label, 60),
        "transcript": _clean_multiline(transcript, 12000),
        "label": "Real source" if cleaned_kind in {"interview", "archive"} else "Research note",
        "note": "Provided by you; kept local. Not generated by AI.",
        "created_at": _now_iso(),
    }
    sources.append(source)
    project["sources"] = sources
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return source


def update_source(
    settings: Settings,
    project_id: str,
    source_id: str,
    *,
    title: str | None = None,
    kind: str | None = None,
    date_label: str | None = None,
    transcript: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    sources = project.get("sources") if isinstance(project.get("sources"), list) else []
    source = next((item for item in sources if item.get("id") == source_id), None)
    if source is None:
        return None
    if title is not None:
        cleaned_title = _clean(title, 120)
        if not cleaned_title:
            raise ValueError("Source title cannot be empty")
        source["title"] = cleaned_title
    if kind is not None:
        cleaned_kind = str(kind).strip().lower()
        if cleaned_kind not in SOURCE_KINDS:
            raise ValueError(f"kind must be one of {', '.join(sorted(SOURCE_KINDS))}")
        source["kind"] = cleaned_kind
        source["kind_title"] = SOURCE_KINDS[cleaned_kind]
        source["label"] = "Real source" if cleaned_kind in {"interview", "archive"} else "Research note"
    if date_label is not None:
        source["date_label"] = _clean(date_label, 60)
    if transcript is not None:
        source["transcript"] = _clean_multiline(transcript, 12000)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return source


def delete_source(settings: Settings, project_id: str, source_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    sources = project.get("sources") if isinstance(project.get("sources"), list) else []
    remaining = [item for item in sources if item.get("id") != source_id]
    if len(remaining) == len(sources):
        return False
    for index, item in enumerate(remaining):
        item["order"] = index + 1
    project["sources"] = remaining
    for chapter in project.get("chapters", []):
        if chapter.get("source_id") == source_id:
            chapter["source_id"] = ""
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return True


def add_chapter(
    settings: Settings,
    project_id: str,
    *,
    title: str,
    narration: str = "",
    synthetic: bool = False,
    source_id: str = "",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned_title = _clean(title, 120)
    if not cleaned_title:
        raise ValueError("Chapter title cannot be empty")
    sources = project.get("sources") if isinstance(project.get("sources"), list) else []
    cleaned_source = _clean(source_id, 80)
    if cleaned_source and not any(item.get("id") == cleaned_source for item in sources):
        raise ValueError("Source not found in this project")
    chapters = project.get("chapters") if isinstance(project.get("chapters"), list) else []
    if len(chapters) >= 100:
        raise ValueError("A project can have at most 100 chapters")
    chapter = {
        "id": _new_id("dcc"),
        "order": len(chapters) + 1,
        "title": cleaned_title,
        "narration": _clean_multiline(narration, 4000),
        "synthetic": bool(synthetic),
        "label": "Synthetic narration" if synthetic else "Editor-written narration",
        "source_id": cleaned_source,
    }
    chapters.append(chapter)
    project["chapters"] = chapters
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return chapter


def update_chapter(
    settings: Settings,
    project_id: str,
    chapter_id: str,
    *,
    title: str | None = None,
    narration: str | None = None,
    synthetic: bool | None = None,
    source_id: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    chapters = project.get("chapters") if isinstance(project.get("chapters"), list) else []
    chapter = next((item for item in chapters if item.get("id") == chapter_id), None)
    if chapter is None:
        return None
    if title is not None:
        cleaned_title = _clean(title, 120)
        if not cleaned_title:
            raise ValueError("Chapter title cannot be empty")
        chapter["title"] = cleaned_title
    if source_id is not None:
        cleaned_source = _clean(source_id, 80)
        sources = project.get("sources") if isinstance(project.get("sources"), list) else []
        if cleaned_source and not any(item.get("id") == cleaned_source for item in sources):
            raise ValueError("Source not found in this project")
        chapter["source_id"] = cleaned_source
    if narration is not None:
        chapter["narration"] = _clean_multiline(narration, 4000)
    if synthetic is not None:
        chapter["synthetic"] = bool(synthetic)
        chapter["label"] = "Synthetic narration" if chapter["synthetic"] else "Editor-written narration"
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return chapter


def delete_chapter(settings: Settings, project_id: str, chapter_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    chapters = project.get("chapters") if isinstance(project.get("chapters"), list) else []
    remaining = [item for item in chapters if item.get("id") != chapter_id]
    if len(remaining) == len(chapters):
        return False
    for index, item in enumerate(remaining):
        item["order"] = index + 1
    project["chapters"] = remaining
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return True


def scribe_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scribe_analyze

    project = get_project(settings, project_id)
    if project is None:
        return None
    pieces: list[str] = []
    for source in project.get("sources") or []:
        if isinstance(source, dict):
            text = str(source.get("transcript") or "").strip()
            if text:
                pieces.append(text)
    if not pieces:
        intro = str(project.get("intro") or "").strip()
        if intro:
            pieces.append(intro)
    if not pieces:
        raise ValueError("Add real sources or research notes before scribing")
    project["scribe"] = scribe_analyze("\n".join(pieces))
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
    title = Path(filename or "Scanned document").stem[:120] or "Scanned document"
    sources = project.get("sources") if isinstance(project.get("sources"), list) else []
    target: dict[str, Any] | None = None
    if replace:
        previous_scan = project.get("scan") if isinstance(project.get("scan"), dict) else {}
        previous_id = str(previous_scan.get("source_id") or "")
        target = next(
            (item for item in sources if isinstance(item, dict) and item.get("id") == previous_id),
            None,
        ) or next(
            (item for item in sources if isinstance(item, dict) and str(item.get("title") or "").strip().lower() == title.lower()),
            None,
        )
    if target is not None:
        target["transcript"] = text
        if target.get("kind") not in {"interview", "archive"}:
            target["label"] = "Research note"
        replaced = True
    else:
        if len(sources) >= 100:
            raise ValueError("A project can have at most 100 sources")
        target = {
            "id": _new_id("dcs"),
            "order": len(sources) + 1,
            "title": title,
            "kind": "note",
            "kind_title": SOURCE_KINDS["note"],
            "date_label": "",
            "transcript": text,
            "label": "Research note",
            "note": "Scanned document text; kept local. Not generated by AI.",
            "created_at": _now_iso(),
        }
        sources.append(target)
        project["sources"] = sources
        replaced = False
    project["scribe"] = None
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
        "source_id": target["id"],
        "source_title": target["title"],
        "replaced": replaced,
    }
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def export_html(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    sources = project.get("sources") or []
    by_id = {item.get("id"): item for item in sources}
    source_cards: list[str] = []
    for source in sources:
        kind_title = html.escape(str(source.get("kind_title") or ""))
        label = html.escape(str(source.get("label") or "Real source"))
        date = html.escape(str(source.get("date_label") or ""))
        transcript = html.escape(str(source.get("transcript") or "")).replace("\n", "<br />")
        source_cards.append(
            '<article class="source">'
            f'<div class="row"><span class="badge real">{label}</span>'
            f'<span class="kind">{kind_title}</span></div>'
            f"<h3>{html.escape(str(source.get('title') or ''))}</h3>"
            + (f'<p class="date">{date}</p>' if date else "")
            + (f'<p class="body">{transcript}</p>' if transcript else "")
            + f'<p class="note">{html.escape(str(source.get("note") or ""))}</p>'
            + "</article>"
        )
    chapter_cards: list[str] = []
    for chapter in project.get("chapters") or []:
        synthetic = bool(chapter.get("synthetic"))
        badge_class = "synthetic" if synthetic else "editor"
        source = by_id.get(chapter.get("source_id") or "")
        citation = f'<p class="cite">Source: {html.escape(str(source.get("title") or ""))}</p>' if source else ""
        narration = html.escape(str(chapter.get("narration") or "")).replace("\n", "<br />")
        chapter_cards.append(
            '<article class="chapter">'
            f'<div class="row"><span class="badge {badge_class}">'
            f"{html.escape(str(chapter.get('label') or ''))}</span></div>"
            f"<h3>{html.escape(str(chapter.get('title') or ''))}</h3>"
            + (f'<p class="body">{narration}</p>' if narration else '<p class="note">No narration draft yet.</p>')
            + citation
            + "</article>"
        )
    sources_html = "".join(source_cards) if source_cards else '<p class="note">No real sources added yet.</p>'
    chapters_html = "".join(chapter_cards) if chapter_cards else '<p class="note">No chapters yet.</p>'
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{html.escape(str(project.get("title") or "Documentary"))}</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 24px; background: #f7f6f2; color: #211f1a; }}
h1 {{ margin: 0 0 4px; font-size: 28px; }}
h2 {{ margin: 26px 0 10px; font-size: 20px; }}
h3 {{ margin: 6px 0; font-size: 16px; }}
.subject {{ font-size: 15px; color: #4f4a3f; margin: 0 0 6px; }}
.intro, .note, .cite, .date {{ color: #5c564a; font-size: 12px; }}
.grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }}
.source, .chapter {{ background: #fff; border: 1px solid #e3ded2; border-radius: 14px; padding: 12px 14px; }}
.row {{ display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }}
.badge {{ font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; padding: 2px 8px; border-radius: 999px; }}
.badge.real {{ background: #e3f1e8; color: #1f5c3a; }}
.badge.editor {{ background: #e8ecf8; color: #2c4382; }}
.badge.synthetic {{ background: #fdf0d8; color: #8a5200; }}
.kind {{ font-size: 11px; color: #6b6457; }}
.body {{ font-size: 13px; line-height: 1.55; margin: 8px 0; }}
</style>
</head>
<body>
<p class="note">Documentary treatment - local export on {html.escape(_now_iso())}</p>
<h1>{html.escape(str(project.get("title") or "Documentary"))}</h1>
<p class="subject">Subject: {html.escape(str(project.get("subject") or "not set"))}</p>
<p class="intro">{html.escape(str(project.get("intro") or ""))}</p>
<h2>Real sources</h2>
<section class="grid">{sources_html}</section>
<h2>Narration chapters</h2>
<section class="grid">{chapters_html}</section>
<p class="note">Real interview/archive material is labelled "Real source"; narration chapters are
labelled editor-written or synthetic. No cloud service was called.</p>
</body>
</html>
"""


def render_media(settings: Settings, project_id: str, *, voice: Any = None) -> dict[str, Any] | None:
    """Render a local chapter storyboard MP4 from documentary narration chapters."""
    from avatar.services import studio_video

    project = get_project(settings, project_id)
    if project is None:
        return None
    chapters = sorted(
        [item for item in project.get("chapters", []) if isinstance(item, dict)],
        key=lambda item: int(item.get("order") or 0),
    )
    slides = []
    for index, chapter in enumerate(chapters):
        narration = str(chapter.get("narration") or "").strip()
        if not narration:
            continue
        slides.append({"heading": f"{index + 1}. {chapter.get('title') or 'Chapter'}", "body": f"{chapter.get('label') or 'Narration'}\n{narration}"})
    if not slides:
        raise ValueError("Add narration chapters before rendering documentary media")
    script = " ".join(str(chapter.get("narration") or "").strip() for chapter in chapters if chapter.get("narration"))[:4000]
    if voice is not None and bool(getattr(voice, "configured", True)):
        try:
            video = studio_video.render_talking_presenter(
                settings,
                voice=voice,
                text=script,
                title=str(project.get("title") or "Documentary"),
            )
            project["render"] = video
            project["updated_at"] = _now_iso()
            return _replace(settings, project)
        except Exception:
            pass
    wav: bytes | None = None
    if voice is not None and bool(getattr(voice, "configured", True)):
        try:
            wav = voice.synthesize(script, language="en", voice_id="default") if script.strip() else None
        except Exception:
            wav = None
    video = studio_video.render_slideshow(
        settings,
        title=f"{project.get('title') or 'Documentary'} - narration storyboard",
        slides=slides,
        accent="#b45309",
        audio_bytes=wav,
    )
    video["label"] = "Local voiced documentary storyboard" if video.get("voiced") else "Local documentary narration storyboard video"
    video["note"] = (
        "Local slideshow video of labelled narration chapters rendered with Pillow + ffmpeg; synthetic local TTS narration may be muxed in. "
        "Not a filmed or lip-synced documentary."
    )
    project["render"] = video
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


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
    margin_x, top, bottom = 56, 64, height - 60
    pages: list[Image.Image] = []
    page = Image.new("RGB", (width, height), (250, 249, 245))
    draw = ImageDraw.Draw(page)
    y = top

    def finish_page() -> None:
        nonlocal page, draw, y
        draw.text(
            (margin_x, height - 34),
            "Documentary treatment - local export - real sources vs labelled narration",
            font=_pdf_font(10),
            fill=(107, 100, 87),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish_page()
        page = Image.new("RGB", (width, height), (250, 249, 245))
        draw = ImageDraw.Draw(page)
        y = top

    def ensure_space(needed: int) -> None:
        if y + needed > bottom:
            new_page()

    def write_lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int = 88) -> None:
        nonlocal y
        for raw_line in str(text or "").split("\n"):
            for line in textwrap.wrap(raw_line, width=wrap) or [""]:
                ensure_space(22)
                draw.text((margin_x, y), line, font=font, fill=fill)
                y += 23 if getattr(font, "size", 12) >= 14 else 19

    write_lines(str(project.get("title") or "Documentary"), _pdf_font(26), (33, 31, 26), wrap=48)
    y += 4
    write_lines(f"Subject: {project.get('subject') or 'not set'}", _pdf_font(13), (79, 74, 63))
    if project.get("intro"):
        y += 6
        write_lines(str(project.get("intro") or ""), _pdf_font(13), (69, 63, 52))
    y += 14
    draw.text((margin_x, y), "REAL SOURCES", font=_pdf_font(16), fill=(31, 92, 58))
    y += 28
    sources = project.get("sources") or []
    if not sources:
        write_lines("No real sources added yet.", _pdf_font(12), (92, 86, 74))
        y += 8
    for source in sources:
        ensure_space(80)
        draw.text(
            (margin_x, y),
            str(source.get("title") or "Source")[:70],
            font=_pdf_font(14),
            fill=(33, 31, 26),
        )
        y += 20
        meta = f"{source.get('label') or 'Real source'} - {source.get('kind_title') or ''}"
        if source.get("date_label"):
            meta += f" - {source.get('date_label')}"
        draw.text((margin_x, y), meta[:100], font=_pdf_font(11), fill=(31, 92, 58))
        y += 18
        if source.get("transcript"):
            write_lines(str(source.get("transcript") or ""), _pdf_font(12), (69, 63, 52))
        y += 8
    y += 10
    ensure_space(40)
    draw.text((margin_x, y), "NARRATION CHAPTERS", font=_pdf_font(16), fill=(44, 67, 130))
    y += 28
    chapters = project.get("chapters") or []
    by_id = {item.get("id"): item for item in sources}
    if not chapters:
        write_lines("No chapters yet.", _pdf_font(12), (92, 86, 74))
    for chapter in chapters:
        ensure_space(70)
        draw.text(
            (margin_x, y),
            f"{chapter.get('order', '')}. {str(chapter.get('title') or '')}"[:70],
            font=_pdf_font(14),
            fill=(33, 31, 26),
        )
        y += 20
        synthetic = bool(chapter.get("synthetic"))
        label = "Synthetic narration" if synthetic else "Editor-written narration"
        color = (138, 82, 0) if synthetic else (44, 67, 130)
        draw.text((margin_x, y), label, font=_pdf_font(11), fill=color)
        y += 18
        if chapter.get("narration"):
            write_lines(str(chapter.get("narration") or ""), _pdf_font(12), (69, 63, 52))
        cited = by_id.get(chapter.get("source_id") or "")
        if cited is not None:
            write_lines(f"Source: {cited.get('title') or ''}", _pdf_font(11), (92, 86, 74))
        y += 8
    finish_page()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def export_json(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    return json.dumps(project, ensure_ascii=False, indent=2)
