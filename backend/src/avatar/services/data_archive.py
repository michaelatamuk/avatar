"""Local data archive and deletion report (plan F8).

Everything is produced on this machine from the local SQLite database, media directory, notes and
hash-chained audit log. Credentials (API keys, channel/share/user tokens, password hashes, signing
keys) are never included.
"""

from __future__ import annotations

import io
import json
import re
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from avatar import APP_NAME, __version__
from avatar.config import Settings
from avatar.models import (
    BackgroundTask,
    Channel,
    CoachSession,
    ConsentRecord,
    Conversation,
    ConversationSummary,
    KnowledgeChunk,
    KnowledgeDocument,
    LocalSetting,
    McpConnector,
    Memory,
    MemoryCandidate,
    MemoryProvenance,
    Message,
    Persona,
    PresenterScript,
    RenderJob,
    ShareLink,
    User,
    WatermarkRecord,
    WebhookEndpoint,
)
from avatar.services.audit import AuditLog

ARCHIVE_FORMAT = "avatar-data-archive-v1"
DELETION_REPORT_FORMAT = "avatar-deletion-report-v1"
NOTE_FILENAME = re.compile(r"^note-[A-Za-z0-9-]+\.md$")

DELETION_EVENTS = frozenset(
    {
        "analytics_cleared",
        "channel_deleted",
        "consent_revoked",
        "conversation_deleted",
        "data_forgotten",
        "knowledge_document_deleted",
        "mcp_connector_deleted",
        "memories_cleared",
        "memory_deleted",
        "note_deleted",
        "persona_deleted",
        "presenter_script_deleted",
        "task_cancelled",
        "webhook_deleted",
    }
)


def _iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC).isoformat(timespec="seconds")
    return value.astimezone(UTC).isoformat(timespec="seconds")


def _json_bytes(value: Any) -> bytes:
    return json.dumps(value, ensure_ascii=False, indent=2, default=str).encode("utf-8")


def _parse_json(value: str | None, fallback: Any) -> Any:
    if not value:
        return fallback
    try:
        return json.loads(value)
    except ValueError:
        return fallback


def _read_audit_entries(settings: Settings) -> list[dict[str, Any]]:
    path = settings.home / "audit.jsonl"
    if not path.is_file():
        return []
    entries: list[dict[str, Any]] = []
    try:
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            try:
                item = json.loads(line)
            except ValueError:
                continue
            if isinstance(item, dict):
                entries.append(item)
    except OSError:
        return []
    return entries


def build_deletion_report(settings: Settings, *, generated_at: str | None = None) -> dict[str, Any]:
    """Summarise deletion-related audit events and verify the audit hash chain."""
    audit = AuditLog(settings.home)
    entries = _read_audit_entries(settings)
    deletions = [entry for entry in entries if entry.get("event") in DELETION_EVENTS]
    counts: dict[str, int] = {}
    for entry in deletions:
        event = str(entry.get("event", ""))
        counts[event] = counts.get(event, 0) + 1
    return {
        "format": DELETION_REPORT_FORMAT,
        "app": {"name": APP_NAME, "version": __version__},
        "generated_at": generated_at or datetime.now(UTC).isoformat(timespec="seconds"),
        "audit": {
            "verified": audit.verify(),
            "entries": len(entries),
            "tail_hash": entries[-1].get("hash") if entries else None,
        },
        "summary": {"deletion_events": len(deletions), "by_event": counts},
        "deletions": list(reversed(deletions)),
    }


def _safe_media_file(media_root: Path, relative: str | None) -> tuple[Path | None, str]:
    if not relative:
        return None, ""
    candidate = (media_root / relative).resolve()
    if not candidate.is_relative_to(media_root) or not candidate.is_file():
        return None, ""
    return candidate, candidate.name


