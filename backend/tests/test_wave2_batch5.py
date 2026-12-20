from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from avatar.api import get_llm, get_voice
from avatar.app import create_app
from avatar.config import Settings
from avatar.services import gesture as gesture_service
from avatar.services import look as look_service
from avatar.services import restyle as restyle_service


def _settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def _png_bytes(color: tuple[int, int, int] = (240, 230, 210), size: tuple[int, int] = (24, 18)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


def test_mirror_info_image_and_video_motion_summary(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/mirror/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["tracking_available"] is False
        assert "MediaPipe" in body["note"] or "local" in body["note"]
        assert "frame-difference" in body["label"].lower()

        image = client.post(
            "/api/mirror/analyze",
            files={"file": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert image.status_code == 200, image.text
        image_body = image.json()
        assert image_body["kind"] == "image"
        assert image_body["width"] == 24 and image_body["height"] == 18
        assert image_body["motion_score"] == 0
        assert "face/hand tracking" in image_body["note"]
        assert image_body["label"] == "Local frame-difference motion check"

        empty = client.post(
            "/api/mirror/analyze",
            files={"file": ("empty.png", b"", "image/png")},
        )
        assert empty.status_code == 422
        bad = client.post(
            "/api/mirror/analyze",
            files={"file": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad.status_code == 422

        # Video sampling uses Look's frame extractor; stub it for deterministic tests.
        first = Image.new("RGB", (80, 60), (20, 20, 20))
        second = Image.new("RGB", (80, 60), (20, 20, 20))
        for x in range(20, 60):
            for y in range(10, 30):
                second.putpixel((x, y), (230, 230, 230))
        calls: list[tuple[bytes, str]] = []

        monkeypatch.setattr(look_service, "_ffmpeg", lambda _settings: "ffmpeg")
        def fake_frames(_settings: Settings, video_bytes: bytes, suffix: str) -> list[Image.Image]:
            calls.append((video_bytes, suffix))
            return [first, second, first]

        monkeypatch.setattr(look_service, "_extract_video_frames", fake_frames)
        video = client.post(
            "/api/mirror/analyze",
            files={"file": ("clip.mp4", b"fake-video-bytes", "video/mp4")},
        )
        assert video.status_code == 200, video.text
        video_body = video.json()
        assert calls == [(b"fake-video-bytes", "mp4")]
        assert video_body["kind"] == "video"
        assert video_body["frames_sampled"] == 3
        assert video_body["motion_score"] > 0
        assert video_body["motion_level"] in {"gentle", "noticeable", "strong"}
        assert len(video_body["pairs"]) == 2
        assert video_body["motion_regions"]
        bbox = video_body["motion_regions"][0]
        assert bbox[0] <= 25 and bbox[1] <= 15 and bbox[2] >= 55 and bbox[3] >= 25
        assert "Real-time face/hand tracking needs a local MediaPipe/worker" in video_body["note"]

        monkeypatch.setattr(look_service, "_ffmpeg", lambda _settings: "")
        no_ffmpeg = client.post(
            "/api/mirror/analyze",
            files={"file": ("clip.mp4", b"fake-video-bytes", "video/mp4")},
        )
        assert no_ffmpeg.status_code == 422
        assert "ffmpeg" in no_ffmpeg.json()["detail"]


def test_gesture_is_worker_gated_and_never_fakes_motion(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/gesture/info")
        assert info.status_code == 200
        body = info.json()
        assert body["available"] is False
        assert body["needs_local_gesture_worker"] is True
        assert "needs local gesture worker" in body["note"].lower()

        blocked = client.post(
            "/api/gesture/clips",
            files={
                "photo": ("person.png", _png_bytes(), "image/png"),
                "audio": ("speech.wav", b"RIFFfake", "audio/wav"),
            },
        )
        assert blocked.status_code == 503
        assert "needs local gesture worker" in blocked.json()["detail"].lower()
        assert "fake body motion" in blocked.json()["detail"].lower()
        assert not (settings.home / "gesture").exists()

        bad_photo = client.post(
            "/api/gesture/clips",
            files={"photo": ("person.png", b"not-an-image", "image/png")},
        )
        assert bad_photo.status_code == 422
        assert "readable image" in bad_photo.json()["detail"]

        # Mock an available worker capability and a worker response.
        monkeypatch.setattr(
            gesture_service,
            "worker_status",
            lambda _settings: {
                "worker_configured": True,
                "worker_local": True,
                "worker_gesture_available": True,
                "worker_model": "fake-gesture",
                "worker_error": None,
            },
        )
        monkeypatch.setattr(
            gesture_service,
            "_call_worker_gesture",
            lambda *_args, **_kwargs: b"\x00\x00\x00\x18ftypmp42gesture-video",
        )
        created = client.post(
            "/api/gesture/clips",
            files={"photo": ("person.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201, created.text
        clip = created.json()
        assert clip["video_url"] == f"/api/gesture/clips/{clip['id']}"
        assert clip["label"] == "Local worker gesture clip"
        served = client.get(clip["video_url"])
        assert served.status_code == 200
        assert served.content == b"\x00\x00\x00\x18ftypmp42gesture-video"
        assert client.get("/api/gesture/clips/gst-missing").status_code == 404


def test_capture_photo_tour_spaces_and_self_contained_page(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/capture/info")
        assert info.status_code == 200
        assert info.json()["max_photos"] == 6
        assert info.json()["reconstruction_available"] is False
        assert "360 photo tour fallback, not 3D reconstruction" in info.json()["note"]

        created = client.post(
            "/api/capture/spaces",
            data={"title": "Garden walk"},
            files=[
                ("photos", ("front.png", _png_bytes((200, 30, 30)), "image/png")),
                ("photos", ("back.png", _png_bytes((30, 30, 200)), "image/png")),
            ],
        )
        assert created.status_code == 201, created.text
        space = created.json()
        assert space["title"] == "Garden walk"
        assert space["photo_count"] == 2
        assert space["label"] == "360 photo tour fallback"
        assert "360 photo tour fallback, not 3D reconstruction" in space["note"]
        assert (settings.home / "capture" / "spaces.json").is_file()

        listed = client.get("/api/capture/spaces")
        assert listed.status_code == 200
        spaces = listed.json()["spaces"]
        assert [item["id"] for item in spaces] == [space["id"]]

        page = client.get(space["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        html = page.text
        assert "360 photo tour fallback, not 3D reconstruction" in html
        assert ">Next<" in html and ">Prev<" in html
        assert "data:image/jpeg;base64," in html
        assert "slides = [" in html and "Garden walk" in html

        photo = client.get(space["photos"][0]["photo_url"])
        assert photo.status_code == 200
        assert photo.headers["content-type"].startswith("image/jpeg")

        too_many = client.post(
            "/api/capture/spaces",
            files=[
                ("photos", (f"p{index}.png", _png_bytes(), "image/png"))
                for index in range(7)
            ],
        )
        assert too_many.status_code == 422
        assert "6" in too_many.json()["detail"]

        bad = client.post(
            "/api/capture/spaces",
            files=[("photos", ("bad.png", b"not-image", "image/png"))],
        )
        assert bad.status_code == 422
        assert len(client.get("/api/capture/spaces").json()["spaces"]) == 1
        assert client.get("/api/capture/spaces/cap-missing/page").status_code == 404


def test_restyle_presets_honest_no_ffmpeg_and_filtered_clip(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/restyle/presets")
        assert info.status_code == 200
        body = info.json()
        ids = [preset["id"] for preset in body["presets"]]
        assert ids == ["warm", "cool", "noir"]
        assert body["ai_generated"] is False
        assert "not an AI video restyle" in body["note"]
        assert "Local colour filter" in body["label"]

        monkeypatch.setattr(restyle_service, "ffmpeg_available", lambda _settings: False)
        unavailable = client.post(
            "/api/restyle/clips",
            data={"preset": "noir"},
            files={"file": ("clip.mp4", b"fake-video", "video/mp4")},
        )
        assert unavailable.status_code == 422
        assert "ffmpeg" in unavailable.json()["detail"]

        monkeypatch.setattr(restyle_service, "ffmpeg_available", lambda _settings: True)
        captured: list[dict[str, object]] = []

        def fake_apply(_settings: Settings, **kwargs: object) -> bytes:
            captured.append(kwargs)
            return b"\x00\x00\x00\x18ftypmp42restyled"

        monkeypatch.setattr(restyle_service, "_apply_filter", fake_apply)
        created = client.post(
            "/api/restyle/clips",
            data={"preset": "noir"},
            files={"file": ("clip.mp4", b"fake-video", "video/mp4")},
        )
        assert created.status_code == 201, created.text
        clip = created.json()
        assert clip["preset"] == "noir"
        assert clip["preset_title"] == "Noir"
        assert captured and captured[0]["suffix"] == "mp4"
        assert captured[0]["filter_expr"] == restyle_service.PRESETS["noir"]["filter"]
        assert "not an AI video restyle" in clip["note"]
        assert clip["video_url"] == f"/api/restyle/clips/{clip['id']}"
        assert clip["download_url"] == f"/api/restyle/clips/{clip['id']}?download=1"
        played = client.get(clip["video_url"])
        assert played.status_code == 200
        assert played.content == b"\x00\x00\x00\x18ftypmp42restyled"
        downloaded = client.get(clip["download_url"])
        assert downloaded.status_code == 200
        assert "attachment" in downloaded.headers.get("content-disposition", "")

        bad_preset = client.post(
            "/api/restyle/clips",
            data={"preset": "vaporwave"},
            files={"file": ("clip.mp4", b"fake-video", "video/mp4")},
        )
        assert bad_preset.status_code == 422
        assert "preset" in bad_preset.json()["detail"]
        assert client.get("/api/restyle/clips/rst-missing").status_code == 404


def test_dress_is_worker_gated_and_creates_no_records(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/dress/info")
        assert info.status_code == 200
        body = info.json()
        assert body["available"] is False
        assert body["needs_local_tryon_worker"] is True
        assert "needs local try-on worker" in body["note"]

        response = client.post(
            "/api/dress/tryons",
            files={
                "person": ("person.png", _png_bytes(), "image/png"),
                "garment": ("shirt.png", _png_bytes((10, 120, 220)), "image/png"),
            },
        )
        assert response.status_code == 422
        detail = response.json()["detail"]
        assert "needs local try-on worker" in detail
        assert "no fake try-on" in detail
        assert not (settings.home / "dress").exists()

        bad = client.post(
            "/api/dress/tryons",
            files={
                "person": ("person.png", b"bad", "image/png"),
                "garment": ("shirt.png", _png_bytes(), "image/png"),
            },
        )
        assert bad.status_code == 422
        assert "readable image" in bad.json()["detail"]


def test_language_roleplay_fallback_and_configured_llm(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        missing = client.post("/api/language/decks/lng-missing/roleplay")
        assert missing.status_code == 404
        deck = client.post(
            "/api/language/decks",
            json={"title": "Travel Spanish", "language": "es", "level": "beginner"},
        ).json()
        client.post(
            f"/api/language/decks/{deck['id']}/phrases",
            json={"source": "Good morning", "target": "Buenos dias"},
        )
        client.post(
            f"/api/language/decks/{deck['id']}/phrases",
            json={"source": "How are you?", "target": "Como estas?"},
        )

        started = client.post(f"/api/language/decks/{deck['id']}/roleplay")
        assert started.status_code == 200, started.text
        start_body = started.json()
        assert start_body["source"] == "fallback"
        assert start_body["label"] == "Scripted local fallback (no LLM)"
        assert "not AI-generated" in start_body["note"]
        assert "Buenos dias" in start_body["reply"]
        assert "Spanish" in start_body["reply"]

        turn = client.post(
            f"/api/language/decks/{deck['id']}/roleplay/turn",
            json={"user_text": "Buenos dias, soy Alex"},
        )
        assert turn.status_code == 200, turn.text
        turn_body = turn.json()
        assert turn_body["source"] == "fallback"
        assert "Buenos dias, soy Alex" in turn_body["reply"]
        assert "Como estas?" in turn_body["reply"]
        assert "not AI-generated" in turn_body["note"]
        assert "transcript" not in turn_body
        empty = client.post(
            f"/api/language/decks/{deck['id']}/roleplay/turn", json={"user_text": "  "}
        )
        assert empty.status_code == 422
        assert (
            client.post(
                "/api/language/decks/lng-missing/roleplay/turn",
                json={"user_text": "hola"},
            ).status_code
            == 404
        )

    class FakeRoleplayLLM:
        name = "fake-llm"
        model = "fake-roleplay-model"
        is_mock = False

        def __init__(self) -> None:
            self.calls: list[list[object]] = []

        def complete(self, messages: list[object]) -> str:
            self.calls.append(messages)
            return "  ¡Hola! ¿Qué te gustaría pedir hoy?  "

    fake_llm = FakeRoleplayLLM()
    app = create_app(_settings(tmp_path / "llm"))
    app.dependency_overrides[get_llm] = lambda: fake_llm
    with TestClient(app) as client:
        deck = client.post(
            "/api/language/decks",
            json={"title": "Cafe Spanish", "language": "es", "level": "beginner"},
        ).json()
        llm_start = client.post(f"/api/language/decks/{deck['id']}/roleplay")
        assert llm_start.status_code == 200, llm_start.text
        llm_body = llm_start.json()
        assert llm_body["source"] == "llm"
        assert llm_body["label"] == "Configured LLM roleplay"
        assert llm_body["reply"] == "¡Hola! ¿Qué te gustaría pedir hoy?"
        assert "configured LLM" in llm_body["note"]
        llm_turn = client.post(
            f"/api/language/decks/{deck['id']}/roleplay/turn",
            json={"user_text": "Quiero un cafe"},
        )
        assert llm_turn.status_code == 200
        assert llm_turn.json()["source"] == "llm"
        assert llm_turn.json()["reply"] == "¡Hola! ¿Qué te gustaría pedir hoy?"
        assert len(fake_llm.calls) == 2


def test_language_pronunciation_audio_with_fake_voice_and_unavailable(
    tmp_path: Path,
) -> None:
    settings = _settings(tmp_path)
    app = create_app(settings)

    class FakeVoice:
        configured = True

        def __init__(self, transcript: str = "Buenos días") -> None:
            self.transcript = transcript
            self.calls: list[tuple[bytes, str, str]] = []

        def transcribe(self, data: bytes, filename: str, content_type: str) -> dict[str, object]:
            self.calls.append((data, filename, content_type))
            return {"text": self.transcript, "language": "es", "duration_seconds": 1.4}

    fake_voice = FakeVoice()
    app.dependency_overrides[get_voice] = lambda: fake_voice
    with TestClient(app) as client:
        deck = client.post(
            "/api/language/decks",
            json={"title": "Travel Spanish", "language": "es", "level": "beginner"},
        ).json()
        phrase = client.post(
            f"/api/language/decks/{deck['id']}/phrases",
            json={"source": "Good morning", "target": "Buenos días"},
        ).json()

        checked = client.post(
            f"/api/language/decks/{deck['id']}/phrases/{phrase['id']}/pronunciation-audio",
            files={"audio": ("greeting.wav", b"RIFFfake-audio", "audio/wav")},
        )
        assert checked.status_code == 200, checked.text
        body = checked.json()
        assert fake_voice.calls == [(b"RIFFfake-audio", "greeting.wav", "audio/wav")]
        assert body["transcript"] == "Buenos días"
        assert body["score"] == 100
        assert body["matched"] is True
        assert body["label"] == "Local speech transcription comparison"
        assert body["method"] == "local-stt-text-similarity"
        assert "not phoneme-level pronunciation scoring" in body["note"]
        assert body["language"] == "es"
        stored = client.get(f"/api/language/decks/{deck['id']}").json()
        assert stored["phrases"][0]["pronunciation_audio"]["transcript"] == "Buenos días"

        fake_voice.transcript = "Buenas noches"
        partial = client.post(
            f"/api/language/decks/{deck['id']}/phrases/{phrase['id']}/pronunciation-audio",
            files={"audio": ("greeting.wav", b"RIFFfake-audio", "audio/wav")},
        )
        assert partial.status_code == 200
        assert 0 < partial.json()["score"] < 100
        assert partial.json()["transcript"] == "Buenas noches"

        empty = client.post(
            f"/api/language/decks/{deck['id']}/phrases/{phrase['id']}/pronunciation-audio",
            files={"audio": ("empty.wav", b"", "audio/wav")},
        )
        assert empty.status_code == 422
        missing = client.post(
            f"/api/language/decks/{deck['id']}/phrases/lnp-missing/pronunciation-audio",
            files={"audio": ("greeting.wav", b"RIFFfake-audio", "audio/wav")},
        )
        assert missing.status_code == 404

    # Without dependency override and without a configured worker, STT is unavailable.
    with TestClient(create_app(_settings(tmp_path / "nostt"))) as client:
        deck = client.post(
            "/api/language/decks",
            json={"title": "No STT", "language": "es", "level": "beginner"},
        ).json()
        phrase = client.post(
            f"/api/language/decks/{deck['id']}/phrases",
            json={"source": "Hello", "target": "Hola"},
        ).json()
        unavailable = client.post(
            f"/api/language/decks/{deck['id']}/phrases/{phrase['id']}/pronunciation-audio",
            files={"audio": ("hello.wav", b"RIFFfake-audio", "audio/wav")},
        )
        assert unavailable.status_code == 503
        assert "Voice worker is not configured" in unavailable.json()["detail"]
