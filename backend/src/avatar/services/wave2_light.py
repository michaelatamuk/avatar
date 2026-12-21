"""Wave 2 light helpers: Scribe (speaker labels + chapters), Verify (media checks), Scan (text/OCR gate), Revoice (worker speech conversion)."""

from __future__ import annotations

import hashlib
import io
import re
import uuid
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image

from avatar.config import Settings


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def scribe_analyze(text: str) -> dict[str, Any]:
    raw = str(text or "").strip()
    if not raw:
        raise ValueError("Text cannot be empty")
    lines = [line.strip() for line in raw.splitlines() if line.strip()]
    turns: list[dict[str, Any]] = []
    speakers: list[str] = []
    for index, line in enumerate(lines):
        match = re.match(r"^([A-Za-z][\w .'-]{0,28}):\s*(.+)$", line)
        if match:
            speaker, body = match.group(1).strip(), match.group(2).strip()
        else:
            speaker = "Speaker 1" if index % 2 == 0 else "Speaker 2"
            body = line
        if speaker not in speakers:
            speakers.append(speaker)
        turns.append({"order": len(turns) + 1, "speaker": speaker, "text": body[:2000]})
    if len(speakers) < 2 and len(lines) >= 2 and not any(re.match(r"^[A-Za-z][\w .'-]{0,28}:", line) for line in lines):
        for index, turn in enumerate(turns):
            turn["speaker"] = "Speaker 1" if index % 2 == 0 else "Speaker 2"
        speakers = ["Speaker 1", "Speaker 2"]
    chapters: list[dict[str, Any]] = []
    chunk_size = max(3, min(8, len(turns) // 3 or 3))
    for index in range(0, len(turns), chunk_size):
        group = turns[index : index + chunk_size]
        title_words = group[0]["text"].split()[:6]
        chapters.append(
            {
                "order": len(chapters) + 1,
                "title": " ".join(title_words)[:80] or f"Chapter {len(chapters) + 1}",
                "start_turn": group[0]["order"],
                "end_turn": group[-1]["order"],
                "summary": group[0]["text"][:160],
            }
        )
    return {
        "turns": turns,
        "speakers": speakers,
        "chapters": chapters,
        "speaker_count": len(speakers),
        "label": "Local speaker labels",
        "note": "Scribe ran locally with a rule-based speaker/chapter pass; connect a local diarization model for acoustic speaker separation.",
        "created_at": _now(),
    }


OCR_NEEDS_WORKER = "OCR needs a local OCR worker for images/PDF; upload TXT, Markdown, CSV or DOCX, or connect a local OCR worker."
OCR_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff", ".pdf"}


def _worker_ocr(
    settings: Settings,
    file_bytes: bytes,
    filename: str,
    content_type: str,
) -> tuple[str, str, dict[str, Any]]:
    from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

    status = worker_capability(settings, "ocr")
    base_url = worker_base_url(settings)
    if not status.get("worker_available") or not base_url:
        raise ValueError(OCR_NEEDS_WORKER)
    import httpx

    try:
        with httpx.Client(timeout=max(60.0, float(settings.worker_timeout_seconds))) as client:
            response = client.post(
                f"{base_url}/v1/ocr",
                files={"file": (filename or "document.png", file_bytes, content_type or "application/octet-stream")},
                headers=worker_headers(settings),
            )
    except httpx.HTTPError as exc:
        raise ValueError(f"Local OCR worker is unreachable ({exc.__class__.__name__})") from exc
    if response.status_code != 200:
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                detail = str(payload.get("detail") or "")
        except ValueError:
            detail = ""
        raise ValueError(detail or f"Local OCR worker returned HTTP {response.status_code}")
    try:
        payload = response.json()
    except ValueError as exc:
        raise ValueError("Local OCR worker returned an invalid response") from exc
    if not isinstance(payload, dict):
        raise ValueError("Local OCR worker returned an invalid response")
    text = str(payload.get("text") or "").strip()
    if not text:
        raise ValueError("No readable text found in this document")
    source = str(payload.get("source") or "ocr")
    meta: dict[str, Any] = {
        "engine": str(payload.get("engine") or "RapidOCR"),
        "page_count": int(payload.get("page_count") or 1),
        "pages": payload.get("pages") if isinstance(payload.get("pages"), list) else [],
    }
    return text[:50000], source, meta


def _extract_text(
    file_bytes: bytes,
    filename: str,
    content_type: str,
    settings: Settings | None = None,
) -> tuple[str, str, dict[str, Any]]:
    name = (filename or "").lower()
    ctype = (content_type or "").lower()
    if ctype.startswith("text/") or name.endswith((".txt", ".md", ".csv", ".json")):
        return file_bytes.decode("utf-8", "replace")[:50000], "text", {}
    if name.endswith(".docx") or "wordprocessingml" in ctype:
        import xml.etree.ElementTree as ET
        import zipfile

        try:
            with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
                root = ET.fromstring(zf.read("word/document.xml"))
            parts = [node.text or "" for node in root.iter() if node.tag.endswith("}t")]
            return " ".join(parts)[:50000], "docx", {}
        except Exception as exc:
            raise ValueError("Could not read DOCX document") from exc
    suffix = Path(name).suffix
    is_image_or_pdf = ctype.startswith("image/") or ctype == "application/pdf" or suffix in OCR_SUFFIXES or file_bytes[:5] == b"%PDF-"
    if settings is not None and is_image_or_pdf:
        return _worker_ocr(settings, file_bytes, filename, content_type)
    raise ValueError(OCR_NEEDS_WORKER)


def scan_document(
    file_bytes: bytes,
    filename: str,
    content_type: str,
    settings: Settings | None = None,
) -> dict[str, Any]:
    if not file_bytes:
        raise ValueError("Document is empty")
    text, source, meta = _extract_text(file_bytes, filename, content_type, settings=settings)
    cleaned = " ".join(text.split())
    if not cleaned:
        raise ValueError("No readable text found in this document")
    tables = [line.split(",") for line in text.splitlines()[:50] if "," in line][:10]
    ocr_used = source in {"ocr", "pdf-ocr"}
    if ocr_used:
        engine = str(meta.get("engine") or "RapidOCR")
        note = f"Text extracted locally with local OCR worker ({engine}); no cloud OCR was called."
        label = "Local OCR scan"
    else:
        engine = ""
        note = "Text extracted locally from " + source + "; image/PDF OCR needs a local OCR worker (no fake OCR)."
        label = "Local document scan"
    result: dict[str, Any] = {
        "filename": filename or "document",
        "source": source,
        "text": text[:50000],
        "chars": len(cleaned),
        "words": len(cleaned.split()),
        "tables": tables,
        "label": label,
        "ocr_used": ocr_used,
        "note": note,
        "created_at": _now(),
    }
    if ocr_used:
        result["ocr"] = {"engine": engine, "page_count": int(meta.get("page_count") or 1)}
        if meta.get("pages"):
            result["pages"] = meta["pages"]
    return result


def verify_media(file_bytes: bytes, filename: str, content_type: str) -> dict[str, Any]:
    if not file_bytes:
        raise ValueError("File is empty")
    sha256 = hashlib.sha256(file_bytes).hexdigest()
    name = (filename or "file").lower()
    ctype = (content_type or "").lower()
    checks: list[dict[str, Any]] = [{"id": "sha256", "status": "info", "label": "SHA-256", "detail": sha256}]
    metadata: dict[str, Any] = {}
    ai_markers: list[str] = []
    if ctype.startswith("image/") or name.endswith((".png", ".jpg", ".jpeg", ".webp")):
        try:
            with Image.open(io.BytesIO(file_bytes)) as image:
                metadata = {str(k): str(v)[:200] for k, v in (image.info or {}).items() if isinstance(v, str)}
                checks.append(
                    {
                        "id": "format",
                        "status": "info",
                        "label": "Image format",
                        "detail": f"{image.format} {image.size[0]}×{image.size[1]}",
                    }
                )
        except Exception as exc:
            raise ValueError("File is not a readable image") from exc
        raw_text = file_bytes[:200000].decode("latin-1", "ignore").lower()
        for marker in ("ai-generated", "ai generated", "aigc", "avatar imagine", "synthetic"):
            if marker in raw_text:
                ai_markers.append(marker)
    elif ctype.startswith("audio/") or name.endswith((".wav", ".mp3", ".ogg")):
        if file_bytes[:4] == b"RIFF":
            try:
                with wave.open(io.BytesIO(file_bytes), "rb") as reader:
                    metadata = {
                        "channels": str(reader.getnchannels()),
                        "sample_rate": str(reader.getframerate()),
                        "frames": str(reader.getnframes()),
                    }
                    checks.append(
                        {
                            "id": "format",
                            "status": "info",
                            "label": "WAV audio",
                            "detail": f"{reader.getnchannels()} ch · {reader.getframerate()} Hz",
                        }
                    )
            except Exception:
                pass
        for marker in ("ai-generated", "aigc", "synthetic"):
            if marker in file_bytes[:200000].decode("latin-1", "ignore").lower():
                ai_markers.append(marker)
    else:
        for marker in ("ai-generated", "aigc", "synthetic"):
            if marker in file_bytes[:100000].decode("latin-1", "ignore").lower():
                ai_markers.append(marker)
    if ai_markers:
        checks.append(
            {
                "id": "ai_markers",
                "status": "warn",
                "label": "AI-generation markers",
                "detail": ", ".join(sorted(set(ai_markers))),
            }
        )
    else:
        checks.append(
            {
                "id": "ai_markers",
                "status": "unknown",
                "label": "AI-generation markers",
                "detail": "No embedded marker found; absence does not prove real footage",
            }
        )
    checks.append(
        {
            "id": "metadata",
            "status": "info" if metadata else "unknown",
            "label": "Embedded metadata",
            "detail": ", ".join(metadata.keys()) if metadata else "No readable embedded metadata",
        }
    )
    return {
        "filename": filename or "file",
        "size_bytes": len(file_bytes),
        "sha256": sha256,
        "checks": checks,
        "metadata": metadata,
        "label": "Local media checks",
        "note": "Local metadata/marker/hash checks only — probabilistic and not a definitive authenticity verdict; no cloud detector is called.",
        "created_at": _now(),
    }


def _revoice_dir(settings: Settings) -> Path:
    return settings.home / "revoice" / "clips"


def revoice_speech(
    settings: Settings,
    *,
    audio_bytes: bytes,
    filename: str,
    media_type: str,
    voice_id: str = "default",
    consent_confirmed: bool = False,
) -> dict[str, Any]:
    if not consent_confirmed:
        raise ValueError("Confirm you have the right to use this recording and consent to local voice conversion")
    if not audio_bytes:
        raise ValueError("Audio is empty")
    if len(audio_bytes) > settings.max_audio_upload_bytes:
        raise ValueError("Audio is too large")
    from avatar.services import karaoke as karaoke_service

    wav = karaoke_service._call_worker_cover(
        settings,
        audio_bytes,
        filename or "speech.wav",
        media_type or "audio/wav",
        voice_id or "default",
    )
    if not wav:
        raise RuntimeError("Speech voice conversion needs the local voice-conversion worker (Seed-VC/RVC); no fake output was created")
    directory = _revoice_dir(settings)
    directory.mkdir(parents=True, exist_ok=True)
    clip_id = f"rv-{uuid.uuid4().hex[:10]}"
    target = directory / f"{clip_id}.wav"
    target.write_bytes(wav)
    return {
        "id": clip_id,
        "voice_id": voice_id or "default",
        "audio_url": f"/api/revoice/clips/{clip_id}",
        "bytes": len(wav),
        "label": "AI-generated revoice",
        "note": "Local speech-to-speech conversion through the local worker; labelled synthetic where presented.",
        "created_at": _now(),
    }


def revoice_path(settings: Settings, clip_id: str) -> Path:
    if not re.fullmatch(r"rv-[a-z0-9]+", clip_id):
        raise KeyError(clip_id)
    path = _revoice_dir(settings) / f"{clip_id}.wav"
    if not path.is_file():
        raise KeyError(clip_id)
    return path
