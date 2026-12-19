"""SQLAlchemy models for personas, memories, conversations and messages."""

from __future__ import annotations

import json

import uuid
from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from avatar.db import Base


def _new_id() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(UTC)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(16), default="owner")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class UserSession(Base):
    __tablename__ = "user_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Persona(Base):
    __tablename__ = "personas"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    name: Mapped[str] = mapped_column(String(60))
    tagline: Mapped[str] = mapped_column(String(120), default="")
    mode: Mapped[str] = mapped_column(String(24), default="companion")
    role_label: Mapped[str] = mapped_column(String(80), default="")
    purpose: Mapped[str] = mapped_column(String(400), default="")
    enabled_jobs: Mapped[str] = mapped_column(Text, default="[]")
    tools_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    language: Mapped[str] = mapped_column(String(16), default="auto")
    system_prompt: Mapped[str] = mapped_column(Text, default="")
    voice_id: Mapped[str] = mapped_column(String(80), default="")
    voice_sample_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    photo_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    photo_fingerprint: Mapped[str | None] = mapped_column(String(16), nullable=True)
    knowledge_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    is_preset: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    memories: Mapped[list[Memory]] = relationship(
        back_populates="persona",
        cascade="all, delete-orphan",
        order_by="Memory.created_at",
    )
    conversations: Mapped[list[Conversation]] = relationship(
        back_populates="persona",
        cascade="all, delete-orphan",
    )


