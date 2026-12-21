"""Worker service: lazy engine loading, serialized GPU access and health reporting."""

from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from avatar_worker import __version__
from avatar_worker.config import WorkerSettings
from avatar_worker.engines import (
    SUPPORTED_LANGUAGES,
    VOICE_PRESETS,
    AnimateEngine,
    AudioEmotionEngine,
    CleanEngine,
    CutoutEngine,
    EngineError,
    EnhanceEngine,
    EraseEngine,
    FaceSignalsEngine,
    ImageEngine,
    OcrEngine,
    SculptEngine,
    SingEngine,
    SketchEngine,
    SoundEngine,
    STTEngine,
    Transcript,
    TranslatorEngine,
    TTSEngine,
    VisionEngine,
    VoiceConvertEngine,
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
        animate_engine: AnimateEngine | None = None,
        vision_engine: VisionEngine | None = None,
        sing_engine: SingEngine | None = None,
        sound_engine: SoundEngine | None = None,
        enhance_engine: EnhanceEngine | None = None,
        cutout_engine: CutoutEngine | None = None,
        sculpt_engine: SculptEngine | None = None,
        clean_engine: CleanEngine | None = None,
        voice_convert_engine: VoiceConvertEngine | None = None,
        ocr_engine: OcrEngine | None = None,
        sketch_engine: SketchEngine | None = None,
        face_signals_engine: FaceSignalsEngine | None = None,
        audio_emotion_engine: AudioEmotionEngine | None = None,
        erase_engine: EraseEngine | None = None,
        translator_engine: TranslatorEngine | None = None,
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
        self._animate_engine: AnimateEngine | None = animate_engine
        self._animate_state = _EngineSlot(
            state="ready" if animate_engine is not None else "not_loaded",
            model=getattr(animate_engine, "model_name", settings.animate_model),
        )
        self._vision_engine: VisionEngine | None = vision_engine
        self._vision_state = _EngineSlot(
            state="ready" if vision_engine is not None else "not_loaded",
            model=getattr(vision_engine, "model_name", settings.vision_model),
        )
        self._sing_engine: SingEngine | None = sing_engine
        self._sing_state = _EngineSlot(
            state="ready" if sing_engine is not None else "not_loaded",
            model=getattr(sing_engine, "model_name", settings.sing_model),
        )
        self._sound_engine: SoundEngine | None = sound_engine
        self._sound_state = _EngineSlot(
            state="ready" if sound_engine is not None else "not_loaded",
            model=getattr(sound_engine, "model_name", settings.sound_model),
        )
        self._enhance_engine: EnhanceEngine | None = enhance_engine
        self._enhance_state = _EngineSlot(
            state="ready" if enhance_engine is not None else "not_loaded",
            model=getattr(enhance_engine, "model_name", settings.enhance_model),
        )
        self._cutout_engine: CutoutEngine | None = cutout_engine
        self._cutout_state = _EngineSlot(
            state="ready" if cutout_engine is not None else "not_loaded",
            model=getattr(cutout_engine, "model_name", settings.cutout_model),
        )
        self._sculpt_engine: SculptEngine | None = sculpt_engine
        self._sculpt_state = _EngineSlot(
            state="ready" if sculpt_engine is not None else "not_loaded",
            model=getattr(sculpt_engine, "model_name", settings.sculpt_model),
        )
        self._clean_engine: CleanEngine | None = clean_engine
        self._clean_state = _EngineSlot(
            state="ready" if clean_engine is not None else "not_loaded",
            model=getattr(clean_engine, "model_name", settings.clean_model),
        )
        self._voice_convert_engine: VoiceConvertEngine | None = voice_convert_engine
        self._voice_convert_state = _EngineSlot(
            state="ready" if voice_convert_engine is not None else "not_loaded",
            model=getattr(voice_convert_engine, "model_name", settings.voice_convert_model),
        )
        self._ocr_engine: OcrEngine | None = ocr_engine
        self._ocr_state = _EngineSlot(
            state="ready" if ocr_engine is not None else "not_loaded",
            model=getattr(ocr_engine, "model_name", "RapidOCR"),
        )
        self._sketch_engine: SketchEngine | None = sketch_engine
        self._sketch_state = _EngineSlot(
            state="ready" if sketch_engine is not None else "not_loaded",
            model=getattr(sketch_engine, "model_name", settings.sketch_model),
        )
        self._face_signals_engine: FaceSignalsEngine | None = face_signals_engine
        self._face_signals_state = _EngineSlot(
            state="ready" if face_signals_engine is not None else "not_loaded",
            model=getattr(face_signals_engine, "model_name", "MediaPipe FaceLandmarker"),
        )
        self._audio_emotion_engine: AudioEmotionEngine | None = audio_emotion_engine
        self._audio_emotion_state = _EngineSlot(
            state="ready" if audio_emotion_engine is not None else "not_loaded",
            model=getattr(audio_emotion_engine, "model_name", settings.sense_audio_model),
        )
        self._erase_engine: EraseEngine | None = erase_engine
        self._erase_state = _EngineSlot(
            state="ready" if erase_engine is not None else "not_loaded",
            model=getattr(erase_engine, "model_name", settings.erase_model),
        )
        self._translator_engine: TranslatorEngine | None = translator_engine
        self._translate_state = _EngineSlot(
            state="ready" if translator_engine is not None else "not_loaded",
            model=getattr(translator_engine, "model_name", settings.translate_model),
        )
        self._engines_created = stt_engine is not None and tts_engine is not None
        self._create_lock = threading.Lock()

    def _get_image_engine(self) -> ImageEngine:
        if self._image_engine is None:
            self._image_engine = ImageEngine(self.settings)
        return self._image_engine

    def _get_animate_engine(self) -> AnimateEngine:
        if self._animate_engine is None:
            self._animate_engine = AnimateEngine(self.settings)
        return self._animate_engine

    def _get_vision_engine(self) -> VisionEngine:
        if self._vision_engine is None:
            self._vision_engine = VisionEngine(self.settings)
        return self._vision_engine

    def _get_sing_engine(self) -> SingEngine:
        if self._sing_engine is None:
            self._sing_engine = SingEngine(self.settings)
        return self._sing_engine

    def _get_sound_engine(self) -> SoundEngine:
        if self._sound_engine is None:
            self._sound_engine = SoundEngine(self.settings)
        return self._sound_engine

    def _get_enhance_engine(self) -> EnhanceEngine:
        if self._enhance_engine is None:
            self._enhance_engine = EnhanceEngine(self.settings)
        return self._enhance_engine

    def _get_cutout_engine(self) -> CutoutEngine:
        if self._cutout_engine is None:
            self._cutout_engine = CutoutEngine(self.settings)
        return self._cutout_engine

    def _get_sculpt_engine(self) -> SculptEngine:
        if self._sculpt_engine is None:
            self._sculpt_engine = SculptEngine(self.settings)
        return self._sculpt_engine

    def _get_clean_engine(self) -> CleanEngine:
        if self._clean_engine is None:
            self._clean_engine = CleanEngine(self.settings)
        return self._clean_engine

    def _get_voice_convert_engine(self) -> VoiceConvertEngine:
        if self._voice_convert_engine is None:
            self._voice_convert_engine = VoiceConvertEngine(self.settings)
        return self._voice_convert_engine

    def _get_lipsync(self) -> MuseTalkLipsync:
        if self._lipsync is None:
            self._lipsync = MuseTalkLipsync(self.settings)
        return self._lipsync

    def _get_ocr_engine(self) -> OcrEngine:
        if self._ocr_engine is None:
            self._ocr_engine = OcrEngine(self.settings)
        return self._ocr_engine

    def _get_sketch_engine(self) -> SketchEngine:
        if self._sketch_engine is None:
            self._sketch_engine = SketchEngine(self.settings)
        return self._sketch_engine

    def _get_face_signals_engine(self) -> FaceSignalsEngine:
        if self._face_signals_engine is None:
            self._face_signals_engine = FaceSignalsEngine(self.settings)
        return self._face_signals_engine

    def _get_audio_emotion_engine(self) -> AudioEmotionEngine:
        if self._audio_emotion_engine is None:
            self._audio_emotion_engine = AudioEmotionEngine(self.settings)
        return self._audio_emotion_engine

    def _get_erase_engine(self) -> EraseEngine:
        if self._erase_engine is None:
            self._erase_engine = EraseEngine(self.settings)
        return self._erase_engine

    def _get_translator_engine(self) -> TranslatorEngine:
        if self._translator_engine is None:
            self._translator_engine = TranslatorEngine(self.settings)
        return self._translator_engine

    def gesture_available(self) -> bool:
        """True only when a gesture engine module is configured and importable."""
        backend = str(getattr(self.settings, "gesture_backend", "none") or "none").strip().lower()
        if backend in {"", "none", "off", "disabled"}:
            return False
        module = str(getattr(self.settings, "gesture_module", "") or "").strip()
        if not module:
            return False
        try:
            import importlib.util

            return importlib.util.find_spec(module) is not None
        except Exception:
            return False

    def erase_capable(self) -> bool:
        """True when the active erase engine (injected or module-backed) is available."""
        return self._get_erase_engine().available()

    def erase_available(self) -> bool:
        """True only when an inpaint engine module is configured and importable."""
        backend = str(getattr(self.settings, "erase_backend", "none") or "none").strip().lower()
        if backend in {"", "none", "off", "disabled"}:
            return False
        module = str(getattr(self.settings, "erase_module", "") or "").strip()
        if not module:
            return False
        try:
            import importlib.util

            return importlib.util.find_spec(module) is not None
        except Exception:
            return False

    def _optional_module_available(self, backend_attr: str, module_attr: str) -> bool:
        backend = str(getattr(self.settings, backend_attr, "none") or "none").strip().lower()
        if backend in {"", "none", "off", "disabled"}:
            return False
        module = str(getattr(self.settings, module_attr, "") or "").strip()
        if not module:
            return False
        try:
            import importlib.util

            return importlib.util.find_spec(module) is not None
        except Exception:
            return False

    def express_available(self) -> bool:
        """True only when an expression engine module is configured and importable."""
        return self._optional_module_available("express_backend", "express_module")

    def gaze_available(self) -> bool:
        """True only when a gaze engine module is configured and importable."""
        return self._optional_module_available("gaze_backend", "gaze_module")

    def omni_available(self) -> bool:
        """True only when a full-duplex Omni engine module is configured and importable."""
        return self._optional_module_available("omni_backend", "omni_module")

    def interpreter_available(self) -> bool:
        """True only when a streaming translation engine module is configured and importable."""
        return self._optional_module_available("interpreter_backend", "interpreter_module")

    def avatar3d_available(self) -> bool:
        """True only when a rigged 3D avatar engine module is configured and importable."""
        return self._optional_module_available("avatar3d_backend", "avatar3d_module")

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
            "animate": self._get_animate_engine().available(),
            "vision": self._get_vision_engine().available(),
            "sing": self._get_sing_engine().available(),
            "sound": self._get_sound_engine().available(),
            "enhance": self._get_enhance_engine().available(),
            "cutout": self._get_cutout_engine().available(),
            "sculpt": self._get_sculpt_engine().available(),
            "clean": self._get_clean_engine().available(),
            "voice_convert": self._get_voice_convert_engine().available(),
            "gesture": self.gesture_available(),
            "erase": self._get_erase_engine().available(),
            "express": self.express_available(),
            "gaze": self.gaze_available(),
            "omni": self.omni_available(),
            "interpreter": self.interpreter_available(),
            "avatar3d": self.avatar3d_available(),
            "ocr": self._get_ocr_engine().available(),
            "sketch": self._get_sketch_engine().available(),
            "sense_face": self._get_face_signals_engine().available(),
            "mirror": self._get_face_signals_engine().available(),
            "sense_audio": self._get_audio_emotion_engine().available(),
            "translate": self._get_translator_engine().available(),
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
                "animate": ModelStatus(
                    state=self._animate_state.state,  # type: ignore[arg-type]
                    backend=self.settings.animate_backend,
                    model=self._animate_state.model,
                    error=self._animate_state.error,
                ),
                "vision": ModelStatus(
                    state=self._vision_state.state,  # type: ignore[arg-type]
                    backend=self.settings.vision_backend,
                    model=self._vision_state.model,
                    error=self._vision_state.error,
                ),
                "sing": ModelStatus(
                    state=self._sing_state.state,  # type: ignore[arg-type]
                    backend=self.settings.sing_backend,
                    model=self._sing_state.model,
                    error=self._sing_state.error,
                ),
                "sound": ModelStatus(
                    state=self._sound_state.state,  # type: ignore[arg-type]
                    backend=self.settings.sound_backend,
                    model=self._sound_state.model,
                    error=self._sound_state.error,
                ),
                "enhance": ModelStatus(
                    state=self._enhance_state.state,  # type: ignore[arg-type]
                    backend=self.settings.enhance_backend,
                    model=self._enhance_state.model,
                    error=self._enhance_state.error,
                ),
                "cutout": ModelStatus(
                    state=self._cutout_state.state,  # type: ignore[arg-type]
                    backend=self.settings.cutout_backend,
                    model=self._cutout_state.model,
                    error=self._cutout_state.error,
                ),
                "sculpt": ModelStatus(
                    state=self._sculpt_state.state,  # type: ignore[arg-type]
                    backend=self.settings.sculpt_backend,
                    model=self._sculpt_state.model,
                    error=self._sculpt_state.error,
                ),
                "clean": ModelStatus(
                    state=self._clean_state.state,  # type: ignore[arg-type]
                    backend=self.settings.clean_backend,
                    model=self._clean_state.model,
                    error=self._clean_state.error,
                ),
                "voice_convert": ModelStatus(
                    state=self._voice_convert_state.state,  # type: ignore[arg-type]
                    backend=self.settings.voice_convert_backend,
                    model=self._voice_convert_state.model,
                    error=self._voice_convert_state.error,
                ),
                "gesture": ModelStatus(
                    state="ready" if self.gesture_available() else "not_loaded",
                    backend=self.settings.gesture_backend,
                    model=self.settings.gesture_model,
                    error=None if self.gesture_available() else f"gesture module '{self.settings.gesture_module}' is not installed",
                ),
                "erase": ModelStatus(
                    state=self._erase_state.state  # type: ignore[arg-type]
                    if self._erase_engine is not None
                    else ("ready" if self.erase_available() else "not_loaded"),
                    backend=self.settings.erase_backend,
                    model=self._erase_state.model,
                    error=(
                        self._erase_state.error
                        if self._erase_engine is not None
                        else (None if self.erase_available() else f"erase module '{self.settings.erase_module}' is not installed")
                    ),
                ),
                "ocr": ModelStatus(
                    state="ready" if self._get_ocr_engine().available() else "not_loaded",
                    backend=self.settings.ocr_backend,
                    model=self._ocr_state.model,
                    error=None if self._get_ocr_engine().available() else "OCR is not installed (rapidocr, pypdfium2)",
                ),
                "sketch": ModelStatus(
                    state="ready" if self._get_sketch_engine().available() else "not_loaded",
                    backend=self.settings.sketch_backend,
                    model=self._sketch_state.model,
                    error=None if self._get_sketch_engine().available() else "Sketch is not installed (diffusers, torch)",
                ),
                "sense_face": ModelStatus(
                    state="ready" if self._get_face_signals_engine().available() else "not_loaded",
                    backend=self.settings.sense_face_backend,
                    model=self._face_signals_state.model,
                    error=None if self._get_face_signals_engine().available() else "Face signals are not installed (mediapipe)",
                ),
                "mirror": ModelStatus(
                    state="ready" if self._get_face_signals_engine().available() else "not_loaded",
                    backend=self.settings.sense_face_backend,
                    model=self._face_signals_state.model,
                    error=None if self._get_face_signals_engine().available() else "Mirror tracking is not installed (mediapipe)",
                ),
                "sense_audio": ModelStatus(
                    state="ready" if self._get_audio_emotion_engine().available() else "not_loaded",
                    backend=self.settings.sense_audio_backend,
                    model=self._audio_emotion_state.model,
                    error=None if self._get_audio_emotion_engine().available() else "Audio emotion is not installed (transformers, torch)",
                ),
                "translate": ModelStatus(
                    state="ready" if self._get_translator_engine().available() else "not_loaded",
                    backend=self.settings.translate_backend,
                    model=self._translate_state.model,
                    error=None if self._get_translator_engine().available() else "Translation is not installed (transformers, sentencepiece)",
                ),
                "express": ModelStatus(
                    state="ready" if self.express_available() else "not_loaded",
                    backend=self.settings.express_backend,
                    model=self.settings.express_model,
                    error=None if self.express_available() else f"express module '{self.settings.express_module}' is not installed",
                ),
                "gaze": ModelStatus(
                    state="ready" if self.gaze_available() else "not_loaded",
                    backend=self.settings.gaze_backend,
                    model=self.settings.gaze_model,
                    error=None if self.gaze_available() else f"gaze module '{self.settings.gaze_module}' is not installed",
                ),
                "omni": ModelStatus(
                    state="ready" if self.omni_available() else "not_loaded",
                    backend=self.settings.omni_backend,
                    model=self.settings.omni_model,
                    error=None if self.omni_available() else f"omni module '{self.settings.omni_module}' is not installed",
                ),
                "interpreter": ModelStatus(
                    state="ready" if self.interpreter_available() else "not_loaded",
                    backend=self.settings.interpreter_backend,
                    model=self.settings.interpreter_model,
                    error=None if self.interpreter_available() else f"interpreter module '{self.settings.interpreter_module}' is not installed",
                ),
                "avatar3d": ModelStatus(
                    state="ready" if self.avatar3d_available() else "not_loaded",
                    backend=self.settings.avatar3d_backend,
                    model=self.settings.avatar3d_model,
                    error=None if self.avatar3d_available() else f"avatar3d module '{self.settings.avatar3d_module}' is not installed",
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

    def edit_image(
        self,
        image_bytes: bytes,
        instruction: str,
        strength: float = 0.6,
        seed: int | None = None,
    ) -> bytes:
        engine = self._get_image_engine()
        if not engine.available():
            raise WorkerError("Image generation is not available on this worker")
        self._image_state.state = "loading"
        try:
            edited = engine.edit(image_bytes, instruction, strength=strength, seed=seed)
        except EngineError as exc:
            self._image_state.state = "error"
            self._image_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._image_state.state = "error"
            self._image_state.error = exc.__class__.__name__
            raise WorkerError(f"Image editing failed: {exc.__class__.__name__}") from exc
        self._image_state.state = "ready"
        self._image_state.error = None
        return edited

    def generate_animation(
        self,
        image_bytes: bytes,
        prompt: str,
        width: int = 512,
        height: int = 512,
        num_frames: int = 48,
        fps: int = 12,
        seed: int | None = None,
    ) -> bytes:
        engine = self._get_animate_engine()
        if not engine.available():
            raise WorkerError("Animation is not available on this worker")
        self._animate_state.state = "loading"
        try:
            video = engine.generate(
                image_bytes,
                prompt,
                width=width,
                height=height,
                num_frames=num_frames,
                fps=fps,
                seed=seed,
            )
        except EngineError as exc:
            self._animate_state.state = "error"
            self._animate_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._animate_state.state = "error"
            self._animate_state.error = exc.__class__.__name__
            raise WorkerError(f"Animation failed: {exc.__class__.__name__}") from exc
        self._animate_state.state = "ready"
        self._animate_state.error = None
        return video

    def describe_image(
        self,
        image_bytes: bytes,
        question: str,
        max_new_tokens: int | None = None,
        persona: str = "",
    ) -> str:
        engine = self._get_vision_engine()
        if not engine.available():
            raise WorkerError("Vision is not available on this worker")
        self._vision_state.state = "loading"
        try:
            answer = engine.describe(image_bytes, question, max_new_tokens=max_new_tokens, persona=persona)
        except EngineError as exc:
            self._vision_state.state = "error"
            self._vision_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._vision_state.state = "error"
            self._vision_state.error = exc.__class__.__name__
            raise WorkerError(f"Vision failed: {exc.__class__.__name__}") from exc
        self._vision_state.state = "ready"
        self._vision_state.error = None
        return answer

    def sing_song(
        self,
        lyrics: str,
        prompt: str,
        duration: int = 20,
        seed: int | None = None,
    ) -> bytes:
        engine = self._get_sing_engine()
        if not engine.available():
            raise WorkerError("Singing is not available on this worker")
        self._sing_state.state = "loading"
        try:
            audio = engine.generate(lyrics, prompt, duration=duration, seed=seed)
        except EngineError as exc:
            self._sing_state.state = "error"
            self._sing_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._sing_state.state = "error"
            self._sing_state.error = exc.__class__.__name__
            raise WorkerError(f"Singing failed: {exc.__class__.__name__}") from exc
        self._sing_state.state = "ready"
        self._sing_state.error = None
        return audio

    def generate_sound(self, prompt: str, duration: int = 5, seed: int | None = None) -> bytes:
        engine = self._get_sound_engine()
        if not engine.available():
            raise WorkerError("Sound generation is not available on this worker")
        self._sound_state.state = "loading"
        try:
            audio = engine.generate(prompt, duration=duration, seed=seed)
        except EngineError as exc:
            self._sound_state.state = "error"
            self._sound_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._sound_state.state = "error"
            self._sound_state.error = exc.__class__.__name__
            raise WorkerError(f"Sound generation failed: {exc.__class__.__name__}") from exc
        self._sound_state.state = "ready"
        self._sound_state.error = None
        return audio

    def enhance_image(self, image_bytes: bytes, mode: str = "upscale2") -> bytes:
        engine = self._get_enhance_engine()
        if not engine.available():
            raise WorkerError("Enhancement is not available on this worker")
        self._enhance_state.state = "loading"
        try:
            result = engine.generate(image_bytes, mode=mode)
        except EngineError as exc:
            self._enhance_state.state = "error"
            self._enhance_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._enhance_state.state = "error"
            self._enhance_state.error = exc.__class__.__name__
            raise WorkerError(f"Enhancement failed: {exc.__class__.__name__}") from exc
        self._enhance_state.state = "ready"
        self._enhance_state.error = None
        return result

    def cutout_image(self, image_bytes: bytes) -> bytes:
        engine = self._get_cutout_engine()
        if not engine.available():
            raise WorkerError("Cutout is not available on this worker")
        self._cutout_state.state = "loading"
        try:
            result = engine.generate(image_bytes)
        except EngineError as exc:
            self._cutout_state.state = "error"
            self._cutout_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._cutout_state.state = "error"
            self._cutout_state.error = exc.__class__.__name__
            raise WorkerError(f"Cutout failed: {exc.__class__.__name__}") from exc
        self._cutout_state.state = "ready"
        self._cutout_state.error = None
        return result

    def clean_audio(self, audio_bytes: bytes, mode: str = "denoise") -> bytes:
        engine = self._get_clean_engine()
        if not engine.available():
            raise WorkerError("Clean is not available on this worker")
        self._clean_state.state = "loading"
        try:
            result = engine.generate(audio_bytes, mode=mode)
        except EngineError as exc:
            self._clean_state.state = "error"
            self._clean_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._clean_state.state = "error"
            self._clean_state.error = exc.__class__.__name__
            raise WorkerError(f"Clean failed: {exc.__class__.__name__}") from exc
        self._clean_state.state = "ready"
        self._clean_state.error = None
        return result

    def convert_voice(
        self,
        audio_bytes: bytes,
        reference_bytes: bytes | None = None,
        voice_id: str = "default",
    ) -> bytes:
        engine = self._get_voice_convert_engine()
        if not engine.available():
            raise WorkerError("Voice conversion is not available on this worker")
        self._voice_convert_state.state = "loading"
        try:
            result = engine.generate(audio_bytes, reference_bytes=reference_bytes, voice_id=voice_id)
        except EngineError as exc:
            self._voice_convert_state.state = "error"
            self._voice_convert_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._voice_convert_state.state = "error"
            self._voice_convert_state.error = exc.__class__.__name__
            raise WorkerError(f"Voice conversion failed: {exc.__class__.__name__}") from exc
        self._voice_convert_state.state = "ready"
        self._voice_convert_state.error = None
        return result

    def sculpt_model(self, image_bytes: bytes) -> bytes:
        engine = self._get_sculpt_engine()
        if not engine.available():
            raise WorkerError("Sculpt is not available on this worker")
        self._sculpt_state.state = "loading"
        try:
            result = engine.generate(image_bytes)
        except EngineError as exc:
            self._sculpt_state.state = "error"
            self._sculpt_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._sculpt_state.state = "error"
            self._sculpt_state.error = exc.__class__.__name__
            raise WorkerError(f"Sculpt failed: {exc.__class__.__name__}") from exc
        self._sculpt_state.state = "ready"
        self._sculpt_state.error = None
        return result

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
                audio = self._tts.synthesize(text, language, voice_id, reference_audio_path, reference_text, instruct)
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

    def recognize_document(self, file_bytes: bytes, filename: str = "document.png") -> dict[str, Any]:
        engine = self._get_ocr_engine()
        if not engine.available():
            raise WorkerError("OCR is not available on this worker")
        self._ocr_state.state = "loading"
        try:
            result = engine.recognize(file_bytes, filename)
        except EngineError as exc:
            self._ocr_state.state = "error"
            self._ocr_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._ocr_state.state = "error"
            self._ocr_state.error = exc.__class__.__name__
            raise WorkerError(f"OCR failed: {exc.__class__.__name__}") from exc
        self._ocr_state.state = "ready"
        self._ocr_state.error = None
        return result

    def generate_sketch(
        self,
        sketch_bytes: bytes,
        prompt: str,
        negative_prompt: str = "",
        steps: int = 0,
        guidance: float | None = None,
        seed: int | None = None,
    ) -> bytes:
        engine = self._get_sketch_engine()
        if not engine.available():
            raise WorkerError("Sketch generation is not available on this worker")
        self._sketch_state.state = "loading"
        try:
            result = engine.generate(
                sketch_bytes,
                prompt,
                negative_prompt=negative_prompt,
                steps=steps,
                guidance=guidance,
                seed=seed,
            )
        except EngineError as exc:
            self._sketch_state.state = "error"
            self._sketch_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._sketch_state.state = "error"
            self._sketch_state.error = exc.__class__.__name__
            raise WorkerError(f"Sketch generation failed: {exc.__class__.__name__}") from exc
        self._sketch_state.state = "ready"
        self._sketch_state.error = None
        return result

    def analyze_face_signals(self, media_bytes: bytes, is_video: bool = False) -> dict[str, Any]:
        engine = self._get_face_signals_engine()
        if not engine.available():
            raise WorkerError("Face signals are not available on this worker")
        self._face_signals_state.state = "loading"
        try:
            result = engine.analyze(media_bytes, is_video=is_video)
        except EngineError as exc:
            self._face_signals_state.state = "error"
            self._face_signals_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._face_signals_state.state = "error"
            self._face_signals_state.error = exc.__class__.__name__
            raise WorkerError(f"Face signals failed: {exc.__class__.__name__}") from exc
        self._face_signals_state.state = "ready"
        self._face_signals_state.error = None
        return result

    def analyze_audio_emotion(self, audio_bytes: bytes, suffix: str = ".wav") -> dict[str, Any]:
        engine = self._get_audio_emotion_engine()
        if not engine.available():
            raise WorkerError("Audio emotion is not available on this worker")
        self._audio_emotion_state.state = "loading"
        try:
            result = engine.analyze(audio_bytes, suffix=suffix)
        except EngineError as exc:
            self._audio_emotion_state.state = "error"
            self._audio_emotion_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._audio_emotion_state.state = "error"
            self._audio_emotion_state.error = exc.__class__.__name__
            raise WorkerError(f"Audio emotion failed: {exc.__class__.__name__}") from exc
        self._audio_emotion_state.state = "ready"
        self._audio_emotion_state.error = None
        return result

    def erase_image(self, image_bytes: bytes, mask_bytes: bytes | None = None) -> bytes:
        engine = self._get_erase_engine()
        if not engine.available():
            raise WorkerError("Erase is not available on this worker")
        self._erase_state.state = "loading"
        try:
            result = engine.generate(image_bytes, mask_bytes)
        except EngineError as exc:
            self._erase_state.state = "error"
            self._erase_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._erase_state.state = "error"
            self._erase_state.error = exc.__class__.__name__
            raise WorkerError(f"Erase failed: {exc.__class__.__name__}") from exc
        self._erase_state.state = "ready"
        self._erase_state.error = None
        return result

    def translate_text(self, text: str, target_language: str, source_language: str = "") -> dict[str, Any]:
        engine = self._get_translator_engine()
        if not engine.available():
            raise WorkerError("Translation is not available on this worker")
        self._translate_state.state = "loading"
        try:
            result = engine.translate(text, target_language, source_language)
        except EngineError as exc:
            self._translate_state.state = "error"
            self._translate_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._translate_state.state = "error"
            self._translate_state.error = exc.__class__.__name__
            raise WorkerError(f"Translation failed: {exc.__class__.__name__}") from exc
        self._translate_state.state = "ready"
        self._translate_state.error = None
        return result
