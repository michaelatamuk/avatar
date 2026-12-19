from __future__ import annotations

from pathlib import Path

import httpx
import pytest

from avatar_worker.config import WorkerSettings
from avatar_worker.lipsync import LipsyncError, MuseTalkLipsync


def _settings() -> WorkerSettings:
    return WorkerSettings(
        device="cpu",
        musetalk_server_url="http://musetalk.test/",
        musetalk_timeout_seconds=30,
        burn_in_label=False,
        _env_file=None,  # type: ignore[call-arg]
    )


def test_server_render_posts_photo_and_audio(tmp_path: Path) -> None:
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["path"] = request.url.path
        captured["body"] = request.content
        return httpx.Response(200, content=b"\x00\x00\x00\x18ftypmp42video")

    photo = tmp_path / "face.png"
    photo.write_bytes(b"fake-png")
    audio = tmp_path / "speech.wav"
    audio.write_bytes(b"RIFFfake-wav")
    lipsync = MuseTalkLipsync(_settings(), transport=httpx.MockTransport(handler))
    assert lipsync.available() is True
    video = lipsync.render(photo, audio)
    assert video.startswith(b"\x00\x00\x00\x18ftyp")
    assert captured["path"] == "/render"
    body = captured["body"]
    assert isinstance(body, bytes)
    assert b'name="photo"' in body and b'name="audio"' in body
    assert b"fake-png" in body and b"RIFFfake-wav" in body


