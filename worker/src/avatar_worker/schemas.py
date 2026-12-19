"""Worker API schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class VoiceInfo(BaseModel):
    id: str
    name: str
    languages: list[str]
    clone: bool = False


class VoicesResponse(BaseModel):
    voices: list[VoiceInfo]
    default_voice: str


class ModelStatus(BaseModel):
    state: Literal["not_loaded", "loading", "ready", "error"]
    backend: str
    model: str
    error: str | None = None


class WorkerHealth(BaseModel):
    status: Literal["ok"] = "ok"
    version: str
    device: str
    capabilities: dict[str, bool]
    models: dict[str, ModelStatus]


class TranscriptResponse(BaseModel):
    text: str
    language: str | None = None
    duration_seconds: float | None = None


class VisionResponse(BaseModel):
    text: str
    model: str