def build_data_archive(session: Session, settings: Settings, *, exported_at: str) -> bytes:
    """Build a ZIP copy of local user data; secrets, tokens and password hashes are excluded."""
    buffer = io.BytesIO()
    files: list[str] = []
    counts: dict[str, int] = {}
    media_root = settings.media_root.resolve()

    def write(archive: zipfile.ZipFile, name: str, payload: bytes | str) -> None:
        archive.writestr(name, payload.encode("utf-8") if isinstance(payload, str) else payload)
        files.append(name)

    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        # Personas and their uploaded media files.
        personas = list(session.scalars(select(Persona).order_by(Persona.created_at, Persona.name)))
        persona_payload: list[dict[str, Any]] = []
        for persona in personas:
            photo_arc = None
            photo_path, photo_name = _safe_media_file(media_root, persona.photo_path)
            if photo_path is not None:
                photo_arc = f"media/personas/{persona.id}/{photo_name}"
                write(archive, photo_arc, photo_path.read_bytes())
            voice_arc = None
            voice_path, voice_name = _safe_media_file(media_root, persona.voice_sample_path)
            if voice_path is not None:
                voice_arc = f"media/personas/{persona.id}/{voice_name}"
                write(archive, voice_arc, voice_path.read_bytes())
            persona_payload.append(
                {
                    "id": persona.id,
                    "name": persona.name,
                    "tagline": persona.tagline,
                    "mode": persona.mode,
                    "language": persona.language,
                    "system_prompt": persona.system_prompt,
                    "voice_id": persona.voice_id,
                    "knowledge_enabled": bool(persona.knowledge_enabled),
                    "is_preset": bool(persona.is_preset),
                    "photo_file": photo_arc,
                    "voice_sample_file": voice_arc,
                    "created_at": _iso(persona.created_at),
                    "updated_at": _iso(persona.updated_at),
                }
            )
        write(archive, "personas.json", _json_bytes(persona_payload))
        counts["personas"] = len(personas)

        # Memories, provenance and proposed candidates.
        provenance_rows = {row.memory_id: row for row in session.scalars(select(MemoryProvenance))}
        memories = list(
            session.scalars(select(Memory).order_by(Memory.persona_id, Memory.created_at))
        )
        memory_payload = []
        for memory in memories:
            provenance = provenance_rows.get(memory.id)
            memory_payload.append(
                {
                    "id": memory.id,
                    "persona_id": memory.persona_id,
                    "content": memory.content,
                    "created_at": _iso(memory.created_at),
                    "provenance": (
                        {
                            "source_type": provenance.source_type,
                            "source_quote": provenance.source_quote,
                            "conversation_id": provenance.conversation_id,
                            "message_id": provenance.message_id,
                            "created_at": _iso(provenance.created_at),
                        }
                        if provenance is not None
                        else None
                    ),
                }
            )
        write(archive, "memories.json", _json_bytes(memory_payload))
        counts["memories"] = len(memory_payload)

        candidates = list(
            session.scalars(select(MemoryCandidate).order_by(MemoryCandidate.created_at))
        )
        write(
            archive,
            "memory_candidates.json",
            _json_bytes(
                [
                    {
                        "id": item.id,
                        "persona_id": item.persona_id,
                        "content": item.content,
                        "source_quote": item.source_quote,
                        "conversation_id": item.conversation_id,
                        "message_id": item.message_id,
                        "status": item.status,
                        "resolved_memory_id": item.resolved_memory_id,
                        "created_at": _iso(item.created_at),
                        "resolved_at": _iso(item.resolved_at),
                    }
                    for item in candidates
                ]
            ),
        )
        counts["memory_candidates"] = len(candidates)

        # Conversations with messages and rolling summaries.
        summaries = {
            row.conversation_id: row.summary for row in session.scalars(select(ConversationSummary))
        }
        messages_by_conversation: dict[str, list[Message]] = {}
        for message in session.scalars(select(Message).order_by(Message.created_at, Message.id)):
            messages_by_conversation.setdefault(message.conversation_id, []).append(message)
        conversation_payload: list[dict[str, Any]] = []
        message_total = 0
        for conversation in session.scalars(
            select(Conversation).order_by(Conversation.created_at, Conversation.id)
        ):
            messages = messages_by_conversation.get(conversation.id, [])
            message_total += len(messages)
            conversation_payload.append(
                {
                    "id": conversation.id,
                    "persona_id": conversation.persona_id,
                    "title": conversation.title,
                    "mode": conversation.mode,
                    "summary": summaries.get(conversation.id, ""),
                    "created_at": _iso(conversation.created_at),
                    "updated_at": _iso(conversation.updated_at),
                    "messages": [
                        {
                            "id": message.id,
                            "role": message.role,
                            "content": message.content,
                            "created_at": _iso(message.created_at),
                            "emotion": message.emotion,
                            "intensity": message.intensity,
                            "gesture": message.gesture,
                            "pause_ms": message.pause_ms,
                        }
                        for message in messages
                    ],
                }
            )
        write(archive, "conversations.json", _json_bytes(conversation_payload))
        counts["conversations"] = len(conversation_payload)
        counts["messages"] = message_total

        coach_sessions = list(
            session.scalars(select(CoachSession).order_by(CoachSession.created_at))
        )
        write(
            archive,
            "coach_sessions.json",
            _json_bytes(
                [
                    {
                        "id": item.id,
                        "persona_id": item.persona_id,
                        "conversation_id": item.conversation_id,
                        "scenario_id": item.scenario_id,
                        "scorecard": _parse_json(item.scorecard_json, None),
                        "created_at": _iso(item.created_at),
                        "completed_at": _iso(item.completed_at),
                    }
                    for item in coach_sessions
                ]
            ),
        )
        counts["coach_sessions"] = len(coach_sessions)

        # Notes (Markdown files under ~/.avatar/notes).
        note_payload: list[dict[str, Any]] = []
        notes_dir = settings.home / "notes"
        if notes_dir.is_dir():
            for path in sorted(notes_dir.glob("*.md")):
                if not path.is_file() or not NOTE_FILENAME.match(path.name):
                    continue
                try:
                    content = path.read_text(encoding="utf-8")
                    modified = datetime.fromtimestamp(path.stat().st_mtime, UTC)
                except OSError:
                    continue
                note_payload.append(
                    {
                        "filename": path.name,
                        "content": content.strip(),
                        "modified_at": modified.isoformat(timespec="seconds"),
                    }
                )
        write(archive, "notes.json", _json_bytes(note_payload))
        counts["notes"] = len(note_payload)

        tasks = list(session.scalars(select(BackgroundTask).order_by(BackgroundTask.created_at)))
        write(
            archive,
            "tasks.json",
            _json_bytes(
                [
                    {
                        "id": task.id,
                        "persona_id": task.persona_id,
                        "conversation_id": task.conversation_id,
                        "kind": task.kind,
                        "title": task.title,
                        "status": task.status,
                        "due_at": _iso(task.due_at),
                        "acknowledged": bool(task.acknowledged),
                        "created_at": _iso(task.created_at),
                        "completed_at": _iso(task.completed_at),
                    }
                    for task in tasks
                ]
            ),
        )
        counts["tasks"] = len(tasks)

        # Knowledge documents and their extracted chunk text.
        documents = list(
            session.scalars(select(KnowledgeDocument).order_by(KnowledgeDocument.created_at))
        )
        chunks_by_document: dict[str, list[KnowledgeChunk]] = {}
        for chunk in session.scalars(
            select(KnowledgeChunk).order_by(KnowledgeChunk.chunk_index, KnowledgeChunk.id)
        ):
            chunks_by_document.setdefault(chunk.document_id, []).append(chunk)
        knowledge_payload: list[dict[str, Any]] = []
        chunk_total = 0
        for index, document in enumerate(documents, start=1):
            chunks = chunks_by_document.get(document.id, [])
            chunk_total += len(chunks)
            text_file = f"knowledge/{index:02d}-{document.id[:8]}.txt"
            body = f"# {document.title}\n\n" + "\n\n".join(chunk.content for chunk in chunks)
            write(archive, text_file, body)
            knowledge_payload.append(
                {
                    "id": document.id,
                    "persona_id": document.persona_id,
                    "title": document.title,
                    "filename": document.filename,
                    "kind": document.kind,
                    "sha256": document.sha256,
                    "chars": document.chars,
                    "chunk_count": document.chunk_count,
                    "created_at": _iso(document.created_at),
                    "text_file": text_file,
                }
            )
        write(archive, "knowledge.json", _json_bytes(knowledge_payload))
        counts["knowledge_documents"] = len(knowledge_payload)
        counts["knowledge_chunks"] = chunk_total

        # Channels and share links without tokens, password hashes or other credentials.
        channels = list(session.scalars(select(Channel).order_by(Channel.created_at)))
        write(
            archive,
            "channels.json",
            _json_bytes(
                [
                    {
                        "id": channel.id,
                        "persona_id": channel.persona_id,
                        "name": channel.name,
                        "title": channel.title,
                        "welcome": channel.welcome,
                        "allowed_origins": channel.allowed_origins,
                        "allowed_cidrs": channel.allowed_cidrs,
                        "rate_limit_per_minute": channel.rate_limit_per_minute,
                        "max_concurrent": channel.max_concurrent,
                        "voice_enabled": bool(channel.voice_enabled),
                        "abilities": _parse_json(channel.abilities, []),
                        "active": bool(channel.active),
                        "created_at": _iso(channel.created_at),
                    }
                    for channel in channels
                ]
            ),
        )
        counts["channels"] = len(channels)

        shares = list(session.scalars(select(ShareLink).order_by(ShareLink.created_at)))
        write(
            archive,
            "shares.json",
            _json_bytes(
                [
                    {
                        "id": share.id,
                        "resource_type": share.resource_type,
                        "resource_id": share.resource_id,
                        "label": share.label,
                        "protected": bool(share.password_hash),
                        "expires_at": _iso(share.expires_at),
                        "max_views": share.max_views,
                        "views": share.views,
                        "revoked": bool(share.revoked),
                        "created_at": _iso(share.created_at),
                    }
                    for share in shares
                ]
            ),
        )
        counts["shares"] = len(shares)

        # Renders and saved Presenter scripts (metadata only; MP4 files stay in the studio).
        jobs = list(session.scalars(select(RenderJob).order_by(RenderJob.created_at)))
        write(
            archive,
            "render_jobs.json",
            _json_bytes(
                [
                    {
                        "id": job.id,
                        "persona_id": job.persona_id,
                        "title": job.title,
                        "script": job.script,
                        "style": job.style,
                        "language": job.language,
                        "voice_id": job.voice_id,
                        "aspect": job.aspect,
                        "captions": job.captions,
                        "status": job.status,
                        "error": job.error,
                        "created_at": _iso(job.created_at),
                        "updated_at": _iso(job.updated_at),
                    }
                    for job in jobs
                ]
            ),
        )
        counts["render_jobs"] = len(jobs)

        scripts = list(
            session.scalars(select(PresenterScript).order_by(PresenterScript.created_at))
        )
        write(
            archive,
            "presenter_scripts.json",
            _json_bytes(
                [
                    {
                        "id": item.id,
                        "persona_id": item.persona_id,
                        "title": item.title,
                        "script": item.script,
                        "style": item.style,
                        "language": item.language,
                        "voice_id": item.voice_id,
                        "created_at": _iso(item.created_at),
                    }
                    for item in scripts
                ]
            ),
        )
        counts["presenter_scripts"] = len(scripts)

        consents = list(session.scalars(select(ConsentRecord).order_by(ConsentRecord.created_at)))
        write(
            archive,
            "consents.json",
            _json_bytes(
                [
                    {
                        "id": record.id,
                        "persona_id": record.persona_id,
                        "kind": record.kind,
                        "subject_attestation": record.subject_attestation,
                        "scopes": _parse_json(record.scopes, []),
                        "sample_sha256": record.sample_sha256,
                        "evidence_hash": record.evidence_hash,
                        "created_at": _iso(record.created_at),
                        "expires_at": _iso(record.expires_at),
                        "revoked_at": _iso(record.revoked_at),
                    }
                    for record in consents
                ]
            ),
        )
        counts["consents"] = len(consents)

        watermarks = list(
            session.scalars(select(WatermarkRecord).order_by(WatermarkRecord.created_at))
        )
        write(
            archive,
            "watermarks.json",
            _json_bytes(
                [
                    {
                        "token": record.token,
                        "scheme": record.scheme,
                        "label": record.label,
                        "content_type": record.content_type,
                        "content_id": record.content_id,
                        "persona_id": record.persona_id,
                        "created_at": _iso(record.created_at),
                    }
                    for record in watermarks
                ]
            ),
        )
        counts["watermarks"] = len(watermarks)

        connectors = list(session.scalars(select(McpConnector).order_by(McpConnector.created_at)))
        webhooks = list(
            session.scalars(select(WebhookEndpoint).order_by(WebhookEndpoint.created_at))
        )
        write(
            archive,
            "integrations.json",
            _json_bytes(
                {
                    "mcp_connectors": [
                        {
                            "id": item.id,
                            "name": item.name,
                            "url": item.url,
                            "transport": item.transport,
                            "enabled": bool(item.enabled),
                            "trusted": bool(item.trusted),
                            "allowed_tools": _parse_json(item.allowed_tools, []),
                            "tool_policies": _parse_json(item.tool_policies, {}),
                            "server_name": item.server_name,
                            "protocol_version": item.protocol_version,
                            "status": item.status,
                            "created_at": _iso(item.created_at),
                        }
                        for item in connectors
                    ],
                    "webhooks": [
                        {
                            "id": item.id,
                            "name": item.name,
                            "url": item.url,
                            "events": _parse_json(item.events, ["*"]),
                            "enabled": bool(item.enabled),
                            "last_status": item.last_status,
                            "last_delivery_at": _iso(item.last_delivery_at),
                            "created_at": _iso(item.created_at),
                        }
                        for item in webhooks
                    ],
                }
            ),
        )
        counts["mcp_connectors"] = len(connectors)
        counts["webhooks"] = len(webhooks)

        users = list(session.scalars(select(User).order_by(User.created_at)))
        write(
            archive,
            "users.json",
            _json_bytes(
                [
                    {
                        "id": user.id,
                        "username": user.username,
                        "role": user.role,
                        "created_at": _iso(user.created_at),
                    }
                    for user in users
                ]
            ),
        )
        counts["users"] = len(users)

        settings_rows = list(session.scalars(select(LocalSetting).order_by(LocalSetting.key)))
        write(
            archive,
            "local_settings.json",
            _json_bytes(
                [
                    {
                        "key": row.key,
                        "value": row.value,
                        "updated_at": _iso(row.updated_at),
                    }
                    for row in settings_rows
                ]
            ),
        )
        write(
            archive,
            "settings_summary.json",
            _json_bytes(
                {
                    "app": {"name": APP_NAME, "version": __version__},
                    "auth_mode": settings.auth_mode,
                    "llm_provider": settings.llm_provider,
                    "worker_configured": settings.worker_configured,
                    "moderation_enabled": settings.moderation_enabled,
                    "auto_memory": settings.auto_memory,
                    "memory_proposals": settings.memory_proposals,
                    "rate_limit_requests": settings.rate_limit_requests,
                }
            ),
        )

        audit_path = settings.home / "audit.jsonl"
        audit_text = ""
        if audit_path.is_file():
            try:
                audit_text = audit_path.read_text(encoding="utf-8")
            except OSError:
                audit_text = ""
        write(archive, "audit.jsonl", audit_text)

        write(
            archive,
            "deletion_report.json",
            _json_bytes(build_deletion_report(settings, generated_at=exported_at)),
        )

        manifest = {
            "format": ARCHIVE_FORMAT,
            "app": {"name": APP_NAME, "version": __version__},
            "exported_at": exported_at,
            "kind": "local_data_archive",
            "counts": counts,
            "files": sorted(files),
            "excluded": [
                "API keys and environment secrets",
                "channel embed tokens and share-link tokens/password hashes",
                "user password hashes and session tokens",
                "provenance signing key and audio watermark embedding key",
                "rendered MP4 files (download them from Presenter or the export pack)",
            ],
            "notes": "Generated locally on this machine; nothing is uploaded anywhere.",
        }
        archive.writestr("manifest.json", _json_bytes(manifest))
    return buffer.getvalue()