def test_server_errors_are_bounded(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"detail": "MuseTalk models are still loading"})

    photo = tmp_path / "face.png"
    photo.write_bytes(b"fake-png")
    audio = tmp_path / "speech.wav"
    audio.write_bytes(b"RIFFfake-wav")
    lipsync = MuseTalkLipsync(_settings(), transport=httpx.MockTransport(handler))
    with pytest.raises(LipsyncError) as excinfo:
        lipsync.render(photo, audio)
    assert "still loading" in str(excinfo.value)

    def failing(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    lipsync2 = MuseTalkLipsync(_settings(), transport=httpx.MockTransport(failing))
    with pytest.raises(LipsyncError) as excinfo2:
        lipsync2.render(photo, audio)
    assert "unreachable" in str(excinfo2.value).lower()


def test_burn_in_label_when_ffmpeg_and_font_available(tmp_path: Path) -> None:
    import shutil
    import subprocess

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        pytest.skip("ffmpeg is not installed on this test machine")
    sample = tmp_path / "sample.mp4"
    generated = subprocess.run(
        [
            ffmpeg,
            "-y",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=navy:s=320x240:d=0.6",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=0.6",
            "-shortest",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(sample),
        ],
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    if generated.returncode != 0 or not sample.is_file():
        pytest.skip("ffmpeg cannot encode the synthetic test clip")
    source_bytes = sample.read_bytes()

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=source_bytes)

    settings = WorkerSettings(
        device="cpu",
        musetalk_dir=str(tmp_path),
        musetalk_server_url="http://musetalk.test/",
        musetalk_timeout_seconds=30,
        burn_in_label=True,
        _env_file=None,  # type: ignore[call-arg]
    )
    lipsync = MuseTalkLipsync(settings, transport=httpx.MockTransport(handler))
    if lipsync._font_path() is None:
        pytest.skip("no usable TrueType font found for drawtext")
    photo = tmp_path / "face.png"
    photo.write_bytes(b"fake-png")
    audio = tmp_path / "speech.wav"
    audio.write_bytes(b"RIFFfake-wav")
    labeled = lipsync.render(photo, audio)
    assert labeled != source_bytes
    assert labeled[4:8] == b"ftyp"
    check_target = tmp_path / "labeled-check.mp4"
    check_target.write_bytes(labeled)
    check = subprocess.run(
        [ffmpeg, "-v", "error", "-i", str(check_target), "-f", "null", "-"],
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert check.returncode == 0, check.stderr


def test_aspect_crops_to_9_16_and_16_9_when_ffmpeg_available(tmp_path: Path) -> None:
    import shutil
    import subprocess

    ffmpeg = shutil.which("ffmpeg")
    ffprobe = shutil.which("ffprobe")
    if not ffmpeg or not ffprobe:
        pytest.skip("ffmpeg and ffprobe are required for the aspect crop test")
    sample = tmp_path / "square.mp4"
    generated = subprocess.run(
        [
            ffmpeg,
            "-y",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=navy:s=320x320:d=0.5",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=0.5",
            "-shortest",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(sample),
        ],
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    if generated.returncode != 0 or not sample.is_file():
        pytest.skip("ffmpeg cannot encode the synthetic square clip")
    source_bytes = sample.read_bytes()

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=source_bytes)

    settings = WorkerSettings(
        device="cpu",
        musetalk_dir=str(tmp_path),
        musetalk_server_url="http://musetalk.test/",
        musetalk_timeout_seconds=30,
        burn_in_label=False,
        _env_file=None,  # type: ignore[call-arg]
    )
    lipsync = MuseTalkLipsync(settings, transport=httpx.MockTransport(handler))
    photo = tmp_path / "face.png"
    photo.write_bytes(b"fake-png")
    audio = tmp_path / "speech.wav"
    audio.write_bytes(b"RIFFfake-wav")
    with pytest.raises(LipsyncError, match="aspect"):
        lipsync.render(photo, audio, aspect="4:3")
    for aspect, expected in (("9:16", "180x320"), ("16:9", "320x180")):
        cropped = lipsync.render(photo, audio, aspect=aspect)
        assert cropped != source_bytes
        assert cropped[4:8] == b"ftyp"
        target = tmp_path / f"crop-{aspect.replace(':', '-')}.mp4"
        target.write_bytes(cropped)
        probe = subprocess.run(
            [
                ffprobe,
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=width,height",
                "-of",
                "csv=s=x:p=0",
                str(target),
            ],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
        assert probe.returncode == 0, probe.stderr
        assert probe.stdout.strip() == expected


def test_burned_in_captions_render_with_valid_audio_when_ffmpeg_available(
    tmp_path: Path,
) -> None:
    import math
    import shutil
    import struct
    import subprocess
    import wave

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        pytest.skip("ffmpeg is not installed on this test machine")
    sample = tmp_path / "square.mp4"
    generated = subprocess.run(
        [
            ffmpeg,
            "-y",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=navy:s=320x320:d=1.0",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=1.0",
            "-shortest",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(sample),
        ],
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    if generated.returncode != 0 or not sample.is_file():
        pytest.skip("ffmpeg cannot encode the synthetic test clip")
    source_bytes = sample.read_bytes()

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=source_bytes)

    settings = WorkerSettings(
        device="cpu",
        musetalk_dir=str(tmp_path),
        musetalk_server_url="http://musetalk.test/",
        musetalk_timeout_seconds=30,
        burn_in_label=True,
        _env_file=None,  # type: ignore[call-arg]
    )
    lipsync = MuseTalkLipsync(settings, transport=httpx.MockTransport(handler))
    if lipsync._font_path() is None:
        pytest.skip("no usable TrueType font found for drawtext")
    photo = tmp_path / "face.png"
    photo.write_bytes(b"fake-png")
    audio = tmp_path / "speech.wav"
    with wave.open(str(audio), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(16000)
        frames = [int(6000 * math.sin(2 * math.pi * 220 * index / 16000)) for index in range(16000)]
        handle.writeframes(struct.pack(f"<{len(frames)}h", *frames))
    rendered = lipsync.render(photo, audio, captions=["First caption line", "Second caption line"])
    assert rendered != source_bytes
    assert rendered[4:8] == b"ftyp"
    target = tmp_path / "captioned.mp4"
    target.write_bytes(rendered)
    check = subprocess.run(
        [ffmpeg, "-v", "error", "-i", str(target), "-f", "null", "-"],
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert check.returncode == 0, check.stderr
