"""Application settings loaded from AVATAR_* environment variables."""

from __future__ import annotations

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration for one Avatar instance."""

    model_config = SettingsConfigDict(
        env_prefix="AVATAR_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Avatar"
    version: str = "0.1.0"
    home: Path = Field(default_factory=lambda: Path.home() / ".avatar")

    # LLM provider: mock | openai | ollama
    llm_provider: str = "mock"
    llm_base_url: str = ""
    llm_api_key: str = ""
    llm_model: str = ""
    llm_temperature: float = 0.7
    llm_timeout_seconds: float = 60.0

    # Assistant-mode runtime: "openjiuwen" uses the real ReActAgent + tools + approvals when the
    # optional agent extra is installed and a real LLM provider is configured; otherwise falls back
    # to the plain LLM chat pipeline.
    assistant_runtime: str = "openjiuwen"
    assistant_timeout_seconds: float = 180.0
    approval_ttl_seconds: int = 600
    # Comma-separated tool allowlist; empty means the built-in policies.
    allowed_tools: str = ""
    auto_memory: bool = True
    # When true, facts extracted from chat become memory candidates that the user accepts,
    # edits or forgets; set false for the older direct auto-save behaviour.
    memory_proposals: bool = True

    # GPU worker for speech recognition, speech synthesis and lip-sync (optional)
    worker_url: str = ""
    worker_token: str = ""
    worker_timeout_seconds: float = 180.0

    # Live call mode: PCM16 16 kHz mono over WebSocket with energy VAD and barge-in.
    live_vad_threshold: int = 220
    live_silence_ms: int = 800
    live_min_speech_ms: int = 200
    live_max_utterance_ms: int = 15000

    # Optional bridge to a separately running JiuwenSwarm service (never started or modified
    # by Avatar). Leave swarm_url empty to keep the bridge disabled.
    swarm_url: str = ""
    swarm_token: str = ""
    swarm_model: str = "default"
    swarm_timeout_seconds: float = 120.0

    # Remote MCP connectors (Streamable HTTP JSON-RPC), managed in the studio.
    mcp_timeout_seconds: float = 10.0
    # Signed outbound webhooks (local integrations; empty registry by default).
    webhook_timeout_seconds: float = 5.0

    # One-shot "Look at this" vision (OpenAI-compatible vision model). Empty model disables it
    # except in offline mock mode. Base URL/key fall back to the LLM ones when empty.
    vision_model: str = ""
    vision_base_url: str = ""
    vision_api_key: str = ""
    vision_timeout_seconds: float = 60.0

    # Optional privacy guardrails
    redact_cloud: bool = False  # redact API keys/card numbers before external LLM calls
    # Moderation gate before TTS/video synthesis (severe categories + optional custom phrases)
    moderation_enabled: bool = True
    moderation_blocklist: str = ""
    # Host allowlist for cloud LLM / JiuwenSwarm egress (comma-separated, *.example.com ok).
    # Empty allows any configured destination; when set it acts as a kill switch.
    egress_allowlist: str = ""

    # Optional accounts for hosted deployments. "local" keeps the studio account-free.
    auth_mode: str = "local"
    registration_open: bool = True
    session_ttl_hours: int = 168

    # Per-IP sliding-window rate limit for /api (0 disables; recommended for hosted instances).
    rate_limit_requests: int = 0
    rate_limit_window_seconds: int = 60

    # Limits
    max_upload_bytes: int = 8 * 1024 * 1024
    max_audio_upload_bytes: int = 25 * 1024 * 1024
    max_message_chars: int = 8000
    max_persona_prompt_chars: int = 4000
    context_messages: int = 20

    # Optional ffmpeg binary (e.g. for Presenter thumbnails); auto-detected when empty.
    ffmpeg_path: str = ""
    # Producer name or code written into GB 45438-2025 Annex E AIGC metadata labels.
    aigc_producer: str = "Avatar self-hosted"
    # Optional TrueType font for the Presenter brand-kit badge; auto-detected when empty.
    brand_font_path: str = ""

    # Optional local embedding endpoint for hybrid knowledge retrieval (OpenAI-compatible or
    # Ollama, e.g. llama.cpp with Qwen3-Embedding-0.6B). Empty keeps SQLite FTS5 only.
    embedding_url: str = ""
    embedding_model: str = "qwen3-embedding:0.6b"
    embedding_api_key: str = ""

    # Optional built web studio directory
    web_dist: Path | None = None

    cors_origins: list[str] = [
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    ]

    @property
    def db_path(self) -> Path:
        return self.home / "avatar.db"

    @property
    def media_root(self) -> Path:
        return self.home / "media"

    @property
    def llm_configured(self) -> bool:
        if self.llm_provider == "mock":
            return True
        if self.llm_provider == "ollama":
            return bool(self.llm_base_url and self.llm_model)
        if self.llm_provider in {"openai", "openai-compatible"}:
            return bool(self.llm_base_url and self.llm_model)
        return False

    @property
    def worker_configured(self) -> bool:
        return bool(self.worker_url.strip())