class ConsentRecord(Base):
    """Consent evidence for a cloned voice: scopes, attestation, expiry and revocation."""

    __tablename__ = "consent_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(String(36), index=True)
    kind: Mapped[str] = mapped_column(String(16), default="voice")
    subject_attestation: Mapped[str] = mapped_column(String(400), default="")
    scopes: Mapped[str] = mapped_column(Text, default="[]")
    sample_sha256: Mapped[str] = mapped_column(String(64), default="")
    evidence_hash: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Memory(Base):
    __tablename__ = "memories"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("personas.id", ondelete="CASCADE"), index=True
    )
    content: Mapped[str] = mapped_column(String(1000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    persona: Mapped[Persona] = relationship(back_populates="memories")


class MemoryProvenance(Base):
    """Where a memory note came from: source type, quote and original message reference."""

    __tablename__ = "memory_provenance"

    memory_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("memories.id", ondelete="CASCADE"), primary_key=True
    )
    persona_id: Mapped[str] = mapped_column(String(36), index=True)
    source_type: Mapped[str] = mapped_column(String(16), default="manual")  # manual | auto | chat
    source_quote: Mapped[str] = mapped_column(String(600), default="")
    conversation_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    message_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class MemoryCandidate(Base):
    """A proposed memory extracted from chat, awaiting the user's Accept / Edit / Forget."""

    __tablename__ = "memory_candidates"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("personas.id", ondelete="CASCADE"), index=True
    )
    content: Mapped[str] = mapped_column(String(1000))
    source_quote: Mapped[str] = mapped_column(String(600), default="")
    conversation_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    message_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    resolved_memory_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class WatermarkRecord(Base):
    """Registry of audio watermarks embedded in Avatar speech and exports."""

    __tablename__ = "watermark_records"

    token: Mapped[str] = mapped_column(String(16), primary_key=True)
    scheme: Mapped[str] = mapped_column(String(32), default="avatar-dsss-v1")
    label: Mapped[str] = mapped_column(String(120), default="AI-generated content")
    content_type: Mapped[str] = mapped_column(String(32), default="speech", index=True)
    content_id: Mapped[str] = mapped_column(String(64), default="", index=True)
    persona_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class McpConnector(Base):
    """User-configured remote MCP connector (Streamable HTTP JSON-RPC)."""

    __tablename__ = "mcp_connectors"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    name: Mapped[str] = mapped_column(String(80))
    url: Mapped[str] = mapped_column(String(500))
    transport: Mapped[str] = mapped_column(String(16), default="http")
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    trusted: Mapped[bool] = mapped_column(Boolean, default=False)
    allowed_tools: Mapped[str] = mapped_column(Text, default="[]")
    tool_policies: Mapped[str] = mapped_column(Text, default="{}")
    server_name: Mapped[str] = mapped_column(String(120), default="")
    protocol_version: Mapped[str] = mapped_column(String(32), default="")
    status: Mapped[str] = mapped_column(String(16), default="unknown")
    last_error: Mapped[str] = mapped_column(String(320), default="")
    tools_cache: Mapped[str] = mapped_column(Text, default="[]")
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class McpToolApproval(Base):
    """Pending/decided human approval for an MCP tool call on an untrusted connector."""

    __tablename__ = "mcp_tool_approvals"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    connector_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("mcp_connectors.id", ondelete="CASCADE"), index=True
    )
    tool_name: Mapped[str] = mapped_column(String(120))
    arguments: Mapped[str] = mapped_column(Text, default="{}")
    summary: Mapped[str] = mapped_column(String(300), default="")
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_error: Mapped[bool] = mapped_column(Boolean, default=False)
    result_chars: Mapped[int] = mapped_column(Integer, default=0)


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("personas.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(120), default="New conversation")
    mode: Mapped[str] = mapped_column(String(24), default="companion")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    persona: Mapped[Persona] = relationship(back_populates="conversations")
    messages: Mapped[list[Message]] = relationship(
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="Message.created_at",
    )


class ApprovalRecord(Base):
    """Durable record of a pending human approval, so decisions survive API restarts."""

    __tablename__ = "approval_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    conversation_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    tool_name: Mapped[str] = mapped_column(String(80))
    tool_args: Mapped[str] = mapped_column(Text, default="{}")
    summary: Mapped[str] = mapped_column(String(240), default="")
    risk: Mapped[str] = mapped_column(String(16), default="confirm")
    interrupt_kind: Mapped[str] = mapped_column(String(32), default="confirm")
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class RenderJob(Base):
    """Queued/batch Presenter render stored on the GPU worker."""

    __tablename__ = "render_jobs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("personas.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(120), default="Presenter clip")
    script: Mapped[str] = mapped_column(Text, default="")
    style: Mapped[str] = mapped_column(String(32), default="neutral")
    language: Mapped[str] = mapped_column(String(16), default="auto")
    voice_id: Mapped[str] = mapped_column(String(80), default="default")
    aspect: Mapped[str] = mapped_column(String(12), default="original")
    captions: Mapped[str] = mapped_column(String(16), default="none")
    status: Mapped[str] = mapped_column(String(16), default="queued", index=True)
    error: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class PresenterProject(Base):
    """Named collection of presenter clips with shared settings."""

    __tablename__ = "presenter_projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("personas.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(120), default="Clip project")
    settings_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class PresenterProjectClip(Base):
    """Ordered membership of a render job inside a presenter project."""

    __tablename__ = "presenter_project_clips"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("presenter_projects.id", ondelete="CASCADE"), index=True
    )
    job_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("render_jobs.id", ondelete="CASCADE"), index=True
    )
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class PresenterShow(Base):
    """Reusable show defaults for recurring episodes (name, template, persona and framing)."""

    __tablename__ = "presenter_shows"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("personas.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(120), default="New show")
    template_id: Mapped[str] = mapped_column(String(48), default="custom")
    voice_id: Mapped[str] = mapped_column(String(80), default="default")
    aspect: Mapped[str] = mapped_column(String(12), default="16:9")
    captions: Mapped[str] = mapped_column(String(16), default="burned")
    language: Mapped[str] = mapped_column(String(16), default="auto")
    style: Mapped[str] = mapped_column(String(32), default="neutral")
    brand_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    cadence_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class PresenterScript(Base):
    """Saved Presenter script in the per-persona script library."""

    __tablename__ = "presenter_scripts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("personas.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(120), default="Presenter script")
    script: Mapped[str] = mapped_column(Text, default="")
    style: Mapped[str] = mapped_column(String(32), default="neutral")
    language: Mapped[str] = mapped_column(String(16), default="auto")
    voice_id: Mapped[str] = mapped_column(String(80), default="default")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class KnowledgeDocument(Base):
    """User-uploaded local reference document for opt-in persona RAG (plan C4)."""

    __tablename__ = "knowledge_documents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("personas.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(160), default="Document")
    filename: Mapped[str] = mapped_column(String(200), default="")
    kind: Mapped[str] = mapped_column(String(16), default="text")
    sha256: Mapped[str] = mapped_column(String(64), default="")
    chars: Mapped[int] = mapped_column(Integer, default=0)
    chunk_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class KnowledgeChunk(Base):
    """A chunk of a knowledge document; mirrored into the SQLite FTS5 index."""

    __tablename__ = "knowledge_chunks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    document_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("knowledge_documents.id", ondelete="CASCADE"), index=True
    )
    persona_id: Mapped[str] = mapped_column(String(36), index=True)
    chunk_index: Mapped[int] = mapped_column(Integer, default=0)
    content: Mapped[str] = mapped_column(Text, default="")
    embedding: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class LocalSetting(Base):
    """Small key/value store for local opt-in preferences (e.g. local analytics)."""

    __tablename__ = "local_settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AnalyticsEvent(Base):
    """Opt-in local analytics event (never leaves this machine)."""

    __tablename__ = "analytics_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    event: Mapped[str] = mapped_column(String(32), index=True)
    persona_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    resource_type: Mapped[str] = mapped_column(String(16), default="")
    resource_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    channel_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0)
    question: Mapped[str] = mapped_column(String(320), default="")


