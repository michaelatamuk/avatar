"""Provenance manifests for the "How this was made" panel and downloadable receipts."""

from __future__ import annotations

import contextlib
import hashlib
import hmac
import json
import secrets
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from avatar import APP_NAME, __version__
from avatar.config import Settings
from avatar.models import (
    ConsentRecord,
    Memory,
    Persona,
    RenderJob,
    ShareLink,
    WatermarkRecord,
)
from avatar.services.aigc import (
    AIGC_LABEL_GENERATED,
    AIGC_MP4_USER_TYPE,
    build_aigc_metadata,
    encode_aigc_metadata,
    parse_aigc_metadata,
)
from avatar.services.audit import AuditLog
from avatar.services.media import VOICE_CONSENT_SCOPES, read_voice_meta, voice_consent_expired
from avatar.services.policy import TOOL_POLICIES
from avatar.services.watermark import WATERMARK_SCHEME

AI_LABEL = "AI-generated content"
MANIFEST_FORMAT = "avatar-provenance-manifest-v1"
MANIFEST_VERSION = 1
SIGNATURE_ALG = "HMAC-SHA256"
# 16-byte ISO BMFF user type for the provenance box appended to rendered MP4 files.
MP4_USER_TYPE = b"avatar-prov-v1\x00\x00"

_SIGNED_EXCLUDED = {"signature"}


def _sha256_file(path: Any) -> str | None:
    import pathlib

    candidate = pathlib.Path(path)
    try:
        return hashlib.sha256(candidate.read_bytes()).hexdigest()
    except OSError:
        return None


def _iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.isoformat(timespec="seconds")


def _consent_payload(session: Session, persona_id: str) -> dict[str, Any] | None:
    row = session.scalars(
        select(ConsentRecord)
        .where(ConsentRecord.persona_id == persona_id, ConsentRecord.kind == "voice")
        .order_by(ConsentRecord.created_at.desc())
    ).first()
    if row is None:
        return None
    active = row.revoked_at is None and (
        row.expires_at is None
        or (
            (row.expires_at if row.expires_at.tzinfo else row.expires_at.replace(tzinfo=UTC))
            > datetime.now(UTC)
        )
    )
    import json

    try:
        scopes = json.loads(row.scopes)
    except ValueError:
        scopes = list(VOICE_CONSENT_SCOPES)
    return {
        "id": row.id,
        "subject_attestation": row.subject_attestation,
        "scopes": scopes if isinstance(scopes, list) else list(VOICE_CONSENT_SCOPES),
        "sample_sha256": row.sample_sha256,
        "evidence_hash": row.evidence_hash,
        "created_at": _iso(row.created_at),
        "expires_at": _iso(row.expires_at),
        "revoked_at": _iso(row.revoked_at),
        "active": active,
    }


def _key_path(settings: Settings) -> Path:
    return settings.home / "provenance.key"


def signing_key(settings: Settings, *, create: bool = True) -> bytes | None:
    """Load (or lazily create) the per-install manifest signing key."""
    path = _key_path(settings)
    try:
        key = path.read_bytes()
    except OSError:
        key = b""
    if len(key) >= 16:
        return key
    if not create:
        return None
    path.parent.mkdir(parents=True, exist_ok=True)
    key = secrets.token_bytes(32)
    path.write_bytes(key)
    with contextlib.suppress(OSError):
        path.chmod(0o600)
    return key


def key_id_for(settings: Settings) -> str | None:
    key = signing_key(settings, create=False)
    if key is None:
        return None
    return hashlib.sha256(key).hexdigest()[:16]


def _canonical_manifest(manifest: dict[str, Any]) -> bytes:
    body = {key: value for key, value in manifest.items() if key not in _SIGNED_EXCLUDED}
    return json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode(
        "utf-8"
    )


def sign_manifest(manifest: dict[str, Any], settings: Settings) -> dict[str, Any]:
    key = signing_key(settings, create=True)
    assert key is not None
    signed = {key_name: value for key_name, value in manifest.items() if key_name != "signature"}
    digest = hmac.new(key, _canonical_manifest(signed), hashlib.sha256).hexdigest()
    signed["signature"] = {
        "alg": SIGNATURE_ALG,
        "key_id": hashlib.sha256(key).hexdigest()[:16],
        "value": digest,
    }
    return signed


