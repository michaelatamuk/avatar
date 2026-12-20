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
        self.calls.append(
            (text, language, voice_id, reference_audio_path, reference_text, instruct)
        )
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
        self.calls.append(
            {"image_bytes": image_bytes, "question": question, "persona": persona}
        )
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
) -> tuple[TestClient, FakeSTT, FakeTTS]:
    settings = WorkerSettings(
        token=token,
        max_audio_bytes=max_audio_bytes,
        max_tts_chars=max_tts_chars,
        device="cpu",
        _env_file=None,  # type: ignore[call-arg]
    )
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
    )
    return TestClient(create_app(settings, service=service)), fake_stt, fake_tts


@pytest.fixture()
def client() -> TestClient:
    test_client, _, _ = make_client()
    return test_client
