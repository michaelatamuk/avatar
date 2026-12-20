"""Media Desk Studio: local-only media intake ledger and disclosure pages.

Each record stores a local copy of an uploaded file, its SHA-256 hash, source/licence metadata
and an explicit disclosure status. Public disclosure pages are self-contained HTML built on this
machine. This is a local ledger and disclosure page, not a C2PA signer; that boundary is labelled
honestly. No cloud service is called.
"""

from __future__ import annotations

import hashlib
import html
import json
import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

STATUSES = [
    {"id": "unknown", "title": "Unknown / not stated"},
    {"id": "human-made", "title": "Human-made"},
    {"id": "ai-generated", "title": "AI-generated"},
    {"id": "ai-assisted", "title": "AI-assisted"},
]
STATUS_TITLES = {item["id"]: item["title"] for item in STATUSES}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _new_id() -> str:
    return f"prv-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def _clean(value: str, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _clean_multiline(value: str, limit: int) -> str:
    return str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:limit]


def _root(settings: Settings) -> Path:
    return settings.home / "provenance"


def _files_dir(settings: Settings) -> Path:
    return _root(settings) / "files"


def _records_path(settings: Settings) -> Path:
    return _root(settings) / "records.json"


def _read_records(settings: Settings) -> list[dict[str, Any]]:
    path = _records_path(settings)
    if not path.is_file():
        return []
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = loaded.get("records") if isinstance(loaded, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _write_records(settings: Settings, items: list[dict[str, Any]]) -> None:
    path = _records_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(
            json.dumps({"records": items[:200]}, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _replace(settings: Settings, updated: dict[str, Any]) -> dict[str, Any]:
    items = _read_records(settings)
    for index, item in enumerate(items):
        if item.get("id") == updated.get("id"):
            items[index] = updated
            break
    _write_records(settings, items)
    return updated


def list_records(settings: Settings) -> list[dict[str, Any]]:
    return sorted(
        _read_records(settings), key=lambda item: str(item.get("created_at", "")), reverse=True
    )


def get_record(settings: Settings, record_id: str) -> dict[str, Any] | None:
    return next((item for item in _read_records(settings) if item.get("id") == record_id), None)


def file_path(settings: Settings, record_id: str) -> tuple[Path, str]:
    record = get_record(settings, record_id)
    if record is None:
        raise KeyError("Record not found")
    path = _files_dir(settings) / str(record.get("stored_filename") or "")
    if not path.is_file():
        raise KeyError("Record not found")
    return path, str(record.get("media_type") or "application/octet-stream")


def _safe_suffix(filename: str) -> str:
    suffix = Path(filename or "file.bin").suffix.lower()
    return suffix if re.fullmatch(r"\.[a-z0-9]{1,8}", suffix) else ".bin"


def _validate_status(status: str) -> str:
    cleaned = str(status or "unknown").strip().lower()
    if cleaned not in STATUS_TITLES:
        raise ValueError(f"disclosure_status must be one of {', '.join(STATUS_TITLES)}")
    return cleaned


def create_record(
    settings: Settings,
    *,
    file_bytes: bytes,
    filename: str,
    media_type: str,
    title: str = "",
    creator: str = "",
    source: str = "",
    licence: str = "",
    disclosure_status: str = "unknown",
    notes: str = "",
) -> dict[str, Any]:
    if not file_bytes:
        raise ValueError("File is empty")
    status_id = _validate_status(disclosure_status)
    record_id = _new_id()
    suffix = _safe_suffix(filename)
    directory = _files_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    stored_name = f"{record_id}{suffix}"
    target = directory / stored_name
    temp = directory / f".{stored_name}.tmp"
    try:
        temp.write_bytes(file_bytes)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    digest = hashlib.sha256(file_bytes).hexdigest()
    now = _now_iso()
    record: dict[str, Any] = {
        "id": record_id,
        "title": _clean(title, 160) or Path(filename or "Media").stem[:160] or "Untitled media",
        "creator": _clean(creator, 120),
        "source": _clean(source, 300),
        "licence": _clean(licence, 160),
        "disclosure_status": status_id,
        "disclosure_title": STATUS_TITLES[status_id],
        "notes": _clean_multiline(notes, 2000),
        "original_filename": filename[:200],
        "media_type": (media_type or "application/octet-stream")[:120],
        "bytes": len(file_bytes),
        "sha256": digest,
        "stored_filename": stored_name,
        "created_at": now,
        "updated_at": now,
        "label": "Local media ledger",
        "note": (
            "Local intake ledger: a copy, SHA-256 hash and stated source/licence are kept on this "
            "machine and shown on an HTML disclosure page. This is not a C2PA signature and "
            "does not independently prove authorship."
        ),
        "file_url": f"/api/provenance/records/{record_id}/file",
        "page_url": f"/api/provenance/records/{record_id}/page",
        "export_url": f"/api/provenance/records/{record_id}/export?format=html",
    }
    _write_records(settings, [record, *_read_records(settings)])
    return record


def update_record(
    settings: Settings,
    record_id: str,
    *,
    title: str | None = None,
    creator: str | None = None,
    source: str | None = None,
    licence: str | None = None,
    disclosure_status: str | None = None,
    notes: str | None = None,
) -> dict[str, Any] | None:
    record = get_record(settings, record_id)
    if record is None:
        return None
    if title is not None:
        cleaned = _clean(title, 160)
        if not cleaned:
            raise ValueError("Title cannot be empty")
        record["title"] = cleaned
    if creator is not None:
        record["creator"] = _clean(creator, 120)
    if source is not None:
        record["source"] = _clean(source, 300)
    if licence is not None:
        record["licence"] = _clean(licence, 160)
    if disclosure_status is not None:
        status_id = _validate_status(disclosure_status)
        record["disclosure_status"] = status_id
        record["disclosure_title"] = STATUS_TITLES[status_id]
    if notes is not None:
        record["notes"] = _clean_multiline(notes, 2000)
    record["updated_at"] = _now_iso()
    return _replace(settings, record)


def delete_record(settings: Settings, record_id: str) -> bool:
    items = _read_records(settings)
    target = next((item for item in items if item.get("id") == record_id), None)
    remaining = [item for item in items if item.get("id") != record_id]
    if len(remaining) == len(items):
        return False
    _write_records(settings, remaining)
    if target is not None:
        (_files_dir(settings) / str(target.get("stored_filename") or "")).unlink(missing_ok=True)
    return True


def export_html(settings: Settings, record_id: str) -> str | None:
    record = get_record(settings, record_id)
    if record is None:
        return None
    esc = html.escape
    status = str(record.get("disclosure_status") or "unknown")
    badge_class = {
        "human-made": "human",
        "ai-generated": "ai",
        "ai-assisted": "assisted",
    }.get(status, "unknown")
    fields = [
        ("Title", record.get("title")),
        ("Creator", record.get("creator")),
        ("Source", record.get("source")),
        ("Licence", record.get("licence")),
        ("Disclosure", record.get("disclosure_title")),
        ("Original filename", record.get("original_filename")),
        ("Media type", record.get("media_type")),
        ("Size", f"{record.get('bytes', 0)} bytes"),
        ("SHA-256", record.get("sha256")),
        ("Recorded", record.get("created_at")),
        ("Updated", record.get("updated_at")),
    ]
    rows = "".join(
        f"<tr><th>{esc(label)}</th><td>{esc(str(value or 'â€”'))}</td></tr>" for label, value in fields
    )
    notes = str(record.get("notes") or "")
    return f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{esc(str(record.get("title") or "Media"))} - Disclosure</title>
<style>
body {{ font-family: 'Segoe UI', Arial, sans-serif; margin: 24px; background: #f6f6f4; color: #1f2328; }}
h1 {{ margin: 0 0 6px; font-size: 26px; }}
.meta {{ color: #5b6470; font-size: 13px; margin: 0 0 14px; }}
.badge {{ display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; padding: 3px 10px; border-radius: 999px; margin-bottom: 10px; }}
.badge.human {{ background: #e3f1e8; color: #1f5c3a; }}
.badge.ai {{ background: #fdf0d8; color: #8a5200; }}
.badge.assisted {{ background: #e8ecf8; color: #2c4382; }}
.badge.unknown {{ background: #eceff3; color: #4a5360; }}
table {{ border-collapse: collapse; width: 100%; max-width: 880px; background: #fff; border: 1px solid #e1e4e8; border-radius: 12px; overflow: hidden; }}
th, td {{ text-align: left; padding: 9px 12px; border-bottom: 1px solid #eef0f2; font-size: 13px; vertical-align: top; }}
th {{ width: 190px; color: #5b6470; font-weight: 600; }}
code {{ font-family: Consolas, monospace; font-size: 12px; word-break: break-all; }}
.notes {{ max-width: 880px; background: #fff; border: 1px solid #e1e4e8; border-radius: 12px; padding: 12px 14px; margin-top: 14px; font-size: 13px; line-height: 1.5; white-space: pre-wrap; }}
footer {{ margin-top: 18px; color: #6b7480; font-size: 11px; max-width: 880px; }}
</style></head>
<body>
<p class="meta">Media disclosure record - local ledger</p>
<h1>{esc(str(record.get("title") or "Media"))}</h1>
<span class="badge {badge_class}">{esc(str(record.get("disclosure_title") or "Unknown / not stated"))}</span>
<table>{rows}</table>
{f'<div class="notes">{esc(notes)}</div>' if notes else ""}
<footer>{esc(str(record.get("note") or ""))} Exported locally on {esc(_now_iso())}.</footer>
</body></html>
"""


def info() -> dict[str, Any]:
    return {
        "statuses": [dict(item) for item in STATUSES],
        "label": "Local media ledger",
        "local_only": True,
        "c2pa_signed": False,
        "note": (
            "Provenance Studio stores a local copy, SHA-256 hash, stated source/licence and an "
            "explicit disclosure status, and exports an HTML disclosure page. It is not a C2PA "
            "signature and does not independently prove authorship. No cloud service is called."
        ),
    }