def verify_manifest_signature(manifest: dict[str, Any], settings: Settings) -> tuple[bool, str]:
    signature = manifest.get("signature")
    if not isinstance(signature, dict):
        return False, "The manifest has no signature."
    if signature.get("alg") != SIGNATURE_ALG:
        return False, "Unsupported manifest signature algorithm."
    key = signing_key(settings, create=False)
    if key is None:
        return False, "This Avatar instance has no provenance signing key yet."
    if signature.get("key_id") != hashlib.sha256(key).hexdigest()[:16]:
        return False, "The manifest was signed by a different Avatar instance or key."
    expected = hmac.new(key, _canonical_manifest(manifest), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(str(signature.get("value", "")), expected):
        return False, "The manifest signature does not match its contents."
    return True, "Manifest signature is valid."


def _mp4_box(payload: bytes, user_type: bytes = MP4_USER_TYPE) -> bytes:
    return (len(payload) + 8 + 16).to_bytes(4, "big") + b"uuid" + user_type + payload


def _find_uuid_box(video: bytes, user_type: bytes) -> tuple[bytes, int, int] | None:
    offset = 0
    size = len(video)
    while offset + 8 <= size:
        box_size = int.from_bytes(video[offset : offset + 4], "big")
        header = 8
        if box_size == 1:
            if offset + 16 > size:
                break
            box_size = int.from_bytes(video[offset + 8 : offset + 16], "big")
            header = 16
        elif box_size == 0:
            box_size = size - offset
        if box_size < header or offset + box_size > size:
            break
        if (
            video[offset + 4 : offset + 8] == b"uuid"
            and video[offset + header : offset + header + 16] == user_type
        ):
            return (
                video[offset + header + 16 : offset + box_size],
                offset,
                offset + box_size,
            )
        offset += box_size
    # Fallback for players/tools that rearranged or padded the file.
    marker = b"uuid" + user_type
    index = video.rfind(marker)
    if index < 4:
        return None
    box_start = index - 4
    box_size = int.from_bytes(video[box_start:index], "big")
    box_end = box_start + box_size
    if box_size < 24 or box_end > size:
        return None
    return video[index + 20 : box_end], box_start, box_end


def embed_manifest_in_mp4(video: bytes, manifest: dict[str, Any], *, producer: str = "") -> bytes:
    """Append the signed manifest box and the GB 45438-2025 Annex E AIGC metadata box."""
    payload = json.dumps(
        manifest, separators=(",", ":"), sort_keys=True, ensure_ascii=False
    ).encode("utf-8")
    metadata = build_aigc_metadata(manifest, producer=producer)
    aigc_payload = encode_aigc_metadata(metadata)
    return video + _mp4_box(payload, MP4_USER_TYPE) + _mp4_box(aigc_payload, AIGC_MP4_USER_TYPE)


def extract_manifest_from_mp4(video: bytes) -> tuple[dict[str, Any], int, int] | None:
    """Find the Avatar provenance box in an MP4; returns (manifest, box_start, box_end)."""
    found = _find_uuid_box(video, MP4_USER_TYPE)
    if found is None:
        return None
    payload, start, end = found
    try:
        manifest = json.loads(payload.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        return None
    if not isinstance(manifest, dict):
        return None
    return manifest, start, end


def extract_aigc_from_mp4(video: bytes) -> dict[str, Any] | None:
    """Read the GB 45438-2025 Annex E AIGC metadata box from an Avatar MP4."""
    found = _find_uuid_box(video, AIGC_MP4_USER_TYPE)
    if found is None:
        return None
    payload, _start, _end = found
    return parse_aigc_metadata(payload)


def _strip_mp4_boxes(video: bytes, boxes: list[tuple[int, int]]) -> bytes:
    cleaned = video
    for start, end in sorted(boxes, key=lambda item: item[0], reverse=True):
        cleaned = cleaned[:start] + cleaned[end:]
    return cleaned


def video_bytes_without_manifest(video: bytes) -> tuple[bytes, dict[str, Any] | None]:
    extracted = extract_manifest_from_mp4(video)
    boxes: list[tuple[int, int]] = []
    manifest: dict[str, Any] | None = None
    if extracted is not None:
        manifest, start, end = extracted
        boxes.append((start, end))
    aigc_box = _find_uuid_box(video, AIGC_MP4_USER_TYPE)
    if aigc_box is not None:
        boxes.append((aigc_box[1], aigc_box[2]))
    if not boxes:
        return video, manifest
    return _strip_mp4_boxes(video, boxes), manifest


def verify_mp4_provenance(video: bytes, settings: Settings) -> dict[str, Any]:
    """Verify embedded manifest signature, content hash and AIGC metadata in an MP4."""
    extracted = extract_manifest_from_mp4(video)
    if extracted is None:
        return {
            "verified": False,
            "kind": "video",
            "reasons": ["No embedded Avatar provenance manifest was found in this file."],
            "manifest": None,
            "aigc": None,
        }
    manifest, start, end = extracted
    signature_valid, signature_reason = verify_manifest_signature(manifest, settings)
    boxes = [(start, end)]
    aigc = extract_aigc_from_mp4(video)
    aigc_box = _find_uuid_box(video, AIGC_MP4_USER_TYPE)
    if aigc_box is not None:
        boxes.append((aigc_box[1], aigc_box[2]))
    stripped = _strip_mp4_boxes(video, boxes)
    expected = ""
    content = manifest.get("content")
    if isinstance(content, dict):
        expected = str(content.get("sha256") or "")
    actual = hashlib.sha256(stripped).hexdigest()
    hash_valid = bool(expected) and hmac.compare_digest(expected, actual)
    reasons: list[str] = []
    if not signature_valid:
        reasons.append(signature_reason)
    if not hash_valid:
        reasons.append("The media bytes do not match the hash recorded in the manifest.")
    verified = signature_valid and hash_valid
    content_id = str(content.get("id") or "") if isinstance(content, dict) else ""
    result: dict[str, Any] = {
        "verified": verified,
        "kind": "video",
        "label": manifest.get("label", AI_LABEL),
        "signature_valid": signature_valid,
        "hash_valid": hash_valid,
        "reasons": [] if verified else reasons,
        "manifest": manifest if signature_valid else None,
        "aigc": aigc,
        "aigc_valid": bool(
            aigc is not None
            and str(aigc.get("Label", "")) == AIGC_LABEL_GENERATED
            and str(aigc.get("ProduceID", "")) == content_id
        ),
    }
    if isinstance(content, dict):
        result["content_type"] = content.get("type")
        result["content_id"] = content.get("id")
        result["content_sha256"] = content.get("sha256")
    return result


def _artifact_video_sha256(settings: Settings, job_id: str) -> str | None:
    path = settings.home / "renders" / f"{job_id}.mp4"
    try:
        data = path.read_bytes()
    except OSError:
        return None
    stripped, _manifest = video_bytes_without_manifest(data)
    return hashlib.sha256(stripped).hexdigest()


def build_persona_manifest(
    session: Session,
    settings: Settings,
    persona: Persona,
    job: RenderJob | None = None,
    *,
    content_type: str | None = None,
    content_id: str | None = None,
    watermark_token: str | None = None,
    video_sha256: str | None = None,
    aspect: str | None = None,
    captions: str | None = None,
    sign: bool = True,
) -> dict[str, Any]:
    photo_rel = persona.photo_path
    photo_path = settings.media_root / photo_rel if photo_rel else None
    photo_sha = _sha256_file(photo_path) if photo_path is not None else None
    voice_meta = read_voice_meta(settings.media_root, persona.id)
    consented_clone = bool(persona.voice_sample_path) and voice_meta is not None
    voice_expired = bool(consented_clone and voice_consent_expired(voice_meta))
    if consented_clone and not voice_expired:
        voice = {
            "type": "cloned",
            "voice_id": "custom",
            "consent": _consent_payload(session, persona.id),
            "consent_version": voice_meta.get("consent_version", "1.0") if voice_meta else None,
            "scopes": voice_meta.get("scopes", list(VOICE_CONSENT_SCOPES)) if voice_meta else [],
            "sample_sha256": voice_meta.get("sample_sha256") if voice_meta else None,
            "evidence_hash": voice_meta.get("evidence_hash") if voice_meta else None,
            "consent_at": voice_meta.get("consent_at") if voice_meta else None,
            "expires_at": voice_meta.get("expires_at") if voice_meta else None,
        }
    else:
        voice = {
            "type": "preset",
            "voice_id": persona.voice_id if persona.voice_id not in {"", "custom"} else "default",
            "consent": _consent_payload(session, persona.id),
            "consent_expired": voice_expired,
        }

    memory_count = (
        session.scalar(
            select(func.count()).select_from(Memory).where(Memory.persona_id == persona.id)
        )
        or 0
    )
    render_total = (
        session.scalar(
            select(func.count()).select_from(RenderJob).where(RenderJob.persona_id == persona.id)
        )
        or 0
    )
    render_ready = (
        session.scalar(
            select(func.count())
            .select_from(RenderJob)
            .where(RenderJob.persona_id == persona.id, RenderJob.status == "ready")
        )
        or 0
    )
    active_shares = (
        session.scalar(
            select(func.count())
            .select_from(ShareLink)
            .where(
                ShareLink.resource_type == "render",
                ShareLink.revoked.is_(False),
            )
        )
        or 0
    )
    audit = AuditLog(settings.home)
    recent = audit.recent(1)
    resolved_type = content_type or ("presenter_render" if job is not None else "persona")
    resolved_id = content_id or (job.id if job is not None else persona.id)
    token = watermark_token
    if token is None and job is not None:
        watermark_row = session.scalars(
            select(WatermarkRecord)
            .where(
                WatermarkRecord.content_type == "presenter_render",
                WatermarkRecord.content_id == job.id,
            )
            .order_by(WatermarkRecord.created_at.desc())
        ).first()
        if watermark_row is not None:
            token = watermark_row.token
    artifact_sha = video_sha256
    if artifact_sha is None and job is not None:
        artifact_sha = _artifact_video_sha256(settings, job.id)
    consent = voice.get("consent")
    consent_id = (
        consent.get("id") if isinstance(consent, dict) and consent.get("active", True) else None
    )
    is_video = resolved_type in {"presenter_render", "video_reply", "presenter_preview"}
    resolved_aspect = aspect or (job.aspect if job is not None else "original")
    resolved_captions = captions or (job.captions if job is not None else "none")
    manifest_format = MANIFEST_FORMAT
    manifest_version = MANIFEST_VERSION
    manifest: dict[str, Any] = {
        "format": manifest_format,
        "version": manifest_version,
        "label": AI_LABEL,
        "content_id": resolved_id,
        "consent_id": consent_id,
        "content": {
            "type": resolved_type,
            "id": resolved_id,
            "sha256": artifact_sha,
            "aspect": resolved_aspect,
            "captions": resolved_captions,
        },
        "app": {"name": APP_NAME, "version": __version__},
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "persona": {
            "id": persona.id,
            "name": persona.name,
            "mode": persona.mode,
            "language": persona.language,
        },
        "photo": {
            "present": photo_sha is not None,
            "sha256": photo_sha,
        },
        "voice": voice,
        "memory": {"count": memory_count},
        "renders": {"total": render_total, "ready": render_ready},
        "shares": {"active_render_links": active_shares},
        "models": {
            "speech_recognition": "faster-whisper large-v3 (local GPU worker, when configured)",
            "speech_synthesis": (
                "Qwen3-TTS 1.7B CustomVoice (preset) / Base (consented zero-shot clone), "
                "local GPU worker"
            ),
            "lip_sync": "MuseTalk 1.5 (persistent local renderer, when configured)",
            "language_model": (
                "offline mock provider"
                if settings.llm_provider == "mock"
                else settings.llm_provider
            ),
        },
        "tools": {
            name: {"risk": policy.risk, "approval_required": policy.approval_required}
            for name, policy in TOOL_POLICIES.items()
        },
        "audit": {
            "tail_hash": recent[0].get("hash") if recent else None,
            "verified": audit.verify(),
        },
        "layers": {
            "visible_mark": {
                "label": AI_LABEL,
                "surfaces": ["burned_in_video", "share_badge", "exported_text", "provenance_panel"],
                "burned_in": is_video,
            },
            "audio_watermark": {
                "scheme": WATERMARK_SCHEME,
                "token": token,
                "embedded": bool(token and is_video),
            },
            "manifest": {
                "format": manifest_format,
                "version": manifest_version,
                "embedded_in": "mp4 uuid box" if is_video else "sidecar json",
                "signature_alg": SIGNATURE_ALG,
            },
            "c2pa": {
                "status": "reference_assertions",
                "note": (
                    "C2PA-shaped assertion set is included and verifiable by Avatar; optional "
                    "external C2PA signing (c2pa tool) is not configured."
                ),
            },
        },
        "assertions": [
            {
                "label": "c2pa.actions",
                "data": {
                    "actions": [
                        {
                            "action": "c2pa.created",
                            "softwareAgent": f"{APP_NAME}/{__version__}",
                        }
                    ]
                },
            },
            {
                "label": "avatar.ai_disclosure",
                "data": {
                    "label": AI_LABEL,
                    "provider": "Avatar self-hosted",
                    "content_type": resolved_type,
                    "content_id": resolved_id,
                },
            },
            {
                "label": "avatar.consent",
                "data": {"consent_id": consent_id, "voice_type": voice.get("type")},
            },
            {
                "label": "avatar.audit",
                "data": {
                    "tail_hash": recent[0].get("hash") if recent else None,
                    "verified": audit.verify(),
                },
            },
        ],
    }
    if job is not None:
        manifest["render"] = {
            "job_id": job.id,
            "title": job.title,
            "status": job.status,
            "style": job.style,
            "language": job.language,
            "script_sha256": hashlib.sha256(job.script.encode("utf-8")).hexdigest(),
            "characters": len(job.script),
            "created_at": _iso(job.created_at),
            "video_sha256": artifact_sha,
            "watermark_token": token,
            "aspect": resolved_aspect,
            "captions": resolved_captions,
        }
    return sign_manifest(manifest, settings) if sign else manifest
