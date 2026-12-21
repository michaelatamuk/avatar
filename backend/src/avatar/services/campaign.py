"""Campaign / Ad Studio: local-only template-based campaign copy drafts.

Projects keep a brief and generated copy drafts under <AVATAR_HOME>/campaign/. Copy variants are
built from deterministic local templates (explicitly not an LLM) and labelled as drafts to
review. Export is a self-contained HTML or JSON campaign pack. No cloud service is called.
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

TONES = [
    {"id": "warm", "title": "Warm", "phrase": "made with care"},
    {"id": "bold", "title": "Bold", "phrase": "ready to shake things up"},
    {"id": "playful", "title": "Playful", "phrase": "a little everyday joy"},
    {"id": "premium", "title": "Premium", "phrase": "quietly exceptional"},
    {"id": "plain", "title": "Plain", "phrase": "simple and useful"},
]
TONE_MAP = {item["id"]: item for item in TONES}
CHANNELS = [
    {"id": "social", "title": "Social post"},
    {"id": "email", "title": "Email"},
    {"id": "landing", "title": "Landing page"},
    {"id": "video", "title": "Short video script"},
]
CHANNEL_MAP = {item["id"]: item for item in CHANNELS}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "campaign"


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
    product: str,
    audience: str = "",
    key_message: str = "",
    tone: str = "warm",
    channels: list[str] | None = None,
) -> dict[str, Any]:
    cleaned_title = _clean(title, 120)
    cleaned_product = _clean(product, 120)
    if not cleaned_title:
        raise ValueError("Campaign title cannot be empty")
    if not cleaned_product:
        raise ValueError("Product or brand name cannot be empty")
    tone_id = str(tone or "warm").strip().lower()
    if tone_id not in TONE_MAP:
        raise ValueError(f"tone must be one of {', '.join(TONE_MAP)}")
    chosen = channels or ["social"]
    cleaned_channels = [str(item).strip().lower() for item in chosen]
    if not cleaned_channels or any(item not in CHANNEL_MAP for item in cleaned_channels):
        raise ValueError(f"channels must use {', '.join(CHANNEL_MAP)}")
    now = _now_iso()
    project_id = _new_id("cmp")
    project: dict[str, Any] = {
        "id": project_id,
        "title": cleaned_title,
        "product": cleaned_product,
        "audience": _clean(audience, 160),
        "key_message": _clean(key_message, 300),
        "tone": tone_id,
        "tone_title": TONE_MAP[tone_id]["title"],
        "channels": list(dict.fromkeys(cleaned_channels)),
        "variants": [],
        "scan": None,
        "label": "Template copy draft",
        "note": (
            "Local-only campaign drafts: copy variants come from deterministic built-in templates "
            "(not an LLM) and are drafts to review before publishing. No cloud service is called."
        ),
        "created_at": now,
        "updated_at": now,
        "page_url": f"/api/campaign/projects/{project_id}/page",
        "export_url": f"/api/campaign/projects/{project_id}/export?format=html",
        "json_url": f"/api/campaign/projects/{project_id}/export?format=json",
    }
    _write_projects(settings, [project, *_read_projects(settings)])
    return project


def update_project(
    settings: Settings,
    project_id: str,
    *,
    title: str | None = None,
    product: str | None = None,
    audience: str | None = None,
    key_message: str | None = None,
    tone: str | None = None,
    channels: list[str] | None = None,
) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    if title is not None:
        cleaned_title = _clean(title, 120)
        if not cleaned_title:
            raise ValueError("Campaign title cannot be empty")
        project["title"] = cleaned_title
    if product is not None:
        cleaned_product = _clean(product, 120)
        if not cleaned_product:
            raise ValueError("Product or brand name cannot be empty")
        project["product"] = cleaned_product
    if audience is not None:
        project["audience"] = _clean(audience, 160)
    if key_message is not None:
        project["key_message"] = _clean(key_message, 300)
    if tone is not None:
        tone_id = str(tone).strip().lower()
        if tone_id not in TONE_MAP:
            raise ValueError(f"tone must be one of {', '.join(TONE_MAP)}")
        project["tone"] = tone_id
        project["tone_title"] = TONE_MAP[tone_id]["title"]
    if channels is not None:
        cleaned_channels = [str(item).strip().lower() for item in channels]
        if not cleaned_channels or any(item not in CHANNEL_MAP for item in cleaned_channels):
            raise ValueError(f"channels must use {', '.join(CHANNEL_MAP)}")
        project["channels"] = list(dict.fromkeys(cleaned_channels))
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def delete_project(settings: Settings, project_id: str) -> bool:
    items = _read_projects(settings)
    remaining = [item for item in items if item.get("id") != project_id]
    if len(remaining) == len(items):
        return False
    _write_projects(settings, remaining)
    return True


def _variant_for(project: dict[str, Any], channel: str) -> dict[str, Any]:
    product = str(project.get("product") or "Our product")
    audience = str(project.get("audience") or "people who care about the details")
    message = str(project.get("key_message") or "a calmer, clearer way to get things done")
    tone = TONE_MAP.get(str(project.get("tone") or "warm"), TONE_MAP["warm"])
    phrase = tone["phrase"]
    if channel == "email":
        headline = f"A note about {product}"
        body = f"Hi — {message}. It is {phrase}, and it was made for {audience}. Have a look and tell us what you think."
        cta = "Read the story"
    elif channel == "landing":
        headline = f"{product} for {audience}"
        body = f"{message}. {phrase.capitalize()}. Start with one small step today."
        cta = "Get started"
    elif channel == "video":
        headline = f"Short video script: {product}"
        body = f'Shot 1: show {product} in use. Voiceover: "{message}." Shot 2: show {audience}. On-screen text: "{phrase.capitalize()}."'
        cta = "Watch now"
    else:
        headline = f"{product}: {phrase}"
        body = f"For {audience}: {message}. {phrase.capitalize()}."
        cta = "Learn more"
    return {
        "id": _new_id("cmv"),
        "channel": channel,
        "channel_title": CHANNEL_MAP[channel]["title"],
        "headline": headline[:200],
        "body": body[:1000],
        "cta": cta,
        "label": "Template copy draft",
        "note": "Built locally from built-in templates (not an LLM); review before publishing.",
    }


def generate_copy(settings: Settings, project_id: str) -> dict[str, Any] | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    channels = project.get("channels") if isinstance(project.get("channels"), list) else ["social"]
    project["variants"] = [_variant_for(project, str(channel)) for channel in channels]
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def render_presenter_ad(settings: Settings, project_id: str, *, voice: Any = None) -> dict[str, Any] | None:
    """Render a local slideshow MP4 (optionally voiced with local TTS) from the campaign video variant."""
    from avatar.services import studio_video

    project = get_project(settings, project_id)
    if project is None:
        return None
    variants = [item for item in project.get("variants") or [] if isinstance(item, dict)]
    if not variants:
        raise ValueError("Generate copy variants before rendering a presenter ad")
    variant = next((item for item in variants if item.get("channel") == "video"), variants[0])
    slides = [
        {"heading": str(variant.get("headline") or project.get("title") or "Campaign"), "body": str(variant.get("body") or "")},
        {"heading": "Call to action", "body": str(variant.get("cta") or "Learn more") + "\n" + "Template copy draft - review before publishing."},
    ]
    script = " ".join(part for part in (str(variant.get("headline") or ""), str(variant.get("body") or ""), str(variant.get("cta") or "")) if part)[:4000]
    if voice is not None and bool(getattr(voice, "configured", True)):
        try:
            video = studio_video.render_talking_presenter(
                settings,
                voice=voice,
                text=script,
                title=str(project.get("title") or "Campaign"),
            )
            project["presenter_ad"] = video
            project["updated_at"] = _now_iso()
            return _replace(settings, project)
        except Exception:
            pass
    wav: bytes | None = None
    if voice is not None and bool(getattr(voice, "configured", True)):
        try:
            wav = voice.synthesize(script, language="en", voice_id="default") if script else None
        except Exception:
            wav = None
    video = studio_video.render_slideshow(
        settings,
        title=f"{project.get('title') or 'Campaign'} - presenter ad storyboard",
        slides=slides,
        accent="#f59e0b",
        audio_bytes=wav,
    )
    video["label"] = "Local voiced presenter-ad storyboard" if video.get("voiced") else "Local presenter-ad storyboard slideshow"
    video["note"] = (
        "Local storyboard video of template campaign copy rendered with Pillow + ffmpeg; synthetic local TTS narration is muxed in. "
        "This is not a lip-synced presenter video."
    )
    project["presenter_ad"] = video
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def localize_project(settings: Settings, project_id: str, *, language: str) -> dict[str, Any] | None:
    """Translate generated variants into one language with the local worker translation model."""
    project = get_project(settings, project_id)
    if project is None:
        return None
    lang = _clean(language, 16).lower()
    if len(lang) < 2 or not lang.replace("-", "").isalnum():
        raise ValueError("Choose a target language code such as es, fr or de")
    variants = project.get("variants") if isinstance(project.get("variants"), list) else []
    if not variants:
        raise ValueError("Generate copy variants before adding a localized version")
    from avatar.services.local_worker import worker_base_url, worker_headers

    base_url = worker_base_url(settings)
    if not base_url:
        raise ValueError("Local translation worker is not configured; no fake translation was created")
    import httpx

    def translate(text: str) -> str:
        cleaned = " ".join(str(text or "").split())
        if not cleaned:
            return ""
        try:
            with httpx.Client(timeout=max(60.0, float(settings.worker_timeout_seconds))) as client:
                response = client.post(
                    f"{base_url}/v1/translate",
                    data={"text": cleaned, "source_language": "en", "target_language": lang},
                    headers=worker_headers(settings),
                )
        except httpx.HTTPError as exc:
            raise ValueError(f"Local translation worker is unreachable ({exc.__class__.__name__}); no fake translation was created") from exc
        if response.status_code != 200:
            detail = ""
            try:
                payload = response.json()
                if isinstance(payload, dict):
                    detail = str(payload.get("detail") or "")
            except ValueError:
                detail = ""
            raise ValueError(detail or "Local translation worker failed; no fake translation was created")
        try:
            body = response.json()
        except ValueError as exc:
            raise ValueError("Local translation worker returned an invalid response") from exc
        result = str(body.get("text") or "").strip() if isinstance(body, dict) else ""
        if not result:
            raise ValueError("Local translation worker returned empty text")
        return result

    localized_variants: list[dict[str, Any]] = []
    for variant in variants:
        if not isinstance(variant, dict):
            continue
        localized_variants.append(
            {
                "id": _new_id("cmv"),
                "source_variant_id": variant.get("id", ""),
                "channel": variant.get("channel", ""),
                "channel_title": variant.get("channel_title", ""),
                "headline": translate(str(variant.get("headline") or ""))[:240],
                "body": translate(str(variant.get("body") or ""))[:1200],
                "cta": translate(str(variant.get("cta") or ""))[:120],
                "label": "Local model translation",
                "note": "Translated locally by the worker translation model; review before publishing.",
            }
        )
    localizations = project.get("localizations") if isinstance(project.get("localizations"), dict) else {}
    localizations[lang] = {
        "language": lang,
        "variants": localized_variants,
        "label": "Local model translation (worker)",
        "note": "Machine translation generated locally on this worker; not human-reviewed; no cloud call.",
        "created_at": _now_iso(),
    }
    project["localizations"] = localizations
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def set_sound(settings: Settings, project_id: str, *, sound_id: str = "") -> dict[str, Any] | None:
    """Attach a local Sound clip as campaign stinger/backing; empty sound_id clears it."""
    from avatar.services import sound as sound_service

    project = get_project(settings, project_id)
    if project is None:
        return None
    cleaned = str(sound_id or "").strip()
    snapshot: dict[str, Any] | None = None
    if cleaned:
        try:
            snapshot = sound_service.clip_snapshot(settings, cleaned)
        except KeyError as exc:
            raise ValueError("Sound clip not found") from exc
    project["sound"] = snapshot
    project["sound_id"] = snapshot["id"] if snapshot else ""
    project["sound_title"] = snapshot["title"] if snapshot else ""
    project["sound_audio_url"] = snapshot["audio_url"] if snapshot else ""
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
    updated_key_message = False
    if replace or not str(project.get("key_message") or "").strip():
        project["key_message"] = _clean(text, 300)
        updated_key_message = True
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
        "updated_key_message": updated_key_message,
    }
    project["updated_at"] = _now_iso()
    return _replace(settings, project)


def export_html(settings: Settings, project_id: str) -> str | None:
    project = get_project(settings, project_id)
    if project is None:
        return None
    esc = html.escape
    cards: list[str] = []
    for variant in project.get("variants") or []:
        cards.append(
            '<article class="card">'
            f'<div class="row"><span class="badge">{esc(str(variant.get("channel_title") or ""))}</span>'
            '<span class="badge draft">Template draft</span></div>'
            f"<h2>{esc(str(variant.get('headline') or ''))}</h2>"
            f'<p class="body">{esc(str(variant.get("body") or ""))}</p>'
            f'<p class="cta">{esc(str(variant.get("cta") or ""))}</p>'
            "</article>"
        )
    body = "".join(cards) if cards else '<p class="hint">No copy variants yet. Generate drafts in Campaign Studio.</p>'
    return f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{esc(str(project.get("title") or "Campaign"))} - Campaign pack</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 24px; background: #f6f5fb; color: #1e1b2e; }}
h1 {{ margin: 0 0 4px; font-size: 26px; }}
h2 {{ margin: 8px 0 6px; font-size: 18px; }}
.meta {{ color: #5d5872; font-size: 13px; margin: 0 0 16px; }}
.grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }}
.card {{ background: #fff; border: 1px solid #e2def0; border-radius: 14px; padding: 14px 16px; }}
.row {{ display: flex; gap: 6px; flex-wrap: wrap; }}
.badge {{ font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; background: #efeafc; color: #4f3bb8; padding: 2px 8px; border-radius: 999px; }}
.badge.draft {{ background: #fdf0d8; color: #8a5200; }}
.body {{ font-size: 13px; line-height: 1.55; margin: 6px 0; white-space: pre-wrap; }}
.cta {{ font-size: 12px; font-weight: 700; color: #4f3bb8; margin: 8px 0 0; }}
.hint {{ color: #5d5872; font-size: 13px; }}
</style></head>
<body>
<p class="meta">Campaign pack - local export - template-based drafts, not an LLM</p>
<h1>{esc(str(project.get("title") or "Campaign"))}</h1>
<p class="meta">Product: {esc(str(project.get("product") or ""))} · Tone: {esc(str(project.get("tone_title") or ""))} · Audience: {esc(str(project.get("audience") or "not set"))}</p>
<p class="meta">Key message: {esc(str(project.get("key_message") or "not set"))}</p>
<section class="grid">{body}</section>
<p class="meta">Review every line before publishing. Exported locally on {esc(_now_iso())}.</p>
</body></html>
"""


