"""Pydantic request and response schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ModeName = Literal["companion", "coach", "assistant", "presenter"]
MessageRole = Literal["user", "assistant", "system"]


class PersonaBase(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    tagline: str = Field(default="", max_length=120)
    mode: ModeName = "companion"
    language: str = Field(default="auto", min_length=1, max_length=16)
    system_prompt: str = Field(default="", max_length=4000)
    voice_id: str = Field(default="", max_length=80)


class PersonaCreate(PersonaBase):
    pass


class PersonaUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    tagline: str | None = Field(default=None, max_length=120)
    mode: ModeName | None = None
    language: str | None = Field(default=None, min_length=1, max_length=16)
    system_prompt: str | None = Field(default=None, max_length=4000)
    voice_id: str | None = Field(default=None, max_length=80)


class PersonaRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    tagline: str
    mode: ModeName
    language: str
    system_prompt: str
    voice_id: str
    photo_url: str | None = None
    voice_ready: bool = False
    is_preset: bool = False
    created_at: datetime
    updated_at: datetime


class MemoryCreate(BaseModel):
    content: str = Field(min_length=1, max_length=1000)


class MemoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    persona_id: str
    content: str
    created_at: datetime


class ConversationCreate(BaseModel):
    persona_id: str
    title: str | None = Field(default=None, max_length=120)


class ConversationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    persona_id: str
    title: str
    mode: ModeName
    created_at: datetime
    updated_at: datetime


class MessageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    conversation_id: str
    role: MessageRole
    content: str
    created_at: datetime


class ConversationDetail(ConversationRead):
    messages: list[MessageRead] = Field(default_factory=list)


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=8000)


class PendingActionRead(BaseModel):
    tool_name: str
    summary: str
    interrupt_kind: str = "confirm"
    expires_at: datetime | None = None


class ChatResponse(BaseModel):
    conversation: ConversationRead
    user_message: MessageRead
    assistant_message: MessageRead
    pending_action: PendingActionRead | None = None


class ApprovalRequest(BaseModel):
    approved: bool


class ApprovalResponse(BaseModel):
    conversation: ConversationRead
    assistant_message: MessageRead
    pending_action: PendingActionRead | None = None


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    language: str = Field(default="en", min_length=2, max_length=16)
    voice_id: str = Field(default="default", max_length=80)
    persona_id: str | None = Field(default=None, max_length=36)


class VideoRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    language: str = Field(default="auto", min_length=2, max_length=16)
    voice_id: str = Field(default="default", max_length=80)


class PresenterDraftRequest(BaseModel):
    persona_id: str = Field(min_length=1, max_length=36)
    brief: str = Field(min_length=1, max_length=1800)


class PresenterDraftRead(BaseModel):
    script: str


class NoteRead(BaseModel):
    id: str
    content: str
    created_at: datetime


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
    voice: bool = False
    speech_to_text: bool = False
    lip_sync: bool = False
    tools: bool = False
    presenter_export: bool = False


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
