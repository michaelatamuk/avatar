"""Provenance manifests for the "How this was made" panel and downloadable receipts."""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime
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
)
from avatar.services.audit import AuditLog
from avatar.services.media import VOICE_CONSENT_SCOPES, read_voice_meta, voice_consent_expired
from avatar.services.policy import TOOL_POLICIES

AI_LABEL = "AI-generated content"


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


def build_persona_manifest(
    session: Session,
    settings: Settings,
    persona: Persona,
    job: RenderJob | None = None,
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
    manifest: dict[str, Any] = {
        "label": AI_LABEL,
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
        }
    return manifest
