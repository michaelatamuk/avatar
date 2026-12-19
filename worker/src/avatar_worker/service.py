"""Worker service: lazy engine loading, serialized GPU access and health reporting."""

from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path

from avatar_worker import __version__
from avatar_worker.config import WorkerSettings
from avatar_worker.engines import (
    SUPPORTED_LANGUAGES,
    VOICE_PRESETS,
    EngineError,
    ImageEngine,
    STTEngine,
    Transcript,
    TTSEngine,
    build_stt,
    build_tts,
)
from avatar_worker.lipsync import LipsyncError, MuseTalkLipsync
from avatar_worker.schemas import ModelStatus, VoiceInfo, VoicesResponse, WorkerHealth


class WorkerError(RuntimeError):
    """User-safe worker error."""


@dataclass
class _EngineSlot:
    state: str = "not_loaded"
    model: str = ""
    error: str | None = None


class WorkerService:
    def __init__(
        self,
        settings: WorkerSettings,
        stt_engine: STTEngine | None = None,
        tts_engine: TTSEngine | None = None,
        image_engine: ImageEngine | None = None,
    ) -> None:
        self.settings = settings
        self.device = settings.resolved_device()
        self._stt: STTEngine | None = stt_engine
        self._tts: TTSEngine | None = tts_engine
        self._tts_state = _EngineSlot(
            state="ready" if tts_engine is not None else "not_loaded",
            model=getattr(tts_engine, "model_name", settings.tts_model),
        )
        self._stt_state = _EngineSlot(
            state="ready" if stt_engine is not None else "not_loaded",
            model=getattr(stt_engine, "model_name", settings.stt_model),
        )
        self._stt_lock = threading.Lock()
        self._tts_lock = threading.Lock()
        self._lipsync_lock = threading.Lock()
        self._lipsync: MuseTalkLipsync | None = None
        self._image_engine: ImageEngine | None = image_engine
        self._image_state = _EngineSlot(
            state="ready" if image_engine is not None else "not_loaded",
            model=getattr(image_engine, "model_name", settings.image_model),
        )
        self._engines_created = stt_engine is not None and tts_engine is not None
        self._create_lock = threading.Lock()

    def _get_image_engine(self) -> ImageEngine:
        if self._image_engine is None:
            self._image_engine = ImageEngine(self.settings)
        return self._image_engine

    def _get_lipsync(self) -> MuseTalkLipsync:
        if self._lipsync is None:
            self._lipsync = MuseTalkLipsync(self.settings)
        return self._lipsync

    def _ensure_engines(self) -> None:
        if self._engines_created:
            return
        with self._create_lock:
            if self._engines_created:
                return
            if self._stt is None:
                try:
                    self._stt = build_stt(self.settings)
                    if self._stt is not None:
                        self._stt_state.model = self._stt.model_name
                except EngineError as exc:
                    self._stt_state.state = "error"
                    self._stt_state.error = str(exc)
            if self._tts is None:
                try:
                    self._tts = build_tts(self.settings)
                    if self._tts is not None:
                        self._tts_state.model = self._tts.model_name
                except EngineError as exc:
                    self._tts_state.state = "error"
                    self._tts_state.error = str(exc)
            self._engines_created = True

    def capabilities(self) -> dict[str, bool]:
        self._ensure_engines()
        return {
            "stt": self._stt is not None,
            "tts": self._tts is not None,
            "lipsync": self._get_lipsync().available(),
            "voice_clone": self._tts is not None,
            "image": self._get_image_engine().available(),
        }

    def health(self) -> WorkerHealth:
        caps = self.capabilities()
        return WorkerHealth(
            version=__version__,
            device=self.device,
            capabilities=caps,
            models={
                "stt": ModelStatus(
                    state=self._stt_state.state,  # type: ignore[arg-type]
                    backend=self.settings.stt_backend,
                    model=self._stt_state.model,
                    error=self._stt_state.error,
                ),
                "tts": ModelStatus(
                    state=self._tts_state.state,  # type: ignore[arg-type]
                    backend=self.settings.tts_backend,
                    model=self._tts_state.model,
                    error=self._tts_state.error,
                ),
                "image": ModelStatus(
                    state=self._image_state.state,  # type: ignore[arg-type]
                    backend=self.settings.image_backend,
                    model=self._image_state.model,
                    error=self._image_state.error,
                ),
            },
        )

    def voices(self) -> VoicesResponse:
        voices = [
            VoiceInfo(
                id=voice_id,
                name=spec["name"],
                languages=SUPPORTED_LANGUAGES,
                clone=False,
            )
            for voice_id, spec in VOICE_PRESETS.items()
        ]
        default_voice = self.settings.tts_speaker.strip().lower()
        if default_voice not in VOICE_PRESETS:
            default_voice = "vivian"
        return VoicesResponse(voices=voices, default_voice=default_voice)

    def warmup(self) -> None:
        """Load heavy models ahead of the first request (best effort, never raises)."""

        self._ensure_engines()
        if self._stt is not None:
            with self._stt_lock:
                if self._stt_state.state in {"not_loaded", "error"}:
                    self._stt_state.state = "loading"
                    loader = getattr(self._stt, "load", None)
                    if callable(loader):
                        try:
                            loader()
                            self._stt_state.state = "ready"
                            self._stt_state.error = None
                        except Exception as exc:
                            self._stt_state.state = "error"
                            self._stt_state.error = str(exc)
                    else:
                        self._stt_state.state = "ready"
        if self._tts is not None:
            with self._tts_lock:
                if self._tts_state.state in {"not_loaded", "error"}:
                    self._tts_state.state = "loading"
                    loader = getattr(self._tts, "load", None)
                    if callable(loader):
                        try:
                            loader()
                            self._tts_state.state = "ready"
                            self._tts_state.error = None
                        except Exception as exc:
                            self._tts_state.state = "error"
                            self._tts_state.error = str(exc)
                    else:
                        self._tts_state.state = "ready"

    def generate_image(
        self,
        prompt: str,
        negative_prompt: str = "",
        width: int = 768,
        height: int = 768,
        steps: int = 0,
        guidance: float | None = None,
        seed: int | None = None,
        reference_image: bytes | None = None,
        strength: float = 0.55,
    ) -> bytes:
        engine = self._get_image_engine()
        if not engine.available():
            raise WorkerError("Image generation is not available on this worker")
        self._image_state.state = "loading"
        try:
            image = engine.generate(
                prompt,
                negative_prompt=negative_prompt,
                width=width,
                height=height,
                steps=steps,
                guidance=guidance,
                seed=seed,
                reference_image=reference_image,
                strength=strength,
            )
        except EngineError as exc:
            self._image_state.state = "error"
            self._image_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._image_state.state = "error"
            self._image_state.error = exc.__class__.__name__
            raise WorkerError(f"Image generation failed: {exc.__class__.__name__}") from exc
        self._image_state.state = "ready"
        self._image_state.error = None
        return image

    def transcribe(self, audio_path: Path) -> Transcript:
        self._ensure_engines()
        if self._stt is None:
            raise WorkerError(self._stt_state.error or "Speech recognition is not available")
        with self._stt_lock:
            self._stt_state.state = "loading"
            try:
                result = self._stt.transcribe(audio_path)
            except EngineError as exc:
                self._stt_state.state = "error"
                self._stt_state.error = str(exc)
                raise WorkerError(str(exc)) from exc
            except Exception as exc:
                self._stt_state.state = "error"
                self._stt_state.error = exc.__class__.__name__
                raise WorkerError(f"Speech recognition failed: {exc.__class__.__name__}") from exc
            self._stt_state.state = "ready"
            self._stt_state.error = None
            return result

    def lipsync(
        self,
        photo_path: Path,
        audio_path: Path,
        aspect: str = "original",
        captions: list[str] | None = None,
    ) -> bytes:
        renderer = self._get_lipsync()
        if not renderer.available():
            raise WorkerError("Lip-sync is not available on this worker")
        if aspect not in {"original", "16:9", "9:16"}:
            raise WorkerError("Unsupported aspect ratio")
        with self._lipsync_lock:
            try:
                if aspect == "original" and not captions:
                    return renderer.render(photo_path, audio_path)
                if captions and aspect != "original":
                    return renderer.render(photo_path, audio_path, aspect=aspect, captions=captions)
                if captions:
                    return renderer.render(photo_path, audio_path, captions=captions)
                return renderer.render(photo_path, audio_path, aspect=aspect)
            except LipsyncError as exc:
                raise WorkerError(str(exc)) from exc

    def synthesize(
        self,
        text: str,
        language: str,
        voice_id: str = "default",
        reference_audio_path: Path | None = None,
        reference_text: str = "",
        instruct: str = "",
    ) -> bytes:
        self._ensure_engines()
        if self._tts is None:
            raise WorkerError(self._tts_state.error or "Speech synthesis is not available")
        with self._tts_lock:
            self._tts_state.state = "loading"
            try:
                audio = self._tts.synthesize(
                    text, language, voice_id, reference_audio_path, reference_text, instruct
                )
            except EngineError as exc:
                self._tts_state.state = "error"
                self._tts_state.error = str(exc)
                raise WorkerError(str(exc)) from exc
            except Exception as exc:
                self._tts_state.state = "error"
                self._tts_state.error = exc.__class__.__name__
                raise WorkerError(f"Speech synthesis failed: {exc.__class__.__name__}") from exc
            self._tts_state.state = "ready"
            self._tts_state.error = None
            return audio
