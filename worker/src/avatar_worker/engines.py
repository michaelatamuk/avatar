"""Speech engines with lazy heavy imports so the worker API stays lightweight in tests."""

from __future__ import annotations

import io
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from avatar_worker.config import WorkerSettings

# Qwen3-TTS covers ten languages. Keys are our short codes, values are the API language names.
QWEN3_LANGUAGES: dict[str, str] = {
    "de": "German",
    "en": "English",
    "es": "Spanish",
    "fr": "French",
    "it": "Italian",
    "ja": "Japanese",
    "ko": "Korean",
    "pt": "Portuguese",
    "ru": "Russian",
    "zh": "Chinese",
}
SUPPORTED_LANGUAGES: list[str] = sorted(QWEN3_LANGUAGES)

# Preset speaker catalog from Qwen3-TTS-12Hz-*-CustomVoice.
VOICE_PRESETS: dict[str, dict[str, str]] = {
    "vivian": {
        "name": "Vivian — bright, youthful female",
        "speaker": "Vivian",
    },
    "serena": {
        "name": "Serena — warm, gentle female",
        "speaker": "Serena",
    },
    "aiden": {
        "name": "Aiden — sunny, clear male",
        "speaker": "Aiden",
    },
    "ryan": {
        "name": "Ryan — dynamic, rhythmic male",
        "speaker": "Ryan",
    },
    "uncle_fu": {
        "name": "Uncle Fu — seasoned, mellow male",
        "speaker": "Uncle_Fu",
    },
    "dylan": {
        "name": "Dylan — youthful Beijing male",
        "speaker": "Dylan",
    },
    "eric": {
        "name": "Eric — lively Chengdu male",
        "speaker": "Eric",
    },
    "ono_anna": {
        "name": "Ono Anna — playful Japanese female",
        "speaker": "Ono_Anna",
    },
    "sohee": {
        "name": "Sohee — warm Korean female",
        "speaker": "Sohee",
    },
}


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
        voice_id: str = "default",
        reference_audio_path: Path | None = None,
        reference_text: str = "",
        instruct: str = "",
    ) -> bytes: ...


def resolve_qwen3_language(language: str) -> str:
    """Normalize a user language tag ("ru-RU") to a Qwen3-TTS language name."""

    code = language.strip().lower().replace("_", "-").split("-")[0]
    resolved = QWEN3_LANGUAGES.get(code)
    if resolved is None:
        raise EngineError(f"Unsupported TTS language: {language}")
    return resolved


def resolve_voice_id(voice_id: str, default_voice: str) -> str:
    """Map "default" and aliases to a preset voice id."""

    cleaned = voice_id.strip().lower()
    if not cleaned or cleaned == "default":
        cleaned = default_voice
    if cleaned not in VOICE_PRESETS:
        raise EngineError(f"Unknown voice: {voice_id}")
    return cleaned


def reference_audio_to_wav(audio_path: Path, target_rate: int = 24000) -> Path:
    """Decode any recorded reference clip (WebM/Opus, M4A, OGG, MP3) into a mono WAV file.

    Qwen3-TTS voice cloning loads the reference with librosa/soundfile, which cannot decode
    browser WebM/Opus recordings (audioread raises NoBackendError). PyAV is already a worker
    dependency for STT, so use it to produce a clean 24 kHz PCM16 WAV reference.
    """

    try:
        import av
        import tempfile
        import wave

        import numpy as np
    except ImportError as exc:  # pragma: no cover - requires GPU extras
        raise EngineError("Reference audio decoding dependencies are not installed") from exc

    chunks: list[bytes] = []
    try:
        with av.open(str(audio_path)) as container:
            if not container.streams.audio:
                raise EngineError("Reference audio has no audio stream")
            stream = container.streams.audio[0]
            resampler = av.AudioResampler(format="s16", layout="mono", rate=target_rate)

            def _collect(result: Any) -> None:
                if result is None:
                    return
                frames = result if isinstance(result, (list, tuple)) else [result]
                for frame in frames:
                    samples = frame.to_ndarray().reshape(-1)
                    chunks.append(samples.astype("<i2", copy=False).tobytes())

            for frame in container.decode(stream):
                _collect(resampler.resample(frame))
            _collect(resampler.resample(None))
    except EngineError:
        raise
    except Exception as exc:  # pragma: no cover - decoder runtime dependent
        raise EngineError(
            f"Reference audio decoding failed: {exc.__class__.__name__}"
        ) from exc
    if not chunks:
        raise EngineError("Reference audio contains no decodable samples")
    handle = tempfile.NamedTemporaryFile(delete=False, suffix=".wav")
    handle.close()
    target = Path(handle.name)
    try:
        with wave.open(str(target), "wb") as writer:
            writer.setnchannels(1)
            writer.setsampwidth(2)
            writer.setframerate(target_rate)
            writer.writeframes(b"".join(chunks))
    except Exception:
        target.unlink(missing_ok=True)
        raise
    return target


