"""Choreo / Dance Studio: local-only dance routine sheets.

Routines keep ordered moves with counts under <AVATAR_HOME>/choreo/. Export is a self-contained
HTML or JSON routine sheet with cumulative counts and estimated timing from the tempo. Motion
transfer, AI dance video and Animate worker composition are not applied yet and are labelled
honestly. No cloud service is called.
"""

from __future__ import annotations

import html
import io
import json
import math
import os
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
    return settings.home / "choreo"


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


def create_project(
    settings: Settings,
    *,
    title: str,
    song_title: str = "",
    bpm: int = 100,
    style: str = "",
) -> dict[str, Any]:
    cleaned = _clean(title, 120)
    if not cleaned:
        raise ValueError("Routine title cannot be empty")
    try:
        tempo = int(bpm)
    except (TypeError, ValueError) as exc:
        raise ValueError("BPM must be a number between 40 and 240") from exc
    if tempo < 40 or tempo > 240:
        raise ValueError("BPM must be between 40 and 240")
    now = _now_iso()
    project_id = _new_id("cho")
    project: dict[str, Any] = {
        "id": project_id,
        "title": cleaned,
        "song_title": _clean(song_title, 120),
        "bpm": tempo,
        "style": _clean(style, 80),
        "moves": [],
        "notes": "",
        "scribe": None,
        "scan": None,
        "label": "Local routine sheet",
        "note": (
            "Local-only choreography sheet: moves and counts are yours. Motion transfer, AI dance "
            "video and Animate worker composition are not applied yet; export is a self-contained "
            "HTML/JSON routine sheet. No cloud service is called."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": f"/api/choreo/projects/{project_id}/page",
        "export_url": f"/api/choreo/projects/{project_id}/export?format=html",
        "json_url": f"/api/choreo/projects/{project_id}/export?format=json",
    }
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    song_title: str | None = None,
    bpm: int | None = None,
    style: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned = _clean(title, 120)
        if not cleaned:
            raise ValueError("Routine title cannot be empty")
        project["title"] = cleaned
    if song_title is not None:
        project["song_title"] = _clean(song_title, 120)
    if bpm is not None:
        try:
            tempo = int(bpm)
        except (TypeError, ValueError) as exc:
            raise ValueError("BPM must be a number between 40 and 240") from exc
        if tempo < 40 or tempo > 240:
            raise ValueError("BPM must be between 40 and 240")
        project["bpm"] = tempo
    if style is not None:
        project["style"] = _clean(style, 80)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    return True


def add_move(
    settings: Settings,
    project_id: str,
    *,
    name: str,
    counts: int = 8,
    instruction: str = "",
    formation: str = "",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned_name = _clean(name, 120)
    if not cleaned_name:
        raise ValueError("Move name cannot be empty")
    try:
        count_value = int(counts)
    except (TypeError, ValueError) as exc:
        raise ValueError("counts must be a whole number between 1 and 128") from exc
    if count_value < 1 or count_value > 128:
        raise ValueError("counts must be between 1 and 128")
    moves = project.get("moves") if isinstance(project.get("moves"), list) else []
    if len(moves) >= 200:
        raise ValueError("A routine can have at most 200 moves")
    move = {
        "id": _new_id("chm"),
        "order": len(moves) + 1,
        "name": cleaned_name,
        "counts": count_value,
        "instruction": _clean_multiline(instruction, 1000),
        "formation": _clean(formation, 160),
    }
    moves.append(move)
    project["moves"] = moves
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return move


def update_move(
    settings: Settings,
    project_id: str,
    move_id: str,
    *,
    name: str | None = None,
    counts: int | None = None,
    instruction: str | None = None,
    formation: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    moves = project.get("moves") if isinstance(project.get("moves"), list) else []
    move = next((item for item in moves if item.get("id") == move_id), None)
    if move is None:
        return None
    if name is not None:
        cleaned_name = _clean(name, 120)
        if not cleaned_name:
            raise ValueError("Move name cannot be empty")
        move["name"] = cleaned_name
    if counts is not None:
        try:
            count_value = int(counts)
        except (TypeError, ValueError) as exc:
            raise ValueError("counts must be a whole number between 1 and 128") from exc
        if count_value < 1 or count_value > 128:
            raise ValueError("counts must be between 1 and 128")
        move["counts"] = count_value
    if instruction is not None:
        move["instruction"] = _clean_multiline(instruction, 1000)
    if formation is not None:
        move["formation"] = _clean(formation, 160)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return move


def delete_move(settings: Settings, project_id: str, move_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    moves = project.get("moves") if isinstance(project.get("moves"), list) else []
    remaining = [item for item in moves if item.get("id") != move_id]
    if len(remaining) == len(moves):
        return False
    for index, item in enumerate(remaining):
        item["order"] = index + 1
    project["moves"] = remaining
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return True


def scribe_project(settings: Settings, project_id: str) -> dict[str, Any] | None:
    from avatar.services.wave2_light import scribe_analyze

    project = get_project(settings, project_id)
    if project is None:
        return None
    lines: list[str] = []
    for move in project.get("moves") or []:
        if not isinstance(move, dict):
            continue
        parts = [
            str(move.get("name") or "").strip(),
            str(move.get("instruction") or "").strip(),
            str(move.get("formation") or "").strip(),
        ]
        line = " - ".join(part for part in parts if part)
        if line:
            lines.append(line)
    if not lines:
        raise ValueError("Add moves with names or notes before labeling speakers")
    project["scribe"] = scribe_analyze("\n".join(lines))
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def analyze_mirror(
    settings: Settings,
    project_id: str,
    *,
    file_bytes: bytes,
    filename: str,
    media_type: str = "",
) -> dict[str, Any] | None:
    """Run the local Mirror motion check on an uploaded video/image and store the report."""
    from avatar.services import mirror as mirror_service

    project = get_project(settings, project_id)
    if project is None:
        return None
    report = mirror_service.analyze(settings, file_bytes=file_bytes, filename=filename, media_type=media_type)
    project["mirror"] = report
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def motion_transfer(
    settings: Settings,
    project_id: str,
    *,
    file_bytes: bytes,
    filename: str,
    media_type: str = "",
) -> dict[str, Any] | None:
    """Store a local reference-motion guide from frame-difference analysis (not skeletal transfer)."""
    from avatar.services import mirror as mirror_service
    from avatar.services import studio_video
    from avatar.services.local_worker import worker_base_url, worker_headers

    project = get_project(settings, project_id)
    if project is None:
        return None
    report = mirror_service.analyze(settings, file_bytes=file_bytes, filename=filename, media_type=media_type)
    pose_frames: list[list[dict[str, Any]]] = []
    pose_error = ""
    base_url = worker_base_url(settings)
    if base_url:
        import httpx

        try:
            with httpx.Client(timeout=max(120.0, float(settings.worker_timeout_seconds) * 2)) as client:
                response = client.post(
                    f"{base_url}/v1/pose/video",
                    files={"video": (filename or "clip.mp4", file_bytes, media_type or "video/mp4")},
                    headers=worker_headers(settings),
                )
            if response.status_code == 200:
                payload = response.json()
                if isinstance(payload, dict) and isinstance(payload.get("frames"), list):
                    pose_frames = payload["frames"]
            else:
                pose_error = f"pose worker returned HTTP {response.status_code}"
        except Exception as exc:
            pose_error = f"pose worker failed ({exc.__class__.__name__})"
    entry: dict[str, Any] = {
        "report": report,
        "label": "Local reference motion guide (frame-difference)",
        "note": "Uses local frame-difference motion analysis and local MediaPipe pose landmarks as a rehearsal guide; neural human video generation is not applied.",
        "pose_frames": len(pose_frames),
        "pose_error": pose_error,
        "created_at": _now_iso(),
    }
    if pose_frames:
        try:
            from avatar.services.animate import _encode_mp4

            width, height, fps = 640, 480, 8
            try:
                font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 20)
            except OSError:
                font = ImageFont.load_default()
            edges = [(11, 12), (11, 13), (13, 15), (12, 14), (14, 16), (11, 23), (12, 24), (23, 24), (23, 25), (25, 27), (24, 26), (26, 28)]
            frames: list[Image.Image] = []
            for frame_index, landmarks in enumerate(pose_frames):
                image = Image.new("RGB", (width, height), (16, 16, 28))
                draw = ImageDraw.Draw(image)
                if len(landmarks) >= 29:
                    points = [(int(float(p.get("x", 0)) * width), int(float(p.get("y", 0)) * height)) for p in landmarks]
                    for a, b in edges:
                        draw.line((points[a], points[b]), fill=(236, 72, 153), width=4)
                    for x, y in points:
                        draw.ellipse((x - 4, y - 4, x + 4, y + 4), fill=(255, 255, 255))
                draw.text((16, 14), f"Local skeletal motion transfer guide - frame {frame_index + 1}/{len(pose_frames)}", font=font, fill=(240, 220, 255))
                frames.extend([image] * 2)
            video_id = f"vid-{uuid.uuid4().hex[:10]}"
            directory = studio_video._root(settings)
            directory.mkdir(parents=True, exist_ok=True)
            target = directory / f"{video_id}.mp4"
            temp = directory / f".{video_id}.mp4.tmp"
            try:
                if _encode_mp4(settings, frames, fps, temp):
                    temp.replace(target)
                    entry["skeleton_video"] = {
                        "id": video_id,
                        "video_url": f"/api/studio-videos/{video_id}.mp4",
                        "bytes": target.stat().st_size,
                        "label": "Local 2D skeletal motion transfer guide (MediaPipe pose landmarks)",
                        "note": "Reference video pose landmarks retargeted onto a local 2D skeleton guide; not a neural photorealistic dance render.",
                    }
            finally:
                temp.unlink(missing_ok=True)
        except Exception as exc:
            entry["skeleton_error"] = str(exc)[:200]
    project["motion_transfer"] = entry
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def compose_animation(settings: Settings, project_id: str) -> dict[str, Any] | None:
    """Render a local slideshow MP4 of routine moves/timing."""
    from avatar.services import studio_video

    project = get_project(settings, project_id)
    if project is None:
        return None
    moves = sorted(
        [item for item in project.get("moves", []) if isinstance(item, dict)],
        key=lambda item: int(item.get("order") or 0),
    )
    if not moves:
        raise ValueError("Add moves before composing an Animate video")
    from avatar.services.animate import _encode_mp4

    width, height, fps = 960, 540, 10
    try:
        font_title = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 28)
        font_body = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 22)
    except OSError:
        font_title = ImageFont.load_default()
        font_body = font_title
    frames: list[Image.Image] = []
    for move_index, move in enumerate(moves):
        label = f"{move_index + 1}. {move.get('name') or 'Move'}"
        detail = " - ".join(
            part
            for part in (
                f"Counts: {move.get('counts')}" if move.get("counts") else "",
                f"Formation: {move.get('formation')}" if move.get("formation") else "",
                str(move.get("notes") or "").strip(),
            )
            if part
        )
        for frame_index in range(fps * 2):
            t = frame_index / max(1, fps)
            image = Image.new("RGB", (width, height), (22, 14, 30))
            draw = ImageDraw.Draw(image)
            draw.rectangle((0, 0, width, 10), fill=(236, 72, 153))
            draw.text((32, 24), f"{project.get('title') or 'Routine'} - {label}", font=font_title, fill=(255, 235, 248))
            draw.text((32, 66), detail[:90], font=font_body, fill=(230, 190, 220))
            cx, cy = width // 2, 300
            bob = 14 * math.sin(t * math.pi * 2)
            sway = 24 * math.sin(t * math.pi * 2 + move_index)
            hip = (cx, cy + 60 + bob)
            neck = (cx + sway * 0.3, cy - 40 + bob)
            head = (neck[0], neck[1] - 34)
            draw.ellipse((head[0] - 22, head[1] - 22, head[0] + 22, head[1] + 22), outline=(255, 235, 248), width=5)
            draw.line((neck, hip), fill=(255, 235, 248), width=6)
            left_arm = (neck[0] - 80 - sway, neck[1] + 50 * math.cos(t * math.pi * 2))
            right_arm = (neck[0] + 80 + sway, neck[1] + 50 * math.sin(t * math.pi * 2))
            draw.line((neck, left_arm), fill=(236, 72, 153), width=6)
            draw.line((neck, right_arm), fill=(236, 72, 153), width=6)
            left_leg = (hip[0] - 54, hip[1] + 90 + 20 * math.sin(t * math.pi * 2))
            right_leg = (hip[0] + 54, hip[1] + 90 - 20 * math.sin(t * math.pi * 2))
            draw.line((hip, left_leg), fill=(167, 139, 250), width=6)
            draw.line((hip, right_leg), fill=(167, 139, 250), width=6)
            draw.text((32, height - 32), "Local procedural 2D skeleton animation (Pillow + ffmpeg)", font=font_body, fill=(200, 170, 210))
            frames.append(image)
    video_id = f"vid-{uuid.uuid4().hex[:10]}"
    directory = studio_video._root(settings)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{video_id}.mp4"
    temp = directory / f".{video_id}.mp4.tmp"
    try:
        if not _encode_mp4(settings, frames, fps, temp):
            raise ValueError("Local ffmpeg is needed to render a choreo animation")
        temp.replace(target)
    finally:
        temp.unlink(missing_ok=True)
    video = {
        "id": video_id,
        "filename": f"{video_id}.mp4",
        "bytes": target.stat().st_size,
        "seconds": round(len(moves) * 2.0, 1),
        "video_url": f"/api/studio-videos/{video_id}.mp4",
        "label": "Local procedural 2D skeleton choreo animation",
        "generator": "local-stick-figure",
        "note": "Local procedural 2D stick-figure animation driven by move timing/mood, rendered with Pillow + ffmpeg; not neural AI dance video or skeletal motion capture.",
    }
    project["animation"] = video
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


def timeline(project: dict[str, Any]) -> list[dict[str, Any]]:
    bpm = max(1, int(project.get("bpm") or 100))
    cursor = 0
    rows: list[dict[str, Any]] = []
    for move in project.get("moves") or []:
        counts = int(move.get("counts") or 0)
        start_count = cursor
        cursor += counts
        rows.append(
            {
                **move,
                "start_count": start_count,
                "end_count": cursor,
                "start_seconds": round(start_count * 60.0 / bpm, 2),
                "end_seconds": round(cursor * 60.0 / bpm, 2),
            }
        )
    return rows


def export_html(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    esc = html.escape
    rows: list[str] = []
    for row in timeline(project):
        formation = esc(str(row.get("formation") or ""))
        instruction = esc(str(row.get("instruction") or "")).replace("\n", "<br />")
        rows.append(
            "<tr>"
            f"<td>{row['order']}</td>"
            f'<td class="counts">{row["start_count"]}–{row["end_count"]}</td>'
            f'<td class="time">{row["start_seconds"]:.1f}s–{row["end_seconds"]:.1f}s</td>'
            f"<td><strong>{esc(str(row.get('name') or ''))}</strong>"
            + (f'<div class="formation">Formation: {formation}</div>' if formation else "")
            + (f'<div class="notes">{instruction}</div>' if instruction else "")
            + "</td></tr>"
        )
    table = (
        "<table><thead><tr><th>#</th><th>Counts</th><th>Time</th><th>Move</th></tr></thead><tbody>" + "".join(rows) + "</tbody></table>"
        if rows
        else '<p class="hint">No moves yet. Add moves in Choreo Studio.</p>'
    )
    total_counts = sum(int(m.get("counts") or 0) for m in project.get("moves") or [])
    bpm = int(project.get("bpm") or 100)
    total_seconds = round(total_counts * 60.0 / max(1, bpm), 2)
    return f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{esc(str(project.get("title") or "Routine"))} - Routine sheet</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 24px; background: #fff7fb; color: #2a1824; }}
h1 {{ margin: 0 0 4px; font-size: 26px; }}
.meta {{ color: #7a5568; font-size: 13px; margin: 0 0 14px; }}
table {{ border-collapse: collapse; width: 100%; max-width: 920px; background: #fff; border: 1px solid #f0dbe6; border-radius: 12px; overflow: hidden; }}
th, td {{ text-align: left; padding: 9px 12px; border-bottom: 1px solid #f5e6ee; vertical-align: top; font-size: 13px; }}
th {{ color: #b83280; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; }}
td.counts, td.time {{ white-space: nowrap; font-variant-numeric: tabular-nums; color: #8a3d69; }}
.formation {{ margin-top: 4px; font-size: 12px; color: #7a5568; }}
.notes {{ margin-top: 4px; font-size: 12px; color: #5d4453; line-height: 1.45; }}
.hint {{ color: #7a5568; font-size: 13px; }}
footer {{ margin-top: 18px; color: #7a5568; font-size: 11px; max-width: 920px; }}
</style></head>
<body>
<p class="meta">Routine sheet - local export on {esc(_now_iso())}</p>
<h1>{esc(str(project.get("title") or "Routine"))}</h1>
<p class="meta">{esc(str(project.get("song_title") or "No song set"))} · {bpm} BPM · {len(project.get("moves") or [])} move(s) · {total_counts} counts · ~{total_seconds:.1f}s{(" · " + esc(str(project.get("style") or ""))) if project.get("style") else ""}</p>
{table}
<footer>Motion transfer, AI dance video and Animate worker composition are not applied yet. Review counts and formations before rehearsing.</footer>
</body></html>
"""


def info() -> dict[str, Any]:
    return {
        "label": "Local routine sheet",
        "local_only": True,
        "motion_transfer_available": True,
        "animate_composition_available": True,
        "note": (
            "Choreo Studio builds a local routine sheet with counts and estimated timing from "
            "BPM and exports HTML/JSON. Motion transfer, AI dance video and Animate worker "
            "composition are not applied yet. No cloud service is called."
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
    page = Image.new("RGB", (width, height), (255, 247, 251))
    draw = ImageDraw.Draw(page)
    margin = 56
    y = 60

    def finish() -> None:
        draw.text(
            (margin, height - 34),
            "Routine sheet - motion transfer, AI dance video and Animate composition are not applied yet",
            font=_pdf_font(10),
            fill=(122, 85, 104),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (255, 247, 251))
        draw = ImageDraw.Draw(page)
        y = 60

    def lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int = 82, step: int = 19) -> None:
        nonlocal y
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y + step > height - 70:
                    new_page()
                draw.text((margin, y), line, font=font, fill=fill)
                y += step

    draw.text((margin, y), "ROUTINE SHEET", font=_pdf_font(12), fill=(184, 50, 128))
    y += 24
    lines(str(project.get("title") or "Routine"), _pdf_font(28), (42, 24, 36), wrap=42, step=34)
    y += 4
    bpm = int(project.get("bpm") or 100)
    total_counts = sum(int(m.get("counts") or 0) for m in project.get("moves") or [])
    total_seconds = round(total_counts * 60.0 / max(1, bpm), 2)
    meta = (
        f"{project.get('song_title') or 'No song set'} - {bpm} BPM - {len(project.get('moves') or [])} move(s) - {total_counts} counts - ~{total_seconds:.1f}s"
    )
    lines(meta, _pdf_font(12), (122, 85, 104))
    y += 12
    rows = timeline(project)
    if not rows:
        lines("No moves yet. Add moves in Choreo Studio.", _pdf_font(13), (122, 85, 104))
    for row in rows:
        counts_text = f"{row['start_count']}-{row['end_count']} counts"
        time_text = f"{row['start_seconds']:.1f}s-{row['end_seconds']:.1f}s"
        block = f"{row['order']}. {row.get('name') or ''}"
        if y + 66 > height - 70:
            new_page()
        draw.text((margin, y), block[:70], font=_pdf_font(16), fill=(42, 24, 36))
        y += 24
        draw.text(
            (margin, y),
            f"{counts_text}   |   {time_text}",
            font=_pdf_font(12),
            fill=(184, 50, 128),
        )
        y += 20
        if row.get("formation"):
            lines(f"Formation: {row.get('formation')}", _pdf_font(11), (122, 85, 104))
        if row.get("instruction"):
            lines(str(row.get("instruction") or ""), _pdf_font(12), (93, 68, 83))
        y += 14
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()
