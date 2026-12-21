"""Access Studio: local-only easy-read page builder.

Projects keep a source text and an editable list of easy-read lines under <AVATAR_HOME>/access/.
The initial draft is a deterministic rule-based pass (first sentences, shortened clauses) and is
explicitly labelled as a draft to review, not an LLM summary. Export is a self-contained
accessible HTML page. No cloud service is called.
"""

from __future__ import annotations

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

from PIL import Image, ImageDraw, ImageFont

from avatar.config import Settings


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "access"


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


def draft_easy_lines(text: str) -> list[str]:
    raw = _clean_multiline(text, 30000)
    if not raw:
        return []
    sentences: list[str] = []
    for paragraph in [part.strip() for part in raw.split("\n") if part.strip()]:
        for sentence in re.split(r"(?<=[.!?])\s+", paragraph):
            cleaned = sentence.strip()
            if cleaned:
                sentences.append(cleaned)
    lines: list[str] = []
    for sentence in sentences:
        candidate = _clean(sentence, 160)
        if len(candidate) > 90:
            head = re.split(r"[,;:]|\s+(?:and|but|which|because|while|although)\s+", candidate)[0]
            candidate = head.strip()
        words = candidate.split()
        if len(words) > 18:
            candidate = " ".join(words[:18]).rstrip(",;:") + "…"
        if candidate:
            lines.append(candidate[:160])
        if len(lines) >= 24:
            break
    return lines