def decode_audio_16k(audio_path: Path) -> Any:
    """Decode any audio format supported by PyAV into mono float32 at 16 kHz.

    faster-whisper 1.x calls ``av.open(..., metadata_errors="ignore")`` which is incompatible with
    newer PyAV releases; decoding here keeps STT independent of that API drift and also lets us
    accept browser WebM/Opus uploads.
    """

    try:
        import av
        import numpy as np
    except ImportError as exc:  # pragma: no cover - requires GPU extras
        raise EngineError("Audio decoding dependencies (av, numpy) are not installed") from exc

    chunks: list[Any] = []
    try:
        with av.open(str(audio_path)) as container:
            if not container.streams.audio:
                raise EngineError("Audio file has no audio stream")
            stream = container.streams.audio[0]
            resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)

            def _collect(result: Any) -> None:
                if result is None:
                    return
                frames = result if isinstance(result, (list, tuple)) else [result]
                for frame in frames:
                    chunks.append(frame.to_ndarray().reshape(-1))

            for frame in container.decode(stream):
                _collect(resampler.resample(frame))
            _collect(resampler.resample(None))
    except EngineError:
        raise
    except Exception as exc:  # pragma: no cover - decoder runtime dependent
        raise EngineError(f"Audio decoding failed: {exc.__class__.__name__}") from exc
    if not chunks:
        raise EngineError("Audio file contains no decodable samples")
    samples = np.concatenate(chunks).astype(np.float32) / 32768.0
    return samples


class FasterWhisperSTT:
    """Multilingual speech recognition via faster-whisper (CTranslate2) on our own decoded PCM."""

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
        samples = decode_audio_16k(audio_path)
        try:
            segments, info = self._model.transcribe(
                samples,
                language=self._language,
                beam_size=5,
                vad_filter=False,
                condition_on_previous_text=False,
            )
            spoken: list[str] = []
            for segment in segments:
                no_speech = float(getattr(segment, "no_speech_prob", 0.0) or 0.0)
                avg_logprob = float(getattr(segment, "avg_logprob", 0.0) or 0.0)
                if no_speech > 0.9 and avg_logprob < -1.0:
                    continue
                text_piece = str(getattr(segment, "text", "") or "").strip()
                if text_piece:
                    spoken.append(text_piece)
            text = " ".join(spoken).strip()
        except Exception as exc:  # pragma: no cover - model runtime dependent
            raise EngineError(f"Speech recognition failed: {exc.__class__.__name__}") from exc
        language = getattr(info, "language", None)
        duration = getattr(info, "duration", None)
        return Transcript(
            text=text,
            language=str(language) if language else None,
            duration_seconds=float(duration) if duration is not None else None,
        )


