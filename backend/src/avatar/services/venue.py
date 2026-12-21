"""Immersive Venue / Space Studio: local-only guided walkthrough pages.

Venues keep ordered spots under <AVATAR_HOME>/venue/. Spot images reuse Imagine (local worker or
deterministic Pillow demo) and are labelled AI-generated. Export is a self-contained HTML
walkthrough with Previous/Next navigation and an accessible text version. True 360 capture and a
VR viewer are not applied yet and are labelled honestly. No cloud service is called.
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
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from avatar.config import Settings
from avatar.services import imagine as imagine_service

STYLES = [
    {"id": "cinematic", "title": "Cinematic"},
    {"id": "watercolor", "title": "Watercolor"},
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
    return settings.home / "venue"


def _projects_path(settings: Settings) -> Path:
    return _root(settings) / "projects.json"


def _narration_dir(settings: Settings) -> Path:
    return _root(settings) / "narration"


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
    place: str = "",
    intro: str = "",
    access_note: str = "",
    style: str = "cinematic",
) -> dict[str, Any]:
    cleaned = _clean(title, 120)
    if not cleaned:
        raise ValueError("Title cannot be empty")
    style_id = _validate_style(style)
    now = _now_iso()
    project_id = _new_id("ven")
    project: dict[str, Any] = {
        "id": project_id,
        "title": cleaned,
        "place": _clean(place, 160),
        "intro": _clean_multiline(intro, 1200),
        "access_note": _clean_multiline(access_note, 1200),
        "style": style_id,
        "spots": [],
        "scan": None,
        "label": "Local venue walkthrough",
        "note": (
            "Local-only venue walkthrough: spots and captions are yours, spot images use the "
            "local Imagine service and are labelled AI-generated. True 360 capture and a VR "
            "viewer are not applied yet; an accessible text version is included. No cloud "
            "service is called."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": f"/api/venue/projects/{project_id}/page",
        "export_url": f"/api/venue/projects/{project_id}/export?format=html",
    }
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    place: str | None = None,
    intro: str | None = None,
    access_note: str | None = None,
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
    if place is not None:
        project["place"] = _clean(place, 160)
    if intro is not None:
        project["intro"] = _clean_multiline(intro, 1200)
    if access_note is not None:
        project["access_note"] = _clean_multiline(access_note, 1200)
    if style is not None:
        project["style"] = _validate_style(style)
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    target = next((item for item in items if item.get("id") == project_id), None)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    if target is not None:
        for spot in target.get("spots", []):
            name = str(spot.get("narration_filename") or "")
            if name:
                (_narration_dir(settings) / name).unlink(missing_ok=True)
    return True


def set_ambience(
    settings: Settings,
    project_id: str,
    *,
    sound_id: str = "",
    spot_id: str = "",
) -> dict[str, Any] | None:
    """Attach a local Sound clip as project or per-spot ambience; empty sound_id clears it."""
    from avatar.services import sound as sound_service

    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned_spot = str(spot_id or "").strip()
    target: dict[str, Any] = project
    if cleaned_spot:
        spots = project.get("spots") if isinstance(project.get("spots"), list) else []
        spot = next((item for item in spots if item.get("id") == cleaned_spot), None)
        if spot is None:
            raise KeyError("Spot not found")
        target = spot
    cleaned = str(sound_id or "").strip()
    snapshot: dict[str, Any] | None = None
    if cleaned:
        try:
            snapshot = sound_service.clip_snapshot(settings, cleaned)
        except KeyError as exc:
            raise ValueError("Sound clip not found") from exc
    target["ambience"] = snapshot
    target["ambience_sound_id"] = snapshot["id"] if snapshot else ""
    target["ambience_title"] = snapshot["title"] if snapshot else ""
    target["ambience_audio_url"] = snapshot["audio_url"] if snapshot else ""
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
    text = _clean_multiline(str(result.get("text") or ""), 20000)
    if not text:
        raise ValueError("No readable text found in this document")
    if replace or not str(project.get("intro") or "").strip():
        project["intro"] = _clean_multiline(text, 1200)
    project["scan"] = {
        "filename": result.get("filename", ""),
        "source": result.get("source", ""),
        "text": text[:20000],
        "chars": result.get("chars", 0),
        "words": result.get("words", 0),
        "tables": result.get("tables", []),
        "label": result.get("label", "Local document scan"),
        "note": result.get("note", ""),
        "created_at": result.get("created_at", ""),
    }
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def add_spot(
    settings: Settings,
    project_id: str,
    *,
    title: str,
    caption: str = "",
    prompt: str = "",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned_title = _clean(title, 120)
    if not cleaned_title:
        raise ValueError("Spot title cannot be empty")
    spots = project.get("spots") if isinstance(project.get("spots"), list) else []
    if len(spots) >= 60:
        raise ValueError("A venue can have at most 60 spots")
    order = len(spots) + 1
    spot = {
        "id": _new_id("vsp"),
        "order": order,
        "title": cleaned_title,
        "caption": _clean_multiline(caption, 600),
        "prompt": _clean(prompt, 400) or f"{project.get('title', 'Venue')}, spot {order}",
        "image_id": "",
        "image_url": "",
        "image_generator": "",
        "narration_ready": False,
        "narration_filename": "",
        "narration_url": "",
        "narration_bytes": 0,
        "narration_duration_seconds": 0.0,
        "narration_rendered_at": "",
        "narration_note": "",
        "narration_label": "Synthetic narration",
    }
    spots.append(spot)
    project["spots"] = spots
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return spot


def update_spot(
    settings: Settings,
    project_id: str,
    spot_id: str,
    *,
    title: str | None = None,
    caption: str | None = None,
    prompt: str | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    spots = project.get("spots") if isinstance(project.get("spots"), list) else []
    spot = next((item for item in spots if item.get("id") == spot_id), None)
    if spot is None:
        return None
    audio_changed = False
    if title is not None:
        cleaned_title = _clean(title, 120)
        if not cleaned_title:
            raise ValueError("Spot title cannot be empty")
        if cleaned_title != str(spot.get("title") or ""):
            audio_changed = True
        spot["title"] = cleaned_title
    if caption is not None:
        cleaned_caption = _clean_multiline(caption, 600)
        if cleaned_caption != str(spot.get("caption") or ""):
            audio_changed = True
        spot["caption"] = cleaned_caption
    if prompt is not None:
        cleaned_prompt = _clean(prompt, 400)
        if not cleaned_prompt:
            raise ValueError("Spot prompt cannot be empty")
        spot["prompt"] = cleaned_prompt
    if audio_changed and spot.get("narration_ready"):
        old_name = str(spot.get("narration_filename") or "")
        if old_name:
            (_narration_dir(settings) / old_name).unlink(missing_ok=True)
        spot.update(
            {
                "narration_ready": False,
                "narration_filename": "",
                "narration_url": "",
                "narration_bytes": 0,
                "narration_duration_seconds": 0.0,
                "narration_rendered_at": "",
                "narration_note": "",
                "narration_label": "Synthetic narration",
            }
        )
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return spot


def delete_spot(settings: Settings, project_id: str, spot_id: str) -> bool:
    project = get_project(settings, project_id)
    if project is None:
        return False
    spots = project.get("spots") if isinstance(project.get("spots"), list) else []
    target = next((item for item in spots if item.get("id") == spot_id), None)
    remaining = [item for item in spots if item.get("id") != spot_id]
    if len(remaining) == len(spots):
        return False
    for index, item in enumerate(remaining):
        item["order"] = index + 1
    project["spots"] = remaining
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    if target is not None:
        name = str(target.get("narration_filename") or "")
        if name:
            (_narration_dir(settings) / name).unlink(missing_ok=True)
    return True


def generate_spot_image(settings: Settings, project_id: str, spot_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    spots = project.get("spots") if isinstance(project.get("spots"), list) else []
    spot = next((item for item in spots if item.get("id") == spot_id), None)
    if spot is None:
        return None
    style = str(project.get("style") or "cinematic")
    if style not in STYLE_IDS:
        style = "cinematic"
    image = imagine_service.generate_image(
        settings,
        prompt=_clean(str(spot.get("prompt") or ""), 400) or "Venue walkthrough view",
        style=style,
        aspect="16:9",
    )
    spot["image_id"] = image["id"]
    spot["image_url"] = image["image_url"]
    spot["image_generator"] = image["generator"]
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return spot


def _wav_duration(data: bytes) -> float:
    try:
        with wave.open(io.BytesIO(data), "rb") as reader:
            rate = reader.getframerate()
            return round(reader.getnframes() / float(rate), 2) if rate else 0.0
    except Exception:
        return 0.0


def render_spot_narration(
    settings: Settings,
    project_id: str,
    spot_id: str,
    *,
    voice: Any,
    language: str = "en",
    voice_id: str = "default",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    spots = project.get("spots") if isinstance(project.get("spots"), list) else []
    spot = next((item for item in spots if item.get("id") == spot_id), None)
    if spot is None:
        return None
    title = _clean(str(spot.get("title") or ""), 120)
    caption = _clean_multiline(str(spot.get("caption") or ""), 600)
    text = f"{title}. {caption}".strip() if caption else title
    if not text:
        raise ValueError("Add a title or caption before generating narration")
    wav = voice.synthesize(text, language=language or "en", voice_id=voice_id or "default")
    if not wav:
        raise ValueError("Local TTS returned no audio")
    directory = _narration_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    filename = f"{project_id}-{spot_id}-narration.wav"
    target = directory / filename
    temp = directory / f".{filename}.tmp"
    try:
        temp.write_bytes(wav)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    old_name = str(spot.get("narration_filename") or "")
    spot.update(
        {
            "narration_ready": True,
            "narration_filename": filename,
            "narration_url": (f"/api/venue/projects/{project_id}/spots/{spot_id}/narration"),
            "narration_bytes": len(wav),
            "narration_duration_seconds": _wav_duration(wav),
            "narration_rendered_at": _now_iso(),
            "narration_note": ("Synthetic narration generated locally with TTS from this spot's caption. Labelled synthetic wherever it appears."),
            "narration_label": "Synthetic narration",
        }
    )
    if old_name and old_name != filename:
        (directory / old_name).unlink(missing_ok=True)
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return spot


def narration_path(settings: Settings, project_id: str, spot_id: str) -> Path:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    spot = next((item for item in project.get("spots", []) if item.get("id") == spot_id), None)
    if spot is None or not spot.get("narration_ready"):
        raise KeyError("Narration not found")
    path = _narration_dir(settings) / str(spot.get("narration_filename") or "")
    if not path.is_file():
        raise KeyError("Narration not found")
    return path


def _narration_b64(settings: Settings, spot: dict[str, Any]) -> str | None:
    name = str(spot.get("narration_filename") or "")
    if not name or not spot.get("narration_ready"):
        return None
    try:
        return base64.b64encode((_narration_dir(settings) / name).read_bytes()).decode("ascii")
    except Exception:
        return None


def _panorama_dir(settings: Settings) -> Path:
    return _root(settings) / "panoramas"


def set_spot_panorama(
    settings: Settings,
    project_id: str,
    spot_id: str,
    *,
    file_bytes: bytes,
    filename: str = "panorama.png",
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    spots = project.get("spots") if isinstance(project.get("spots"), list) else []
    spot = next((item for item in spots if item.get("id") == spot_id), None)
    if spot is None:
        return None
    if not file_bytes:
        raise ValueError("Panorama image is empty")
    try:
        with Image.open(io.BytesIO(file_bytes)) as source:
            source.load()
            image = source.convert("RGB")
    except Exception as exc:
        raise ValueError("Panorama is not a readable image") from exc
    width, height = image.size
    if width < 512 or height < 256:
        raise ValueError("Panorama must be at least 512x256 pixels")
    if width / float(height) < 1.5:
        raise ValueError("Panorama should be a wide 2:1 equirectangular image")
    directory = _panorama_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    name = f"{project_id}-{spot_id}-panorama.png"
    target = directory / name
    temp = directory / f".{name}.tmp"
    try:
        image.save(temp, format="PNG")
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    old_name = str(spot.get("panorama_filename") or "")
    if old_name and old_name != name:
        (directory / old_name).unlink(missing_ok=True)
    spot.update(
        {
            "panorama_filename": name,
            "panorama_url": f"/api/venue/projects/{project_id}/spots/{spot_id}/panorama",
            "panorama_width": width,
            "panorama_height": height,
            "panorama_label": "Equirectangular 360 panorama",
            "panorama_note": "Local 2:1 equirectangular panorama uploaded by you; rendered with a local WebGL sphere viewer and optional stereo split preview; no cloud viewer.",
            "panorama_uploaded_at": _now_iso(),
        }
    )
    project["updated_at"] = _now_iso()
    _replace(settings, project)
    return spot


def capture_panorama(
    settings: Settings,
    project_id: str,
    spot_id: str,
    *,
    photos: list[bytes],
) -> dict[str, Any] | None:
    """Stitch overlapping local photos into a 2:1 panorama through the local worker."""
    project = get_project(settings, project_id)
    if project is None:
        return None
    if len(photos) < 2:
        raise ValueError("Upload at least two overlapping photos for 360 capture")
    if len(photos) > 8:
        raise ValueError("Upload up to 8 photos for 360 capture")
    from avatar.services.local_worker import worker_base_url, worker_headers

    base_url = worker_base_url(settings)
    if not base_url:
        raise ValueError("Local worker is not configured for panorama stitching")
    import httpx

    files = [("photos", (f"view{index + 1}.png", data, "image/png")) for index, data in enumerate(photos)]
    try:
        with httpx.Client(timeout=max(120.0, float(settings.worker_timeout_seconds) * 2)) as client:
            response = client.post(f"{base_url}/v1/stitch", files=files, headers=worker_headers(settings))
    except httpx.HTTPError as exc:
        raise ValueError(f"Local stitch worker is unreachable ({exc.__class__.__name__})") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise ValueError(detail or f"Local stitch worker returned HTTP {response.status_code}")
    if len(response.content) < 100:
        raise ValueError("Local stitch worker returned no panorama")
    return set_spot_panorama(settings, project_id, spot_id, file_bytes=response.content, filename="stitched-panorama.png")


def panorama_path(settings: Settings, project_id: str, spot_id: str) -> Path:
    project = get_project(settings, project_id)
    if project is None:
        raise KeyError("Project not found")
    spot = next((item for item in project.get("spots") or [] if item.get("id") == spot_id), None)
    if spot is None or not spot.get("panorama_filename"):
        raise KeyError("Panorama not found")
    path = _panorama_dir(settings) / str(spot.get("panorama_filename"))
    if not path.is_file():
        raise KeyError("Panorama not found")
    return path


def _panorama_b64(settings: Settings, spot: dict[str, Any]) -> str | None:
    name = str(spot.get("panorama_filename") or "")
    if not name:
        return None
    try:
        return base64.b64encode((_panorama_dir(settings) / name).read_bytes()).decode("ascii")
    except Exception:
        return None


def _image_b64(settings: Settings, spot: dict[str, Any]) -> str | None:
    image_id = str(spot.get("image_id") or "")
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
    story: list[dict[str, Any]] = []
    for spot in project.get("spots") or []:
        story.append(
            {
                "title": spot.get("title") or "",
                "caption": spot.get("caption") or "",
                "image": _image_b64(settings, spot),
                "hasImage": bool(spot.get("image_id")),
                "panorama": _panorama_b64(settings, spot),
                "hasPanorama": bool(spot.get("panorama_filename")),
                "audio": _narration_b64(settings, spot),
                "hasAudio": bool(spot.get("narration_ready")),
            }
        )
    if not story:
        story = [
            {
                "title": "No spots yet",
                "caption": "Add spots in Venue Studio.",
                "image": None,
                "hasImage": False,
                "audio": None,
                "hasAudio": False,
            }
        ]
    payload = json.dumps(story, ensure_ascii=False).replace("</", "<\\/")
    esc = html.escape
    return f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{esc(str(project.get("title") or "Venue"))} - Walkthrough</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 0; background: #101820; color: #f2f6fa; }}
main {{ max-width: 960px; margin: 0 auto; padding: 26px 18px 44px; }}
.eyebrow {{ text-transform: uppercase; letter-spacing: .08em; font-size: 10px; font-weight: 700; color: #8fd1c7; margin: 0 0 4px; }}
h1 {{ margin: 0 0 4px; font-size: 28px; }}
.meta {{ color: #b8c7d4; font-size: 13px; margin: 0 0 10px; }}
.intro {{ color: #d4e0ea; font-size: 14px; line-height: 1.55; margin: 0 0 16px; }}
.stage {{ background: #182430; border: 1px solid #2b3d4d; border-radius: 16px; overflow: hidden; }}
.frame {{ aspect-ratio: 16/9; background: #223240; display: grid; place-items: center; overflow: hidden; cursor: grab; user-select: none; }}
.frame img {{ width: 100%; height: 100%; object-fit: cover; display: block; transform-origin: center; will-change: transform; }}
.frame canvas {{ width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }}
.viewer-hint {{ margin-top: 8px; color: #93a6b7; font-size: 11px; }}
.pano-tools {{ margin-left: 8px; }}
.placeholder {{ color: #a8bccd; font-size: 13px; padding: 18px; text-align: center; }}
.body {{ padding: 14px 18px 18px; }}
h2 {{ margin: 0 0 6px; font-size: 20px; }}
.caption {{ font-size: 14px; line-height: 1.55; margin: 0; color: #d4e0ea; white-space: pre-wrap; }}
.narration {{ margin-top: 10px; }}
.narration .badge {{ margin: 0 0 6px 0; }}
.narration audio {{ width: 100%; }}
.bar {{ display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 14px; }}
button {{ background: #2f9e8f; color: #fff; border: 0; border-radius: 10px; padding: 8px 16px; font: inherit; font-weight: 700; cursor: pointer; }}
button:disabled {{ opacity: .4; cursor: default; }}
.badge {{ display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; background: #fdf0d8; color: #8a5200; padding: 2px 8px; border-radius: 999px; margin-left: 8px; }}
.count {{ color: #a8bccd; font-size: 12px; }}
.text-version {{ margin-top: 22px; background: #182430; border: 1px solid #2b3d4d; border-radius: 14px; padding: 14px 18px; }}
.text-version h3 {{ margin: 0 0 8px; font-size: 15px; color: #8fd1c7; }}
.text-version li {{ margin: 6px 0; line-height: 1.45; font-size: 13px; color: #d4e0ea; }}
footer {{ margin-top: 18px; color: #93a6b7; font-size: 11px; }}
</style></head>
<body>
<main>
<p class="eyebrow">Venue walkthrough - local export</p>
<h1>{esc(str(project.get("title") or "Venue"))}</h1>
<p class="meta">{esc(str(project.get("place") or "Place not set"))}</p>
{f'<p class="intro">{esc(str(project.get("intro") or ""))}</p>' if project.get("intro") else ""}
{f'<p class="intro"><strong>Access note:</strong> {esc(str(project.get("access_note") or ""))}</p>' if project.get("access_note") else ""}
<section class="stage">
<div class="frame" id="frame"></div>
<div class="body">
<h2 id="title"></h2>
<p class="caption" id="caption"></p>
<div class="narration" id="narration"></div>
<div class="bar">
<button id="prev" type="button">Previous</button>
<span class="count" id="count"></span>
<button id="vrToggle" class="pano-tools" type="button" hidden>VR split view</button>
<button id="xrToggle" class="pano-tools" type="button" hidden>Enter WebXR VR</button>
<button id="next" type="button">Next</button>
</div>
</div>
</section>
<section class="text-version">
<h3>Accessible text version</h3>
<ul id="textList"></ul>
</section>
<footer>Spot images marked AI-generated are made locally. Upload a 2:1 equirectangular panorama to use the local WebGL 360 viewer with an optional stereo VR split preview (not WebXR). Previous/Next buttons or the Left/Right arrow keys move between spots. True 360 capture is not applied yet. Exported on {esc(_now_iso())}.</footer>
</main>
<script>
const spots = {payload};
let index = 0;
const frame = document.getElementById('frame');
const title = document.getElementById('title');
const caption = document.getElementById('caption');
const count = document.getElementById('count');
const prev = document.getElementById('prev');
const next = document.getElementById('next');
const textList = document.getElementById('textList');
const narration = document.getElementById('narration');
const vrToggle = document.getElementById('vrToggle');
const xrToggle = document.getElementById('xrToggle');
let panX = 0, panY = 0, dragging = false, lastX = 0, lastY = 0;
let pano = null;
let stereo = false;
function applyPan(img) {{
  img.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(1.45)';
}}
function stopPano() {{
  if (pano && pano.raf) cancelAnimationFrame(pano.raf);
  if (pano && pano.xrSession) {{ try {{ pano.xrSession.end(); }} catch (err) {{}} }}
  pano = null;
  xrToggle.hidden = true;
}}
function startPanorama(dataUrl) {{
  stopPano();
  const canvas = document.createElement('canvas');
  canvas.width = 960; canvas.height = 540;
  frame.appendChild(canvas);
  const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
  if (!gl) return false;
  const vs = 'attribute vec2 p; varying vec2 v; void main(){{ v=p; gl_Position=vec4(p,0.0,1.0); }}';
  const fs = 'precision mediump float; varying vec2 v; uniform sampler2D tex; uniform vec4 vp; uniform float yaw; uniform float pitch; uniform float aspect;' +
    'void main(){{ vec2 q=(gl_FragCoord.xy-vp.xy)/vp.zw; q=q*2.0-1.0; q.x*=aspect;' +
    'float lon=atan(q.x, 1.0)+yaw; float lat=asin(clamp(q.y,-1.0,1.0))*-1.0+pitch;' +
    'vec2 st=vec2(lon/6.2831853+0.5, 0.5-lat/3.14159265); gl_FragColor=texture2D(tex, fract(st)); }}';
  function sh(type, src) {{ const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s); return s; }}
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const img = new Image(); img.src = dataUrl;
  img.onload = () => {{
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    pano.loaded = true;
  }};
  pano = {{ canvas, gl, prog, img, yaw: 0, pitch: 0, loaded: false, raf: 0, dragging: false, lx: 0, ly: 0 }};
  const uYaw = gl.getUniformLocation(prog,'yaw'), uPitch = gl.getUniformLocation(prog,'pitch'), uVp = gl.getUniformLocation(prog,'vp'), uAspect = gl.getUniformLocation(prog,'aspect');
  gl.uniform1i(gl.getUniformLocation(prog,'tex'), 0);
  canvas.addEventListener('pointerdown', (e) => {{ pano.dragging = true; pano.lx = e.clientX; pano.ly = e.clientY; canvas.setPointerCapture(e.pointerId); }});
  canvas.addEventListener('pointermove', (e) => {{
    if (!pano || !pano.dragging) return;
    pano.yaw -= (e.clientX - pano.lx) * 0.005;
    pano.pitch = Math.max(-1.2, Math.min(1.2, pano.pitch + (e.clientY - pano.ly) * 0.004));
    pano.lx = e.clientX; pano.ly = e.clientY;
  }});
  canvas.addEventListener('pointerup', () => {{ if (pano) pano.dragging = false; }});
  function draw() {{
    if (!pano || pano.canvas !== canvas) return;
    pano.raf = requestAnimationFrame(draw);
    if (!pano.loaded) return;
    const w = canvas.width, h = canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0.08, 0.1, 0.14, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const aspect = 2.0;
    if (stereo) {{
      gl.viewport(0, 0, w/2, h); gl.uniform4f(uVp, 0, 0, w/2, h); gl.uniform1f(uAspect, (w/2)/h*2.0); gl.uniform1f(uYaw, pano.yaw + 0.03); gl.uniform1f(uPitch, pano.pitch); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.viewport(w/2, 0, w/2, h); gl.uniform4f(uVp, w/2, 0, w/2, h); gl.uniform1f(uAspect, (w/2)/h*2.0); gl.uniform1f(uYaw, pano.yaw - 0.03); gl.uniform1f(uPitch, pano.pitch); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }} else {{
      gl.viewport(0, 0, w, h); gl.uniform4f(uVp, 0, 0, w, h); gl.uniform1f(uAspect, 2.0); gl.uniform1f(uYaw, pano.yaw); gl.uniform1f(uPitch, pano.pitch); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }}
  }}
  draw();
  if (navigator.xr && navigator.xr.isSessionSupported) {{
    navigator.xr.isSessionSupported('immersive-vr').then((ok) => {{ if (ok && pano && pano.canvas === canvas) xrToggle.hidden = false; }}).catch(() => {{}});
    xrToggle.onclick = async () => {{
      if (!pano || pano.canvas !== canvas) return;
      try {{
        const session = await navigator.xr.requestSession('immersive-vr', {{ optionalFeatures: ['local-floor', 'bounded-floor'] }});
        await gl.makeXRCompatible();
        session.updateRenderState({{ baseLayer: new XRWebGLLayer(session, gl) }});
        const refSpace = await session.requestReferenceSpace('local');
        pano.xrSession = session;
        session.addEventListener('end', () => {{ if (pano) pano.xrSession = null; }});
        const xrDraw = (time, frame) => {{
          if (!pano || pano.xrSession !== session) return;
          session.requestAnimationFrame(xrDraw);
          if (!pano.loaded) return;
          const pose = frame.getViewerPose(refSpace);
          if (!pose) return;
          const layer = session.renderState.baseLayer;
          gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
          gl.clearColor(0.08, 0.1, 0.14, 1); gl.clear(gl.COLOR_BUFFER_BIT);
          const vp = gl.getUniformLocation(prog, 'vp'), yawLoc = gl.getUniformLocation(prog, 'yaw'), pitchLoc = gl.getUniformLocation(prog, 'pitch'), aspectLoc = gl.getUniformLocation(prog, 'aspect');
          for (const view of pose.views) {{
            const v = layer.getViewport(view);
            const m = view.transform.inverse.matrix;
            const dx = -m[8], dy = -m[9], dz = -m[10];
            const yaw = Math.atan2(-dx, -dz);
            const pitch = Math.max(-1.2, Math.min(1.2, Math.asin(Math.max(-1, Math.min(1, -dy)))));
            gl.viewport(v.x, v.y, v.width, v.height);
            gl.uniform4f(vp, v.x, v.y, v.width, v.height);
            gl.uniform1f(aspectLoc, v.width / Math.max(1, v.height) * 2.0);
            gl.uniform1f(yawLoc, yaw);
            gl.uniform1f(pitchLoc, pitch);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          }}
        }};
        session.requestAnimationFrame(xrDraw);
      }} catch (err) {{
        xrToggle.textContent = 'WebXR unavailable';
      }}
    }};
  }}
  return true;
}}
spots.forEach((spot) => {{
  const li = document.createElement('li');
  li.textContent = (spot.title || 'Spot') + ': ' + (spot.caption || 'No caption.');
  textList.appendChild(li);
}});
function render() {{
  const spot = spots[index];
  narration.innerHTML = '';
  if (spot.audio) {{
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = 'Synthetic narration (local TTS)';
    narration.appendChild(badge);
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.src = 'data:audio/wav;base64,' + spot.audio;
    narration.appendChild(audio);
  }}
  frame.innerHTML = '';
  stopPano();
  panX = 0; panY = 0; dragging = false;
  vrToggle.hidden = !spot.panorama;
  xrToggle.hidden = !spot.panorama;
  vrToggle.textContent = stereo ? 'Normal view' : 'VR split view';
  if (spot.panorama && startPanorama('data:image/png;base64,' + spot.panorama)) {{
    // WebGL equirectangular viewer active
  }} else if (spot.image) {{
    const img = document.createElement('img');
    img.src = 'data:image/png;base64,' + spot.image;
    img.alt = spot.title || 'Venue spot';
    img.draggable = false;
    img.addEventListener('pointerdown', (event) => {{
      dragging = true; lastX = event.clientX; lastY = event.clientY;
      frame.setPointerCapture(event.pointerId);
    }});
    img.addEventListener('pointermove', (event) => {{
      if (!dragging) return;
      panX = Math.max(-240, Math.min(240, panX + (event.clientX - lastX)));
      panY = Math.max(-160, Math.min(160, panY + (event.clientY - lastY)));
      lastX = event.clientX; lastY = event.clientY;
      applyPan(img);
    }});
    img.addEventListener('pointerup', () => {{ dragging = false; }});
    img.addEventListener('pointercancel', () => {{ dragging = false; }});
    applyPan(img);
    frame.appendChild(img);
  }} else {{
    const div = document.createElement('div');
    div.className = 'placeholder';
    div.textContent = (spot.title || 'Spot') + (spot.hasImage ? ' (image missing)' : ' - no image yet');
    frame.appendChild(div);
  }}
  title.textContent = spot.title || '';
  caption.textContent = spot.caption || '';
  count.textContent = 'Spot ' + (index + 1) + ' of ' + spots.length;
  prev.disabled = index === 0;
  next.disabled = index === spots.length - 1;
}}
vrToggle.addEventListener('click', () => {{
  stereo = !stereo;
  vrToggle.textContent = stereo ? 'Normal view' : 'VR split view';
}});
prev.addEventListener('click', () => {{ if (index > 0) {{ index -= 1; render(); }} }});
next.addEventListener('click', () => {{ if (index < spots.length - 1) {{ index += 1; render(); }} }});
document.addEventListener('keydown', (event) => {{
  if (event.key === 'ArrowLeft' && index > 0) {{ index -= 1; render(); }}
  if (event.key === 'ArrowRight' && index < spots.length - 1) {{ index += 1; render(); }}
}});
render();
</script>
</body></html>
"""


