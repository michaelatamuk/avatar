from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from avatar_worker.app import create_app
from avatar_worker.config import WorkerSettings
from avatar_worker.engines import Transcript
from avatar_worker.service import WorkerService


@dataclass
class FakeSTT:
    model_name: str = "fake-stt"
    calls: list[Path] = field(default_factory=list)
    loaded: int = 0

    def load(self) -> None:
        self.loaded += 1

    def transcribe(self, audio_path: Path) -> Transcript:
        self.calls.append(audio_path)
        return Transcript(text="hello from fake stt", language="en", duration_seconds=1.5)


@dataclass
class FakeTTS:
    model_name: str = "fake-tts"
    calls: list[tuple[str, str, str, Path | None, str, str]] = field(default_factory=list)
    loaded: int = 0

    def load(self) -> None:
        self.loaded += 1

    def synthesize(
        self,
        text: str,
        language: str,
        voice_id: str = "default",
        reference_audio_path: Path | None = None,
        reference_text: str = "",
        instruct: str = "",
    ) -> bytes:
        self.calls.append((text, language, voice_id, reference_audio_path, reference_text, instruct))
        return b"RIFFfake-wav-bytes"


@dataclass
class FakeImage:
    model_name: str = "fake-image"
    calls: list[dict[str, Any]] = field(default_factory=list)
    edits: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def generate(self, prompt: str, **kwargs: Any) -> bytes:
        self.calls.append({"prompt": prompt, **kwargs})
        return b"fakepng-bytes"

    def edit(
        self,
        image_bytes: bytes,
        instruction: str,
        strength: float = 0.6,
        seed: int | None = None,
    ) -> bytes:
        self.edits.append(
            {
                "image_bytes": image_bytes,
                "instruction": instruction,
                "strength": strength,
                "seed": seed,
            }
        )
        return b"fakeeditedpng"


@dataclass
class FakeAnimate:
    model_name: str = "fake-video"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def generate(self, reference_image: bytes, prompt: str, **kwargs: Any) -> bytes:
        self.calls.append({"reference_image": reference_image, "prompt": prompt, **kwargs})
        return b"fakemp4-bytes"


@dataclass
class FakeVision:
    model_name: str = "fake-vision"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def describe(
        self,
        image_bytes: bytes,
        question: str,
        max_new_tokens: int | None = None,
        persona: str = "",
    ) -> str:
        self.calls.append({"image_bytes": image_bytes, "question": question, "persona": persona})
        return "A red square on a pale background."


@dataclass
class FakeSing:
    model_name: str = "fake-sing"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def generate(self, lyrics: str, prompt: str, **kwargs: Any) -> bytes:
        self.calls.append({"lyrics": lyrics, "prompt": prompt, **kwargs})
        return b"RIFFfake-song-wav"


@dataclass
class FakeSound:
    model_name: str = "fake-sound"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def generate(self, prompt: str, **kwargs: Any) -> bytes:
        self.calls.append({"prompt": prompt, **kwargs})
        return b"RIFFfake-sound-wav"


@dataclass
class FakeEnhance:
    model_name: str = "fake-enhance"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def generate(self, image_bytes: bytes, mode: str = "upscale2") -> bytes:
        self.calls.append({"image_bytes": image_bytes, "mode": mode})
        return b"\x89PNGfake-enhance"


@dataclass
class FakeCutout:
    model_name: str = "fake-cutout"
    calls: list[bytes] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def generate(self, image_bytes: bytes) -> bytes:
        self.calls.append(image_bytes)
        return b"\x89PNGfake-cutout"


@dataclass
class FakeSculpt:
    model_name: str = "fake-sculpt"
    calls: list[bytes] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def generate(self, image_bytes: bytes) -> bytes:
        self.calls.append(image_bytes)
        return b"glTFfake-glb"


@dataclass
class FakeClean:
    model_name: str = "fake-clean"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def generate(self, audio_bytes: bytes, mode: str = "denoise") -> bytes:
        self.calls.append({"audio_bytes": audio_bytes, "mode": mode})
        return b"RIFFfake-clean-wav"


@dataclass
class FakeVoiceConvert:
    model_name: str = "fake-voice-convert"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def generate(
        self,
        audio_bytes: bytes,
        reference_bytes: bytes | None = None,
        voice_id: str = "default",
    ) -> bytes:
        self.calls.append(
            {
                "audio_bytes": audio_bytes,
                "reference_bytes": reference_bytes,
                "voice_id": voice_id,
            }
        )
        return b"RIFFfake-cover-wav"


