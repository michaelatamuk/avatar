"""Worker service: lazy engine loading, serialized GPU access and health reporting."""

from __future__ import annotations

import tempfile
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
from avatar_worker.extra_engines import (
    Avatar3DEngine,
    CaptureEngine,
    DiarizeEngine,
    DressEngine,
    ExpressEngine,
    GazeEngine,
    GestureEngine,
    OmniEngine,
    PronounceEngine,
    RestyleEngine,
    VerifyImageEngine,
)
from avatar_worker.lipsync import LipsyncError, MuseTalkLipsync
from avatar_worker.relight_engine import ICLightEngine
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
        verify_engine: VerifyImageEngine | None = None,
        pronounce_engine: PronounceEngine | None = None,
        diarize_engine: DiarizeEngine | None = None,
        restyle_engine: RestyleEngine | None = None,
        dress_engine: DressEngine | None = None,
        express_engine: ExpressEngine | None = None,
        gaze_engine: GazeEngine | None = None,
        capture_engine: CaptureEngine | None = None,
        avatar3d_engine: Avatar3DEngine | None = None,
        omni_engine: OmniEngine | None = None,
        gesture_engine: GestureEngine | None = None,
        relight_engine: ICLightEngine | None = None,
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
        self._voice_convert_injected = voice_convert_engine is not None
        self._voice_convert_state = _EngineSlot(
            state="ready" if voice_convert_engine is not None else "not_loaded",
            model=getattr(voice_convert_engine, "model_name", "STT + cloned TTS voice conversion"),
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
        self._verify_engine: VerifyImageEngine | None = verify_engine
        self._verify_state = _EngineSlot(
            state="ready" if verify_engine is not None else "not_loaded",
            model=getattr(verify_engine, "model_name", settings.verify_model),
        )
        self._pronounce_engine: PronounceEngine | None = pronounce_engine
        self._pronounce_state = _EngineSlot(
            state="ready" if pronounce_engine is not None else "not_loaded",
            model=getattr(pronounce_engine, "model_name", settings.pronounce_model),
        )
        self._diarize_engine: DiarizeEngine | None = diarize_engine
        self._diarize_state = _EngineSlot(
            state="ready" if diarize_engine is not None else "not_loaded",
            model=getattr(diarize_engine, "model_name", settings.diarize_model),
        )
        self._restyle_engine: RestyleEngine | None = restyle_engine
        self._restyle_state = _EngineSlot(
            state="ready" if restyle_engine is not None else "not_loaded",
            model=getattr(restyle_engine, "model_name", settings.image_model),
        )
        self._dress_engine: DressEngine | None = dress_engine
        self._dress_state = _EngineSlot(
            state="ready" if dress_engine is not None else "not_loaded",
            model=getattr(dress_engine, "model_name", "Local cutout overlay try-on + MediaPipe pose"),
        )
        self._express_engine: ExpressEngine | None = express_engine
        self._express_state = _EngineSlot(
            state="ready" if express_engine is not None else "not_loaded",
            model=getattr(express_engine, "model_name", "Local landmark expression warp (MediaPipe + OpenCV)"),
        )
        self._gaze_engine: GazeEngine | None = gaze_engine
        self._gaze_state = _EngineSlot(
            state="ready" if gaze_engine is not None else "not_loaded",
            model=getattr(gaze_engine, "model_name", "Local geometric gaze warp (MediaPipe iris + OpenCV)"),
        )
        self._capture_engine: CaptureEngine | None = capture_engine
        self._capture_state = _EngineSlot(
            state="ready" if capture_engine is not None else "not_loaded",
            model=getattr(capture_engine, "model_name", settings.capture_model),
        )
        self._avatar3d_engine: Avatar3DEngine | None = avatar3d_engine
        self._avatar3d_state = _EngineSlot(
            state="ready" if avatar3d_engine is not None else "not_loaded",
            model=getattr(avatar3d_engine, "model_name", "Local 2.5D avatar animation (landmark warp heuristic)"),
        )
        self._omni_engine: OmniEngine | None = omni_engine
        self._omni_state = _EngineSlot(
            state="ready" if omni_engine is not None else "not_loaded",
            model=getattr(omni_engine, "model_name", settings.omni_model),
        )
        self._gesture_engine: GestureEngine | None = gesture_engine
        self._gesture_state = _EngineSlot(
            state="ready" if gesture_engine is not None else "not_loaded",
            model=getattr(gesture_engine, "model_name", "Local landmark gesture warp (MediaPipe Pose + OpenCV)"),
        )
        self._relight_engine: ICLightEngine | None = relight_engine
        self._relight_state = _EngineSlot(
            state="ready" if relight_engine is not None else "not_loaded",
            model=getattr(relight_engine, "model_name", settings.relight_model),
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

    def _get_verify_engine(self) -> VerifyImageEngine:
        if self._verify_engine is None:
            self._verify_engine = VerifyImageEngine(self.settings)
        return self._verify_engine

    def _get_pronounce_engine(self) -> PronounceEngine:
        if self._pronounce_engine is None:
            self._pronounce_engine = PronounceEngine(self.settings)
        return self._pronounce_engine

    def _get_diarize_engine(self) -> DiarizeEngine:
        if self._diarize_engine is None:
            self._diarize_engine = DiarizeEngine(self.settings)
        return self._diarize_engine

    def _get_restyle_engine(self) -> RestyleEngine:
        if self._restyle_engine is None:
            self._restyle_engine = RestyleEngine(self.settings)
        return self._restyle_engine

    def _get_dress_engine(self) -> DressEngine:
        if self._dress_engine is None:
            self._dress_engine = DressEngine(self.settings)
        return self._dress_engine

    def _get_express_engine(self) -> ExpressEngine:
        if self._express_engine is None:
            self._express_engine = ExpressEngine(self.settings)
        return self._express_engine

    def _get_gaze_engine(self) -> GazeEngine:
        if self._gaze_engine is None:
            self._gaze_engine = GazeEngine(self.settings)
        return self._gaze_engine

    def _get_capture_engine(self) -> CaptureEngine:
        if self._capture_engine is None:
            self._capture_engine = CaptureEngine(self.settings)
        return self._capture_engine

    def _get_avatar3d_engine(self) -> Avatar3DEngine:
        if self._avatar3d_engine is None:
            self._avatar3d_engine = Avatar3DEngine(self.settings)
        return self._avatar3d_engine

    def _get_omni_engine(self) -> OmniEngine:
        if self._omni_engine is None:
            self._omni_engine = OmniEngine(self.settings)
        return self._omni_engine

    def _get_gesture_engine(self) -> GestureEngine:
        if self._gesture_engine is None:
            self._gesture_engine = GestureEngine(self.settings)
        return self._gesture_engine

    def _get_relight_engine(self) -> ICLightEngine:
        if self._relight_engine is None:
            self._relight_engine = ICLightEngine(self.settings)
        return self._relight_engine

    def relight_available(self) -> bool:
        return self._get_relight_engine().available()

    def gesture_available(self) -> bool:
        """True when the local landmark gesture animation engine (or module) is available."""
        if self._optional_module_available("gesture_backend", "gesture_module"):
            return True
        return self._get_gesture_engine().available()

    def _voice_convert_available(self) -> bool:
        if self._voice_convert_injected:
            return self._get_voice_convert_engine().available()
        backend = str(getattr(self.settings, "voice_convert_backend", "pipeline") or "pipeline").strip().lower()
        if backend in {"", "none", "disabled"}:
            return False
        if backend == "pipeline":
            self._ensure_engines()
            return self._stt is not None and self._tts is not None
        return self._get_voice_convert_engine().available()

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
        """True when the local landmark expression engine (or injected engine) is available."""
        return self._get_express_engine().available()

    def gaze_available(self) -> bool:
        """True when the local geometric gaze engine (or injected engine) is available."""
        return self._get_gaze_engine().available()

    def omni_available(self) -> bool:
        """True when the local turn-based Qwen2.5-Omni engine (or a module) is available."""
        if self._optional_module_available("omni_backend", "omni_module"):
            return True
        return self._get_omni_engine().available()

    def interpreter_available(self) -> bool:
        """True when a streaming module or the local utterance-level translator is available."""
        return self._optional_module_available("interpreter_backend", "interpreter_module") or self._get_translator_engine().available()

    def avatar3d_available(self) -> bool:
        """True when the local 2.5D avatar animation engine (or a module) is available."""
        if self._optional_module_available("avatar3d_backend", "avatar3d_module"):
            return True
        return self._get_avatar3d_engine().available()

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
            "voice_convert": self._voice_convert_available(),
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
            "verify_image": self._get_verify_engine().available(),
            "pronounce": self._get_pronounce_engine().available(),
            "diarize": self._get_diarize_engine().available(),
            "restyle": self._get_restyle_engine().available(),
            "dress": self._get_dress_engine().available(),
            "capture3d": self._get_capture_engine().available(),
            "relight": self.relight_available(),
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
                    state=self._voice_convert_state.state  # type: ignore[arg-type]
                    if self._voice_convert_injected
                    else ("ready" if self._voice_convert_available() else "not_loaded"),
                    backend=self.settings.voice_convert_backend,
                    model=self._voice_convert_state.model,
                    error=(
                        self._voice_convert_state.error
                        if self._voice_convert_injected
                        else (None if self._voice_convert_available() else "Voice conversion is not installed")
                    ),
                ),
                "gesture": ModelStatus(
                    state="ready" if self.gesture_available() else "not_loaded",
                    backend=self.settings.gesture_backend,
                    model=getattr(self._gesture_engine, "model_name", "Local landmark gesture warp (MediaPipe Pose + OpenCV)"),
                    error=None if self.gesture_available() else "Gesture animation is not installed (mediapipe, opencv, ffmpeg)",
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
                "verify_image": ModelStatus(
                    state="ready" if self._get_verify_engine().available() else "not_loaded",
                    backend=self.settings.verify_backend,
                    model=self._verify_state.model,
                    error=None if self._get_verify_engine().available() else "AI-image detector is not installed (transformers, torch)",
                ),
                "pronounce": ModelStatus(
                    state="ready" if self._get_pronounce_engine().available() else "not_loaded",
                    backend=self.settings.pronounce_backend,
                    model=self._pronounce_state.model,
                    error=None if self._get_pronounce_engine().available() else "Phoneme scoring is not installed (transformers, torch)",
                ),
                "diarize": ModelStatus(
                    state="ready" if self._get_diarize_engine().available() else "not_loaded",
                    backend=self.settings.diarize_backend,
                    model=self._diarize_state.model,
                    error=None if self._get_diarize_engine().available() else "Diarization is not installed (faster-whisper, speechbrain)",
                ),
                "restyle": ModelStatus(
                    state="ready" if self._get_restyle_engine().available() else "not_loaded",
                    backend=self.settings.restyle_backend,
                    model=self._restyle_state.model,
                    error=None if self._get_restyle_engine().available() else "AI video restyle is not installed (diffusers, ffmpeg)",
                ),
                "dress": ModelStatus(
                    state="ready" if self._get_dress_engine().available() else "not_loaded",
                    backend=self.settings.dress_backend,
                    model=self._dress_state.model,
                    error=None if self._get_dress_engine().available() else "Try-on is not installed (rembg, mediapipe)",
                ),
                "capture3d": ModelStatus(
                    state="ready" if self._get_capture_engine().available() else "not_loaded",
                    backend=self.settings.capture_backend,
                    model=self._capture_state.model,
                    error=None if self._get_capture_engine().available() else "Capture reconstruction is not installed (transformers, depth model, trimesh)",
                ),
                "relight": ModelStatus(
                    state="ready" if self.relight_available() else "not_loaded",
                    backend=self.settings.relight_backend,
                    model=self._relight_state.model,
                    error=None if self.relight_available() else "IC-Light relight is not installed (IC-Light checkpoint, SD1.5 base, diffusers)",
                ),
                "express": ModelStatus(
                    state="ready" if self.express_available() else "not_loaded",
                    backend=self.settings.express_backend,
                    model=getattr(self._express_engine, "model_name", "Local landmark expression warp (MediaPipe + OpenCV)"),
                    error=None if self.express_available() else "Expression animation is not installed (mediapipe, opencv, ffmpeg)",
                ),
                "gaze": ModelStatus(
                    state="ready" if self.gaze_available() else "not_loaded",
                    backend=self.settings.gaze_backend,
                    model=getattr(self._gaze_engine, "model_name", "Local geometric gaze warp (MediaPipe iris + OpenCV)"),
                    error=None if self.gaze_available() else "Gaze adjustment is not installed (mediapipe, opencv, ffmpeg)",
                ),
                "omni": ModelStatus(
                    state="ready" if self.omni_available() else "not_loaded",
                    backend=self.settings.omni_backend,
                    model=getattr(self._omni_engine, "model_name", self.settings.omni_model),
                    error=(
                        None if self.omni_available() else "Omni is not installed (transformers, torch, torchvision, qwen-omni-utils, Qwen2.5-Omni weights)"
                    ),
                ),
                "interpreter": ModelStatus(
                    state="ready" if self.interpreter_available() else "not_loaded",
                    backend=(
                        self.settings.interpreter_backend
                        if self._optional_module_available("interpreter_backend", "interpreter_module")
                        else "utterance-translator"
                    ),
                    model=(
                        self.settings.interpreter_model
                        if self._optional_module_available("interpreter_backend", "interpreter_module")
                        else self.settings.translate_model
                    ),
                    error=None
                    if self.interpreter_available()
                    else f"interpreter module '{self.settings.interpreter_module}' is not installed and no local translator model is available",
                ),
                "avatar3d": ModelStatus(
                    state="ready" if self.avatar3d_available() else "not_loaded",
                    backend=self.settings.avatar3d_backend,
                    model=getattr(self._avatar3d_engine, "model_name", "Local 2.5D avatar animation (landmark warp heuristic)"),
                    error=None if self.avatar3d_available() else "Avatar 3D animation is not installed (mediapipe, opencv, ffmpeg)",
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
        if getattr(self.settings, "preload_extended", False):
            self._warmup_extended()

    def _warmup_extended(self) -> None:
        """Best-effort preload of optional engines so the first request is faster."""
        plan: list[tuple[str, Any, Any, Any]] = [
            ("ocr", self._get_ocr_engine(), self._ocr_state, lambda engine: engine._get_engine()),
            ("sketch", self._get_sketch_engine(), self._sketch_state, lambda engine: engine.load()),
            ("sense_face", self._get_face_signals_engine(), self._face_signals_state, lambda engine: engine._get_landmarker()),
            ("sense_audio", self._get_audio_emotion_engine(), self._audio_emotion_state, lambda engine: engine._get_pipe()),
            ("erase", self._get_erase_engine(), self._erase_state, lambda engine: engine._get_model()),
            ("translate", self._get_translator_engine(), self._translate_state, lambda engine: engine.load()),
            ("verify_image", self._get_verify_engine(), self._verify_state, lambda engine: engine._get_pipe()),
            ("pronounce", self._get_pronounce_engine(), self._pronounce_state, lambda engine: engine.load()),
            ("diarize", self._get_diarize_engine(), self._diarize_state, lambda engine: engine._load()),
            ("image", self._get_image_engine(), self._image_state, lambda engine: engine.load()),
            ("express", self._get_express_engine(), self._express_state, lambda engine: engine._get_landmarker()),
            ("gaze", self._get_gaze_engine(), self._gaze_state, lambda engine: engine._get_landmarker()),
        ]
        for _name, engine, slot, loader in plan:
            if slot.state not in {"not_loaded", "error"}:
                continue
            try:
                if not engine.available():
                    continue
            except Exception:
                continue
            slot.state = "loading"
            try:
                loader(engine)
                slot.state = "ready"
                slot.error = None
            except Exception as exc:
                slot.state = "error"
                slot.error = str(exc)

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
        if not self._voice_convert_available():
            raise WorkerError("Voice conversion is not available on this worker")
        self._voice_convert_state.state = "loading"
        backend = str(getattr(self.settings, "voice_convert_backend", "pipeline") or "pipeline").strip().lower()
        if not self._voice_convert_injected and backend == "pipeline":
            audio_path: Path | None = None
            reference_path: Path | None = None
            try:
                self._ensure_engines()
                if self._stt is None or self._tts is None:
                    raise WorkerError("Voice conversion needs local STT and TTS engines")
                with tempfile.NamedTemporaryFile(delete=False, suffix=".audio") as handle:
                    handle.write(audio_bytes)
                    audio_path = Path(handle.name)
                transcript = self.transcribe(audio_path)
                cleaned = " ".join(str(transcript.text or "").split())
                if not cleaned:
                    raise WorkerError("No speech was recognized in the source audio")
                language = str(transcript.language or "en").strip().lower()[:8] or "en"
                ref_path: Path | None = None
                if reference_bytes:
                    suffix = ".wav" if reference_bytes[:4] == b"RIFF" else ".webm"
                    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as ref_handle:
                        ref_handle.write(reference_bytes)
                        ref_path = Path(ref_handle.name)
                    reference_path = ref_path
                result = self.synthesize(
                    cleaned,
                    language,
                    voice_id=voice_id or "default",
                    reference_audio_path=ref_path,
                    reference_text="",
                )
            except WorkerError as exc:
                self._voice_convert_state.state = "error"
                self._voice_convert_state.error = str(exc)
                raise
            except Exception as exc:
                self._voice_convert_state.state = "error"
                self._voice_convert_state.error = exc.__class__.__name__
                raise WorkerError(f"Voice conversion failed: {exc.__class__.__name__}") from exc
            finally:
                if audio_path is not None:
                    audio_path.unlink(missing_ok=True)
                if reference_path is not None:
                    reference_path.unlink(missing_ok=True)
            self._voice_convert_state.state = "ready"
            self._voice_convert_state.error = None
            return result
        engine = self._get_voice_convert_engine()
        if not engine.available():
            self._voice_convert_state.state = "error"
            self._voice_convert_state.error = "voice conversion engine is not installed"
            raise WorkerError("Voice conversion is not available on this worker")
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

    def extract_pose_video(self, video_bytes: bytes) -> list[list[dict[str, float]]]:
        from avatar_worker.extra_engines import extract_pose_sequence

        try:
            return extract_pose_sequence(self.settings, video_bytes)
        except EngineError as exc:
            raise WorkerError(str(exc)) from exc

    def stitch_panorama(self, photos: list[bytes]) -> bytes:
        from avatar_worker.extra_engines import stitch_panorama as stitch

        try:
            return stitch(photos)
        except EngineError as exc:
            raise WorkerError(str(exc)) from exc

    def reconstruct_capture(self, photos: list[bytes]) -> tuple[bytes, int, str]:
        engine = self._get_capture_engine()
        if not engine.available():
            raise WorkerError("3D reconstruction is not available on this worker")
        self._capture_state.state = "loading"
        try:
            data, point_count, method = engine.reconstruct(photos)
        except EngineError as exc:
            self._capture_state.state = "error"
            self._capture_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._capture_state.state = "error"
            self._capture_state.error = exc.__class__.__name__
            raise WorkerError(f"3D reconstruction failed: {exc.__class__.__name__}") from exc
        self._capture_state.state = "ready"
        self._capture_state.error = None
        return data, point_count, method

    def avatar3d_animate(self, image_bytes: bytes, prompt: str = "") -> bytes:
        engine = self._get_avatar3d_engine()
        if not self.avatar3d_available():
            raise WorkerError("Avatar 3D animation is not available on this worker")
        self._avatar3d_state.state = "loading"
        try:
            if engine.available():
                result = engine.animate(image_bytes, prompt)
            else:
                raise WorkerError("Avatar 3D animation adapter is not configured in this worker")
        except EngineError as exc:
            self._avatar3d_state.state = "error"
            self._avatar3d_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except WorkerError:
            self._avatar3d_state.state = "error"
            raise
        except Exception as exc:
            self._avatar3d_state.state = "error"
            self._avatar3d_state.error = exc.__class__.__name__
            raise WorkerError(f"Avatar 3D animation failed: {exc.__class__.__name__}") from exc
        self._avatar3d_state.state = "ready"
        self._avatar3d_state.error = None
        return result

    def omni_respond(
        self,
        text: str = "",
        audio_bytes: bytes | None = None,
        audio_suffix: str = ".wav",
        system_prompt: str = "",
    ) -> dict[str, Any]:
        engine = self._get_omni_engine()
        if not self.omni_available():
            raise WorkerError("Turn-based Omni is not available on this worker")
        self._omni_state.state = "loading"
        try:
            if engine.available():
                result = engine.respond(text, audio_bytes=audio_bytes, audio_suffix=audio_suffix, system_prompt=system_prompt)
            else:
                raise WorkerError("Omni engine adapter is not configured in this worker")
        except EngineError as exc:
            self._omni_state.state = "error"
            self._omni_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except WorkerError:
            self._omni_state.state = "error"
            raise
        except Exception as exc:
            self._omni_state.state = "error"
            self._omni_state.error = exc.__class__.__name__
            raise WorkerError(f"Omni reply failed: {exc.__class__.__name__}") from exc
        self._omni_state.state = "ready"
        self._omni_state.error = None
        return result

    def relight_image(
        self,
        image_bytes: bytes,
        *,
        preset: str = "warm",
        prompt: str = "",
        steps: int = 0,
        strength: float = 0.0,
        seed: int = 42,
    ) -> bytes:
        engine = self._get_relight_engine()
        if not self.relight_available():
            raise WorkerError("IC-Light relight is not available on this worker")
        self._relight_state.state = "loading"
        try:
            result = engine.relight(
                image_bytes,
                preset=preset,
                prompt=prompt,
                steps=int(steps or self.settings.relight_steps),
                strength=float(strength or self.settings.relight_strength),
                seed=seed,
            )
        except EngineError as exc:
            self._relight_state.state = "error"
            self._relight_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._relight_state.state = "error"
            self._relight_state.error = exc.__class__.__name__
            raise WorkerError(f"Relight failed: {exc.__class__.__name__}") from exc
        self._relight_state.state = "ready"
        self._relight_state.error = None
        return result

    def gesture_animate(self, photo_bytes: bytes, audio_bytes: bytes | None = None, audio_suffix: str = ".wav") -> bytes:
        engine = self._get_gesture_engine()
        if not self.gesture_available():
            raise WorkerError("Gesture animation is not available on this worker")
        self._gesture_state.state = "loading"
        try:
            if engine.available():
                result = engine.animate(photo_bytes, audio_bytes=audio_bytes, audio_suffix=audio_suffix)
            else:
                raise WorkerError("Gesture engine adapter is not configured in this worker")
        except EngineError as exc:
            self._gesture_state.state = "error"
            self._gesture_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except WorkerError:
            self._gesture_state.state = "error"
            raise
        except Exception as exc:
            self._gesture_state.state = "error"
            self._gesture_state.error = exc.__class__.__name__
            raise WorkerError(f"Gesture animation failed: {exc.__class__.__name__}") from exc
        self._gesture_state.state = "ready"
        self._gesture_state.error = None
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

    def erase_video(self, video_bytes: bytes, mask_bytes: bytes | None = None) -> tuple[bytes, str]:
        engine = self._get_erase_engine()
        if not engine.available():
            raise WorkerError("Erase is not available on this worker")
        self._erase_state.state = "loading"
        try:
            with_method = getattr(engine, "generate_video_with_method", None)
            if callable(with_method):
                result, method = with_method(video_bytes, mask_bytes)
            else:
                result, method = engine.generate_video(video_bytes, mask_bytes), "per-frame-lama"
        except EngineError as exc:
            self._erase_state.state = "error"
            self._erase_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._erase_state.state = "error"
            self._erase_state.error = exc.__class__.__name__
            raise WorkerError(f"Video erase failed: {exc.__class__.__name__}") from exc
        self._erase_state.state = "ready"
        self._erase_state.error = None
        return result, method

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

    def translate_audio(self, audio_bytes: bytes, target_language: str, suffix: str = ".wav") -> dict[str, Any]:
        engine = self._get_translator_engine()
        if not engine.available():
            raise WorkerError("Translation is not available on this worker")
        self._translate_state.state = "loading"
        try:
            result = engine.translate_audio(audio_bytes, target_language, suffix=suffix)
        except EngineError as exc:
            self._translate_state.state = "error"
            self._translate_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._translate_state.state = "error"
            self._translate_state.error = exc.__class__.__name__
            raise WorkerError(f"Speech translation failed: {exc.__class__.__name__}") from exc
        self._translate_state.state = "ready"
        self._translate_state.error = None
        return result

    def verify_image(self, image_bytes: bytes) -> dict[str, Any]:
        engine = self._get_verify_engine()
        if not engine.available():
            raise WorkerError("AI-image detector is not available on this worker")
        self._verify_state.state = "loading"
        try:
            result = engine.detect(image_bytes)
        except EngineError as exc:
            self._verify_state.state = "error"
            self._verify_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._verify_state.state = "error"
            self._verify_state.error = exc.__class__.__name__
            raise WorkerError(f"AI-image detection failed: {exc.__class__.__name__}") from exc
        self._verify_state.state = "ready"
        self._verify_state.error = None
        return result

    def verify_video(self, video_bytes: bytes) -> dict[str, Any]:
        engine = self._get_verify_engine()
        if not engine.available():
            raise WorkerError("AI-image detector is not available on this worker")
        self._verify_state.state = "loading"
        try:
            result = engine.detect_video(video_bytes)
        except EngineError as exc:
            self._verify_state.state = "error"
            self._verify_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._verify_state.state = "error"
            self._verify_state.error = exc.__class__.__name__
            raise WorkerError(f"AI-video detection failed: {exc.__class__.__name__}") from exc
        self._verify_state.state = "ready"
        self._verify_state.error = None
        return result

    def score_pronunciation(self, audio_bytes: bytes, expected_text: str, suffix: str = ".wav") -> dict[str, Any]:
        engine = self._get_pronounce_engine()
        if not engine.available():
            raise WorkerError("Phoneme scoring is not available on this worker")
        self._pronounce_state.state = "loading"
        try:
            result = engine.score(audio_bytes, expected_text, suffix=suffix)
        except EngineError as exc:
            self._pronounce_state.state = "error"
            self._pronounce_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._pronounce_state.state = "error"
            self._pronounce_state.error = exc.__class__.__name__
            raise WorkerError(f"Phoneme scoring failed: {exc.__class__.__name__}") from exc
        self._pronounce_state.state = "ready"
        self._pronounce_state.error = None
        return result

    def diarize_audio(self, audio_bytes: bytes, suffix: str = ".wav") -> dict[str, Any]:
        engine = self._get_diarize_engine()
        if not engine.available():
            raise WorkerError("Diarization is not available on this worker")
        self._diarize_state.state = "loading"
        try:
            result = engine.analyze(audio_bytes, suffix=suffix)
        except EngineError as exc:
            self._diarize_state.state = "error"
            self._diarize_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._diarize_state.state = "error"
            self._diarize_state.error = exc.__class__.__name__
            raise WorkerError(f"Diarization failed: {exc.__class__.__name__}") from exc
        self._diarize_state.state = "ready"
        self._diarize_state.error = None
        return result

    def restyle_video(self, video_bytes: bytes, prompt: str, strength: float = 0.35, seed: int | None = None) -> bytes:
        engine = self._get_restyle_engine()
        if not engine.available():
            raise WorkerError("AI video restyle is not available on this worker")
        self._restyle_state.state = "loading"
        try:
            result = engine.restyle(video_bytes, prompt, self._get_image_engine(), strength=strength, seed=seed)
        except EngineError as exc:
            self._restyle_state.state = "error"
            self._restyle_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._restyle_state.state = "error"
            self._restyle_state.error = exc.__class__.__name__
            raise WorkerError(f"AI video restyle failed: {exc.__class__.__name__}") from exc
        self._restyle_state.state = "ready"
        self._restyle_state.error = None
        return result

    def dress_tryon(self, person_bytes: bytes, garment_bytes: bytes) -> bytes:
        engine = self._get_dress_engine()
        if not engine.available():
            raise WorkerError("Try-on is not available on this worker")
        self._dress_state.state = "loading"
        try:
            result = engine.try_on(person_bytes, garment_bytes)
        except EngineError as exc:
            self._dress_state.state = "error"
            self._dress_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._dress_state.state = "error"
            self._dress_state.error = exc.__class__.__name__
            raise WorkerError(f"Try-on failed: {exc.__class__.__name__}") from exc
        self._dress_state.state = "ready"
        self._dress_state.error = None
        return result

    def express_animate(
        self,
        media_bytes: bytes,
        is_video: bool = False,
        prompt: str = "",
        audio_bytes: bytes | None = None,
        audio_suffix: str = ".wav",
    ) -> bytes:
        engine = self._get_express_engine()
        if not engine.available():
            raise WorkerError("Expression animation is not available on this worker")
        self._express_state.state = "loading"
        try:
            result = engine.animate(media_bytes, is_video, prompt=prompt, audio_bytes=audio_bytes, audio_suffix=audio_suffix)
        except EngineError as exc:
            self._express_state.state = "error"
            self._express_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._express_state.state = "error"
            self._express_state.error = exc.__class__.__name__
            raise WorkerError(f"Expression animation failed: {exc.__class__.__name__}") from exc
        self._express_state.state = "ready"
        self._express_state.error = None
        return result

    def adjust_gaze(self, media_bytes: bytes, is_video: bool = False, direction: str = "center") -> tuple[bytes, str]:
        engine = self._get_gaze_engine()
        if not engine.available():
            raise WorkerError("Gaze adjustment is not available on this worker")
        self._gaze_state.state = "loading"
        try:
            result = engine.adjust(media_bytes, is_video, direction=direction)
        except EngineError as exc:
            self._gaze_state.state = "error"
            self._gaze_state.error = str(exc)
            raise WorkerError(str(exc)) from exc
        except Exception as exc:
            self._gaze_state.state = "error"
            self._gaze_state.error = exc.__class__.__name__
            raise WorkerError(f"Gaze adjustment failed: {exc.__class__.__name__}") from exc
        self._gaze_state.state = "ready"
        self._gaze_state.error = None
        return result
