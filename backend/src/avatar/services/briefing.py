"""Briefing / Meeting Intelligence Studio: local-only transcript briefing extractor.

Projects keep a pasted transcript or notes under <AVATAR_HOME>/briefing/. "Analyze locally" is a
deterministic rule-based extractor (summary lines, decisions, action items, open questions) with
honest labels; it is not an LLM summary and makes no cloud calls. Exports are self-contained HTML
or JSON briefing packs.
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

DECISION_RE = re.compile(r"\b(decision|decided|agree(?:d)?|approve(?:d)?|resolved|conclusion|sign[- ]?off)\b", re.I)
ACTION_RE = re.compile(
    r"\b(action|to[- ]?do|todo|will\b|need to|needs to|follow[- ]?up|next step|"
    r"assign(?:ed)?|owner|deadline|by (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b",
    re.I,
)
QUESTION_START_RE = re.compile(r"^(who|what|when|where|why|how|is|are|do|does|did|can|could|should)\b", re.I)


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "briefing"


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


def _lines(transcript: str) -> list[str]:
    raw = _clean_multiline(transcript, 40000)
    parts: list[str] = []
    for line in raw.split("\n"):
        stripped = line.strip(" -\t")
        if not stripped:
            continue
        sentences = re.split(r"(?<=[.!?])\s+", stripped)
        for sentence in sentences:
            cleaned = sentence.strip()
            if cleaned:
                parts.append(cleaned[:500])
    return parts


def analyze_text(transcript: str) -> dict[str, Any]:
    lines = _lines(transcript)
    if not lines:
        return {
            "summary": [],
            "decisions": [],
            "actions": [],
            "questions": [],
            "line_count": 0,
            "method": "rule-based-local",
            "label": "Basic local extractor",
        }

    def unique(matches: list[str], limit: int = 20) -> list[str]:
        seen: set[str] = set()
        out: list[str] = []
        for item in matches:
            key = item.lower()
            if key not in seen:
                seen.add(key)
                out.append(item[:400])
            if len(out) >= limit:
                break
        return out

    decisions = unique([line for line in lines if DECISION_RE.search(line)])
    actions = unique([line for line in lines if ACTION_RE.search(line)])
    questions = unique([line for line in lines if line.endswith("?") or QUESTION_START_RE.match(line)])
    summary = unique([line for line in lines if len(line) >= 20], limit=3) or lines[:3]
    return {
        "summary": summary,
        "decisions": decisions,
        "actions": actions,
        "questions": questions,
        "line_count": len(lines),
        "method": "rule-based-local",
        "label": "Basic local extractor",
    }


def create_project(
    settings: Settings,
    *,
    title: str,
    transcript: str = "",
    source_label: str = "",
) -> dict[str, Any]:
    cleaned = _clean(title, 120)
    if not cleaned:
        raise ValueError("Title cannot be empty")
    now = _now_iso()
    project_id = _new_id("brf")
    project: dict[str, Any] = {
        "id": project_id,
        "title": cleaned,
        "source_label": _clean(source_label, 120),
        "transcript": _clean_multiline(transcript, 40000),
        "analysis": None,
        "scribe": None,
        "scan": None,
        "label": "Local briefing",
        "note": (
            "Local-only briefing: extractor is a deterministic rule-based pass over your pasted "
            "transcript (summary lines, decisions, action items, questions). It is not an LLM "
            "summary and makes no cloud calls."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": f"/api/briefing/projects/{project_id}/page",
        "export_url": f"/api/briefing/projects/{project_id}/export?format=html",
        "json_url": f"/api/briefing/projects/{project_id}/export?format=json",
    }
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    source_label: str | None = None,
    transcript: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Title cannot be empty")
        project["title"] = cleaned
    if source_label is not None:
        project["source_label"] = _clean(source_label, 120)
    if transcript is not None:
        cleaned_transcript = _clean_multiline(transcript, 40000)
        if cleaned_transcript != str(project.get("transcript") or ""):
            project["transcript"] = cleaned_transcript
            project["analysis"] = None
            project["scribe"] = None
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    return True


def run_analysis(settings: Settings, project_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    transcript = str(project.get("transcript") or "")
    if not transcript.strip():
        raise ValueError("Paste a transcript or meeting notes before analyzing")
    project["analysis"] = analyze_text(transcript)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def scribe_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scribe_analyze

    project = get_project(settings, project_id)
    if project is None:
        return None
    transcript = str(project.get("transcript") or "")
    if not transcript.strip():
        raise ValueError("Paste a transcript or meeting notes before labeling speakers")
    project["scribe"] = scribe_analyze(transcript)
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
    text = _clean_multiline(str(result.get("text") or ""), 40000)
    if not text:
        raise ValueError("No readable text found in this document")
    if replace or not str(project.get("transcript") or "").strip():
        project["transcript"] = text
        project["analysis"] = None
        project["scribe"] = None
    if not str(project.get("source_label") or "").strip():
        project["source_label"] = Path(filename or "Scanned document").stem[:120] or "Scanned document"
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


def _list_html(title: str, items: list[str], empty: str) -> str:
    if not items:
        return f'<p class="empty">{html.escape(empty)}</p>'
    lis = "".join(f"<li>{html.escape(item)}</li>" for item in items)
    return f"<h3>{html.escape(title)}</h3><ul>{lis}</ul>"


def export_html(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    analysis = project.get("analysis") or analyze_text(str(project.get("transcript") or ""))
    title = html.escape(str(project.get("title") or "Briefing"))
    source = html.escape(str(project.get("source_label") or ""))
    body = (
        _list_html("Summary lines", analysis.get("summary") or [], "No lines.")
        + _list_html("Decisions", analysis.get("decisions") or [], "No decisions detected.")
        + _list_html("Action items", analysis.get("actions") or [], "No action items detected.")
        + _list_html("Open questions", analysis.get("questions") or [], "No questions detected.")
    )
    return f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} - Briefing</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 24px; background: #f4f6fb; color: #1a2233; }}
h1 {{ margin: 0 0 4px; font-size: 26px; }}
h3 {{ margin: 18px 0 6px; font-size: 16px; }}
.meta {{ color: #5b6678; font-size: 13px; margin: 0 0 12px; }}
ul {{ margin: 0; padding-left: 20px; }}
li {{ margin: 4px 0; line-height: 1.45; }}
.empty {{ color: #6b7688; font-size: 13px; }}
footer {{ margin-top: 20px; color: #6b7688; font-size: 11px; }}
</style></head>
<body>
<p class="meta">Local briefing - {html.escape(str(analysis.get("label") or "Basic local extractor"))} - not an LLM summary</p>
<h1>{title}</h1>
<p class="meta">{("Source: " + source + " - ") if source else ""}{analysis.get("line_count", 0)} transcript line(s)</p>
{body}
<footer>Exported locally on {html.escape(_now_iso())}; no cloud calls.</footer>
</body></html>
"""