@dataclass
class FakeOcr:
    model_name: str = "fake-ocr"
    calls: list[tuple[bytes, str]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def recognize(self, file_bytes: bytes, filename: str = "document.png") -> dict[str, Any]:
        self.calls.append((file_bytes, filename))
        return {
            "text": "Hello OCR 2026",
            "pages": [{"page": 1, "text": "Hello OCR 2026", "lines": [{"text": "Hello OCR 2026", "confidence": 0.98}]}],
            "page_count": 1,
            "source": "pdf-ocr" if filename.lower().endswith(".pdf") else "ocr",
            "engine": self.model_name,
            "label": "Local OCR (RapidOCR)",
            "local_only": True,
        }


@dataclass
class FakeSketch:
    model_name: str = "fake-sketch"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def generate(self, sketch_bytes: bytes, prompt: str, **kwargs: Any) -> bytes:
        self.calls.append({"sketch_bytes": sketch_bytes, "prompt": prompt, **kwargs})
        return b"\x89PNGfake-sketch-render"


@dataclass
class FakeFaceSignals:
    model_name: str = "fake-face"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def analyze(self, media_bytes: bytes, is_video: bool = False) -> dict[str, Any]:
        self.calls.append({"media_bytes": media_bytes, "is_video": is_video})
        return {
            "label": "Local MediaPipe face signals",
            "method": "mediapipe face_landmarker",
            "note": "heuristics only",
            "local_only": True,
            "model": self.model_name,
            "frames_analyzed": 1,
            "frames_with_face": 1,
            "face_detected": True,
            "face_presence_ratio": 1.0,
            "eye_contact_ratio": 0.9,
            "smile_score": 0.4,
        }


@dataclass
class FakeAudioEmotion:
    model_name: str = "fake-audio-emotion"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def analyze(self, audio_bytes: bytes, suffix: str = ".wav") -> dict[str, Any]:
        self.calls.append({"audio_bytes": audio_bytes, "suffix": suffix})
        return {
            "label": "Local audio emotion/prosody",
            "method": "transformers audio-classification + numpy prosody",
            "note": "local only",
            "local_only": True,
            "model": self.model_name,
            "audio_model_used": True,
            "emotion": {"top": "neutral", "top_score": 0.8, "labels": [{"label": "neutral", "raw_label": "neu", "score": 0.8}]},
            "prosody": {"duration_s": 0.4, "pitch_hz": 120.0},
        }


@dataclass
class FakeErase:
    model_name: str = "fake-erase"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def generate(self, image_bytes: bytes, mask_bytes: bytes | None = None) -> bytes:
        self.calls.append({"image_bytes": image_bytes, "mask_bytes": mask_bytes})
        return b"\x89PNGfake-erased-image"

    def generate_video(self, video_bytes: bytes, mask_bytes: bytes | None = None) -> bytes:
        self.calls.append({"video_bytes": video_bytes, "mask_bytes": mask_bytes})
        return b"fake-erased-video-mp4"

    def generate_video_with_method(self, video_bytes: bytes, mask_bytes: bytes | None = None) -> tuple[bytes, str]:
        self.calls.append({"video_bytes": video_bytes, "mask_bytes": mask_bytes})
        return b"fake-erased-video-mp4", "propainter"


@dataclass
class FakeCapture:
    model_name: str = "fake-capture"
    calls: list[list[bytes]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def reconstruct(self, photos: list[bytes]) -> tuple[bytes, int, str]:
        self.calls.append(photos)
        return b"glTFfake-capture-point-cloud", 512, "depth-cloud"


@dataclass
class FakeAvatar3D:
    model_name: str = "fake-avatar3d"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def animate(self, image_bytes: bytes, prompt: str = "") -> bytes:
        self.calls.append({"image_bytes": image_bytes, "prompt": prompt})
        return b"fake-avatar3d-mp4"


@dataclass
class FakeOmni:
    model_name: str = "fake-omni"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def respond(self, text: str = "", audio_bytes: bytes | None = None, audio_suffix: str = ".wav", system_prompt: str = "") -> dict[str, Any]:
        self.calls.append({"text": text, "audio_bytes": audio_bytes, "audio_suffix": audio_suffix, "system_prompt": system_prompt})
        return {
            "reply": f"omni reply to {text or 'audio'}",
            "text": f"omni reply to {text or 'audio'}",
            "label": "AI-generated",
            "generator": "worker-model",
            "model": self.model_name,
            "mode": "turn-based-omni",
            "streaming": False,
            "local_only": True,
            "note": "Local Qwen2.5-Omni reply in turn-based mode (not full-duplex streaming).",
        }


@dataclass
class FakeTranslator:
    model_name: str = "fake-translator"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def translate(self, text: str, target_language: str, source_language: str = "") -> dict[str, Any]:
        self.calls.append({"text": text, "target_language": target_language, "source_language": source_language})
        return {
            "text": f"[{target_language}] {text}",
            "source_language": source_language or "eng",
            "target_language": target_language,
            "model": self.model_name,
            "generator": "worker-model",
            "label": "AI-generated",
        }


@dataclass
class FakeVerifyImage:
    model_name: str = "fake-verify-image"
    calls: list[bytes] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def detect(self, image_bytes: bytes) -> dict[str, Any]:
        self.calls.append(image_bytes)
        return {
            "label": "Local AI-image detector (classifier)",
            "local_only": True,
            "model": self.model_name,
            "ai_generated_probability": 0.12,
            "verdict": "likely_human_made",
            "labels": [{"label": "human", "score": 0.88}, {"label": "artificial", "score": 0.12}],
        }

    def detect_video(self, video_bytes: bytes) -> dict[str, Any]:
        self.calls.append(video_bytes)
        return {
            "label": "Local AI-image detector (video frames)",
            "local_only": True,
            "model": self.model_name,
            "ai_generated_probability": 0.35,
            "max_frame_probability": 0.5,
            "frames_analyzed": 2,
            "verdict": "likely_human_made",
        }


@dataclass
class FakePronounce:
    model_name: str = "fake-pronounce"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def score(self, audio_bytes: bytes, expected_text: str, suffix: str = ".wav") -> dict[str, Any]:
        self.calls.append({"audio_bytes": audio_bytes, "expected_text": expected_text, "suffix": suffix})
        return {
            "label": "Local phoneme pronunciation score",
            "local_only": True,
            "model": self.model_name,
            "expected_text": expected_text,
            "expected_phonemes": "h ə l oʊ",
            "recognized_phonemes": "h ɛ l oʊ",
            "phoneme_distance": 1,
            "phoneme_accuracy": 0.75,
            "score": 75,
        }


@dataclass
class FakeDiarize:
    model_name: str = "fake-diarize"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def analyze(self, audio_bytes: bytes, suffix: str = ".wav") -> dict[str, Any]:
        self.calls.append({"audio_bytes": audio_bytes, "suffix": suffix})
        return {
            "label": "Local acoustic diarization (segments + speaker embeddings)",
            "local_only": True,
            "model": self.model_name,
            "speakers": ["Speaker 1", "Speaker 2"],
            "speaker_count": 2,
            "turns": [
                {"index": 1, "start_s": 0.0, "end_s": 1.0, "speaker": "Speaker 1", "text": "Hello"},
                {"index": 2, "start_s": 1.0, "end_s": 2.0, "speaker": "Speaker 2", "text": "Hi there"},
            ],
        }


@dataclass
class FakeRestyle:
    model_name: str = "fake-restyle"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def restyle(self, video_bytes: bytes, prompt: str, image_editor: Any, strength: float = 0.35, seed: int | None = None) -> bytes:
        self.calls.append({"video_bytes": video_bytes, "prompt": prompt, "strength": strength, "seed": seed, "editor": image_editor})
        return b"fake-restyled-mp4"


@dataclass
class FakeDress:
    model_name: str = "fake-dress"
    calls: list[tuple[bytes, bytes]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def try_on(self, person_bytes: bytes, garment_bytes: bytes) -> bytes:
        self.calls.append((person_bytes, garment_bytes))
        return b"\x89PNGfake-tryon"


@dataclass
class FakeExpress:
    model_name: str = "fake-express"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def animate(self, media_bytes: bytes, is_video: bool, prompt: str = "", audio_bytes: bytes | None = None, audio_suffix: str = ".wav") -> bytes:
        self.calls.append({"media_bytes": media_bytes, "is_video": is_video, "prompt": prompt, "audio_bytes": audio_bytes, "audio_suffix": audio_suffix})
        return b"fake-express-mp4"


@dataclass
class FakeRelight:
    model_name: str = "fake-iclight"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def relight(
        self,
        image_bytes: bytes,
        *,
        preset: str = "warm",
        prompt: str = "",
        steps: int = 20,
        strength: float = 0.55,
        seed: int = 42,
    ) -> bytes:
        self.calls.append(
            {
                "image_bytes": image_bytes,
                "preset": preset,
                "prompt": prompt,
                "steps": steps,
                "strength": strength,
                "seed": seed,
            }
        )
        return b"\x89PNGfake-relit-image"


@dataclass
class FakeGesture:
    model_name: str = "fake-gesture"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def animate(self, photo_bytes: bytes, audio_bytes: bytes | None = None, audio_suffix: str = ".wav") -> bytes:
        self.calls.append({"photo_bytes": photo_bytes, "audio_bytes": audio_bytes, "audio_suffix": audio_suffix})
        return b"fake-gesture-mp4"


@dataclass
class FakeGaze:
    model_name: str = "fake-gaze"
    calls: list[dict[str, Any]] = field(default_factory=list)

    def available(self) -> bool:
        return True

    def adjust(self, media_bytes: bytes, is_video: bool, direction: str = "center") -> tuple[bytes, str]:
        self.calls.append({"media_bytes": media_bytes, "is_video": is_video, "direction": direction})
        if is_video:
            return b"fake-gaze-mp4", "video/mp4"
        return b"fake-gaze-png", "image/png"


def make_client(
    token: str = "",
    max_audio_bytes: int = 1024 * 1024,
    max_tts_chars: int = 2000,
    stt: FakeSTT | None = None,
    tts: FakeTTS | None = None,
    image: FakeImage | None = None,
    animate: FakeAnimate | None = None,
    vision: FakeVision | None = None,
    sing: FakeSing | None = None,
    sound: FakeSound | None = None,
    enhance: FakeEnhance | None = None,
    cutout: FakeCutout | None = None,
    sculpt: FakeSculpt | None = None,
    clean: FakeClean | None = None,
    voice_convert: FakeVoiceConvert | None = None,
    ocr: FakeOcr | None = None,
    sketch: FakeSketch | None = None,
    face_signals: FakeFaceSignals | None = None,
    audio_emotion: FakeAudioEmotion | None = None,
    erase: FakeErase | None = None,
    translator: FakeTranslator | None = None,
    verify_image: FakeVerifyImage | None = None,
    pronounce: FakePronounce | None = None,
    diarize: FakeDiarize | None = None,
    restyle: FakeRestyle | None = None,
    dress: FakeDress | None = None,
    express: FakeExpress | None = None,
    gaze: FakeGaze | None = None,
    gesture: FakeGesture | None = None,
    relight: FakeRelight | None = None,
    capture: FakeCapture | None = None,
    avatar3d: FakeAvatar3D | None = None,
    omni: FakeOmni | None = None,
    settings_overrides: dict[str, Any] | None = None,
) -> tuple[TestClient, FakeSTT, FakeTTS]:
    options: dict[str, Any] = {
        "token": token,
        "max_audio_bytes": max_audio_bytes,
        "max_tts_chars": max_tts_chars,
        "device": "cpu",
        "_env_file": None,
    }
    if settings_overrides:
        options.update(settings_overrides)
    settings = WorkerSettings(**options)
    fake_stt = stt or FakeSTT()
    fake_tts = tts or FakeTTS()
    service = WorkerService(
        settings,
        stt_engine=fake_stt,
        tts_engine=fake_tts,
        image_engine=image or FakeImage(),
        animate_engine=animate or FakeAnimate(),
        vision_engine=vision or FakeVision(),
        sing_engine=sing or FakeSing(),
        sound_engine=sound or FakeSound(),
        enhance_engine=enhance or FakeEnhance(),
        cutout_engine=cutout or FakeCutout(),
        sculpt_engine=sculpt or FakeSculpt(),
        clean_engine=clean or FakeClean(),
        voice_convert_engine=voice_convert or FakeVoiceConvert(),
        ocr_engine=ocr,
        sketch_engine=sketch,
        face_signals_engine=face_signals,
        audio_emotion_engine=audio_emotion,
        erase_engine=erase,
        translator_engine=translator,
        verify_engine=verify_image,
        pronounce_engine=pronounce,
        diarize_engine=diarize,
        restyle_engine=restyle,
        dress_engine=dress,
        express_engine=express,
        gaze_engine=gaze,
        gesture_engine=gesture,
        relight_engine=relight,
        capture_engine=capture,
        avatar3d_engine=avatar3d,
        omni_engine=omni,
    )
    return TestClient(create_app(settings, service=service)), fake_stt, fake_tts


@pytest.fixture()
def client() -> TestClient:
    test_client, _, _ = make_client()
    return test_client
