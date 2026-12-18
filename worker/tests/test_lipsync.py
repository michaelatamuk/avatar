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
