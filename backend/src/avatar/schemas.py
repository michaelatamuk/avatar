"""Pydantic request and response schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

ModeName = Literal["companion", "coach", "assistant", "presenter"]
JobName = Literal["practice", "present", "ask", "talk", "tools"]
WorkspaceName = Literal["practice", "present", "ask", "talk", "tools"]
MessageRole = Literal["user", "assistant", "system"]


class PersonaBase(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    tagline: str = Field(default="", max_length=120)
    mode: ModeName = "companion"
    role_label: str = Field(default="", max_length=80)
    purpose: str = Field(default="", max_length=400)
    enabled_jobs: list[JobName] = Field(default_factory=list)
    tools_enabled: bool = False
    knowledge_enabled: bool = False
    language: str = Field(default="auto", min_length=1, max_length=16)
    system_prompt: str = Field(default="", max_length=4000)
    voice_id: str = Field(default="", max_length=80)


class PersonaCreate(PersonaBase):
    pass


class PersonaUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    tagline: str | None = Field(default=None, max_length=120)
    mode: ModeName | None = None
    role_label: str | None = Field(default=None, max_length=80)
    purpose: str | None = Field(default=None, max_length=400)
    enabled_jobs: list[JobName] | None = None
    tools_enabled: bool | None = None
    language: str | None = Field(default=None, min_length=1, max_length=16)
    system_prompt: str | None = Field(default=None, max_length=4000)
    voice_id: str | None = Field(default=None, max_length=80)
    knowledge_enabled: bool | None = None


class PersonaRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    tagline: str
    mode: ModeName
    role_label: str = ""
    purpose: str = ""
    enabled_jobs: list[JobName] = Field(default_factory=list)
    tools_enabled: bool = False
    language: str
    system_prompt: str
    voice_id: str
    photo_url: str | None = None
    voice_ready: bool = False
    knowledge_enabled: bool = False
    likeness_warning: str | None = None
    is_preset: bool = False
    created_at: datetime
    updated_at: datetime


class MemoryCreate(BaseModel):
    content: str = Field(min_length=1, max_length=1000)
    source_quote: str = Field(default="", max_length=600)


class MemoryUpdate(BaseModel):
    content: str = Field(min_length=1, max_length=1000)


class MemoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    persona_id: str
    content: str
    created_at: datetime
    source_type: str = "manual"
    source_quote: str = ""
    conversation_id: str | None = None
    message_id: str | None = None


class MemoryCandidateRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    persona_id: str
    content: str
    source_quote: str = ""
    conversation_id: str | None = None
    message_id: str | None = None
    status: str = "pending"
    created_at: datetime


class MemoryCandidateAccept(BaseModel):
    content: str | None = Field(default=None, max_length=1000)


class ConversationCreate(BaseModel):
    persona_id: str
    title: str | None = Field(default=None, max_length=120)


class ConversationRename(BaseModel):
    title: str = Field(min_length=1, max_length=120)


class ConversationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    persona_id: str
    title: str
    mode: ModeName
    created_at: datetime
    updated_at: datetime


class AnswerSourceRead(BaseModel):
    index: int
    document_id: str | None = None
    title: str = ""
    filename: str = ""
    snippet: str = ""
    chunk_index: int | None = None
    page: int | None = None


class MessageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    conversation_id: str
    role: MessageRole
    content: str
    emotion: str = "neutral"
    intensity: float = 0.5
    gesture: str = "none"
    pause_ms: int = 0
    sources: list[AnswerSourceRead] = Field(default_factory=list)
    grounding: str | None = None
    created_at: datetime


class ConversationDetail(ConversationRead):
    messages: list[MessageRead] = Field(default_factory=list)


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=8000)
    out_of_character: bool = False
    workspace: WorkspaceName | None = None
    general_knowledge: bool = False


class HelplineRead(BaseModel):
    region: str
    name: str
    contact: str


class SafetyCardRead(BaseModel):
    kind: Literal["crisis"] = "crisis"
    language: str = "en"
    title: str
    message: str
    decline_label: str = "I'm safe right now"
    helplines: list[HelplineRead] = Field(default_factory=list)


class PendingActionRead(BaseModel):
    tool_name: str
    summary: str
    interrupt_kind: str = "confirm"
    expires_at: datetime | None = None
    arguments: dict[str, Any] = Field(default_factory=dict)
    risk: str = "confirm"
    editable_fields: list[str] = Field(default_factory=list)


class ChatResponse(BaseModel):
    conversation: ConversationRead
    user_message: MessageRead
    assistant_message: MessageRead
    pending_action: PendingActionRead | None = None
    safety: SafetyCardRead | None = None


class ApprovalRequest(BaseModel):
    approved: bool
    arguments: dict[str, Any] | None = None


class ApprovalResponse(BaseModel):
    conversation: ConversationRead
    assistant_message: MessageRead
    pending_action: PendingActionRead | None = None


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    language: str = Field(default="en", min_length=2, max_length=16)
    voice_id: str = Field(default="default", max_length=80)
    persona_id: str | None = Field(default=None, max_length=36)
    emotion: str = Field(default="neutral", max_length=24)
    intensity: float = Field(default=0.5, ge=0.0, le=1.0)


class VideoRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    language: str = Field(default="auto", min_length=2, max_length=16)
    voice_id: str = Field(default="default", max_length=80)
    emotion: str = Field(default="neutral", max_length=24)
    intensity: float = Field(default=0.5, ge=0.0, le=1.0)
    aspect: Literal["original", "16:9", "9:16"] = "original"
    captions: Literal["none", "burned"] = "none"


class PresenterDraftRequest(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    brief: str = Field(min_length=1, max_length=1800)
    style: str = Field(default="neutral", max_length=32)


class PresenterDraftRead(BaseModel):
    script: str


class PresenterStyleRead(BaseModel):
    id: str
    name: str
    description: str


class PresenterStylesRead(BaseModel):
    styles: list[PresenterStyleRead]


class PresenterSourceRequest(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    url: str | None = Field(default=None, max_length=2000)
    text: str | None = Field(default=None, max_length=6000)
    style: str = Field(default="neutral", max_length=32)

    @model_validator(mode="after")
    def _one_source(self) -> PresenterSourceRequest:
        has_url = bool((self.url or "").strip())
        has_text = bool((self.text or "").strip())
        if has_url == has_text:
            raise ValueError("Provide exactly one of url or text")
        return self


class PresenterSourceRead(BaseModel):
    script: str
    source_chars: int = 0
    title: str = ""
    language: str = ""
    duration_seconds: float | None = None


class PresenterTranslateRequest(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    text: str = Field(min_length=1, max_length=2000)
    target_language: str = Field(min_length=2, max_length=16)
    glossary: str = Field(default="", max_length=1000)


class PresenterTranslateRead(BaseModel):
    text: str
    target_language: str


class PresenterSubtitlesRequest(BaseModel):
    script: str = Field(min_length=1, max_length=8000)
    format: Literal["srt", "vtt"] = "srt"
    words_per_minute: int = Field(default=150, ge=80, le=260)


class PresenterJobItem(BaseModel):
    title: str = Field(default="Presenter clip", max_length=120)
    script: str = Field(min_length=1, max_length=2000)
    language: str = Field(default="auto", min_length=2, max_length=16)
    voice_id: str = Field(default="default", max_length=80)
    aspect: Literal["original", "16:9", "9:16"] = "original"
    captions: Literal["none", "burned"] = "none"


class PresenterJobCreate(PresenterJobItem):
    persona_id: str = Field(min_length=1, max_length=36)
    style: str = Field(default="neutral", max_length=32)


class PresenterBatchCreate(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    items: list[PresenterJobItem] = Field(min_length=1, max_length=10)


class RenderJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    persona_id: str
    title: str
    script: str
    style: str
    language: str
    voice_id: str
    aspect: str = "original"
    captions: str = "none"
    status: str
    error: str | None = None
    created_at: datetime
    updated_at: datetime
    video_url: str | None = None
    thumbnail_url: str | None = None


class PresenterExportRequest(BaseModel):
    job_ids: list[str] = Field(min_length=1, max_length=10)
    include_video: bool = True


class LanguageMixRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


class PresenterChaptersRequest(BaseModel):
    script: str = Field(min_length=1, max_length=8000)
    max_chapters: int = Field(default=6, ge=1, le=12)


class SyncCheckRequest(BaseModel):
    offset_ms: float = Field(ge=-5000, le=5000)


class MasteryRecordRequest(BaseModel):
    skill: str = Field(min_length=1, max_length=40)
    correct: bool
    error: str = Field(default="", max_length=160)


class CoachWarmupRequest(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    context: str = Field(min_length=1, max_length=4000)


class AguiRunInput(BaseModel):
    threadId: str = Field(default="", max_length=100)
    runId: str = Field(default="", max_length=100)
    messages: list[dict[str, Any]] = Field(default_factory=list, max_length=100)
    forwardedProps: dict[str, Any] = Field(default_factory=dict)
    state: dict[str, Any] | None = None
    context: list[dict[str, Any]] = Field(default_factory=list)
    tools: list[dict[str, Any]] = Field(default_factory=list)


class ComplianceUpdate(BaseModel):
    profile: Literal["standard", "cn_gb45438"] = "standard"


class PresenterBrandUpdate(BaseModel):
    enabled: bool = False
    brand_name: str = Field(default="", max_length=40)
    tagline: str = Field(default="", max_length=60)
    accent_color: str = Field(default="#8fe3c8", max_length=7)


class PresenterPreviewRequest(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    script: str = Field(min_length=1, max_length=8000)
    style: str = Field(default="neutral", max_length=32)
    language: str = Field(default="auto", min_length=2, max_length=16)
    voice_id: str = Field(default="default", max_length=80)
    aspect: Literal["original", "16:9", "9:16"] = "original"
    captions: Literal["none", "burned"] = "none"
    full: bool = False


class PresenterSegmentsRequest(BaseModel):
    script: str = Field(min_length=1, max_length=8000)


class PresenterSegmentRead(BaseModel):
    index: int
    text: str
    characters: int
    est_seconds: float


class PresenterSegmentsRead(BaseModel):
    segments: list[PresenterSegmentRead]
    total_seconds: float
    words_per_minute: int = 150


class PresenterSegmentsTranslateRequest(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    segments: list[str] = Field(min_length=1, max_length=12)
    target_language: str = Field(min_length=2, max_length=16)
    glossary: str = Field(default="", max_length=1000)


class PresenterSegmentsTranslateRead(BaseModel):
    segments: list[str]
    target_language: str


class PresenterScriptCreate(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    title: str = Field(default="", max_length=120)
    script: str = Field(min_length=1, max_length=8000)
    style: str = Field(default="neutral", max_length=32)
    language: str = Field(default="auto", max_length=16)
    voice_id: str = Field(default="default", max_length=80)


class PresenterScriptRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    persona_id: str
    title: str
    script: str
    style: str
    language: str
    voice_id: str
    created_at: datetime


class ShareLinkCreate(BaseModel):
    resource_type: Literal["conversation", "render", "memoir"]
    resource_id: str
    label: str = Field(default="", max_length=120)
    password: str | None = Field(default=None, max_length=128)
    expires_hours: int | None = Field(default=None, ge=1, le=24 * 365)
    max_views: int | None = Field(default=None, ge=1, le=100000)


class ShareLinkRead(BaseModel):
    id: str
    token: str
    url: str
    resource_type: str
    resource_id: str
    label: str
    protected: bool = False
    expires_at: datetime | None = None
    max_views: int | None = None
    views: int = 0
    revoked: bool = False
    created_at: datetime


class ShareConversationRead(BaseModel):
    kind: Literal["conversation"] = "conversation"
    title: str
    persona_name: str
    persona_tagline: str = ""
    mode: str
    created_at: datetime
    messages: list[MessageRead]
    label: str = "AI-generated content"


class ShareRenderRead(BaseModel):
    kind: Literal["render"] = "render"
    title: str
    persona_name: str
    persona_tagline: str = ""
    script: str
    status: str
    video_url: str | None = None
    label: str = "AI-generated content"


class ShareMemoirRead(BaseModel):
    kind: Literal["memoir"] = "memoir"
    title: str
    prompt: str
    transcript: str = ""
    story: str = ""
    created_at: str
    duration_seconds: float = 0.0
    has_audio: bool = False
    has_photos: bool = False
    photo_captions: list[str] = Field(default_factory=list)
    audio_url: str | None = None
    photos: list[dict[str, Any]] = Field(default_factory=list)
    mode: Literal["real_recording"] = "real_recording"
    label: str = "Real recording (original voice)"
    synthetic: bool = False
    family_default: str = "real_recording"
    note: str = "Shared read-only chapter. The recording is in the person's own voice."


class CoachScenarioRead(BaseModel):
    id: str
    title: str
    description: str
    level: str
    role: str
    rubric: list[dict[str, str]]
    starters: list[str] = Field(default_factory=list)


class CoachSessionCreate(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    scenario_id: str = Field(min_length=1, max_length=48)
    conversation_id: str | None = Field(default=None, max_length=36)
    plan_id: str | None = Field(default=None, max_length=36)


class CoachPlanCreate(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    goal_id: str = Field(default="interview", min_length=1, max_length=40)
    label: str = Field(default="Practice plan", min_length=1, max_length=120)
    scenario_id: str = Field(default="interview", min_length=1, max_length=48)
    topic: str = Field(default="", max_length=200)
    focus_areas: list[str] = Field(default_factory=list, max_length=20)
    total_sessions: int = Field(default=7, ge=1, le=30)
    due_date: datetime | None = None


class CoachPlanUpdate(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=120)
    scenario_id: str | None = Field(default=None, min_length=1, max_length=48)
    goal_id: str | None = Field(default=None, min_length=1, max_length=40)
    topic: str | None = Field(default=None, max_length=200)
    focus_areas: list[str] | None = Field(default=None, max_length=20)
    total_sessions: int | None = Field(default=None, ge=1, le=30)
    status: Literal["active", "completed", "archived"] | None = None
    due_date: datetime | None = None
    confidence: int | None = Field(default=None, ge=1, le=5)
    reflection: str | None = Field(default=None, max_length=2000)


class CoachPlanConfidenceUpdate(BaseModel):
    confidence: int = Field(ge=1, le=5)


class CoachPlanRead(BaseModel):
    id: str
    persona_id: str
    goal_id: str
    label: str
    scenario_id: str
    topic: str = ""
    focus_areas: list[str] = Field(default_factory=list)
    total_sessions: int = 7
    completed_session_ids: list[str] = Field(default_factory=list)
    completed_count: int = 0
    status: str = "active"
    due_date: datetime | None = None
    confidence: int | None = None
    reflection: str = ""
    next_drill: str | None = None
    created_at: datetime
    updated_at: datetime


class CoachPlanProgressRead(BaseModel):
    plan: CoachPlanRead
    completed_sessions: int
    completion_rate: float
    criteria_trend: dict[str, list[dict[str, Any]]] = Field(default_factory=dict)
    confidence: int | None = None
    next_drill: str | None = None


class CoachScoreItem(BaseModel):
    criterion: str
    score: int = Field(ge=1, le=5)
    evidence: str = ""


class CoachScorecardRead(BaseModel):
    scenario_id: str
    scenario_title: str = ""
    overall: int = Field(ge=1, le=5)
    scores: list[CoachScoreItem] = Field(default_factory=list)
    strengths: list[str] = Field(default_factory=list)
    improvements: list[str] = Field(default_factory=list)
    next_drill: str = ""
    created_at: datetime | None = None


class CoachSessionRead(BaseModel):
    id: str
    persona_id: str
    conversation_id: str
    scenario: CoachScenarioRead
    plan_id: str | None = None
    created_at: datetime
    completed_at: datetime | None = None
    scorecard: CoachScorecardRead | None = None


class CoachSessionStartRead(BaseModel):
    session: CoachSessionRead
    conversation: ConversationRead
    assistant_message: MessageRead


class PresenterProjectCreate(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    name: str = Field(default="Clip project", min_length=1, max_length=120)
    settings: dict[str, Any] = Field(default_factory=dict)
    job_ids: list[str] = Field(default_factory=list, max_length=100)


class PresenterProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    settings: dict[str, Any] | None = None


class PresenterProjectClipRead(BaseModel):
    job_id: str
    order_index: int = 0
    job: RenderJobRead | None = None


class PresenterProjectRead(BaseModel):
    id: str
    persona_id: str
    name: str
    settings: dict[str, Any] = Field(default_factory=dict)
    clips: list[PresenterProjectClipRead] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class PresenterShowCreate(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    name: str = Field(min_length=1, max_length=120)
    template_id: str = Field(default="custom", max_length=48)
    voice_id: str = Field(default="default", max_length=80)
    aspect: Literal["original", "16:9", "9:16"] = "16:9"
    captions: Literal["none", "burned"] = "burned"
    language: str = Field(default="auto", min_length=1, max_length=16)
    style: str = Field(default="neutral", max_length=32)
    brand_enabled: bool = False
    cadence_days: int | None = Field(default=None, ge=1, le=30)


class PresenterShowUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    template_id: str | None = Field(default=None, max_length=48)
    voice_id: str | None = Field(default=None, max_length=80)
    aspect: Literal["original", "16:9", "9:16"] | None = None
    captions: Literal["none", "burned"] | None = None
    language: str | None = Field(default=None, min_length=1, max_length=16)
    style: str | None = Field(default=None, max_length=32)
    brand_enabled: bool | None = None
    cadence_days: int | None = Field(default=None, ge=1, le=30)


class PresenterShowRead(BaseModel):
    id: str
    persona_id: str
    name: str
    template_id: str
    voice_id: str
    aspect: str
    captions: str
    language: str
    style: str
    brand_enabled: bool = False
    cadence_days: int | None = None
    created_at: datetime
    updated_at: datetime


class PresenterVariantsCreate(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    title: str = Field(default="Presenter clip", min_length=1, max_length=120)
    script: str = Field(min_length=1, max_length=2000)
    language: str = Field(default="auto", max_length=16)
    voice_id: str = Field(default="default", max_length=80)
    style: str = Field(default="neutral", max_length=32)
    captions: Literal["none", "burned"] = "burned"
    aspects: list[Literal["16:9", "9:16"]] = Field(min_length=1, max_length=3)


class NoteCreate(BaseModel):
    content: str = Field(min_length=1, max_length=20000)
    conversation_id: str | None = Field(default=None, max_length=36)
    message_id: str | None = Field(default=None, max_length=36)


class NoteUpdate(BaseModel):
    content: str = Field(min_length=1, max_length=20000)


class NoteRead(BaseModel):
    id: str
    content: str
    created_at: datetime
    conversation_id: str | None = None
    message_id: str | None = None


class VoiceOption(BaseModel):
    id: str
    name: str
    languages: list[str] = Field(default_factory=list)
    clone: bool = False


class VoicesRead(BaseModel):
    voices: list[VoiceOption] = Field(default_factory=list)
    default_voice: str = "default"


class VoiceStatus(BaseModel):
    configured: bool
    available: bool
    device: str | None = None
    stt: bool = False
    tts: bool = False
    lipsync: bool = False
    voice_clone: bool = False
    error: str | None = None


class TranscriptionRead(BaseModel):
    text: str
    language: str | None = None
    duration_seconds: float | None = None


class ModeInfo(BaseModel):
    id: ModeName
    label: str
    description: str


class ProviderInfo(BaseModel):
    llm_provider: str
    llm_model: str
    llm_configured: bool
    mock: bool


class Capabilities(BaseModel):
    photo_upload: bool = True
    text_chat: bool = True
    memory_notes: bool = True
    auto_memory: bool = True
    memory_proposals: bool = True
    voice: bool = False
    speech_to_text: bool = False
    lip_sync: bool = False
    vision: bool = False
    tools: bool = False
    presenter_export: bool = False
    reasons: dict[str, str] = Field(default_factory=dict)


class MetaRead(BaseModel):
    app: str
    version: str
    modes: list[ModeInfo]
    provider: ProviderInfo
    capabilities: Capabilities


class HealthRead(BaseModel):
    status: Literal["ok"] = "ok"
    app: str
    version: str
    llm_provider: str
    llm_configured: bool


class AuthUserRead(BaseModel):
    id: str
    username: str
    role: str


class AuthStatusRead(BaseModel):
    auth_mode: str
    authenticated: bool
    user: AuthUserRead | None = None
    registration_open: bool = True


class AuthCredentials(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=200)


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    due_at: datetime
    persona_id: str | None = Field(default=None, max_length=36)
    conversation_id: str | None = Field(default=None, max_length=36)


class TaskRename(BaseModel):
    title: str = Field(min_length=1, max_length=300)


class TaskRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    persona_id: str | None = None
    conversation_id: str | None = None
    kind: str = "reminder"
    title: str
    status: str
    due_at: datetime
    acknowledged: bool = False
    created_at: datetime
    completed_at: datetime | None = None


class AnalyticsSettingUpdate(BaseModel):
    enabled: bool


class KnowledgeDocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    persona_id: str
    title: str
    filename: str
    kind: str
    sha256: str
    chars: int
    chunk_count: int
    created_at: datetime


class KnowledgeSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    limit: int = Field(default=4, ge=1, le=10)


class KnowledgeChunkRead(BaseModel):
    document_id: str
    title: str
    filename: str
    chunk_index: int
    excerpt: str
    snippet: str = ""
    page: int | None = None
    score: float = 0.0
    retrieval: str = "fts"


class KnowledgeSearchRead(BaseModel):
    query: str
    results: list[KnowledgeChunkRead] = Field(default_factory=list)


class ForgetRequest(BaseModel):
    scopes: list[Literal["memories", "conversations", "renders", "voice", "shares", "knowledge", "photos"]] = Field(min_length=1)


class ForgetReceiptRead(BaseModel):
    receipt_id: str
    persona_id: str
    scopes: list[str]
    deleted: dict[str, int]
    created_at: datetime


class ChannelAbility(BaseModel):
    name: str = Field(pattern=r"^[a-z][a-z0-9_]{1,39}$")
    description: str = Field(min_length=1, max_length=200)
    approval_required: bool = True


def _validate_abilities(abilities: list[ChannelAbility]) -> list[ChannelAbility]:
    if len(abilities) > 10:
        raise ValueError("At most 10 abilities are allowed per channel")
    names = [ability.name for ability in abilities]
    if len(set(names)) != len(names):
        raise ValueError("Ability names must be unique")
    return abilities


class ChannelCreate(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    name: str = Field(default="Website chat", max_length=80)
    title: str = Field(default="", max_length=120)
    welcome: str = Field(default="", max_length=400)
    allowed_origins: str = Field(default="", max_length=1000)
    allowed_cidrs: str = Field(default="", max_length=1000)
    rate_limit_per_minute: int = Field(default=0, ge=0, le=600)
    max_concurrent: int = Field(default=0, ge=0, le=50)
    voice_enabled: bool = False
    abilities: list[ChannelAbility] = Field(default_factory=list)

    @model_validator(mode="after")
    def _abilities_valid(self) -> ChannelCreate:
        _validate_abilities(self.abilities)
        return self


class ChannelUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=80)
    title: str | None = Field(default=None, max_length=120)
    welcome: str | None = Field(default=None, max_length=400)
    allowed_origins: str | None = Field(default=None, max_length=1000)
    allowed_cidrs: str | None = Field(default=None, max_length=1000)
    rate_limit_per_minute: int | None = Field(default=None, ge=0, le=600)
    max_concurrent: int | None = Field(default=None, ge=0, le=50)
    active: bool | None = None
    voice_enabled: bool | None = None
    abilities: list[ChannelAbility] | None = None

    @model_validator(mode="after")
    def _abilities_valid(self) -> ChannelUpdate:
        if self.abilities is not None:
            _validate_abilities(self.abilities)
        return self


class ChannelRead(BaseModel):
    id: str
    persona_id: str
    name: str
    title: str
    welcome: str
    allowed_origins: str
    allowed_cidrs: str = ""
    rate_limit_per_minute: int = 0
    max_concurrent: int = 0
    voice_enabled: bool = False
    abilities: list[ChannelAbility] = Field(default_factory=list)
    token: str
    active: bool
    created_at: datetime
    embed_path: str


class EmbedAbilityRead(BaseModel):
    name: str
    description: str
    approval_required: bool = True


class EmbedAbilityCallRead(BaseModel):
    name: str
    arguments: dict[str, Any] = Field(default_factory=dict)


class EmbedPersonaInfo(BaseModel):
    name: str
    tagline: str = ""


class EmbedChannelInfo(BaseModel):
    title: str
    welcome: str = ""


class EmbedFeatures(BaseModel):
    voice: bool = False
    attachments: bool = False
    tools: bool = False


class EmbedConfigRead(BaseModel):
    channel: EmbedChannelInfo
    persona: EmbedPersonaInfo
    mode: str
    label: str = "AI-generated content"
    powered_by: str = "Avatar"
    features: EmbedFeatures = Field(default_factory=EmbedFeatures)
    abilities: list[EmbedAbilityRead] = Field(default_factory=list)


class EmbedChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    session_id: str | None = Field(default=None, max_length=64)


class EmbedChatRead(BaseModel):
    session_id: str
    reply: str
    label: str = "AI-generated content"
    ability_call: EmbedAbilityCallRead | None = None


class EmbedSpeechRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


class SwarmStatusRead(BaseModel):
    configured: bool
    reachable: bool
    url: str
    detail: str | None = None


class SwarmChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    system_prompt: str = Field(default="", max_length=4000)
    session_id: str | None = Field(default=None, max_length=128)


class SwarmChatRead(BaseModel):
    reply: str
    session_id: str = ""
    source: str = "jiuwenswarm"


MCP_TOOL_NAME_PATTERN = r"^[A-Za-z0-9_.-]{1,80}$"


class McpToolPolicy(BaseModel):
    scope: Literal["read", "write", "external"] = "write"
    approval_required: bool = True


def _validate_mcp_tools(allowed_tools: list[str]) -> list[str]:
    import re

    cleaned: list[str] = []
    for name in allowed_tools:
        value = name.strip()
        if not re.fullmatch(MCP_TOOL_NAME_PATTERN, value):
            raise ValueError(f"Invalid MCP tool name: {name!r}")
        if value not in cleaned:
            cleaned.append(value)
    if len(cleaned) > 100:
        raise ValueError("At most 100 allowed tools are supported per connector")
    return cleaned


def _validate_mcp_policies(policies: dict[str, McpToolPolicy]) -> dict[str, McpToolPolicy]:
    import re

    if len(policies) > 100:
        raise ValueError("At most 100 tool policies are supported per connector")
    for name in policies:
        if not re.fullmatch(MCP_TOOL_NAME_PATTERN, name):
            raise ValueError(f"Invalid MCP tool name in tool_policies: {name!r}")
    return policies


class McpConnectorCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    url: str = Field(min_length=1, max_length=500)
    enabled: bool = False
    trusted: bool = False
    allowed_tools: list[str] = Field(default_factory=list, max_length=100)
    tool_policies: dict[str, McpToolPolicy] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _valid(self) -> McpConnectorCreate:
        self.name = " ".join(self.name.split())
        self.url = self.url.strip()
        self.allowed_tools = _validate_mcp_tools(self.allowed_tools)
        self.tool_policies = _validate_mcp_policies(self.tool_policies)
        return self


class McpConnectorUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    url: str | None = Field(default=None, min_length=1, max_length=500)
    enabled: bool | None = None
    trusted: bool | None = None
    allowed_tools: list[str] | None = Field(default=None, max_length=100)
    tool_policies: dict[str, McpToolPolicy] | None = None

    @model_validator(mode="after")
    def _valid(self) -> McpConnectorUpdate:
        if self.name is not None:
            self.name = " ".join(self.name.split())
        if self.url is not None:
            self.url = self.url.strip()
        if self.allowed_tools is not None:
            self.allowed_tools = _validate_mcp_tools(self.allowed_tools)
        if self.tool_policies is not None:
            self.tool_policies = _validate_mcp_policies(self.tool_policies)
        return self


class McpToolRead(BaseModel):
    name: str
    description: str = ""
    allowed: bool = False
    approval_required: bool = True
    scope: str = "write"


class McpConnectorRead(BaseModel):
    id: str
    name: str
    url: str
    enabled: bool
    trusted: bool
    allowed_tools: list[str] = Field(default_factory=list)
    tool_policies: dict[str, McpToolPolicy] = Field(default_factory=dict)
    server_name: str = ""
    protocol_version: str = ""
    status: str = "unknown"
    last_error: str = ""
    tools: list[McpToolRead] = Field(default_factory=list)
    last_checked_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class McpCallRequest(BaseModel):
    tool_name: str = Field(min_length=1, max_length=120)
    arguments: dict[str, Any] = Field(default_factory=dict)


class McpCallRead(BaseModel):
    status: str
    tool_name: str
    connector_id: str
    connector_name: str = ""
    approval_id: str | None = None
    summary: str = ""
    expires_at: datetime | None = None
    result: Any | None = None
    is_error: bool = False
    detail: str | None = None


class McpApprovalResolve(BaseModel):
    approved: bool


class McpApprovalRead(BaseModel):
    id: str
    connector_id: str
    connector_name: str = ""
    tool_name: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    summary: str = ""
    status: str = "pending"
    expires_at: datetime
    created_at: datetime


WebhookEventName = Literal["chat.reply", "render.completed", "reminder.due", "share.viewed", "*"]


WEBHOOK_EVENT_NAMES = {"chat.reply", "render.completed", "reminder.due", "share.viewed"}


def _validate_webhook_events(events: list[str]) -> list[str]:
    for item in events:
        if item != "*" and item not in WEBHOOK_EVENT_NAMES:
            raise ValueError(f"Unknown webhook event: {item!r}")
    cleaned = list(dict.fromkeys(events))
    if not cleaned:
        raise ValueError("Select at least one webhook event")
    if len(cleaned) > 10:
        raise ValueError("Too many webhook events")
    return cleaned


class WebhookEndpointCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    url: str = Field(min_length=1, max_length=500)
    events: list[str] = Field(default_factory=lambda: ["*"], min_length=1, max_length=10)
    enabled: bool = True

    @model_validator(mode="after")
    def _valid(self) -> WebhookEndpointCreate:
        self.name = " ".join(self.name.split())
        self.url = self.url.strip()
        self.events = _validate_webhook_events(self.events)
        return self


class WebhookEndpointUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    url: str | None = Field(default=None, min_length=1, max_length=500)
    events: list[str] | None = Field(default=None, min_length=1, max_length=10)
    enabled: bool | None = None

    @model_validator(mode="after")
    def _valid(self) -> WebhookEndpointUpdate:
        if self.name is not None:
            self.name = " ".join(self.name.split())
        if self.url is not None:
            self.url = self.url.strip()
        if self.events is not None:
            self.events = _validate_webhook_events(self.events)
        return self


class WebhookEndpointRead(BaseModel):
    id: str
    name: str
    url: str
    events: list[str] = Field(default_factory=list)
    enabled: bool = True
    last_status: str = ""
    last_delivery_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class WebhookEndpointCreated(WebhookEndpointRead):
    secret: str


class WebhookSecretRead(BaseModel):
    secret: str


class WebhookDeliveryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    endpoint_id: str
    event: str
    status: str
    status_code: int | None = None
    attempts: int = 0
    error: str = ""
    duration_ms: int = 0
    created_at: datetime


class WellbeingSettingsUpdate(BaseModel):
    minor_mode: bool | None = None
    daily_minutes: int | None = Field(default=None, ge=0, le=600)
    quiet_start: str | None = Field(default=None, max_length=5)
    quiet_end: str | None = Field(default=None, max_length=5)
    guardian_name: str | None = Field(default=None, max_length=80)
    guardian_contact: str | None = Field(default=None, max_length=120)
    emergency_contact: str | None = Field(default=None, max_length=160)
    guardian_consent: bool | None = None
    clear_speech_mode: bool | None = None

    @model_validator(mode="after")
    def _quiet_pair(self) -> WellbeingSettingsUpdate:
        if (self.quiet_start is None) != (self.quiet_end is None):
            raise ValueError("Provide both quiet_start and quiet_end")
        return self


class VoiceStyleCheckRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    style: str = Field(default="neutral", max_length=40)


class MemoirSessionOrderRequest(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=500)


class MemoirExportJobRequest(BaseModel):
    format: str = Field(default="zip", max_length=16)


class MemoirSettingsUpdate(BaseModel):
    synthetic_answers_consent: bool | None = None
    executor_name: str | None = Field(default=None, max_length=160)
    executor_relationship: str | None = Field(default=None, max_length=160)
    executor_contact: str | None = Field(default=None, max_length=160)
    executor_authority_confirmed: bool | None = None
    next_of_kin_name: str | None = Field(default=None, max_length=160)
    next_of_kin_relationship: str | None = Field(default=None, max_length=160)
    next_of_kin_contact: str | None = Field(default=None, max_length=160)
    retention_years: int | None = Field(default=None, ge=1, le=100)


class ReminiscenceSettingsUpdate(BaseModel):
    transcript_retention: bool | None = None
    staff_name: str | None = Field(default=None, max_length=120)


class DramaEpisodesRequest(BaseModel):
    template: str = Field(default="hook-turn-reveal", max_length=40)
    topic: str = Field(min_length=1, max_length=300)
    language: str = Field(default="en", max_length=16)
    personas: list[str] | None = None
    episodes: int = Field(default=1, ge=1, le=10)
    series_title: str | None = Field(default=None, max_length=120)


class TemporalFactCreate(BaseModel):
    persona_id: str = Field(min_length=1, max_length=80)
    subject: str = Field(min_length=1, max_length=80)
    attribute: str = Field(min_length=1, max_length=80)
    value: str = Field(min_length=1, max_length=300)
    valid_from: str = Field(min_length=4, max_length=40)
    citation_quote: str = Field(min_length=1, max_length=500)
    citation_id: str = Field(default="manual", max_length=120)


class TemporalFactsSettingsUpdate(BaseModel):
    enabled: bool


class RoleCardInput(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    brief: str = Field(default="", max_length=400)
    objectives: list[str] = Field(default_factory=list, max_length=5)
    style: str = Field(default="", max_length=80)


class RoleplaySessionCreate(BaseModel):
    scenario: str = Field(default="buying-committee", max_length=40)
    shared_slide_notes: str = Field(default="", max_length=2500)
    custom_roles: list[RoleCardInput] | None = None


class RoleplayTurnCreate(BaseModel):
    speaker: str = Field(min_length=1, max_length=60)
    text: str = Field(min_length=1, max_length=2000)


class TabletopCampaignCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    npcs: list[str] = Field(default_factory=lambda: ["innkeeper"], max_length=6)


class TabletopCampaignUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=100)


class TabletopRollRequest(BaseModel):
    notation: str = Field(min_length=1, max_length=40)
    label: str = Field(default="", max_length=80)


class TabletopInventoryRequest(BaseModel):
    action: str = Field(min_length=1, max_length=12)
    item: str = Field(min_length=1, max_length=80)
    quantity: int = Field(default=1, ge=1, le=999)
    note: str = Field(default="", max_length=160)


class TabletopNoteRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    title: str = Field(default="", max_length=100)


class TabletopTurnRequest(BaseModel):
    action: str = Field(min_length=1, max_length=600)
    npc_id: str = Field(default="", max_length=60)


class StorybookSettingsUpdate(BaseModel):
    banned_words: list[str] | None = None
    banned_values: list[str] | None = None


class StoryCreateRequest(BaseModel):
    theme: str = Field(min_length=1, max_length=40)
    child_name: str = Field(min_length=1, max_length=40)
    lesson: str = Field(default="", max_length=140)


class StoryVoiceFromPersonaRequest(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)


class StoryUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    lines: list[str] | None = Field(default=None, max_length=12)


class StoryNarrateRequest(BaseModel):
    language: str = Field(default="en", max_length=16)


class TtsStreamRequest(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    language: str = Field(default="en", max_length=16)
    voice_id: str = Field(default="default", max_length=80)
    max_chars: int = Field(default=180, ge=20, le=500)
    first_chars: int = Field(default=90, ge=20, le=500)


class TraceSpanInput(BaseModel):
    stage: str = Field(min_length=1, max_length=32)
    start_ms: float = Field(ge=0, le=600000)
    end_ms: float = Field(ge=0, le=600000)
    attrs: dict[str, Any] | None = None


class TraceTurnCreate(BaseModel):
    turn_id: str | None = Field(default=None, max_length=100)
    session_id: str | None = Field(default=None, max_length=100)
    spans: list[TraceSpanInput] = Field(min_length=1, max_length=50)


class TracesSettingsUpdate(BaseModel):
    enabled: bool


class DevicePairRequest(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    kind: str = Field(default="plush", max_length=20)
    daily_limit: int = Field(default=100, ge=0, le=1000)
    quiet_start: str = Field(default="", max_length=5)
    quiet_end: str = Field(default="", max_length=5)
    blocked_words: list[str] = Field(default_factory=list, max_length=20)


class DeviceGuardianUpdate(BaseModel):
    daily_limit: int | None = Field(default=None, ge=0, le=1000)
    quiet_start: str | None = Field(default=None, max_length=5)
    quiet_end: str | None = Field(default=None, max_length=5)
    blocked_words: list[str] | None = None


class DeviceMessageRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    mode: str = Field(default="offline", max_length=20)
    want_audio: bool = False


class DocentPackUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    venue: str | None = Field(default=None, max_length=120)
    curator_name: str | None = Field(default=None, max_length=120)


class DocentItemCreate(BaseModel):
    question: str = Field(min_length=1, max_length=300)
    answer: str = Field(min_length=1, max_length=2000)
    source_title: str = Field(min_length=1, max_length=200)
    source_url: str = Field(default="", max_length=500)
    curator_name: str = Field(min_length=1, max_length=120)
    approved: bool = False


class DocentItemUpdate(BaseModel):
    question: str | None = Field(default=None, max_length=300)
    answer: str | None = Field(default=None, max_length=2000)
    source_title: str | None = Field(default=None, max_length=200)
    source_url: str | None = Field(default=None, max_length=500)


class DocentApproveRequest(BaseModel):
    curator_name: str = Field(min_length=1, max_length=120)


class DocentAskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=300)


class ChinaPackPlanRequest(BaseModel):
    venue_name: str = Field(default="", max_length=120)
    title: str = Field(default="", max_length=160)
    language: str = Field(default="", max_length=10)


class TurnCredentialRequest(BaseModel):
    ttl_seconds: int | None = Field(default=None, ge=60, le=3600)
    user_id: str = Field(default="viewer", max_length=64)


class ConnectivityCheckRequest(BaseModel):
    udp_allowed: bool | None = None
    tcp_443_allowed: bool | None = None
    tcp_8443_allowed: bool | None = None
    latency_ms: float | None = Field(default=None, ge=0, le=60000)
    webrtc_supported: bool | None = None


class RealtimeSessionCreate(BaseModel):
    model: str = Field(default="avatar-local", max_length=80)
    voice: str = Field(default="default", max_length=40)
    instructions: str = Field(default="", max_length=2000)
    modalities: list[str] | None = None


class WhepSettingsUpdate(BaseModel):
    whep_base_url: str | None = Field(default=None, max_length=300)
    hls_base_url: str | None = Field(default=None, max_length=300)
    public_host: str | None = Field(default=None, max_length=200)


class WhepLaneCreate(BaseModel):
    stream_name: str = Field(min_length=1, max_length=40)
    share_token: str = Field(default="", max_length=120)
    label: str = Field(default="Read-only AI host", max_length=120)
    expires_minutes: int = Field(default=0, ge=0, le=10080)


class ObsSettingsUpdate(BaseModel):
    url: str | None = Field(default=None, max_length=300)
    password: str | None = Field(default=None, max_length=200)
    scene: str | None = Field(default=None, max_length=100)
    whip_base_url: str | None = Field(default=None, max_length=300)


class ObsSceneRequest(BaseModel):
    scene: str = Field(min_length=1, max_length=100)


class ObsVirtualCameraRequest(BaseModel):
    enabled: bool


class WhipConfigRequest(BaseModel):
    stream_name: str = Field(min_length=1, max_length=40)


class AvatarEngineUpdate(BaseModel):
    selected: str = Field(min_length=1, max_length=40)
    fallback_to_musetalk: bool | None = None


class TurnMetricsRequest(BaseModel):
    latencies_ms: list[float] = Field(min_length=1, max_length=200)


class BrowserSessionCreate(BaseModel):
    goal: str = Field(min_length=1, max_length=500)
    domains: list[str] = Field(min_length=1, max_length=12)


class BrowserActionCheck(BaseModel):
    action: str = Field(min_length=1, max_length=40)
    url: str = Field(default="", max_length=500)


class BrowserApprovalCreate(BaseModel):
    action: str = Field(min_length=1, max_length=40)
    summary: str = Field(min_length=1, max_length=300)
    details: str = Field(default="", max_length=1000)


class BrowserApprovalResolve(BaseModel):
    approved: bool


class SandboxSettingsUpdate(BaseModel):
    backend: str | None = Field(default=None, max_length=40)
    require_approval_for_untrusted: bool | None = None
    limits: dict[str, int] | None = None
    windows_stdio_allowlist: list[str] | None = None


class SandboxCheckRequest(BaseModel):
    server_id: str = Field(min_length=1, max_length=120)
    command: str | list[str]
    untrusted: bool = True
    action: str = Field(default="tool_call", max_length=80)
    approval_token: str = Field(default="", max_length=300)


class SandboxApprovalRequest(BaseModel):
    server_id: str = Field(min_length=1, max_length=120)
    executable: str = Field(min_length=1, max_length=60)


class KioskSessionCreate(BaseModel):
    label: str = Field(default="Kiosk", max_length=80)
    persona_id: str = Field(default="", max_length=80)
    idle_timeout_seconds: int = Field(default=120, ge=15, le=3600)
    max_session_minutes: int = Field(default=30, ge=1, le=480)
    studio_url: str = Field(default="", max_length=300)


class WeChatStateVerify(BaseModel):
    state: str = Field(min_length=1, max_length=200)


class MediaEngineUpdate(BaseModel):
    selected: str = Field(min_length=1, max_length=40)
    jitter_buffer_ms: int | None = Field(default=None, ge=20, le=500)
    pacing_ms: int | None = Field(default=None, ge=5, le=100)


class PacingSample(BaseModel):
    packets: int = Field(ge=1, le=100000)
    lost_packets: int = Field(default=0, ge=0, le=100000)
    jitter_ms: float = Field(ge=0, le=5000)
    buffer_ms: float = Field(ge=0, le=5000)
    pacing_interval_ms: float = Field(ge=0, le=1000)


class PacingQualityRequest(BaseModel):
    samples: list[PacingSample] = Field(min_length=1, max_length=500)


class WebRtcOfferRequest(BaseModel):
    sdp: str = Field(min_length=1, max_length=200000)
    persona_id: str = Field(min_length=1, max_length=80)
    conversation_id: str = Field(default="", max_length=80)
    ice_servers: list[dict[str, Any]] | None = None


class WebRtcSwitchRequest(BaseModel):
    persona_id: str = Field(min_length=1, max_length=80)


class IdleLoopRequest(BaseModel):
    canvas_width: int = Field(ge=64, le=8192)
    canvas_height: int = Field(ge=64, le=8192)
    face_bbox: list[int] = Field(min_length=4, max_length=4)
    sample_rate: int = Field(default=16000, ge=8000, le=48000)
    noise_amplitude: int = Field(default=24, ge=1, le=256)


class LipsyncPlanRequest(BaseModel):
    total_frames: int = Field(ge=0, le=100000)
    measured_fps: float = Field(ge=0, le=1000)
    target_fps: float = Field(default=25.0, gt=0, le=120)
    partial_batch_frames: int = Field(default=4, ge=1, le=100)


class PuppetSessionCreate(BaseModel):
    label: str = Field(default="Human puppet", max_length=80)


class PuppetTrackingUpdate(BaseModel):
    motion: float = Field(default=0.0, ge=0, le=1)
    yaw: float = Field(default=0.5, ge=0, le=1)
    pitch: float = Field(default=0.5, ge=0, le=1)
    mouth: float = Field(default=0.0, ge=0, le=1)
    hands: float = Field(default=0.0, ge=0, le=1)


class PuppetChatRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class HealthClaimCheckRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    state: str | None = Field(default=None, max_length=2)


class OutcomeRecordCreate(BaseModel):
    persona_id: str = Field(min_length=1, max_length=80)
    learner_id: str = Field(min_length=1, max_length=80)
    skill: str = Field(min_length=1, max_length=120)
    kind: str = Field(min_length=1, max_length=40)
    score: float | None = Field(default=None, ge=0, le=100000)
    max_score: float = Field(default=100.0, gt=0, le=10000)
    minutes: float | None = Field(default=None, ge=0, le=100000)
    correct: bool | None = None
    aided: bool = False
    rater_id: str = Field(default="", max_length=80)
    target_id: str = Field(default="", max_length=80)


class ChildCloneCheckRequest(BaseModel):
    kind: str = Field(min_length=1, max_length=20)
    subject_is_child: bool = False
    subject_age: int | None = Field(default=None, ge=0, le=120)
    guardian_consent: bool = False


class EstateSettingsUpdate(BaseModel):
    trigger: str | None = Field(default=None, max_length=30)
    posthumous_playback_enabled: bool | None = None
    retention_years: int | None = Field(default=None, ge=1, le=100)
    executor_name: str | None = Field(default=None, max_length=120)
    executor_contact: str | None = Field(default=None, max_length=160)
    trusted_contact_name: str | None = Field(default=None, max_length=120)
    trusted_contact_contact: str | None = Field(default=None, max_length=160)
    documented_instruction: str | None = Field(default=None, max_length=500)


class EstateAccessRequest(BaseModel):
    requester: str = Field(min_length=1, max_length=20)
    trigger: str = Field(default="none", max_length=30)
    playback: str = Field(default="real_recording", max_length=30)


class DubJobCreate(BaseModel):
    title: str = Field(default="", max_length=120)
    source_language: str = Field(min_length=2, max_length=16)
    target_language: str = Field(min_length=2, max_length=16)
    script: str = Field(min_length=1, max_length=3000)
    voice_id: str = Field(default="default", max_length=80)


class DubJobUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    dub_script: str | None = Field(default=None, max_length=4000)
    voice_id: str | None = Field(default=None, max_length=80)


class LessonCreate(BaseModel):
    topic: str = Field(min_length=1, max_length=120)
    level: str = Field(default="beginner", max_length=24)
    notes: str = Field(default="", max_length=4000)


class PodcastEpisodeCreate(BaseModel):
    topic: str = Field(min_length=1, max_length=160)
    host_name: str = Field(default="Nova", max_length=80)
    guest_name: str = Field(default="Guest", max_length=80)
    persona_id: str = Field(default="", max_length=80)


class PodcastTurnCreate(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class SingSongCreate(BaseModel):
    title: str = Field(default="", max_length=120)
    style: str = Field(default="pop", max_length=32)
    voice: str = Field(default="any", max_length=24)
    lyrics: str = Field(min_length=1, max_length=1200)
    persona_id: str = Field(default="", max_length=80)


class ChoreoProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    song_title: str = Field(default="", max_length=120)
    bpm: int = Field(default=100, ge=40, le=240)
    style: str = Field(default="", max_length=80)


class ChoreoProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    song_title: str | None = Field(default=None, max_length=120)
    bpm: int | None = Field(default=None, ge=40, le=240)
    style: str | None = Field(default=None, max_length=80)


class ChoreoMoveCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    counts: int = Field(default=8, ge=1, le=128)
    instruction: str = Field(default="", max_length=1000)
    formation: str = Field(default="", max_length=160)


class ChoreoMoveUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    counts: int | None = Field(default=None, ge=1, le=128)
    instruction: str | None = Field(default=None, max_length=1000)
    formation: str | None = Field(default=None, max_length=160)


class PuppetProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    moral: str = Field(default="", max_length=600)
    cast: list[str] = Field(default_factory=lambda: ["fox", "owl"], max_length=5)


class PuppetSceneCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    speaker_id: str = Field(default="", max_length=24)
    text: str = Field(min_length=1, max_length=2000)
    sound_effect: str = Field(default="", max_length=120)


class PuppetProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    moral: str | None = Field(default=None, max_length=600)


class PuppetSceneUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    speaker_id: str | None = Field(default=None, max_length=24)
    text: str | None = Field(default=None, max_length=2000)
    sound_effect: str | None = Field(default=None, max_length=120)


class PuppetNarrationRequest(BaseModel):
    language: str = Field(default="en", max_length=12)
    voice_id: str = Field(default="default", max_length=80)


class VenueProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    place: str = Field(default="", max_length=160)
    intro: str = Field(default="", max_length=1200)
    access_note: str = Field(default="", max_length=1200)
    style: str = Field(default="cinematic", max_length=24)


class VenueProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    place: str | None = Field(default=None, max_length=160)
    intro: str | None = Field(default=None, max_length=1200)
    access_note: str | None = Field(default=None, max_length=1200)
    style: str | None = Field(default=None, max_length=24)


class VenueSpotCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    caption: str = Field(default="", max_length=600)
    prompt: str = Field(default="", max_length=400)


class VenueSpotUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    caption: str | None = Field(default=None, max_length=600)
    prompt: str | None = Field(default=None, max_length=400)


class VenueNarrationRequest(BaseModel):
    language: str = Field(default="en", max_length=12)
    voice_id: str = Field(default="default", max_length=80)


class LiveShowProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    host: str = Field(default="", max_length=120)
    intro: str = Field(default="", max_length=1200)


class LiveShowProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    host: str | None = Field(default=None, max_length=120)
    intro: str | None = Field(default=None, max_length=1200)


class LiveShowCueCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    offset_seconds: float = Field(ge=0, le=86400)
    duration_seconds: float = Field(default=60.0, gt=0, le=86400)
    kind: str = Field(default="segment", max_length=20)
    overlay_text: str = Field(default="", max_length=160)
    notes: str = Field(default="", max_length=1000)


class LiveShowCueUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    offset_seconds: float | None = Field(default=None, ge=0, le=86400)
    duration_seconds: float | None = Field(default=None, gt=0, le=86400)
    kind: str | None = Field(default=None, max_length=20)
    overlay_text: str | None = Field(default=None, max_length=160)
    notes: str | None = Field(default=None, max_length=1000)


class CampaignProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    product: str = Field(min_length=1, max_length=120)
    audience: str = Field(default="", max_length=160)
    key_message: str = Field(default="", max_length=300)
    tone: str = Field(default="warm", max_length=20)
    channels: list[str] = Field(default_factory=lambda: ["social"], max_length=4)


class CampaignProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    product: str | None = Field(default=None, max_length=120)
    audience: str | None = Field(default=None, max_length=160)
    key_message: str | None = Field(default=None, max_length=300)
    tone: str | None = Field(default=None, max_length=20)
    channels: list[str] | None = Field(default=None, max_length=4)


class LookbookProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    season: str = Field(default="", max_length=80)
    intro: str = Field(default="", max_length=1200)
    style: str = Field(default="cinematic", max_length=24)


class LookbookProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    season: str | None = Field(default=None, max_length=80)
    intro: str | None = Field(default=None, max_length=1200)
    style: str | None = Field(default=None, max_length=24)


class LookbookLookCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    caption: str = Field(default="", max_length=400)
    pieces: str = Field(default="", max_length=300)
    prompt: str = Field(default="", max_length=400)


class LookbookLookUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    caption: str | None = Field(default=None, max_length=400)
    pieces: str | None = Field(default=None, max_length=300)
    prompt: str | None = Field(default=None, max_length=400)


class AccessProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    source_text: str = Field(default="", max_length=30000)


class AccessProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    source_text: str | None = Field(default=None, max_length=30000)


class AccessLineCreate(BaseModel):
    text: str = Field(min_length=1, max_length=200)


class ProvenanceRecordUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=160)
    creator: str | None = Field(default=None, max_length=120)
    source: str | None = Field(default=None, max_length=300)
    licence: str | None = Field(default=None, max_length=160)
    disclosure_status: str | None = Field(default=None, max_length=24)
    notes: str | None = Field(default=None, max_length=2000)


class BriefingProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    transcript: str = Field(default="", max_length=40000)
    source_label: str = Field(default="", max_length=120)


class BriefingProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    transcript: str | None = Field(default=None, max_length=40000)
    source_label: str | None = Field(default=None, max_length=120)


class LanguageDeckCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    language: str = Field(default="es", max_length=8)
    level: str = Field(default="beginner", max_length=20)


class LanguagePhraseCreate(BaseModel):
    source: str = Field(min_length=1, max_length=300)
    target: str = Field(min_length=1, max_length=300)
    note: str = Field(default="", max_length=300)


class LanguageDeckUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    language: str | None = Field(default=None, max_length=8)
    level: str | None = Field(default=None, max_length=20)


class LanguageCsvImport(BaseModel):
    csv_text: str = Field(min_length=1, max_length=200000)


class LanguagePhraseUpdate(BaseModel):
    source: str | None = Field(default=None, max_length=300)
    target: str | None = Field(default=None, max_length=300)
    note: str | None = Field(default=None, max_length=300)


class LanguagePhraseNarrationRequest(BaseModel):
    voice_id: str = Field(default="default", max_length=80)


class LanguagePronunciationRequest(BaseModel):
    spoken_text: str = Field(default="", max_length=500)
    text: str = Field(default="", max_length=500)


class LanguageRoleplayTurnRequest(BaseModel):
    user_text: str = Field(default="", max_length=1000)


class VisualNovelProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    premise: str = Field(default="", max_length=1200)
    style: str = Field(default="watercolor", max_length=24)


class VisualNovelProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    premise: str | None = Field(default=None, max_length=1200)
    style: str | None = Field(default=None, max_length=24)


class VisualNovelSceneCreate(BaseModel):
    title: str = Field(default="", max_length=120)
    speaker: str = Field(default="", max_length=80)
    text: str = Field(default="", max_length=4000)
    prompt: str = Field(default="", max_length=400)
    style: str = Field(default="", max_length=24)


class VisualNovelChoice(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    target_scene_id: str = Field(min_length=1, max_length=80)
    set_flag: str | None = Field(default=None, max_length=40)
    require_flag: str | None = Field(default=None, max_length=40)
    give_item: str | None = Field(default=None, max_length=40)
    require_item: str | None = Field(default=None, max_length=40)


class VisualNovelSceneUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    speaker: str | None = Field(default=None, max_length=80)
    text: str | None = Field(default=None, max_length=4000)
    prompt: str | None = Field(default=None, max_length=400)
    style: str | None = Field(default=None, max_length=24)
    choices: list[VisualNovelChoice] | None = Field(default=None, max_length=6)


class DocumentaryProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    subject: str = Field(default="", max_length=120)
    intro: str = Field(default="", max_length=1200)


class DocumentaryProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    subject: str | None = Field(default=None, max_length=120)
    intro: str | None = Field(default=None, max_length=1200)


class DocumentarySourceCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    kind: str = Field(default="interview", max_length=20)
    date_label: str = Field(default="", max_length=60)
    transcript: str = Field(default="", max_length=12000)


class DocumentarySourceUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    kind: str | None = Field(default=None, max_length=20)
    date_label: str | None = Field(default=None, max_length=60)
    transcript: str | None = Field(default=None, max_length=12000)


class DocumentaryChapterCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    narration: str = Field(default="", max_length=4000)
    synthetic: bool = False
    source_id: str = Field(default="", max_length=80)


class DocumentaryChapterUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    narration: str | None = Field(default=None, max_length=4000)
    synthetic: bool | None = None
    source_id: str | None = Field(default=None, max_length=80)


class ShortsClipCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    start_seconds: float = Field(ge=0, le=86400)
    end_seconds: float = Field(gt=0, le=86400)
    caption: str = Field(default="", max_length=500)
    suggestion_id: str | None = Field(default=None, max_length=80)


class ShortsSrtImport(BaseModel):
    srt: str = Field(min_length=1, max_length=200000)


class ShortsClipUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    start_seconds: float | None = Field(default=None, ge=0, le=86400)
    end_seconds: float | None = Field(default=None, gt=0, le=86400)
    caption: str | None = Field(default=None, max_length=500)


class ExhibitProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    intro: str = Field(default="", max_length=1200)
    guide_name: str = Field(default="Exhibit guide", max_length=80)


class ExhibitProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    intro: str | None = Field(default=None, max_length=1200)
    guide_name: str | None = Field(default=None, max_length=80)


class ExhibitObjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    caption: str | None = Field(default=None, max_length=200)
    facts: str | None = Field(default=None, max_length=2000)
    source: str | None = Field(default=None, max_length=200)
    approved: bool | None = None


class ExhibitNarrationRequest(BaseModel):
    language: str = Field(default="en", max_length=12)
    voice_id: str = Field(default="default", max_length=80)


class KaraokeProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    lyrics: str | None = Field(default=None, max_length=8000)
    consent_confirmed: bool | None = None


class AudioDescriptionCueCreate(BaseModel):
    start_seconds: float = Field(ge=0, le=86400)
    end_seconds: float = Field(gt=0, le=86400)
    text: str = Field(min_length=1, max_length=1000)


class AudioDescriptionCueUpdate(BaseModel):
    start_seconds: float | None = Field(default=None, ge=0, le=86400)
    end_seconds: float | None = Field(default=None, gt=0, le=86400)
    text: str | None = Field(default=None, max_length=1000)


class AudioDescriptionNarrationRequest(BaseModel):
    language: str = Field(default="en", max_length=12)
    voice_id: str = Field(default="default", max_length=80)


class AudioDescriptionSrtImport(BaseModel):
    srt: str = Field(min_length=1, max_length=200000)
    append: bool = True


class AudioDescriptionProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)


class ArchiveRestoreRequest(BaseModel):
    mode: str = Field(default="restore", max_length=24)


class ArchiveEntryUpdate(BaseModel):
    caption: str | None = Field(default=None, max_length=120)
    date_label: str | None = Field(default=None, max_length=60)
    people: str | None = Field(default=None, max_length=160)
    memory: str | None = Field(default=None, max_length=1000)


class StoryboardProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    script: str = Field(default="", max_length=6000)
    style: str = Field(default="cinematic", max_length=24)
    persona_id: str = Field(default="", max_length=80)


class StoryboardProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    script: str | None = Field(default=None, max_length=6000)
    style: str | None = Field(default=None, max_length=24)
    persona_id: str | None = Field(default=None, max_length=80)


class StoryboardPanelCreate(BaseModel):
    prompt: str = Field(default="", max_length=400)
    dialogue: str = Field(default="", max_length=400)
    speaker: str = Field(default="", max_length=60)
    duration: int = Field(default=3, ge=2, le=12)


class StoryboardPanelUpdate(BaseModel):
    prompt: str | None = Field(default=None, max_length=400)
    dialogue: str | None = Field(default=None, max_length=400)
    speaker: str | None = Field(default=None, max_length=60)
    duration: int | None = Field(default=None, ge=2, le=12)


class MusicVideoProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    song_id: str = Field(default="", max_length=80)
    persona_id: str = Field(default="", max_length=80)
    lyrics: str = Field(default="", max_length=4000)
    style: str = Field(default="cinematic", max_length=24)


class MusicVideoProjectUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    song_id: str | None = Field(default=None, max_length=80)
    persona_id: str | None = Field(default=None, max_length=80)
    style: str | None = Field(default=None, max_length=24)
    sound_ids: list[str] | None = None


class MusicVideoSceneCreate(BaseModel):
    section: str = Field(default="", max_length=40)
    lyrics_excerpt: str = Field(default="", max_length=200)
    prompt: str = Field(default="", max_length=400)
    style: str = Field(default="", max_length=24)
    duration: int = Field(default=4, ge=2, le=12)


class MusicVideoSceneUpdate(BaseModel):
    section: str | None = Field(default=None, max_length=40)
    lyrics_excerpt: str | None = Field(default=None, max_length=200)
    prompt: str | None = Field(default=None, max_length=400)
    style: str | None = Field(default=None, max_length=24)
    motion: str | None = Field(default=None, max_length=16)
    duration: int | None = Field(default=None, ge=2, le=12)


class SoundClipCreate(BaseModel):
    title: str = Field(default="", max_length=120)
    prompt: str = Field(default="", max_length=400)
    preset: str = Field(default="", max_length=40)
    duration: int = Field(default=5, ge=1, le=30)


class SoundAttachRequest(BaseModel):
    sound_id: str = Field(default="", max_length=80)


class VenueAmbienceRequest(BaseModel):
    sound_id: str = Field(default="", max_length=80)
    spot_id: str = Field(default="", max_length=80)


class ShortsDubRequest(BaseModel):
    target_language: str = Field(min_length=2, max_length=8)


class StoryboardNarrationRequest(BaseModel):
    language: str = Field(default="en", max_length=16)
    voice_id: str = Field(default="default", max_length=80)


class TabletopIllustrationRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=500)
    kind: str = Field(default="scene", max_length=20)
    npc_id: str = Field(default="", max_length=80)


class TabletopAmbienceRequest(BaseModel):
    prompt: str = Field(default="", max_length=400)
    preset: str = Field(default="", max_length=40)
    duration: int = Field(default=5, ge=1, le=30)


class ArchiveVoiceRequest(BaseModel):
    text: str = Field(default="", max_length=1000)
    language: str = Field(default="en", max_length=16)
    voice_id: str = Field(default="default", max_length=80)


class ScribeAnalyzeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=50000)


class DiagramRenderRequest(BaseModel):
    title: str = Field(default="", max_length=200)
    outline: str = Field(default="", max_length=50000)
    style: str = Field(default="calm", max_length=40)


class DiagramExportRequest(BaseModel):
    title: str = Field(default="", max_length=200)
    outline: str = Field(default="", max_length=50000)
    style: str = Field(default="calm", max_length=40)
    format: str = Field(default="svg", max_length=20)


class VectorRenderRequest(BaseModel):
    prompt: str = Field(default="", max_length=2000)
    style: str = Field(default="badge", max_length=40)
    palette: str = Field(default="calm", max_length=40)
    size: int | None = Field(default=None, ge=16, le=4096)


class VoiceDesignCreateRequest(BaseModel):
    name: str = Field(default="", max_length=200)
    preset: str = Field(default="", max_length=80)
    direction: str = Field(default="", max_length=40)
    description: str = Field(default="", max_length=1000)


class VoiceDesignRenderRequest(BaseModel):
    text: str = Field(default="", max_length=10000)
    voice_design_id: str = Field(default="", max_length=80)
    preset: str = Field(default="", max_length=80)
    direction: str = Field(default="", max_length=40)
    language: str = Field(default="en", max_length=16)


class SenseAnalyzeRequest(BaseModel):
    text: str = Field(default="", max_length=100000)
    transcript: str = Field(default="", max_length=100000)
    duration_s: float | None = Field(default=None, ge=0, le=86400)


class DuplexSessionCreate(BaseModel):
    persona_name: str = Field(default="", max_length=120)
    language: str = Field(default="en", max_length=16)
    voice_id: str = Field(default="", max_length=80)


class InterpreterSessionCreate(BaseModel):
    source_language: str = Field(default="en", max_length=32)
    target_language: str = Field(default="es", max_length=32)
    title: str = Field(default="", max_length=120)


class InterpreterTranslateRequest(BaseModel):
    text: str = Field(default="", max_length=10000)