def info() -> dict[str, Any]:
    return {
        "tones": [dict(item) for item in TONES],
        "channels": [dict(item) for item in CHANNELS],
        "label": "Template copy draft",
        "local_only": True,
        "llm_used": False,
        "note": (
            "Campaign Studio builds copy variants from deterministic built-in templates (not an "
            "LLM) for review, and exports a self-contained HTML/JSON campaign pack. No cloud "
            "service is called."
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
    page = Image.new("RGB", (width, height), (246, 245, 251))
    draw = ImageDraw.Draw(page)
    margin = 56
    y = 64

    def finish() -> None:
        draw.text(
            (margin, height - 34),
            "Campaign pack - template-based drafts, not an LLM - review every line before publishing",
            font=_pdf_font(10),
            fill=(93, 88, 114),
        )
        pages.append(page)

    def new_page() -> None:
        nonlocal page, draw, y
        finish()
        page = Image.new("RGB", (width, height), (246, 245, 251))
        draw = ImageDraw.Draw(page)
        y = 64

    def lines(text: str, font: Any, fill: tuple[int, int, int], wrap: int = 84) -> None:
        nonlocal y
        for raw in str(text or "").split("\n"):
            for line in textwrap.wrap(raw, width=wrap) or [""]:
                if y > height - 70:
                    new_page()
                draw.text((margin, y), line, font=font, fill=fill)
                y += 23 if getattr(font, "size", 12) >= 14 else 19

    lines(str(project.get("title") or "Campaign"), _pdf_font(26), (30, 27, 46), wrap=44)
    y += 4
    lines(
        f"Product: {project.get('product') or ''} - Tone: {project.get('tone_title') or ''} - Audience: {project.get('audience') or 'not set'}",
        _pdf_font(12),
        (93, 88, 114),
    )
    if project.get("key_message"):
        lines(f"Key message: {project.get('key_message')}", _pdf_font(12), (61, 55, 84))
    y += 14
    variants = project.get("variants") or []
    if not variants:
        lines(
            "No copy variants yet. Generate drafts in Campaign Studio.",
            _pdf_font(13),
            (93, 88, 114),
        )
    for index, variant in enumerate(variants):
        if y > height - 220:
            new_page()
        draw.text(
            (margin, y),
            f"{index + 1}. {variant.get('channel_title') or variant.get('channel') or 'Variant'}",
            font=_pdf_font(15),
            fill=(79, 59, 184),
        )
        y += 26
        lines("Template copy draft", _pdf_font(10), (138, 82, 0))
        y += 2
        lines(str(variant.get("headline") or ""), _pdf_font(16), (30, 27, 46), wrap=64)
        y += 4
        lines(str(variant.get("body") or ""), _pdf_font(12), (61, 55, 84))
        y += 4
        lines(f"CTA: {variant.get('cta') or ''}", _pdf_font(12), (79, 59, 184))
        y += 18
    finish()
    buffer = io.BytesIO()
    pages[0].save(buffer, format="PDF", save_all=True, append_images=pages[1:])
    return buffer.getvalue()
