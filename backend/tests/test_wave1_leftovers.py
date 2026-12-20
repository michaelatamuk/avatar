from __future__ import annotations

import io
import wave
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from avatar.app import create_app
from avatar.config import Settings


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[arg-type]


def _png_bytes(size: tuple[int, int] = (32, 32), color: tuple[int, int, int] = (80, 120, 160)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


def _wav_bytes(seconds: float = 0.3) -> bytes:
    rate = 8000
    frames = int(rate * seconds)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(b"\x00\x00" * frames)
    return buffer.getvalue()


class FakeVoice:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str, str]] = []

    def synthesize(self, text: str, language: str = "en", voice_id: str = "default") -> bytes:
        self.calls.append((text, language, voice_id))
        return _wav_bytes()

    def lipsync(self, photo, photo_name, photo_type, audio, audio_name, audio_type) -> bytes:
        return b"\x00\x00\x00\x18ftypmp42" + b"0" * 64


def test_storyboard_narration_and_audio(tmp_path: Path) -> None:
    from avatar.api import get_voice

    app = create_app(_settings(tmp_path))
    voice = FakeVoice()
    app.dependency_overrides[get_voice] = lambda: voice
    with TestClient(app) as client:
        project = client.post(
            "/api/storyboard/projects",
            json={"title": "Voice board", "script": "Mara: Hello there."},
        ).json()
        panel = project["panels"][0]
        res = client.post(
            f"/api/storyboard/projects/{project['id']}/panels/{panel['id']}/narration",
            json={"language": "en", "voice_id": "default"},
        )
        assert res.status_code == 200, res.text
        updated = res.json()
        assert updated["narration_ready"] is True
        assert updated["narration_url"].endswith("/narration")
        audio = client.get(updated["narration_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"].startswith("audio/wav")
        assert voice.calls and voice.calls[0][0] == "Hello there."
    app.dependency_overrides.clear()


def test_tabletop_illustration_and_ambience(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        campaign = client.post("/api/tabletop/campaigns", json={"name": "Lantern Keep"}).json()
        illustrated = client.post(
            f"/api/tabletop/campaigns/{campaign['id']}/illustrations",
            json={"prompt": "A moonlit tavern common room", "kind": "scene"},
        )
        assert illustrated.status_code == 200, illustrated.text
        body = illustrated.json()
        assert body["illustrations"][0]["image_id"]
        assert client.get(body["illustrations"][0]["image_url"]).status_code == 200
        ambience = client.post(
            f"/api/tabletop/campaigns/{campaign['id']}/ambience",
            json={"prompt": "rain on a tavern roof", "duration": 3},
        )
        assert ambience.status_code == 200, ambience.text
        amb = ambience.json()["ambience"][0]
        assert amb["audio_url"].endswith(amb["clip_id"])
        assert client.get(amb["audio_url"]).status_code == 200


def test_archive_voice_memory_and_living_portrait(tmp_path: Path) -> None:
    from avatar.api import get_voice

    app = create_app(_settings(tmp_path))
    voice = FakeVoice()
    app.dependency_overrides[get_voice] = lambda: voice
    with TestClient(app) as client:
        entry = client.post(
            "/api/archive/entries",
            files={"image": ("garden.png", _png_bytes(), "image/png")},
            data={"caption": "Grandma in the garden", "memory": "She grew tomatoes every summer."},
        ).json()
        res = client.post(f"/api/archive/entries/{entry['id']}/voice", json={})
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["voice_ready"] is True
        assert body["voice_label"] == "Synthetic narration"
        assert client.get(body["voice_url"]).status_code == 200
        living = client.post(f"/api/archive/entries/{entry['id']}/living-portrait")
        assert living.status_code == 200, living.text
        living_body = living.json()
        assert living_body["living_ready"] is True
        assert living_body["living_url"]
    app.dependency_overrides.clear()


def test_exhibit_sculpt_and_object_fields(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post("/api/exhibit/projects", json={"title": "Small hall"}).json()
        obj = client.post(
            f"/api/exhibit/projects/{project['id']}/objects",
            files={"image": ("pot.png", _png_bytes(), "image/png")},
            data={"title": "Old pot", "facts": "Made in 1890."},
        ).json()
        res = client.post(f"/api/exhibit/projects/{project['id']}/objects/{obj['id']}/sculpt")
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["sculpt_ready"] is True
        assert body["sculpt_preview_url"].endswith("/file")
        assert client.get(body["sculpt_preview_url"]).status_code == 200


def test_shorts_visual_analysis_and_pack(tmp_path: Path, monkeypatch) -> None:
    from avatar.services import look as look_service

    frames = [Image.new("RGB", (32, 32), (20, 20, 60)), Image.new("RGB", (32, 32), (220, 180, 150))]
    monkeypatch.setattr(look_service, "_extract_video_frames", lambda *a, **k: frames)
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/shorts/projects",
            files={"media": ("long.mp4", b"00000018ftypmp42dummy", "video/mp4")},
            data={"title": "Long talk"},
        ).json()
        analyzed = client.post(f"/api/shorts/projects/{project['id']}/analyze")
        assert analyzed.status_code == 200, analyzed.text
        body = analyzed.json()
        assert len(body["suggestions"]) == 2
        assert body["visual_analysis_note"]
        pack = client.get(f"/api/shorts/projects/{project['id']}/pack")
        assert pack.status_code == 200
        assert pack.json()["format"] == "avatar-shorts-share-pack-v1"
        assert "dub_script" in pack.json()


def test_audio_description_draft_cues(tmp_path: Path, monkeypatch) -> None:
    from avatar.services import look as look_service

    frames = [Image.new("RGB", (32, 32), (240, 240, 240)), Image.new("RGB", (32, 32), (10, 10, 10))]
    monkeypatch.setattr(look_service, "_extract_video_frames", lambda *a, **k: frames)
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/audio-description/projects",
            files={"video": ("film.mp4", b"00000018ftypmp42dummy", "video/mp4")},
            data={"title": "Film", "duration_seconds": "8"},
        ).json()
        res = client.post(f"/api/audio-description/projects/{project['id']}/draft-cues")
        assert res.status_code == 200, res.text
        body = res.json()
        assert len(body["cues"]) == 2
        assert body["cues"][0]["start_seconds"] == 0.0


def test_karaoke_lipsync_clip_service(tmp_path: Path) -> None:
    from avatar.services import karaoke as karaoke_service

    settings = _settings(tmp_path)
    app = create_app(settings)
    with TestClient(app) as client:
        project = client.post(
            "/api/karaoke/projects",
            files={"audio": ("song.wav", _wav_bytes(), "audio/wav")},
            data={"title": "Song", "lyrics": "la la", "consent_confirmed": "true"},
        ).json()
    updated = karaoke_service.render_lipsync_clip(
        settings,
        project["id"],
        voice=FakeVoice(),
        persona_id="persona-1",
        photo_bytes=_png_bytes(),
        photo_filename="avatar.png",
        photo_content_type="image/png",
    )
    assert updated is not None
    assert updated["clip_ready"] is True
    assert updated["clip_url"].endswith("/clip")
    path, media_type = karaoke_service.clip_video_path(settings, project["id"])
    assert path.is_file() and media_type == "video/mp4"


def test_music_video_sound_backing_and_unified_requires_ffmpeg(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        sound = client.post("/api/sound/clips", json={"prompt": "rain", "duration": 3}).json()
        mv = client.post("/api/music-video/projects", json={"title": "Clip", "lyrics": "Line one\nLine two"}).json()
        updated = client.put(f"/api/music-video/projects/{mv['id']}", json={"sound_ids": [sound["id"]]})
        assert updated.status_code == 200, updated.text
        assert updated.json()["sound_ids"] == [sound["id"]]


def test_imagine_enhance_creates_new_image(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        generated = client.post(
            "/api/imagine/images",
            data={"prompt": "A calm lake", "style": "portrait", "aspect": "1:1"},
        )
        assert generated.status_code == 201, generated.text
        original = generated.json()
        enhanced = client.post(f"/api/imagine/images/{original['id']}/enhance?mode=upscale2")
        assert enhanced.status_code == 201, enhanced.text
        body = enhanced.json()
        assert body["id"] != original["id"]
        assert "enhanced" in body["prompt"].lower()
        assert client.get(body["image_url"]).status_code == 200


def test_memoir_photo_enhance_and_clean_recording(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/memoir/sessions",
            data={"prompt": "Tell me about the garden", "title": "Garden days"},
            files=[
                ("audio", ("memory.wav", _wav_bytes(), "audio/wav")),
                ("photos", ("garden.png", _png_bytes(), "image/png")),
            ],
        )
        assert created.status_code == 201, created.text
        session = created.json()
        enhanced = client.post(f"/api/memoir/sessions/{session['id']}/photos/0/enhance?mode=restore")
        assert enhanced.status_code == 200, enhanced.text
        photo = enhanced.json()["photos"][0]
        assert photo["enhanced_url"].endswith("/enhanced")
        assert client.get(photo["enhanced_url"]).status_code == 200
        cleaned = client.post(f"/api/memoir/sessions/{session['id']}/clean")
        assert cleaned.status_code == 200, cleaned.text
        body = cleaned.json()
        assert body["cleaned_audio_ready"] is True
        assert client.get(body["cleaned_audio_url"]).status_code == 200


def test_persona_figurine_preview(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        persona = client.post("/api/personas", json={"name": "Mara", "tagline": "Innkeeper"}).json()
        upload = client.post(
            f"/api/personas/{persona['id']}/photo",
            files={"photo": ("mara.png", _png_bytes(), "image/png")},
        )
        assert upload.status_code == 200, upload.text
        figurine = client.post(f"/api/personas/{persona['id']}/figurine")
        assert figurine.status_code == 201, figurine.text
        body = figurine.json()
        assert body["format"] == "gif"
        assert body["persona_id"] == persona["id"]
        assert client.get(body["download_url"]).status_code == 200