def info() -> dict[str, Any]:
    return {
        "styles": [dict(item) for item in STYLES],
        "label": "Local venue walkthrough",
        "local_only": True,
        "viewer_360_available": True,
        "pannable_viewer_available": True,
        "stereo_preview_available": True,
        "note": (
            "Venue Studio builds a local guide walkthrough with spot images via Imagine, optional "
            "labelled synthetic TTS narration, an uploadable 2:1 equirectangular WebGL 360 viewer "
            "with stereo split-screen preview (not WebXR) and an accessible text version. True 360 "
            "capture is not applied yet. No cloud service is called."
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
    page = Image.new("RGB", (width, height), (245, 248, 255))
    draw = ImageDraw.Draw(page)
    margin = 60
    y = 60

    def finish() -> None:
        draw.text(
            (margin, height - 42),
            "Local walkthrough guide - spot images marked AI-generated are made locally - synthetic narration is labelled.",
            font=_pdf_font(9),
            fill=(90, 100, 124),
        )
        draw.text(
            (margin, height - 28),
            "True 360 capture and a VR viewer are not applied yet.",
            font=_pdf_font(9),
            fill=(90, 100, 124),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (245, 248, 255))
        draw = ImageDraw.Draw(page)
        y = 60

    def lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int = 76, step: int = 22) -> None:
        nonlocal y
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y + step > height - 72:
                    new_page()
                draw.text((margin, y), line, font=font, fill=fill)
                y += step

    draw.text((margin, y), "VENUE WALKTHROUGH GUIDE", font=_pdf_font(12), fill=(37, 99, 235))
    y += 24
    lines(str(project.get("title") or "Venue"), _pdf_font(30), (17, 24, 39), wrap=38, step=36)
    y += 2
    spots = project.get("spots") or []
    lines(f"{len(spots)} stop(s)", _pdf_font(12), (90, 100, 124))
    y += 16
    if not spots:
        lines("No stops yet. Add the first stop in Venue Studio.", _pdf_font(14), (90, 100, 124))
    for index, spot in enumerate(spots):
        if y + 90 > height - 72:
            new_page()
        draw.text((margin, y), f"STOP {index + 1}", font=_pdf_font(10), fill=(37, 99, 235))
        y += 18
        lines(str(spot.get("title") or ""), _pdf_font(20), (17, 24, 39), wrap=52, step=26)
        y += 4
        lines(str(spot.get("caption") or ""), _pdf_font(14), (55, 65, 81), wrap=74, step=23)
        if spot.get("narration_ready"):
            lines(
                "Synthetic narration (local TTS) available for this stop.",
                _pdf_font(10),
                (90, 100, 124),
            )
        y += 20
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
    spots = project.get("spots") if isinstance(project.get("spots"), list) else []
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["order", "title", "caption", "prompt", "narration_ready", "narration_label"])
    for index, spot in enumerate(spots):
        writer.writerow(
            [
                spot.get("order", index + 1),
                spot.get("title", ""),
                spot.get("caption", ""),
                spot.get("prompt", ""),
                "yes" if spot.get("narration_ready") else "no",
                spot.get("narration_label", ""),
            ]
        )
    return buffer.getvalue()