def info() -> dict[str, Any]:
    return {
        "label": "Local briefing",
        "extractor_label": "Basic local extractor",
        "local_only": True,
        "llm_used": False,
        "note": (
            "Briefing Studio extracts summary lines, decisions, actions and questions with a "
            "deterministic local rule-based pass, not an LLM. No cloud service is called."
        ),
    }


def render_summary_video(settings: Settings, project_id: str, *, voice: Any = None) -> dict[str, Any] | None:
    """Render a local summary slideshow MP4 from the deterministic briefing analysis."""
    from avatar.services import studio_video

    project = get_project(settings, project_id)
    if project is None:
        return None
    analysis = project.get("analysis") if isinstance(project.get("analysis"), dict) else {}
    if not analysis:
        raise ValueError("Analyze the transcript before rendering a summary video")

    def lines(value: Any) -> str:
        if isinstance(value, list):
            parts = []
            for item in value[:8]:
                if isinstance(item, dict):
                    parts.append(str(item.get("text") or item.get("title") or item.get("summary") or item))
                else:
                    parts.append(str(item))
            return "\n".join(parts)
        return str(value or "")

    slides = [
        {"heading": "Summary", "body": lines(analysis.get("summary") or analysis.get("summary_lines") or project.get("transcript", "")[:400])},
        {"heading": "Decisions", "body": lines(analysis.get("decisions")) or "No decisions extracted."},
        {"heading": "Action items", "body": lines(analysis.get("actions") or analysis.get("action_items")) or "No action items extracted."},
        {"heading": "Questions", "body": lines(analysis.get("questions")) or "No questions extracted."},
    ]
    script = f"{project.get('title') or 'Briefing'}. " + " ".join(f"{slide['heading']}: {slide['body']}" for slide in slides)[:4000]
    if voice is not None and bool(getattr(voice, "configured", True)):
        try:
            video = studio_video.render_talking_presenter(
                settings,
                voice=voice,
                text=script,
                title=str(project.get("title") or "Briefing"),
            )
            project["summary_video"] = video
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
        title=f"{project.get('title') or 'Briefing'} - summary",
        slides=slides,
        accent="#38bdf8",
        audio_bytes=wav,
    )
    video["label"] = "Local voiced briefing summary video" if video.get("voiced") else "Local briefing summary storyboard video"
    video["note"] = (
        "Local slideshow video of deterministic briefing analysis rendered with Pillow + ffmpeg; synthetic local TTS narration may be muxed in. "
        "Not a talking-head persona video."
    )
    project["summary_video"] = video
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
    analysis = project.get("analysis") or analyze_text(str(project.get("transcript") or ""))
    width, height = 900, 1200
    pages: list[Image.Image] = []
    page = Image.new("RGB", (width, height), (246, 248, 252))
    draw = ImageDraw.Draw(page)
    margin = 56
    y = 64

    def finish() -> None:
        draw.text(
            (margin, height - 34),
            "Local briefing - rule-based extractor, not an LLM - review before sharing",
            font=_pdf_font(10),
            fill=(107, 118, 136),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (246, 248, 252))
        draw = ImageDraw.Draw(page)
        y = 64

    def lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int = 86) -> None:
        nonlocal y
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y > height - 70:
                    new_page()
                draw.text((margin, y), line, font=font, fill=fill)
                y += 23 if getattr(font, "size", 12) >= 14 else 19

    lines(str(project.get("title") or "Briefing"), _pdf_font(26), (27, 34, 51), wrap=46)
    y += 4
    source = str(project.get("source_label") or "")
    meta = (f"Source: {source} - " if source else "") + (f"{analysis.get('line_count', 0)} transcript line(s)")
    lines(meta, _pdf_font(12), (91, 102, 120))
    lines(
        f"Extractor: {analysis.get('label') or 'Basic local extractor'} ({analysis.get('method')})",
        _pdf_font(11),
        (107, 118, 136),
    )
    y += 14
    sections = [
        ("Summary lines", analysis.get("summary") or []),
        ("Decisions", analysis.get("decisions") or []),
        ("Action items", analysis.get("actions") or []),
        ("Open questions", analysis.get("questions") or []),
    ]
    for heading, items in sections:
        if y > height - 110:
            new_page()
        draw.text((margin, y), heading.upper(), font=_pdf_font(15), fill=(36, 71, 184))
        y += 26
        if not items:
            lines("None detected.", _pdf_font(12), (107, 118, 136))
        for item in items:
            lines(f"- {item}", _pdf_font(12), (33, 41, 56), wrap=82)
        y += 12
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def transcribe_into_project(
    settings: Settings,
    project_id: str,
    *,
    audio_bytes: bytes,
    filename: str,
    media_type: str,
    voice: Any,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if not audio_bytes:
        raise ValueError("Audio or video upload is empty")
    result = voice.transcribe(audio_bytes, filename=filename, content_type=media_type)
    text = " ".join(str(result.get("text") or "").split())
    if not text:
        raise ValueError("No speech was recognized in the uploaded media")
    project["transcript"] = text[:40000]
    if not str(project.get("source_label") or "").strip():
        project["source_label"] = Path(filename or "Uploaded media").stem[:120] or "Uploaded media"
    project["analysis"] = None
    project["scribe"] = None
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def export_markdown(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    title = str(project.get("title") or "Briefing")
    source_label = str(project.get("source_label") or "Local transcript")
    lines = [
        f"# {title}",
        "",
        f"- Source: {source_label}",
        f"- Label: {project.get('label') or 'Local briefing'}",
        "",
    ]
    analysis = project.get("analysis")
    if isinstance(analysis, dict):
        lines.append(
            f"_{analysis.get('label') or 'Basic local extractor'} - {analysis.get('line_count') or 0} line(s) - {analysis.get('method') or 'rule-based-local'}_"
        )
        lines.append("")
        for heading, key in (
            ("Summary lines", "summary"),
            ("Decisions", "decisions"),
            ("Action items", "actions"),
            ("Open questions", "questions"),
        ):
            lines.append(f"## {heading}")
            lines.append("")
            items = analysis.get(key) or []
            if items:
                lines.extend(f"- {item}" for item in items)
            else:
                lines.append("_None detected._")
            lines.append("")
    else:
        lines.extend(["_Not analyzed yet. Run the local rule-based pass._", ""])
    lines.extend(
        [
            "## Transcript",
            "",
            str(project.get("transcript") or "(no transcript)"),
            "",
            "---",
            "Extractor is deterministic and rule-based (not an LLM); no cloud calls.",
            "",
        ]
    )
    return "\n".join(lines)
