"""Family Archive / Restoration Studio: local-only photo collection and restore shelf.

Each archive entry keeps its untouched original PNG and an optional restored copy produced by
the local Enhance service (Pillow fallback or local worker). Slideshow exports are self-contained
HTML or multi-page PDF built on this machine; no cloud service is called.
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
from avatar.services import enhance as enhance_service

MODES: list[dict[str, Any]] = [
    {
        "id": "restore",
        "title": "Sharpen & restore",
        "description": "Soften noise, improve contrast and sharpen details.",
    },
    {
        "id": "upscale2",
        "title": "Upscale A-2",
        "description": "Double the resolution with crisp edges.",
    },
    {
        "id": "upscale4",
        "title": "Upscale A-4",
        "description": "Quadruple the resolution for print or large screens.",
    },
    {
        "id": "colorize",
        "title": "Colorize (needs local enhance worker)",
        "description": "Add natural color with the local enhance worker; not available offline.",
    },
]
MODE_IDS = {item["id"] for item in MODES}
MAX_ENTRIES = 100
AI_LABEL = "AI-generated"


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id() -> str:
    return f"arc-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "archive"


def _images_dir(settings: Settings) -> Path:
    return _root(settings) / "images"


def _gallery_path(settings: Settings) -> Path:
    return _root(settings) / "entries.json"


def _read_entries(settings: Settings) -> list[dict[str, Any]]:
    path = _gallery_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("entries") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_entries(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _gallery_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"entries": items[:MAX_ENTRIES]}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _replace(settings: Settings, updated: dict[str, Any]) -> dict[str, Any]:
    items = _read_entries(settings)
    for index, item in enumerate(items):
        if item.get("id") == updated.get("id"):
            items[index] = updated
            break
    _write_entries(settings, items)
    return updated


def list_modes() -> list[dict[str, Any]]:
    return [dict(item) for item in MODES]


def list_entries(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_entries(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )


def get_entry(settings: Settings, entry_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_entries(settings) if item.get("id") == entry_id), None)


def entry_image_path(settings: Settings, entry_id: str, restored: bool = False) -> Path:
    if not re.fullmatch(r"arc-[a-z0-9-]+", entry_id):
        raise KeyError("Archive entry not found")
    suffix = "-restored.png" if restored else "-original.png"
    path = _images_dir(settings) / f"{entry_id}{suffix}"
    if not path.is_file():
        raise KeyError("Archive entry not found")
    return path


def _write_png(directory: Path, name: str, data: bytes) -> None:
    target = directory / name
    temp = directory / f".{name}.tmp"
    try:
        temp.write_bytes(data)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)


def create_entry(
    settings: Settings,
    *,
    image_bytes: bytes,
    caption: str = "",
    date_label: str = "",
    people: str = "",
    memory: str = "",
) -> dict[str, Any]:
    if not image_bytes:
        raise ValueError("Photo is empty")
    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            source.load()
            original = source.convert("RGB")
    except Exception as exc:
        raise ValueError("Upload is not a valid image") from exc
    if max(original.size) > 6000:
        raise ValueError("Photo is larger than 6000 px")
    original_buffer = io.BytesIO()
    original.save(original_buffer, format="PNG")
    original_png = original_buffer.getvalue()
    entry_id = _new_id()
    directory = _images_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    _write_png(directory, f"{entry_id}-original.png", original_png)
    entry: dict[str, Any] = {
        "id": entry_id,
        "title": _clean(caption, 120) or "Family photo",
        "caption": _clean(caption, 120),
        "date_label": _clean(date_label, 60),
        "people": _clean(people, 160),
        "memory": _clean_multiline(memory, 1000),
        "width": original.size[0],
        "height": original.size[1],
        "restored": False,
        "restored_mode": "",
        "restored_mode_title": "",
        "restored_width": 0,
        "restored_height": 0,
        "restored_generator": "",
        "restored_model": "",
        "restored_label": "",
        "restored_note": "",
        "restored_at": "",
        "voice_ready": False,
        "voice_url": "",
        "voice_label": "",
        "voice_note": "",
        "voice_text": "",
        "voice_language": "",
        "voice_voice_id": "",
        "voice_bytes": 0,
        "living_ready": False,
        "living_url": "",
        "living_generator": "",
        "living_label": "",
        "living_note": "",
        "living_video_id": "",
        "created_at": _now_iso(),
        "original_url": f"/api/archive/entries/{entry_id}/original",
        "restored_url": "",
        "label": "Real photo",
        "note": (
            "Original photo is preserved untouched. Restore runs locally with Pillow or the "
            "local Enhance worker; restored copies are always labelled."
        ),
    }
    items = _read_entries(settings)
    items.insert(0, entry)
    _write_entries(settings, items)
    return entry


def restore_entry(
    settings: Settings, entry_id: str, *, mode: str = "restore"
) -> dict[str, Any] | None:
    entry = get_entry(settings, entry_id)
    if entry is None:
        return None
    cleaned_mode = str(mode or "restore").strip().lower()
    if cleaned_mode not in MODE_IDS:
        raise ValueError(f"mode must be one of {', '.join(sorted(MODE_IDS))}")
    try:
        original_path = entry_image_path(settings, entry_id, restored=False)
    except KeyError as exc:
        raise ValueError("Original photo file is missing") from exc
    result = enhance_service.generate_image(
        settings, image_bytes=original_path.read_bytes(), mode=cleaned_mode
    )
    try:
        enhanced_path = enhance_service.image_path(settings, result["id"])
        restored_bytes = enhanced_path.read_bytes()
    finally:
        enhance_service.delete_image(settings, result["id"])
    _write_png(_images_dir(settings), f"{entry_id}-restored.png", restored_bytes)
    worker = result.get("generator") == "worker-model"
    if cleaned_mode == "colorize" and worker:
        restored_label = "AI-colourised"
    elif worker:
        restored_label = "AI-assisted restore"
    else:
        restored_label = "Local restore"
    entry.update(
        {
            "restored": True,
            "restored_mode": cleaned_mode,
            "restored_mode_title": result.get("mode_title") or cleaned_mode,
            "restored_width": result.get("width", 0),
            "restored_height": result.get("height", 0),
            "restored_generator": result.get("generator", "local-demo"),
            "restored_model": result.get("model", "local-demo"),
            "restored_label": restored_label,
            "restored_note": result.get("note") or "",
            "restored_at": _now_iso(),
            "restored_url": f"/api/archive/entries/{entry_id}/restored",
        }
    )
    _write_entries(
        settings,
        [entry if item.get("id") == entry_id else item for item in _read_entries(settings)],
    )
    return entry


def update_entry(
    settings: Settings,
    entry_id: str,
    *,
    caption: str | None = None,
    date_label: str | None = None,
    people: str | None = None,
    memory: str | None = None,
) -> dict[str, Any] | None:
    items = _read_entries(settings)
    entry = next((item for item in items if item.get("id") == entry_id), None)
    if entry is None:
        return None
    if caption is not None:
        cleaned_caption = _clean(caption, 120)
        entry["caption"] = cleaned_caption
        entry["title"] = cleaned_caption or "Family photo"
    if date_label is not None:
        entry["date_label"] = _clean(date_label, 60)
    if people is not None:
        entry["people"] = _clean(people, 160)
    if memory is not None:
        entry["memory"] = _clean_multiline(memory, 1000)
    _write_entries(settings, items)
    return entry


def delete_entry(settings: Settings, entry_id: str) -> bool:
    items = _read_entries(settings)
    remaining = [item for item in items if item.get("id") != entry_id]
    if len(remaining) == len(items):
        return False
    _write_entries(settings, remaining)
    if re.fullmatch(r"arc-[a-z0-9-]+", entry_id):
        for suffix in ("-original.png", "-restored.png", "-memory.wav"):
            (_images_dir(settings) / f"{entry_id}{suffix}").unlink(missing_ok=True)
        record = next((item for item in items if item.get("id") == entry_id), None)
        if record and record.get("living_video_id"):
            try:
                from avatar.services import animate as animate_service
                animate_service.delete_video(settings, str(record.get("living_video_id")))
            except Exception:
                pass
    return True


def _display_bytes(settings: Settings, entry: dict[str, Any]) -> tuple[bytes | None, bool]:
    entry_id = str(entry.get("id") or "")
    if entry.get("restored"):
        try:
            return entry_image_path(settings, entry_id, restored=True).read_bytes(), True
        except KeyError:
            pass
    try:
        return entry_image_path(settings, entry_id, restored=False).read_bytes(), False
    except KeyError:
        return None, False


def export_html(settings: Settings, entry_ids: list[str] | None = None) -> str:
    entries = list_entries(settings)
    if entry_ids:
        wanted = set(entry_ids)
        entries = [item for item in entries if item.get("id") in wanted]
    cards: list[str] = []
    for entry in entries:
        artwork, restored = _display_bytes(settings, entry)
        if artwork:
            encoded = base64.b64encode(artwork).decode("ascii")
            image_html = (
                f'<img src="data:image/png;base64,{encoded}" '
                f'alt="{html.escape(str(entry.get("title") or "Family photo"))}" />'
            )
        else:
            image_html = '<div class="placeholder">Photo file missing</div>'
        badge = ""
        if entry.get("restored"):
            badge = (
                '<span class="badge">'
                + html.escape(str(entry.get("restored_label") or "Local restore"))
                + "</span>"
            )
        meta_parts = [
            html.escape(str(entry.get("date_label") or "")),
            html.escape(str(entry.get("people") or "")),
        ]
        meta = " - ".join(part for part in meta_parts if part)
        memory = html.escape(str(entry.get("memory") or ""))
        entry_title = html.escape(str(entry.get("title") or ""))
        restored_note = html.escape(str(entry.get("restored_note") or ""))
        note_html = (
            f'<p class="note">{restored_note}</p>' if entry.get("restored") else ""
        )
        cards.append(
            '<article class="entry">'
            f'<div class="frame">{image_html}</div>'
            f'<div class="meta"><div class="title">{entry_title} {badge}</div>'
            f'<div class="sub">{meta}</div>'
            + (f'<p class="memory">{memory}</p>' if memory else "")
            + note_html
            + "</div></article>"
        )
    body = "".join(cards) or '<p class="placeholder">No archive photos yet.</p>'
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Family Archive slideshow</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 24px;
  background: #fbf8f3; color: #2a2118; }}
h1 {{ margin: 0 0 4px; font-size: 26px; }}
.note {{ color: #6b5d4d; font-size: 13px; margin: 0 0 18px; }}
.grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }}
.entry {{ background: #fff; border: 1px solid #eadfce; border-radius: 14px; overflow: hidden; }}
.frame {{ aspect-ratio: 4/3; background: #f2eadf; display: grid; place-items: center; }}
.frame img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
.placeholder {{ color: #7a6a58; font-size: 12px; padding: 12px; text-align: center; }}
.meta {{ padding: 10px 12px 12px; }}
.title {{ font-weight: 700; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }}
.badge {{ font-size: 10px; font-weight: 700; text-transform: uppercase;
  letter-spacing: .05em; background: #fef3c7; color: #92400e;
  padding: 2px 7px; border-radius: 999px; }}
.sub {{ color: #6b5d4d; font-size: 12px; margin-top: 4px; }}
.memory {{ margin: 8px 0 0; font-size: 13px; line-height: 1.45; white-space: pre-wrap; }}
.note {{ margin: 8px 0 0; font-size: 11px; color: #7a6a58; }}
</style>
</head>
<body>
<p class="note">Family Archive - real photos, restored copies labelled - exported
locally on {html.escape(_now_iso())}</p>
<h1>Family Archive slideshow</h1>
<p class="note">Originals are kept untouched. Restored photos carry a visible
"Restored" label; the footer marks the slideshow as locally generated.</p>
<section class="grid">{body}</section>
<footer><p class="note">Local export from Avatar Studio - restored images may be
AI-assisted where labelled.</p></footer>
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


def export_pdf(settings: Settings, entry_ids: list[str] | None = None) -> bytes:
    entries = list_entries(settings)
    if entry_ids:
        wanted = set(entry_ids)
        entries = [item for item in entries if item.get("id") in wanted]
    pages: list[Image.Image] = []
    sources = list(reversed(entries)) or [{"title": "No archive photos yet"}]
    width, height = 960, 620
    for index, entry in enumerate(sources):
        page = Image.new("RGB", (width, height), (251, 248, 243))
        draw = ImageDraw.Draw(page)
        title = str(entry.get("title") or "Family Archive")
        draw.rectangle([0, 0, width, 58], fill=(255, 255, 255))
        draw.text((28, 14), title[:60], font=_font(20), fill=(42, 33, 24))
        draw.text(
            (28, 40),
            "Family Archive slideshow - local export",
            font=_font(11),
            fill=(122, 106, 88),
        )
        badge = "Local restore / AI-assisted" if entry.get("restored") else "Real photo"
        draw.text((width - 250, 22), badge, font=_font(12), fill=(146, 64, 14))
        artwork, restored = _display_bytes(settings, entry) if entry.get("id") else (None, False)
        frame = (28, 76, width - 28, 76 + 380)
        if artwork:
            try:
                with Image.open(io.BytesIO(artwork)) as opened:
                    size = (frame[2] - frame[0], frame[3] - frame[1])
                    fitted = ImageOps.fit(
                        opened.convert("RGB"), size, method=Image.Resampling.LANCZOS
                    )
                    page.paste(fitted, (frame[0], frame[1]))
            except Exception:
                draw.rectangle(frame, fill=(242, 234, 223), outline=(222, 207, 188))
                draw.text(
                    (frame[0] + 16, frame[1] + 16),
                    "Photo could not be read",
                    font=_font(14),
                    fill=(107, 93, 77),
                )
        else:
            draw.rectangle(frame, fill=(242, 234, 223), outline=(222, 207, 188))
            draw.text(
                (frame[0] + 16, frame[1] + 16),
                "No photo yet",
                font=_font(14),
                fill=(107, 93, 77),
            )
        y = 478
        meta = " - ".join(
            part
            for part in (
                str(entry.get("date_label") or ""),
                str(entry.get("people") or ""),
                str(entry.get("restored_label") or "") if restored else "Real photo",
            )
            if part
        )
        if meta:
            draw.text((28, y), meta[:110], font=_font(13), fill=(107, 93, 77))
            y += 22
        memory = str(entry.get("memory") or "")
        for line in textwrap.wrap(memory, width=95)[:3]:
            draw.text((28, y), line, font=_font(13), fill=(42, 33, 24))
            y += 19
        draw.text(
            (28, height - 26),
            f"Archive page {index + 1} of {len(sources)} - local export on this machine",
            font=_font(11),
            fill=(122, 106, 88),
        )
        pages.append(page)
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()


def export_json(settings: Settings) -> str:
    entries = list_entries(settings)
    return json.dumps(
        {
            "label": "Family archive",
            "local_only": True,
            "note": (
                "Local archive export - originals are preserved untouched and restored copies "
                "carry their restore labels. No cloud service is called."
            ),
            "entries": entries,
        },
        ensure_ascii=False,
        indent=2,
    )


def export_csv(settings: Settings) -> str:
    entries = list_entries(settings)
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "id",
            "title",
            "caption",
            "date_label",
            "people",
            "memory",
            "restored",
            "restored_mode_title",
            "restored_label",
            "created_at",
        ]
    )
    for entry in entries:
        writer.writerow(
            [
                entry.get("id", ""),
                entry.get("title", ""),
                entry.get("caption", ""),
                entry.get("date_label", ""),
                entry.get("people", ""),
                entry.get("memory", ""),
                "yes" if entry.get("restored") else "no",
                entry.get("restored_mode_title", ""),
                entry.get("restored_label", ""),
                entry.get("created_at", ""),
            ]
        )
    return buffer.getvalue()


def voice_memory_path(settings: Settings, entry_id: str) -> Path:
    if not re.fullmatch(r"arc-[a-z0-9-]+", entry_id):
        raise KeyError(entry_id)
    return _images_dir(settings) / f"{entry_id}-memory.wav"


def render_voice_memory(
    settings: Settings,
    entry_id: str,
    *,
    voice: Any,
    text: str = "",
    language: str = "en",
    voice_id: str = "default",
) -> dict[str, Any] | None:
    entry = get_entry(settings, entry_id)
    if entry is None:
        return None
    spoken = " ".join(str(text or "").split())[:1000]
    if not spoken:
        spoken = " ".join(str(entry.get("memory") or entry.get("caption") or "").split())[:1000]
    if not spoken:
        raise ValueError("Add a memory or caption before making a voice memory")
    voice_key = (voice_id or "default").strip() or "default"
    lang = (language or "en").strip() or "en"
    wav = voice.synthesize(spoken, language=lang, voice_id=voice_key)
    if not wav:
        raise ValueError("Local TTS returned no audio")
    path = voice_memory_path(settings, entry_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.tmp")
    try:
        temp.write_bytes(wav)
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)
    entry.update({
        "voice_ready": True,
        "voice_url": f"/api/archive/entries/{entry_id}/voice",
        "voice_label": "Synthetic narration",
        "voice_note": "Synthetic voice memory generated locally with TTS from this photo's memory text; labelled synthetic, not a real recording.",
        "voice_text": spoken,
        "voice_language": lang,
        "voice_voice_id": voice_key,
        "voice_bytes": len(wav),
    })
    _write_entries(settings, [entry if item.get("id") == entry_id else item for item in _read_entries(settings)])
    return entry


def render_living_portrait(settings: Settings, entry_id: str) -> dict[str, Any] | None:
    from avatar.services import animate as animate_service

    entry = get_entry(settings, entry_id)
    if entry is None:
        return None
    try:
        original_path = entry_image_path(settings, entry_id, restored=False)
    except KeyError as exc:
        raise ValueError("Original photo file is missing") from exc
    video = animate_service.generate_video(
        settings,
        motion="alive",
        aspect="1:1",
        reference_image=original_path.read_bytes(),
    )
    entry.update({
        "living_ready": True,
        "living_url": video.get("video_url", ""),
        "living_generator": video.get("generator", "local-demo"),
        "living_label": video.get("label", "AI-generated"),
        "living_note": video.get("note", ""),
        "living_video_id": video.get("id", ""),
    })
    _write_entries(settings, [entry if item.get("id") == entry_id else item for item in _read_entries(settings)])
    return entry
