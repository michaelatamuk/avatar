from __future__ import annotations

import array
import io
import wave
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def _wav(channels: int = 2, frames: int = 4000, rate: int = 16000) -> bytes:
    samples = array.array("h")
    for index in range(frames):
        tone = int(9000 * __import__("math").sin(index / 8))
        if channels == 2:
            noise = 600 if index % 2 else -600
            samples.extend((tone + noise, tone - noise + 400))
        else:
            samples.append(tone)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(channels)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(samples.tobytes())
    return buffer.getvalue()


def _decode(data: bytes) -> array.array:
    with wave.open(io.BytesIO(data), "rb") as reader:
        assert reader.getsampwidth() == 2
        assert reader.getnchannels() == 2
        samples = array.array("h")
        samples.frombytes(reader.readframes(reader.getnframes()))
    return samples


def test_clean_modes_and_denoise_clip_lifecycle(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/clean/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["label"] == "Local edit"
        assert [item["id"] for item in body["modes"]] == ["denoise", "vocals", "instrumental"]
        assert body["worker"]["worker_clean_available"] is False
        assert "basic filters" in body["note"].lower()

        created = client.post(
            "/api/clean/clips",
            data={"mode": "denoise"},
            files={"audio": ("voice.wav", _wav(), "audio/wav")},
        )
        assert created.status_code == 201
        clip = created.json()
        assert clip["id"].startswith("cln-")
        assert clip["title"] == "voice"
        assert clip["mode"] == "denoise"
        assert clip["mode_title"] == "Reduce noise"
        assert clip["duration_seconds"] == 0.25
        assert clip["sample_rate"] == 16000
        assert clip["channels"] == 2
        assert clip["label"] == "Local edit"
        assert "ffmpeg" in clip["note"]
        assert clip["audio_url"] == f"/api/clean/clips/{clip['id']}"
        assert clip["original_url"] == f"/api/clean/clips/{clip['id']}/original"

        cleaned = client.get(clip["audio_url"])
        assert cleaned.status_code == 200
        assert cleaned.headers["content-type"] == "audio/wav"
        assert cleaned.content[:4] == b"RIFF"
        original = client.get(clip["original_url"])
        assert original.status_code == 200
        assert original.content == _wav()
        assert len(cleaned.content) > 100

        listed = client.get("/api/clean/clips")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()["clips"]] == [clip["id"]]

        deleted = client.delete(f"/api/clean/clips/{clip['id']}")
        assert deleted.status_code == 204
        assert client.get(clip["audio_url"]).status_code == 404
        assert client.get(clip["original_url"]).status_code == 404


def test_clean_vocals_and_instrumental_center_separation(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        stereo = _wav()
        vocals = client.post(
            "/api/clean/clips",
            data={"mode": "vocals"},
            files={"audio": ("song.wav", stereo, "audio/wav")},
        )
        assert vocals.status_code == 201
        vocal_samples = _decode(client.get(vocals.json()["audio_url"]).content)
        assert len(vocal_samples) == len(_decode(stereo))
        for index in range(0, len(vocal_samples), 2):
            assert vocal_samples[index] == vocal_samples[index + 1]

        instrumental = client.post(
            "/api/clean/clips",
            data={"mode": "instrumental"},
            files={"audio": ("song.wav", stereo, "audio/wav")},
        )
        assert instrumental.status_code == 201
        side_samples = _decode(client.get(instrumental.json()["audio_url"]).content)
        for index in range(0, len(side_samples), 2):
            assert side_samples[index] == -side_samples[index + 1]

        mono = client.post(
            "/api/clean/clips",
            data={"mode": "vocals"},
            files={"audio": ("mono.wav", _wav(channels=1), "audio/wav")},
        )
        assert mono.status_code == 422
        assert "stereo" in mono.json()["detail"]

        bad_mode = client.post(
            "/api/clean/clips",
            data={"mode": "karaoke"},
            files={"audio": ("song.wav", stereo, "audio/wav")},
        )
        assert bad_mode.status_code == 422
        bad_type = client.post(
            "/api/clean/clips",
            data={"mode": "denoise"},
            files={"audio": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 415
        empty = client.post(
            "/api/clean/clips",
            data={"mode": "denoise"},
            files={"audio": ("empty.wav", b"", "audio/wav")},
        )
        assert empty.status_code == 400


def test_clean_non_wav_needs_local_ffmpeg(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr("avatar.services.clean._ffmpeg_binary", lambda settings: "")
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.post(
            "/api/clean/clips",
            data={"mode": "denoise"},
            files={"audio": ("song.mp3", b"ID3fake-mp3", "audio/mpeg")},
        )
        assert response.status_code == 422
        assert "wav" in response.json()["detail"].lower()


def test_clean_uses_local_worker_when_available(tmp_path: Path, monkeypatch) -> None:
    worker_wav = _wav()

    def fake_status(settings):
        return {
            "worker_configured": True,
            "worker_local": True,
            "worker_url": "http://127.0.0.1:8793",
            "worker_model": "htdemucs",
            "worker_error": None,
            "worker_clean_available": True,
        }

    def fake_call(settings, wav_data, mode):
        assert mode == "vocals"
        assert wav_data[:4] == b"RIFF"
        return worker_wav

    monkeypatch.setattr("avatar.services.clean.worker_status", fake_status)
    monkeypatch.setattr("avatar.services.clean._call_worker_clean", fake_call)
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/clean/clips",
            data={"mode": "vocals"},
            files={"audio": ("song.wav", _wav(), "audio/wav")},
        )
        assert created.status_code == 201
        clip = created.json()
        assert clip["generator"] == "worker-model"
        assert clip["model"] == "htdemucs"
        assert "worker audio model" in clip["note"]
        cleaned = client.get(clip["audio_url"])
        assert cleaned.content == worker_wav