class WebhookEndpoint(Base):
    """Signed outbound webhook subscription (Standard Webhooks-style signatures)."""

    __tablename__ = "webhook_endpoints"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    name: Mapped[str] = mapped_column(String(80), default="")
    url: Mapped[str] = mapped_column(String(500))
    secret: Mapped[str] = mapped_column(String(160), default="")
    events: Mapped[str] = mapped_column(Text, default='["*"]')
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    last_status: Mapped[str] = mapped_column(String(16), default="")
    last_delivery_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class WebhookDelivery(Base):
    """Delivery log for one signed webhook attempt sequence."""

    __tablename__ = "webhook_deliveries"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    endpoint_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("webhook_endpoints.id", ondelete="CASCADE"), index=True
    )
    event: Mapped[str] = mapped_column(String(48), default="")
    status: Mapped[str] = mapped_column(String(16), default="failed")
    status_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str] = mapped_column(String(320), default="")
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class ShareLink(Base):
    """Read-only, revocable share link for a conversation or a rendered clip."""

    __tablename__ = "share_links"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    resource_type: Mapped[str] = mapped_column(String(16))  # conversation | render
    resource_id: Mapped[str] = mapped_column(String(36), index=True)
    label: Mapped[str] = mapped_column(String(120), default="")
    password_hash: Mapped[str | None] = mapped_column(String(200), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    max_views: Mapped[int | None] = mapped_column(Integer, nullable=True)
    views: Mapped[int] = mapped_column(Integer, default=0)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CoachSession(Base):
    """Scenario context and scorecards for a coach conversation."""

    __tablename__ = "coach_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("personas.id", ondelete="CASCADE"), index=True
    )
    conversation_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("conversations.id", ondelete="CASCADE"), unique=True, index=True
    )
    scenario_id: Mapped[str] = mapped_column(String(48))
    plan_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    scorecard_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CoachPlan(Base):
    """A multi-session practice plan stored on the server (seven sessions by default)."""

    __tablename__ = "coach_plans"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("personas.id", ondelete="CASCADE"), index=True
    )
    goal_id: Mapped[str] = mapped_column(String(40), default="interview")
    label: Mapped[str] = mapped_column(String(120), default="Practice plan")
    scenario_id: Mapped[str] = mapped_column(String(48), default="interview")
    topic: Mapped[str] = mapped_column(String(200), default="")
    focus_areas: Mapped[str] = mapped_column(Text, default="[]")
    total_sessions: Mapped[int] = mapped_column(Integer, default=7)
    completed_session_ids: Mapped[str] = mapped_column(Text, default="[]")
    status: Mapped[str] = mapped_column(String(16), default="active", index=True)
    due_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    confidence: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reflection: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class ConversationSummary(Base):
    """Rolling summary of older turns so long conversations stay within the context window."""

    __tablename__ = "conversation_summaries"

    conversation_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("conversations.id", ondelete="CASCADE"), primary_key=True
    )
    summary: Mapped[str] = mapped_column(Text, default="")
    message_count: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class BackgroundTask(Base):
    """Local task-centre item: reminders (and future scheduled background work)."""

    __tablename__ = "background_tasks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    conversation_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    kind: Mapped[str] = mapped_column(String(24), default="reminder")
    title: Mapped[str] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(16), default="scheduled", index=True)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Channel(Base):
    """Visitor channel: a public, scoped chat embed for one persona."""

    __tablename__ = "channels"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    persona_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("personas.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(80), default="Website chat")
    title: Mapped[str] = mapped_column(String(120), default="")
    welcome: Mapped[str] = mapped_column(String(400), default="")
    allowed_origins: Mapped[str] = mapped_column(String(1000), default="")
    allowed_cidrs: Mapped[str] = mapped_column(String(1000), default="")
    rate_limit_per_minute: Mapped[int] = mapped_column(Integer, default=0)
    max_concurrent: Mapped[int] = mapped_column(Integer, default=0)
    voice_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    abilities: Mapped[str] = mapped_column(Text, default="[]")
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class EmbedSession(Base):
    """Anonymous visitor session bound to one channel conversation."""

    __tablename__ = "embed_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    channel_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("channels.id", ondelete="CASCADE"), index=True
    )
    conversation_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Message(Base):
    __tablename__ = "messages"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    conversation_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(16))
    content: Mapped[str] = mapped_column(Text)
    emotion: Mapped[str] = mapped_column(String(24), default="neutral")
    intensity: Mapped[float] = mapped_column(Float, default=0.5)
    gesture: Mapped[str] = mapped_column(String(24), default="none")
    pause_ms: Mapped[int] = mapped_column(Integer, default=0)
    audio_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    video_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    sources_json: Mapped[str] = mapped_column(Text, default="[]")
    grounding: Mapped[str] = mapped_column(String(16), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    conversation: Mapped[Conversation] = relationship(back_populates="messages")

    @property
    def sources(self) -> list[dict[str, object]]:
        try:
            data = json.loads(self.sources_json or "[]")
        except ValueError:
            return []
        return data if isinstance(data, list) else []