def create_project(settings: Settings, *, title: str, source_text: str = "") -> dict[str, Any]:
    cleaned = _clean(title, 120)
    if not cleaned:
        raise ValueError("Title cannot be empty")
    now = _now_iso()
    project_id = _new_id("acc")
    lines = [{"id": _new_id("acl"), "order": index + 1, "text": line} for index, line in enumerate(draft_easy_lines(source_text))]
    project: dict[str, Any] = {
        "id": project_id,
        "title": cleaned,
        "source_text": _clean_multiline(source_text, 30000),
        "lines": lines,
        "scan": None,
        "scribe": None,
        "label": "Easy-read draft",
        "note": (
            "Local-only easy-read builder: the starting lines come from a deterministic "
            "rule-based shortening pass (not an LLM) and are a draft to review and edit. Export "
            "is a self-contained accessible HTML page with large text. No cloud service is "
            "called."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": f"/api/access/projects/{project_id}/page",
        "export_url": f"/api/access/projects/{project_id}/export?format=html",
    }
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    source_text: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Title cannot be empty")
        project["title"] = cleaned
    if source_text is not None:
        cleaned_source = _clean_multiline(source_text, 30000)
        if cleaned_source != str(project.get("source_text") or ""):
            project["scribe"] = None
        project["source_text"] = cleaned_source
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    return True


def add_line(settings: Settings, project_id: str, *, text: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned = _clean(text, 200)
    if not cleaned:
        raise ValueError("Easy-read line cannot be empty")
    lines = project.get("lines") if isinstance(project.get("lines"), list) else []
    if len(lines) >= 100:
        raise ValueError("A page can have at most 100 easy-read lines")
    line = {"id": _new_id("acl"), "order": len(lines) + 1, "text": cleaned}
    lines.append(line)
    project["lines"] = lines
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return line


def update_line(settings: Settings, project_id: str, line_id: str, *, text: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    lines = project.get("lines") if isinstance(project.get("lines"), list) else []
    line = next((item for item in lines if item.get("id") == line_id), None)
    if line is None:
        return None
    cleaned = _clean(text, 200)
    if not cleaned:
        raise ValueError("Easy-read line cannot be empty")
    line["text"] = cleaned
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return line


def delete_line(settings: Settings, project_id: str, line_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    lines = project.get("lines") if isinstance(project.get("lines"), list) else []
    remaining = [item for item in lines if item.get("id") != line_id]
    if len(remaining) == len(lines):
        return False
    for index, item in enumerate(remaining):
        item["order"] = index + 1
    project["lines"] = remaining
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return True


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
    text = _clean_multiline(str(result.get("text") or ""), 30000)
    if not text:
        raise ValueError("No readable text found in this document")
    if replace or not str(project.get("source_text") or "").strip():
        project["source_text"] = text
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
    }
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def scribe_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scribe_analyze

    project = get_project(settings, project_id)
    if project is None:
        return None
    source_text = str(project.get("source_text") or "")
    if not source_text.strip():
        raise ValueError("Paste or scan source text before labeling speakers")
    project["scribe"] = scribe_analyze(source_text)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def export_html(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    lines = project.get("lines") or []
    items = "".join(f"<li>{html.escape(str(line.get('text') or ''))}</li>" for line in lines)
    list_html = f"<ul>{items}</ul>" if items else '<p class="hint">No easy-read lines yet. Add short sentences in the studio.</p>'
    title = html.escape(str(project.get("title") or "Easy-read page"))
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} - Easy read</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 0; background: #ffffff; color: #111111; }}
main {{ max-width: 760px; margin: 0 auto; padding: 28px 20px 48px; }}
h1 {{ font-size: 34px; line-height: 1.2; margin: 0 0 8px; }}
.label {{ font-size: 18px; font-weight: 700; color: #1d4ed8; margin: 0 0 12px; }}
.note {{ font-size: 17px; line-height: 1.6; color: #333333; margin: 0 0 20px; }}
ul {{ list-style: none; padding: 0; margin: 0; display: grid; gap: 14px; }}
li {{ font-size: 24px; line-height: 1.45; padding: 16px 18px; border: 2px solid #111111; border-radius: 14px; background: #ffffff; }}
.hint {{ font-size: 20px; color: #333333; }}
footer {{ margin-top: 28px; font-size: 16px; color: #333333; }}
</style>
</head>
<body>
<main>
<p class="label">{html.escape(str(project.get("label") or "Easy-read draft"))} - review before publishing</p>
<h1>{title}</h1>
{list_html}
<footer>This page was drafted and exported locally on this machine. Check every line for accuracy before sharing.</footer>
</main>
</body></html>
"""


def sign_info() -> dict[str, Any]:
    return {
        "label": "Sign language avatar",
        "local_only": True,
        "available": False,
        "needs_local_sign_model": True,
        "note": ("Sign language avatar is unavailable: local sign-language avatar model not installed. No fake sign animation is produced."),
    }


def info() -> dict[str, Any]:
    return {
        "label": "Easy-read draft",
        "local_only": True,
        "llm_used": False,
        "note": (
            "Access Studio drafts easy-read lines with a deterministic local rule-based shortening "
            "pass (not an LLM) for you to review and edit, then exports an accessible HTML page "
            "with large text. No cloud service is called."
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
    page = Image.new("RGB", (width, height), (255, 255, 255))
    draw = ImageDraw.Draw(page)
    margin = 64
    y = 60

    def finish() -> None:
        draw.text(
            (margin, height - 34),
            "Easy-read draft - review before publishing - local rule-based shortening, not an LLM",
            font=_pdf_font(10),
            fill=(51, 51, 51),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (255, 255, 255))
        draw = ImageDraw.Draw(page)
        y = 60

    def lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int, step: int) -> None:
        nonlocal y
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y + step > height - 70:
                    new_page()
                draw.text((margin, y), line, font=font, fill=fill)
                y += step

    draw.text((margin, y), "EASY-READ DRAFT", font=_pdf_font(13), fill=(29, 78, 216))
    y += 24
    lines(str(project.get("title") or "Easy-read page"), _pdf_font(32), (17, 17, 17), wrap=32, step=40)
    y += 20
    big_font = _pdf_font(22)
    for line in project.get("lines") or []:
        text = str(line.get("text") or "").strip()
        if not text:
            continue
        wrapped = textwrap.wrap(text, width=38) or [""]
        box_h = len(wrapped) * 30 + 24
        if y + box_h > height - 70:
            new_page()
        draw.rounded_rectangle(
            (margin, y, width - margin, y + box_h),
            radius=14,
            outline=(17, 17, 17),
            width=2,
            fill=(255, 255, 255),
        )
        ty = y + 12
        for part in wrapped:
            draw.text((margin + 18, ty), part, font=big_font, fill=(17, 17, 17))
            ty += 30
        y += box_h + 16
    if not project.get("lines"):
        lines("No easy-read lines yet.", _pdf_font(20), (51, 51, 51), wrap=42, step=28)
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def export_json(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    return json.dumps(project, ensure_ascii=False, indent=2)


def _caption_timestamp(seconds: float, *, separator: str) -> str:
    millis = max(0, int(round(seconds * 1000)))
    hours, millis = divmod(millis, 3_600_000)
    minutes, millis = divmod(millis, 60_000)
    secs, millis = divmod(millis, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d}{separator}{millis:03d}"


def captions_text(settings: Settings, project_id: str, fmt: str = "vtt") -> str | None:
    """Deterministic timed captions from easy-read lines (VTT/SRT); no audio alignment is implied."""
    project = get_project(settings, project_id)
    if project is None:
        return None
    lines = [str(line.get("text") or "").strip() for line in project.get("lines") or []]
    lines = [line for line in lines if line]
    kind = (fmt or "vtt").strip().lower()
    separator = "," if kind == "srt" else "."
    chunks: list[str] = []
    if kind == "vtt":
        chunks.append("WEBVTT")
        chunks.append("")
    cursor = 0.0
    for index, line in enumerate(lines, start=1):
        duration = max(2.0, min(8.0, len(line) / 14.0 + 1.0))
        start = cursor
        end = cursor + duration
        cursor = end + 0.2
        if kind == "vtt":
            chunks.append(f"{_caption_timestamp(start, separator=separator)} --> {_caption_timestamp(end, separator=separator)}")
        else:
            chunks.append(str(index))
            chunks.append(f"{_caption_timestamp(start, separator=separator)} --> {_caption_timestamp(end, separator=separator)}")
        chunks.append(line)
        chunks.append("")
    return "\n".join(chunks).rstrip() + "\n"
