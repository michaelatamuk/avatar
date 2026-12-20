"""Capture: self-contained 360-style photo tour fallback (not 3D reconstruction).

Spaces store up to six photos under <AVATAR_HOME>/capture and render a self-contained HTML
slideshow with Next/Prev controls. No depth/splat/3D reconstruction is attempted.
"""

from __future__ import annotations

import base64
import html
import io
import json
import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image

from avatar.config import Settings

MAX_PHOTOS = 6
PHOTO_TOUR_NOTE = (
    "360 photo tour fallback, not 3D reconstruction. Built from up to 6 still photos with "
    "simple slideshow navigation; no depth, Gaussian splat or 3D scene is generated."
)


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _root(settings: Settings) -> Path:
    return settings.home / "capture"


def _spaces_path(settings: Settings) -> Path:
    return _root(settings) / "spaces.json"


def _space_dir(settings: Settings, space_id: str) -> Path:
    if not re.fullmatch(r"cap-[a-z0-9-]+", space_id):
        raise KeyError(space_id)
    return _root(settings) / "spaces" / space_id


def _read_spaces(settings: Settings) -> list[dict[str, Any]]:
    path = _spaces_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("spaces") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_spaces(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _spaces_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"spaces": items[:100]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def info(settings: Settings) -> dict[str, Any]:
    return {
        "max_photos": MAX_PHOTOS,
        "label": "360 photo tour fallback",
        "local_only": True,
        "photo_tour_fallback": True,
        "reconstruction_available": False,
        "note": PHOTO_TOUR_NOTE,
    }


def list_spaces(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_spaces(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )


def get_space(settings: Settings, space_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_spaces(settings) if item.get("id") == space_id), None)


def create_space(
    settings: Settings,
    *,
    title: str,
    photos: list[tuple[bytes, str, str]],
) -> dict[str, Any]:
    if not photos:
        raise ValueError("Upload at least one photo")
    if len(photos) > MAX_PHOTOS:
        raise ValueError(f"Upload up to {MAX_PHOTOS} photos for a photo tour")
    cleaned_title = " ".join(str(title or "").split())[:120] or "Photo tour"
    space_id = f"cap-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
    directory = _space_dir(settings, space_id)
    directory.mkdir(parents=True, exist_ok=True)
    stored: list[dict[str, Any]] = []
    try:
        for index, (data, filename, _media_type) in enumerate(photos):
            if not data:
                raise ValueError(f"Photo {index + 1} is empty")
            try:
                with Image.open(io.BytesIO(data)) as image:
                    image.load()
                    converted = image.convert("RGB")
                    buffer = io.BytesIO()
                    converted.save(buffer, format="JPEG", quality=88)
            except Exception as exc:
                raise ValueError(f"Photo {index + 1} is not a readable image") from exc
            name = f"{index + 1}.jpg"
            (directory / name).write_bytes(buffer.getvalue())
            stored.append(
                {
                    "order": index + 1,
                    "filename": Path(filename or f"photo-{index + 1}").name[:200],
                    "stored_name": name,
                    "photo_url": f"/api/capture/spaces/{space_id}/photos/{index + 1}",
                    "bytes": len(buffer.getvalue()),
                }
            )
        now = _now_iso()
        space: dict[str, Any] = {
            "id": space_id,
            "title": cleaned_title,
            "photo_count": len(stored),
            "photos": stored,
            "label": "360 photo tour fallback",
            "note": PHOTO_TOUR_NOTE,
            "created_at": now,
            "page_url": f"/api/capture/spaces/{space_id}/page",
        }
        items = _read_spaces(settings)
        items.insert(0, space)
        _write_spaces(settings, items)
        return space
    except Exception:
        for child in directory.glob("*"):
            child.unlink(missing_ok=True)
        try:
            directory.rmdir()
        except OSError:
            pass
        raise


def photo_path(settings: Settings, space_id: str, index: int) -> Path:
    space = get_space(settings, space_id)
    if space is None:
        raise KeyError(space_id)
    if index < 1 or index > int(space.get("photo_count") or 0):
        raise KeyError(index)
    path = _space_dir(settings, space_id) / f"{index}.jpg"
    if not path.is_file():
        raise KeyError(index)
    return path


def page_html(settings: Settings, space_id: str) -> str:
    space = get_space(settings, space_id)
    if space is None:
        raise KeyError(space_id)
    images: list[str] = []
    for index in range(1, int(space.get("photo_count") or 0) + 1):
        try:
            data = photo_path(settings, space_id, index).read_bytes()
        except (KeyError, OSError):
            continue
        encoded = base64.b64encode(data).decode("ascii")
        images.append(f"data:image/jpeg;base64,{encoded}")
    if not images:
        raise KeyError(space_id)
    title = html.escape(str(space.get("title") or "Photo tour"))
    payload = json.dumps(images).replace("</", "<\\/")
    count = len(images)
    note = html.escape(PHOTO_TOUR_NOTE)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} - Photo tour</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 0; background: #111722; color: #f2f5fb; }}
header {{ padding: 16px 22px 8px; }}
h1 {{ margin: 0 0 6px; font-size: 24px; }}
.meta {{ margin: 0; color: #aab6cc; font-size: 13px; }}
.stage {{ position: relative; margin: 12px 22px; border-radius: 16px; overflow: hidden; background: #05080d; aspect-ratio: 16 / 9; display: flex; align-items: center; justify-content: center; }}
.stage img {{ max-width: 100%; max-height: 100%; object-fit: contain; display: block; }}
.controls {{ display: flex; gap: 10px; align-items: center; justify-content: center; padding: 8px 22px 18px; }}
button {{ background: #2447b8; color: #fff; border: 0; border-radius: 999px; padding: 9px 18px; font: inherit; font-weight: 600; cursor: pointer; }}
button:disabled {{ opacity: .45; cursor: default; }}
.counter {{ min-width: 80px; text-align: center; color: #aab6cc; font-size: 14px; }}
.note {{ margin: 0 22px 24px; padding: 12px 14px; border: 1px solid #31405c; border-radius: 12px; background: #182235; color: #c8d4ea; font-size: 13px; line-height: 1.45; }}
</style>
</head>
<body>
<header>
<h1>{title}</h1>
<p class="meta">Self-contained photo slideshow · {count} photo(s) · stored on this machine</p>
</header>
<section class="stage" aria-label="Photo tour viewer">
<img id="tour-image" src="" alt="Photo tour image" />
</section>
<div class="controls" role="group" aria-label="Photo tour controls">
<button type="button" id="prev">Prev</button>
<span class="counter" id="counter">1 / {count}</span>
<button type="button" id="next">Next</button>
</div>
<p class="note">{note}</p>
<script>
const slides = {payload};
let index = 0;
const image = document.getElementById('tour-image');
const counter = document.getElementById('counter');
const prev = document.getElementById('prev');
const next = document.getElementById('next');
function render() {{
  image.src = slides[index];
  counter.textContent = (index + 1) + ' / ' + slides.length;
  prev.disabled = index === 0;
  next.disabled = index === slides.length - 1;
}}
prev.addEventListener('click', () => {{ if (index > 0) {{ index -= 1; render(); }} }});
next.addEventListener('click', () => {{ if (index < slides.length - 1) {{ index += 1; render(); }} }});
document.addEventListener('keydown', (event) => {{
  if (event.key === 'ArrowLeft' && index > 0) {{ index -= 1; render(); }}
  if (event.key === 'ArrowRight' && index < slides.length - 1) {{ index += 1; render(); }}
}});
render();
</script>
</body>
</html>
"""
