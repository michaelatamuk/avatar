"""Speech engines with lazy heavy imports so the worker API stays lightweight in tests."""

from __future__ import annotations

import io
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from avatar_worker.config import WorkerSettings

# Chatterbox Multilingual language names keyed by our short language codes.
CHATTERBOX_LANGUAGES: dict[str, str] = {
    "ar": "arabic",
    "da": "danish",
    "de": "german",
    "el": "greek",
    "en": "english",
    "es": "spanish",
    "fi": "finnish",
    "fr": "french",
    "he": "hebrew",
    "hi": "hindi",
    "it": "italian",
    "ja": "japanese",
    "ko": "korean",
    "ms": "malay",
    "nl": "dutch",
    "no": "norwegian",
    "pl": "polish",
    "pt": "portuguese",
    "ru": "russian",
    "sv": "swedish",
    "sw": "swahili",
    "tr": "turkish",
    "zh": "chinese",
}
SUPPORTED_LANGUAGES: list[str] = sorted(CHATTERBOX_LANGUAGES)


def resolve_chatterbox_language(language: str) -> str:
    """Normalize a user language tag to a Chatterbox language code."""

    code = language.strip().lower().replace("_", "-").split("-")[0]
    if code not in CHATTERBOX_LANGUAGES:
        raise EngineError(f"Unsupported TTS language: {language}")
    return code


class EngineError(RuntimeError):
    """Raised when a speech engine is unavailable or fails."""


@dataclass(frozen=True)
class Transcript:
    text: str
    language: str | None = None
    duration_seconds: float | None = None


class STTEngine(Protocol):
    model_name: str

    def transcribe(self, audio_path: Path) -> Transcript: ...


class TTSEngine(Protocol):
    model_name: str

    def synthesize(
        self,
        text: str,
        language: str,
        reference_audio_path: Path | None = None,
    ) -> bytes: ...


def _float_to_wav(samples: Any, sample_rate: int) -> bytes:
    import numpy as np

    clipped = np.clip(samples.astype(np.float32), -1.0, 1.0)
    pcm = (clipped * 32767.0).astype(np.int16)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(pcm.tobytes())
    return buffer.getvalue()


class FasterWhisperSTT:
    """Multilingual speech recognition via faster-whisper (CTranslate2)."""

    def __init__(self, settings: WorkerSettings, device: str | None = None) -> None:
        self.model_name = settings.stt_model
        self._device = device or settings.resolved_device()
        compute_type = settings.stt_compute_type or (
            "float16" if self._device.startswith("cuda") else "int8"
        )
        self._compute_type = compute_type
        self._language = settings.stt_language or None
        self._model: Any = None

    def load(self) -> None:
        try:
            from faster_whisper import WhisperModel
        except ImportError as exc:  # pragma: no cover - requires GPU extras
            raise EngineError("faster-whisper is not installed") from exc
        try:
            self._model = WhisperModel(
                self.model_name,
                device=self._device,
                compute_type=self._compute_type,
            )
        except Exception as exc:  # pragma: no cover - hardware/driver dependent
            raise EngineError(f"Failed to load faster-whisper: {exc.__class__.__name__}") from exc

    def transcribe(self, audio_path: Path) -> Transcript:
        if self._model is None:
            self.load()
        try:
            segments, info = self._model.transcribe(
                str(audio_path),
                language=self._language,
                beam_size=5,
                vad_filter=True,
            )
            text = "".join(segment.text for segment in segments).strip()
        except Exception as exc:  # pragma: no cover - model runtime dependent
            raise EngineError(f"Speech recognition failed: {exc.__class__.__name__}") from exc
        language = getattr(info, "language", None)
        duration = getattr(info, "duration", None)
        return Transcript(
            text=text,
            language=str(language) if language else None,
            duration_seconds=float(duration) if duration is not None else None,
        )


class ChatterboxTTS:
    """Multilingual zero-shot TTS and voice cloning via Chatterbox."""

    def __init__(self, settings: WorkerSettings, device: str | None = None) -> None:
        self.model_name = "chatterbox-multilingual"
        self._device = device or settings.resolved_device()
        self._default_language = settings.tts_default_language
        self._exaggeration = settings.tts_exaggeration
        self._cfg_weight = settings.tts_cfg_weight
        self._model: Any = None
        self._sample_rate: int = 24000

    def load(self) -> None:
        try:
            from chatterbox.mtl_tts import ChatterboxMultilingualTTS
        except ImportError as exc:  # pragma: no cover - requires GPU extras
            raise EngineError("chatterbox-tts is not installed") from exc
        try:
            self._model = ChatterboxMultilingualTTS.from_pretrained(device=self._device)
            self._sample_rate = int(getattr(self._model, "sr", 24000))
        except Exception as exc:  # pragma: no cover - model download/runtime dependent
            raise EngineError(f"Failed to load Chatterbox: {exc.__class__.__name__}") from exc

    def synthesize(
        self,
        text: str,
        language: str,
        reference_audio_path: Path | None = None,
    ) -> bytes:
        language_code = resolve_chatterbox_language(language)
        if self._model is None:
            self.load()
        try:
            import torch

            kwargs: dict[str, Any] = {
                "language_id": language_code,
                "exaggeration": self._exaggeration,
                "cfg_weight": self._cfg_weight,
            }
            if reference_audio_path is not None:
                kwargs["audio_prompt_path"] = str(reference_audio_path)
            with torch.inference_mode():
                wav = self._model.generate(text, **kwargs)
            if isinstance(wav, tuple):
                wav = wav[0]
            array = wav.detach().to("cpu").float().numpy()
            if array.ndim > 1:
                array = array.reshape(-1)
        except EngineError:
            raise
        except Exception as exc:  # pragma: no cover - model runtime dependent
            raise EngineError(f"Speech synthesis failed: {exc.__class__.__name__}") from exc
        return _float_to_wav(array, self._sample_rate)


def build_stt(settings: WorkerSettings) -> STTEngine | None:
    backend = settings.stt_backend.strip().lower()
    if backend in {"", "none", "disabled"}:
        return None
    if backend in {"faster_whisper", "faster-whisper"}:
        return FasterWhisperSTT(settings)
    raise EngineError(f"Unknown STT backend: {settings.stt_backend!r}")


def build_tts(settings: WorkerSettings) -> TTSEngine | None:
    backend = settings.tts_backend.strip().lower()
    if backend in {"", "none", "disabled"}:
        return None
    if backend == "chatterbox":
        return ChatterboxTTS(settings)
    raise EngineError(f"Unknown TTS backend: {settings.tts_backend!r}")