class Qwen3TTS:
    """Multilingual speech synthesis via Qwen3-TTS CustomVoice and Base voice cloning."""

    def __init__(self, settings: WorkerSettings, device: str | None = None) -> None:
        self.model_name = settings.tts_model
        self._clone_model_name = settings.tts_clone_model
        self._device = device or settings.resolved_device()
        self._default_voice = settings.tts_speaker.strip().lower() or "vivian"
        self._model: Any = None
        self._clone_model: Any = None

    def _from_pretrained(self, repo_id: str) -> Any:
        import torch
        from qwen_tts import Qwen3TTSModel

        cuda = self._device.startswith("cuda")
        return Qwen3TTSModel.from_pretrained(
            repo_id,
            device_map="cuda:0" if cuda else "cpu",
            dtype=torch.bfloat16 if cuda else torch.float32,
        )

    def load(self) -> None:
        try:
            import qwen_tts  # noqa: F401
            import torch  # noqa: F401
        except ImportError as exc:  # pragma: no cover - requires GPU extras
            raise EngineError("qwen-tts is not installed") from exc
        try:
            self._model = self._from_pretrained(self.model_name)
        except Exception as exc:  # pragma: no cover - model download/runtime dependent
            raise EngineError(f"Failed to load Qwen3-TTS: {exc.__class__.__name__}") from exc

    def _load_clone_model(self) -> None:
        try:
            import qwen_tts  # noqa: F401
            import torch  # noqa: F401
        except ImportError as exc:  # pragma: no cover - requires GPU extras
            raise EngineError("qwen-tts is not installed") from exc
        if self._clone_model is not None:
            return
        try:
            self._clone_model = self._from_pretrained(self._clone_model_name)
        except Exception as exc:  # pragma: no cover - model download/runtime dependent
            raise EngineError(
                f"Failed to load Qwen3-TTS clone model: {exc.__class__.__name__}"
            ) from exc

    @staticmethod
    def _to_wav(wavs: Any, sample_rate: int) -> bytes:
        import soundfile as sf

        waveform = wavs[0] if isinstance(wavs, (list, tuple)) else wavs
        if hasattr(waveform, "detach"):
            waveform = waveform.detach().to("cpu").float().numpy()
        buffer = io.BytesIO()
        sf.write(buffer, waveform, sample_rate, format="WAV", subtype="PCM_16")
        return buffer.getvalue()

    def synthesize(
        self,
        text: str,
        language: str,
        voice_id: str = "default",
        reference_audio_path: Path | None = None,
        reference_text: str = "",
        instruct: str = "",
    ) -> bytes:
        language_name = resolve_qwen3_language(language)
        converted_reference: Path | None = None
        try:
            if reference_audio_path is not None:
                ref_path = reference_audio_path
                if reference_audio_path.suffix.lower() != ".wav":
                    converted_reference = reference_audio_to_wav(reference_audio_path)
                    ref_path = converted_reference
                self._load_clone_model()
                kwargs: dict[str, Any] = {
                    "text": text,
                    "language": language_name,
                    "ref_audio": str(ref_path),
                }
                if reference_text.strip():
                    kwargs["ref_text"] = reference_text.strip()
                else:
                    kwargs["x_vector_only_mode"] = True
                wavs, sample_rate = self._clone_model.generate_voice_clone(**kwargs)
                return self._to_wav(wavs, sample_rate)

            voice = resolve_voice_id(voice_id, self._default_voice)
            speaker = VOICE_PRESETS[voice]["speaker"]
            if self._model is None:
                self.load()
            style = " ".join(instruct.split())[:200]
            custom_kwargs: dict[str, Any] = {
                "text": text,
                "language": language_name,
                "speaker": speaker,
            }
            if style:
                # Preset voices (CustomVoice models) honour a short natural-language style prompt.
                custom_kwargs["instruct"] = style
            wavs, sample_rate = self._model.generate_custom_voice(**custom_kwargs)
            return self._to_wav(wavs, sample_rate)
        except EngineError:
            raise
        except Exception as exc:  # pragma: no cover - model runtime dependent
            raise EngineError(f"Speech synthesis failed: {exc.__class__.__name__}") from exc
        finally:
            if converted_reference is not None:
                converted_reference.unlink(missing_ok=True)


