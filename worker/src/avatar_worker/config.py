"""Worker configuration loaded from AVATAR_WORKER_* environment variables."""

from __future__ import annotations

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class WorkerSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="AVATAR_WORKER_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    host: str = "127.0.0.1"
    port: int = 8793
    token: str = ""

    # "auto" uses CUDA when nvidia-smi reports a GPU, otherwise CPU.
    device: str = "auto"

    stt_backend: str = "faster_whisper"
    stt_model: str = "large-v3"
    stt_compute_type: str = ""  # empty = float16 on GPU, int8 on CPU
    stt_language: str = ""  # empty = auto-detect

    tts_backend: str = "chatterbox"
    tts_default_language: str = "en"
    tts_exaggeration: float = Field(default=0.5, ge=0.0, le=2.0)
    tts_cfg_weight: float = Field(default=0.5, ge=0.0, le=2.0)

    max_audio_bytes: int = 25 * 1024 * 1024
    max_tts_chars: int = 2000

    hf_home: Path | None = None
    cache_dir: Path | None = None

    def resolved_device(self) -> str:
        if self.device != "auto":
            return self.device
        import shutil
        import subprocess

        nvidia_smi = shutil.which("nvidia-smi")
        if not nvidia_smi:
            return "cpu"
        try:
            probe = subprocess.run(
                [nvidia_smi, "--query-gpu=name", "--format=csv,noheader"],
                capture_output=True,
                text=True,
                timeout=5,
                check=False,
            )
        except (OSError, subprocess.SubprocessError):
            return "cpu"
        return "cuda" if probe.returncode == 0 and probe.stdout.strip() else "cpu"