class ImageEngine:
    """Optional local image engine backed by diffusers (no cloud calls).

    Text prompts use text-to-image; when a reference photo is supplied, it switches to an
    image-to-image pipeline created from the same weights to keep the person's likeness.
    """

    def __init__(self, settings: WorkerSettings) -> None:
        self.settings = settings
        self.device = settings.resolved_device()
        self.model_name = settings.image_model
        self._pipe: Any = None
        self._img2img: Any = None
        self._lock = threading.Lock()

    def available(self) -> bool:
        backend = self.settings.image_backend.strip().lower()
        return backend not in {"", "none", "disabled"}

    def load(self) -> None:
        try:
            import diffusers  # noqa: F401
            import torch  # noqa: F401
        except ImportError as exc:  # pragma: no cover - requires image extra
            raise EngineError(
                "Image generation is not installed: add the worker 'image' extra (diffusers, torch)"
            ) from exc
        try:
            import diffusers
            import torch

            dtype = torch.float16 if self.device.startswith("cuda") else torch.float32
            pipe = diffusers.AutoPipelineForText2Image.from_pretrained(
                self.model_name, torch_dtype=dtype
            )
            pipe = pipe.to(self.device)
            self._pipe = pipe
        except Exception as exc:  # pragma: no cover - model download/runtime dependent
            raise EngineError(f"Failed to load image model: {exc.__class__.__name__}") from exc

    def _image_to_image(self) -> Any:
        if self._img2img is None:
            from diffusers import AutoPipelineForImage2Image

            self._img2img = AutoPipelineForImage2Image.from_pipe(self._pipe)
        return self._img2img

    def _prepare_reference(self, reference_image: bytes, width: int, height: int) -> Any:
        try:
            from PIL import Image as PILImage
            from PIL import ImageOps

            with PILImage.open(io.BytesIO(reference_image)) as source:
                return ImageOps.fit(
                    source.convert("RGB"),
                    (width, height),
                    method=PILImage.Resampling.LANCZOS,
                    centering=(0.5, 0.35),
                )
        except Exception as exc:
            raise EngineError("Reference photo is not a valid image") from exc

    def generate(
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
        if not self.available():
            raise EngineError("Image generation is disabled on this worker")
        with self._lock:
            if self._pipe is None:
                self.load()
            try:
                import torch

                lowered = self.model_name.lower()
                fast = "turbo" in lowered or "schnell" in lowered
                default_steps = 4 if fast else 24
                step_count = steps if steps > 0 else (self.settings.image_steps or default_steps)
                if guidance is not None and guidance >= 0:
                    guidance_value = guidance
                elif self.settings.image_guidance >= 0:
                    guidance_value = self.settings.image_guidance
                else:
                    guidance_value = 0.0 if fast else 5.0
                generator = None
                if seed is not None:
                    generator = torch.Generator(device=self.device).manual_seed(int(seed))
                kwargs: dict[str, Any] = {
                    "prompt": prompt,
                    "width": width,
                    "height": height,
                    "num_inference_steps": step_count,
                    "guidance_scale": guidance_value,
                }
                if negative_prompt.strip():
                    kwargs["negative_prompt"] = negative_prompt.strip()
                if generator is not None:
                    kwargs["generator"] = generator
                pipe = self._pipe
                if reference_image:
                    pipe = self._image_to_image()
                    kwargs["image"] = self._prepare_reference(reference_image, width, height)
                    kwargs["strength"] = max(0.1, min(0.95, float(strength)))
                try:
                    result = pipe(**kwargs)
                except TypeError:
                    kwargs.pop("negative_prompt", None)
                    result = pipe(**kwargs)
                image = result.images[0]
                buffer = io.BytesIO()
                image.save(buffer, format="PNG")
                return buffer.getvalue()
            except EngineError:
                raise
            except Exception as exc:  # pragma: no cover - model runtime dependent
                raise EngineError(f"Image generation failed: {exc.__class__.__name__}") from exc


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
    if backend in {"qwen3", "qwen3-tts", "qwen-tts"}:
        return Qwen3TTS(settings)
    raise EngineError(f"Unknown TTS backend: {settings.tts_backend!r}")
