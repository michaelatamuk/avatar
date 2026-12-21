from __future__ import annotations

from pathlib import Path

from conftest import (
    FakeAudioEmotion,
    FakeAvatar3D,
    FakeCapture,
    FakeDiarize,
    FakeDress,
    FakeErase,
    FakeExpress,
    FakeFaceSignals,
    FakeGaze,
    FakeGesture,
    FakeOcr,
    FakeOmni,
    FakePronounce,
    FakeRelight,
    FakeRestyle,
    FakeSketch,
    FakeSTT,
    FakeTranslator,
    FakeTTS,
    FakeVerifyImage,
    make_client,
)
from fastapi.testclient import TestClient


def test_health_and_capabilities(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["version"] == "0.1.0"
    assert body["capabilities"]["stt"] is True
    assert body["capabilities"]["tts"] is True
    assert body["capabilities"]["lipsync"] is False
    assert body["capabilities"]["voice_clone"] is True
    assert body["capabilities"]["image"] is True
    assert body["capabilities"]["animate"] is True
    assert body["capabilities"]["vision"] is True
    assert body["capabilities"]["sing"] is True
    assert body["capabilities"]["sound"] is True
    assert body["capabilities"]["enhance"] is True
    assert body["capabilities"]["cutout"] is True
    assert body["capabilities"]["clean"] is True
    assert body["capabilities"]["voice_convert"] is True
    assert body["models"]["stt"]["state"] == "ready"
    assert body["models"]["tts"]["state"] == "ready"
    assert body["models"]["image"]["state"] == "ready"
    assert body["models"]["image"]["model"] == "fake-image"
    assert body["models"]["animate"]["state"] == "ready"
    assert body["models"]["animate"]["model"] == "fake-video"
    assert body["models"]["vision"]["state"] == "ready"
    assert body["models"]["vision"]["model"] == "fake-vision"
    assert body["models"]["sing"]["state"] == "ready"
    assert body["models"]["sing"]["model"] == "fake-sing"
    assert body["models"]["sound"]["state"] == "ready"
    assert body["models"]["sound"]["model"] == "fake-sound"
    assert body["models"]["enhance"]["state"] == "ready"
    assert body["models"]["enhance"]["model"] == "fake-enhance"
    assert body["models"]["cutout"]["state"] == "ready"
    assert body["models"]["cutout"]["model"] == "fake-cutout"
    assert body["models"]["clean"]["state"] == "ready"
    assert body["models"]["clean"]["model"] == "fake-clean"
    assert body["models"]["voice_convert"]["state"] == "ready"
    assert body["models"]["voice_convert"]["model"] == "fake-voice-convert"


def test_voices_lists_qwen3_presets(client: TestClient) -> None:
    response = client.get("/v1/voices")
    assert response.status_code == 200
    body = response.json()
    assert body["default_voice"] == "vivian"
    voice_ids = {voice["id"] for voice in body["voices"]}
    assert {"vivian", "serena", "aiden", "ryan"}.issubset(voice_ids)
    languages = body["voices"][0]["languages"]
    assert {"en", "ru", "zh"}.issubset(set(languages))
    assert all(voice["clone"] is False for voice in body["voices"])


def test_tts_returns_wav_and_passes_language_and_voice() -> None:
    client, _, fake_tts = make_client()
    response = client.post("/v1/tts", data={"text": "  Hello Avatar  ", "language": "en", "voice_id": "aiden"})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("audio/wav")
    assert response.content == b"RIFFfake-wav-bytes"
    assert fake_tts.calls[0][0] == "Hello Avatar"
    assert fake_tts.calls[0][1] == "en"
    assert fake_tts.calls[0][2] == "aiden"
    assert fake_tts.calls[0][3] is None
    assert fake_tts.calls[0][4] == ""
    assert fake_tts.calls[0][5] == ""


def test_tts_forwards_style_instruction_and_limits_it() -> None:
    client, _, fake_tts = make_client()
    response = client.post(
        "/v1/tts",
        data={
            "text": "Hello",
            "language": "en",
            "voice_id": "aiden",
            "instruct": "  Speak   happily,   with a bright smile.  ",
        },
    )
    assert response.status_code == 200
    assert fake_tts.calls[0][5] == "Speak happily, with a bright smile."
    too_long = client.post(
        "/v1/tts",
        data={"text": "Hello", "language": "en", "instruct": "x" * 241},
    )
    assert too_long.status_code == 422


def test_tts_reference_audio_is_temporary() -> None:
    client, _, fake_tts = make_client()
    response = client.post(
        "/v1/tts",
        data={"text": "Hi", "language": "ru", "reference_text": "sample words"},
        files={"reference_audio": ("voice.wav", b"RIFFsample", "audio/wav")},
    )
    assert response.status_code == 200
    _, language, _, reference_path, reference_text, _ = fake_tts.calls[0]
    assert language == "ru"
    assert reference_text == "sample words"
    assert reference_path is not None
    assert not reference_path.exists()


def test_tts_validation_and_size_limits() -> None:
    client, _, _ = make_client(max_audio_bytes=8, max_tts_chars=10)
    empty = client.post("/v1/tts", data={"text": "   ", "language": "en"})
    assert empty.status_code == 422
    too_long = client.post("/v1/tts", data={"text": "x" * 11, "language": "en"})
    assert too_long.status_code == 422
    big_ref = client.post(
        "/v1/tts",
        data={"text": "Hi", "language": "en"},
        files={"reference_audio": ("voice.wav", b"0123456789", "audio/wav")},
    )
    assert big_ref.status_code == 413


def test_stt_transcribes_upload(client: TestClient) -> None:
    response = client.post("/v1/stt", files={"audio": ("speech.webm", b"fake-audio", "audio/webm")})
    assert response.status_code == 200
    body = response.json()
    assert body["text"] == "hello from fake stt"
    assert body["language"] == "en"
    assert body["duration_seconds"] == 1.5


def test_stt_rejects_bad_type_empty_and_large() -> None:
    client, _, _ = make_client(max_audio_bytes=4)
    bad_type = client.post("/v1/stt", files={"audio": ("notes.txt", b"hello", "text/plain")})
    assert bad_type.status_code == 415
    empty = client.post("/v1/stt", files={"audio": ("speech.webm", b"", "audio/webm")})
    assert empty.status_code == 400
    large = client.post("/v1/stt", files={"audio": ("speech.webm", b"12345", "audio/webm")})
    assert large.status_code == 413


def test_lipsync_unavailable_without_musetalk() -> None:
    client, _, _ = make_client()
    response = client.post(
        "/v1/lipsync",
        files={
            "photo": ("face.png", b"fake-png", "image/png"),
            "audio": ("speech.wav", b"fake-wav", "audio/wav"),
        },
    )
    assert response.status_code == 503
    assert "not available" in response.json()["detail"].lower()


def test_lipsync_returns_video_with_injected_renderer() -> None:
    from avatar_worker.app import create_app
    from avatar_worker.config import WorkerSettings
    from avatar_worker.service import WorkerService

    class FakeLipsync:
        def available(self) -> bool:
            return True

        def render(self, photo_path: Path, audio_path: Path) -> bytes:
            assert photo_path.is_file() and audio_path.is_file()
            assert photo_path.read_bytes() == b"fake-png"
            assert audio_path.read_bytes() == b"fake-wav"
            return b"\x00\x00\x00\x18ftypmp42fake"

    settings = WorkerSettings(device="cpu", _env_file=None)  # type: ignore[call-arg]
    service = WorkerService(settings, stt_engine=FakeSTT(), tts_engine=FakeTTS())
    service._lipsync = FakeLipsync()  # type: ignore[assignment]
    with TestClient(create_app(settings, service=service)) as client:
        assert client.get("/health").json()["capabilities"]["lipsync"] is True
        response = client.post(
            "/v1/lipsync",
            files={
                "photo": ("face.png", b"fake-png", "image/png"),
                "audio": ("speech.wav", b"fake-wav", "audio/wav"),
            },
        )
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("video/mp4")
        assert response.content.startswith(b"\x00\x00\x00\x18ftyp")


def test_lipsync_validates_uploads() -> None:
    client, _, _ = make_client(max_audio_bytes=4)
    bad_type = client.post(
        "/v1/lipsync",
        files={
            "photo": ("face.txt", b"nope", "text/plain"),
            "audio": ("a.wav", b"1234", "audio/wav"),
        },
    )
    assert bad_type.status_code == 415
    large = client.post(
        "/v1/lipsync",
        files={
            "photo": ("face.png", b"12345", "image/png"),
            "audio": ("a.wav", b"1234", "audio/wav"),
        },
    )
    assert large.status_code == 413


def test_warmup_loads_fakes_once() -> None:
    from avatar_worker.config import WorkerSettings
    from avatar_worker.service import WorkerService

    settings = WorkerSettings(device="cpu", _env_file=None)  # type: ignore[call-arg]
    stt = FakeTTS()
    tts = FakeTTS()
    service = WorkerService(settings, stt_engine=stt, tts_engine=tts)  # type: ignore[arg-type]
    service._stt_state.state = "not_loaded"
    service._tts_state.state = "not_loaded"
    service.warmup()
    service.warmup()
    assert stt.loaded == 1
    assert tts.loaded == 1
    health = service.health()
    assert health.models["stt"].state == "ready"
    assert health.models["tts"].state == "ready"


def test_token_auth_when_configured() -> None:
    client, _, _ = make_client(token="secret-token")
    assert client.get("/health").status_code == 401
    assert client.get("/v1/voices").status_code == 401
    assert client.post("/v1/tts", data={"text": "hi", "language": "en"}).status_code == 401
    headers = {"X-Avatar-Token": "secret-token"}
    assert client.get("/health", headers=headers).status_code == 200
    assert client.get("/v1/voices", headers=headers).status_code == 200
    ok = client.post("/v1/tts", data={"text": "hi", "language": "en"}, headers=headers)
    assert ok.status_code == 200


def test_engine_failure_is_bounded() -> None:
    class ExplodingTTS(FakeTTS):
        def synthesize(
            self,
            text: str,
            language: str,
            voice_id: str = "default",
            reference_audio_path: Path | None = None,
            reference_text: str = "",
            instruct: str = "",
        ) -> bytes:
            raise RuntimeError("boom secret details")

    client, _, _ = make_client(tts=ExplodingTTS())
    response = client.post("/v1/tts", data={"text": "Hi", "language": "en"})
    assert response.status_code == 503
    assert "secret details" not in response.text


def test_lipsync_aspect_is_forwarded_and_validated(tmp_path: Path) -> None:
    from avatar_worker.app import create_app
    from avatar_worker.config import WorkerSettings
    from avatar_worker.service import WorkerService

    class AspectLipsync:
        def __init__(self) -> None:
            self.aspects: list[str] = []

        def available(self) -> bool:
            return True

        def render(self, photo_path: Path, audio_path: Path, aspect: str = "original") -> bytes:
            self.aspects.append(aspect)
            return b"\x00\x00\x00\x18ftypmp42video"

    settings = WorkerSettings(device="cpu", _env_file=None)  # type: ignore[call-arg]
    service = WorkerService(settings, stt_engine=FakeSTT(), tts_engine=FakeTTS())
    renderer = AspectLipsync()
    service._lipsync = renderer  # type: ignore[assignment]
    files = {
        "photo": ("face.png", b"fake-png", "image/png"),
        "audio": ("speech.wav", b"fake-wav", "audio/wav"),
    }
    with TestClient(create_app(settings, service=service)) as client:
        vertical = client.post("/v1/lipsync", files=files, data={"aspect": "9:16"})
        assert vertical.status_code == 200
        assert renderer.aspects == ["9:16"]
        default = client.post("/v1/lipsync", files=files)
        assert default.status_code == 200
        assert renderer.aspects[-1] == "original"
        wide = client.post("/v1/lipsync", files=files, data={"aspect": "16:9"})
        assert wide.status_code == 200
        assert renderer.aspects[-1] == "16:9"
        bad = client.post("/v1/lipsync", files=files, data={"aspect": "4:3"})
        assert bad.status_code == 422
        assert "aspect" in bad.json()["detail"].lower()


def test_lipsync_captions_are_forwarded_and_validated(tmp_path: Path) -> None:
    import json

    from avatar_worker.app import create_app
    from avatar_worker.config import WorkerSettings
    from avatar_worker.service import WorkerService

    class CaptionLipsync:
        def __init__(self) -> None:
            self.captions: list[object] = []

        def available(self) -> bool:
            return True

        def render(
            self,
            photo_path: Path,
            audio_path: Path,
            aspect: str = "original",
            captions: list[str] | None = None,
        ) -> bytes:
            self.captions.append(captions)
            return b"\x00\x00\x00\x18ftypmp42video"

    settings = WorkerSettings(device="cpu", _env_file=None)  # type: ignore[call-arg]
    service = WorkerService(settings, stt_engine=FakeSTT(), tts_engine=FakeTTS())
    renderer = CaptionLipsync()
    service._lipsync = renderer  # type: ignore[assignment]
    files = {
        "photo": ("face.png", b"fake-png", "image/png"),
        "audio": ("speech.wav", b"fake-wav", "audio/wav"),
    }
    with TestClient(create_app(settings, service=service)) as client:
        ok = client.post(
            "/v1/lipsync",
            files=files,
            data={"captions": json.dumps(["First line", "  Second   line  "])},
        )
        assert ok.status_code == 200
        assert renderer.captions[-1] == ["First line", "Second line"]
        default = client.post("/v1/lipsync", files=files)
        assert default.status_code == 200
        assert renderer.captions[-1] is None
        bad_json = client.post("/v1/lipsync", files=files, data={"captions": "{not json"})
        assert bad_json.status_code == 422
        not_list = client.post("/v1/lipsync", files=files, data={"captions": json.dumps({"text": "hi"})})
        assert not_list.status_code == 422
        too_many = client.post(
            "/v1/lipsync",
            files=files,
            data={"captions": json.dumps([f"line {index}" for index in range(81)])},
        )
        assert too_many.status_code == 422


def test_image_generates_and_forwards_reference_photo() -> None:
    client, _, _ = make_client()
    response = client.post(
        "/v1/image",
        data={
            "prompt": "  A cat astronaut  ",
            "negative_prompt": "  blurry   text ",
            "width": "512",
            "height": "512",
            "steps": "4",
            "guidance": "0",
            "seed": "7",
            "strength": "0.4",
        },
        files={"reference": ("me.png", b"fake-png", "image/png")},
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.content == b"fakepng-bytes"
    calls = client.app.state.service._image_engine.calls
    assert calls[0]["prompt"] == "A cat astronaut"
    assert calls[0]["negative_prompt"] == "blurry text"
    assert calls[0]["width"] == 512
    assert calls[0]["height"] == 512
    assert calls[0]["steps"] == 4
    assert calls[0]["guidance"] == 0
    assert calls[0]["seed"] == 7
    assert calls[0]["strength"] == 0.4
    assert calls[0]["reference_image"] == b"fake-png"


def test_image_validation_and_size_limits() -> None:
    client, _, _ = make_client(max_audio_bytes=8)
    assert client.post("/v1/image", data={"prompt": "   "}).status_code == 422
    assert client.post("/v1/image", data={"prompt": "x" * 1001}).status_code == 422
    assert client.post("/v1/image", data={"prompt": "ok", "steps": "99"}).status_code == 422
    assert client.post("/v1/image", data={"prompt": "ok", "guidance": "25"}).status_code == 422
    assert client.post("/v1/image", data={"prompt": "ok", "strength": "2"}).status_code == 422
    bad_type = client.post(
        "/v1/image",
        data={"prompt": "ok"},
        files={"reference": ("notes.txt", b"hello", "text/plain")},
    )
    assert bad_type.status_code == 415
    too_big = client.post(
        "/v1/image",
        data={"prompt": "ok"},
        files={"reference": ("me.png", b"0123456789", "image/png")},
    )
    assert too_big.status_code == 413


def test_animate_generates_and_forwards_reference_photo() -> None:
    client, _, _ = make_client()
    response = client.post(
        "/v1/animate",
        data={
            "prompt": "  Warm smile and a nod  ",
            "width": "512",
            "height": "512",
            "frames": "49",
            "fps": "12",
            "seed": "9",
        },
        files={"reference": ("face.png", b"fake-png", "image/png")},
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "video/mp4"
    assert response.content == b"fakemp4-bytes"
    calls = client.app.state.service._animate_engine.calls
    assert calls[0]["reference_image"] == b"fake-png"
    assert calls[0]["prompt"] == "Warm smile and a nod"
    assert calls[0]["width"] == 512
    assert calls[0]["height"] == 512
    assert calls[0]["num_frames"] == 49
    assert calls[0]["fps"] == 12
    assert calls[0]["seed"] == 9


def test_animate_validation_and_size_limits() -> None:
    client, _, _ = make_client(max_audio_bytes=8)
    assert (
        client.post(
            "/v1/animate",
            data={"prompt": "  "},
            files={"reference": ("face.png", b"ok", "image/png")},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/animate",
            data={"prompt": "x" * 1001},
            files={"reference": ("face.png", b"ok", "image/png")},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/animate",
            data={"prompt": "ok", "frames": "3"},
            files={"reference": ("face.png", b"ok", "image/png")},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/animate",
            data={"prompt": "ok", "fps": "40"},
            files={"reference": ("face.png", b"ok", "image/png")},
        ).status_code
        == 422
    )
    assert client.post("/v1/animate", data={"prompt": "ok"}).status_code == 422
    bad_type = client.post(
        "/v1/animate",
        data={"prompt": "ok"},
        files={"reference": ("notes.txt", b"hello", "text/plain")},
    )
    assert bad_type.status_code == 415
    too_big = client.post(
        "/v1/animate",
        data={"prompt": "ok"},
        files={"reference": ("face.png", b"0123456789", "image/png")},
    )
    assert too_big.status_code == 413


def test_animate_clamps_dimensions_to_worker_limits() -> None:
    client, _, _ = make_client()
    response = client.post(
        "/v1/animate",
        data={"prompt": "ok", "width": "100", "height": "5000", "frames": "49", "fps": "12"},
        files={"reference": ("face.png", b"fake-png", "image/png")},
    )
    assert response.status_code == 200
    call = client.app.state.service._animate_engine.calls[0]
    assert call["width"] == 256
    assert call["height"] == 768


def test_vision_answers_and_forwards_question() -> None:
    client, _, _ = make_client()
    response = client.post(
        "/v1/vision",
        data={
            "question": "  What is in this picture?  ",
            "persona": "  You are Nova, a friendly companion. Stay in character.  ",
        },
        files={"image": ("pic.png", b"fake-png", "image/png")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["text"] == "A red square on a pale background."
    assert body["model"] == "Qwen/Qwen2.5-VL-3B-Instruct"
    calls = client.app.state.service._vision_engine.calls
    assert calls[0]["image_bytes"] == b"fake-png"
    assert calls[0]["question"] == "What is in this picture?"
    assert calls[0]["persona"] == "You are Nova, a friendly companion. Stay in character."


def test_vision_persona_length_limit() -> None:
    client, _, _ = make_client()
    too_long = client.post(
        "/v1/vision",
        data={"question": "What is this?", "persona": "x" * 601},
        files={"image": ("pic.png", b"fake-png", "image/png")},
    )
    assert too_long.status_code == 422


def test_vision_validation_and_size_limits() -> None:
    client, _, _ = make_client(max_audio_bytes=8)
    assert (
        client.post(
            "/v1/vision",
            data={"question": "   "},
            files={"image": ("pic.png", b"ok", "image/png")},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/vision",
            data={"question": "x" * 1001},
            files={"image": ("pic.png", b"ok", "image/png")},
        ).status_code
        == 422
    )
    assert client.post("/v1/vision", data={"question": "ok"}).status_code == 422
    bad_type = client.post(
        "/v1/vision",
        data={"question": "ok"},
        files={"image": ("pic.txt", b"hello", "text/plain")},
    )
    assert bad_type.status_code == 415
    too_big = client.post(
        "/v1/vision",
        data={"question": "ok"},
        files={"image": ("pic.png", b"0123456789", "image/png")},
    )
    assert too_big.status_code == 413


def test_sing_generates_and_forwards_lyrics_and_style() -> None:
    client, _, _ = make_client()
    response = client.post(
        "/v1/sing",
        data={
            "lyrics": "  Rooftop lights are calling\nCity hums a tune  ",
            "prompt": "  upbeat   pop song, female vocals ",
            "duration": "18",
            "seed": "11",
        },
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/wav"
    assert response.content == b"RIFFfake-song-wav"
    calls = client.app.state.service._sing_engine.calls
    assert calls[0]["lyrics"] == "Rooftop lights are calling\nCity hums a tune"
    assert calls[0]["prompt"] == "upbeat pop song, female vocals"
    assert calls[0]["duration"] == 18
    assert calls[0]["seed"] == 11


def test_sing_validation_limits() -> None:
    client, _, _ = make_client()
    assert client.post("/v1/sing", data={"lyrics": "   "}).status_code == 422
    assert client.post("/v1/sing", data={"lyrics": "x" * 2001}).status_code == 422
    assert client.post("/v1/sing", data={"lyrics": "la la", "prompt": "  "}).status_code == 422
    assert client.post("/v1/sing", data={"lyrics": "la la", "prompt": "x" * 601}).status_code == 422
    assert client.post("/v1/sing", data={"lyrics": "la la", "duration": "2"}).status_code == 422
    assert client.post("/v1/sing", data={"lyrics": "la la", "duration": "500"}).status_code == 422
    assert client.post("/v1/sing", data={}).status_code == 422


def test_sound_generates_and_forwards_prompt() -> None:
    client, _, _ = make_client()
    response = client.post(
        "/v1/sound",
        data={"prompt": "  rain on a tin roof  ", "duration": "7", "seed": "3"},
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/wav"
    assert response.content == b"RIFFfake-sound-wav"
    calls = client.app.state.service._sound_engine.calls
    assert calls[0]["prompt"] == "rain on a tin roof"
    assert calls[0]["duration"] == 7
    assert calls[0]["seed"] == 3


def test_sound_validation_limits() -> None:
    client, _, _ = make_client()
    assert client.post("/v1/sound", data={"prompt": "   "}).status_code == 422
    assert client.post("/v1/sound", data={"prompt": "x" * 601}).status_code == 422
    assert client.post("/v1/sound", data={"prompt": "rain", "duration": "0"}).status_code == 422
    assert client.post("/v1/sound", data={"prompt": "rain", "duration": "99"}).status_code == 422


def test_enhance_and_cutout_forward_images() -> None:
    client, _, _ = make_client()
    enhanced = client.post(
        "/v1/enhance",
        data={"mode": "upscale4"},
        files={"image": ("photo.png", b"fake-png", "image/png")},
    )
    assert enhanced.status_code == 200
    assert enhanced.headers["content-type"] == "image/png"
    assert enhanced.content == b"\x89PNGfake-enhance"
    calls = client.app.state.service._enhance_engine.calls
    assert calls[0] == {"image_bytes": b"fake-png", "mode": "upscale4"}

    cut = client.post(
        "/v1/cutout",
        files={"image": ("photo.png", b"fake-png", "image/png")},
    )
    assert cut.status_code == 200
    assert cut.headers["content-type"] == "image/png"
    assert cut.content == b"\x89PNGfake-cutout"
    assert client.app.state.service._cutout_engine.calls == [b"fake-png"]


def test_enhance_and_cutout_validation() -> None:
    client, _, _ = make_client(max_audio_bytes=8)
    assert (
        client.post(
            "/v1/enhance",
            data={"mode": "oil"},
            files={"image": ("photo.png", b"ok", "image/png")},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/enhance",
            files={"image": ("notes.txt", b"hello", "text/plain")},
        ).status_code
        == 415
    )
    assert (
        client.post(
            "/v1/enhance",
            files={"image": ("photo.png", b"0123456789", "image/png")},
        ).status_code
        == 413
    )
    assert (
        client.post(
            "/v1/cutout",
            files={"image": ("notes.txt", b"hello", "text/plain")},
        ).status_code
        == 415
    )
    assert (
        client.post(
            "/v1/cutout",
            files={"image": ("photo.png", b"0123456789", "image/png")},
        ).status_code
        == 413
    )


def test_image_edit_forwards_source_and_instruction() -> None:
    client, _, _ = make_client()
    response = client.post(
        "/v1/image/edit",
        data={"prompt": "  make the coat red  ", "strength": "0.45", "seed": "5"},
        files={"image": ("source.png", b"fake-source", "image/png")},
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.content == b"fakeeditedpng"
    edits = client.app.state.service._image_engine.edits
    assert edits[0] == {
        "image_bytes": b"fake-source",
        "instruction": "make the coat red",
        "strength": 0.45,
        "seed": 5,
    }


def test_image_edit_validation_limits() -> None:
    client, _, _ = make_client(max_audio_bytes=8)
    assert client.post("/v1/image/edit", data={"prompt": " "}, files={"image": ("p.png", b"ok", "image/png")}).status_code == 422
    assert (
        client.post(
            "/v1/image/edit",
            data={"prompt": "x" * 1001},
            files={"image": ("p.png", b"ok", "image/png")},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/image/edit",
            data={"prompt": "ok", "strength": "0.01"},
            files={"image": ("p.png", b"ok", "image/png")},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/image/edit",
            data={"prompt": "ok"},
            files={"image": ("notes.txt", b"ok", "text/plain")},
        ).status_code
        == 415
    )
    assert (
        client.post(
            "/v1/image/edit",
            data={"prompt": "ok"},
            files={"image": ("p.png", b"0123456789", "image/png")},
        ).status_code
        == 413
    )
    assert client.post("/v1/image/edit", data={"prompt": "ok"}).status_code == 422


def test_sculpt_forwards_image_and_reports_capability(client: TestClient) -> None:
    health = client.get("/health").json()
    assert health["capabilities"]["sculpt"] is True
    assert health["models"]["sculpt"]["state"] == "ready"
    assert health["models"]["sculpt"]["model"] == "fake-sculpt"
    response = client.post(
        "/v1/sculpt",
        files={"image": ("photo.png", b"fake-png", "image/png")},
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "model/gltf-binary"
    assert response.content == b"glTFfake-glb"
    assert client.app.state.service._sculpt_engine.calls == [b"fake-png"]
    assert (
        client.post(
            "/v1/sculpt",
            files={"image": ("notes.txt", b"hello", "text/plain")},
        ).status_code
        == 415
    )


def test_clean_forwards_audio_and_validates() -> None:
    client, _, _ = make_client()
    response = client.post(
        "/v1/clean",
        data={"mode": "vocals"},
        files={"audio": ("song.wav", b"RIFFsong", "audio/wav")},
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("audio/wav")
    assert response.content == b"RIFFfake-clean-wav"
    calls = client.app.state.service._clean_engine.calls
    assert calls == [{"audio_bytes": b"RIFFsong", "mode": "vocals"}]
    assert (
        client.post(
            "/v1/clean",
            data={"mode": "karaoke"},
            files={"audio": ("song.wav", b"RIFFsong", "audio/wav")},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/clean",
            data={"mode": "denoise"},
            files={"audio": ("notes.txt", b"hello", "text/plain")},
        ).status_code
        == 415
    )


def test_voice_convert_forwards_source_reference_and_voice() -> None:
    client, _, _ = make_client()
    response = client.post(
        "/v1/voice/convert",
        data={"voice_id": "  persona-a  "},
        files={
            "audio": ("song.wav", b"RIFFsong", "audio/wav"),
            "reference": ("voice.wav", b"RIFFref", "audio/wav"),
        },
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("audio/wav")
    assert response.content == b"RIFFfake-cover-wav"
    calls = client.app.state.service._voice_convert_engine.calls
    assert calls[0]["audio_bytes"] == b"RIFFsong"
    assert calls[0]["reference_bytes"] == b"RIFFref"
    assert calls[0]["voice_id"] == "persona-a"
    bad_type = client.post(
        "/v1/voice/convert",
        files={"audio": ("notes.txt", b"hello", "text/plain")},
    )
    assert bad_type.status_code == 415
    empty = client.post(
        "/v1/voice/convert",
        files={"audio": ("song.wav", b"", "audio/wav")},
    )
    assert empty.status_code == 400


def test_erase_returns_honest_503_without_erase_module() -> None:
    client, _, _ = make_client()
    health = client.get("/health").json()
    assert health["capabilities"]["erase"] is False
    assert health["models"]["erase"]["state"] == "not_loaded"
    response = client.post(
        "/v1/erase",
        files={"image": ("photo.png", b"fake-png", "image/png")},
    )
    assert response.status_code == 503
    detail = response.json()["detail"].lower()
    assert "needs local inpaint/removal worker" in detail
    assert "no fake erase" in detail
    bad_type = client.post(
        "/v1/erase",
        files={"image": ("notes.txt", b"hello", "text/plain")},
    )
    assert bad_type.status_code == 415
    bad_mask = client.post(
        "/v1/erase",
        files={
            "image": ("photo.png", b"fake-png", "image/png"),
            "mask": ("mask.txt", b"hello", "text/plain"),
        },
    )
    assert bad_mask.status_code == 415
    empty = client.post(
        "/v1/erase",
        files={"image": ("photo.png", b"", "image/png")},
    )
    assert empty.status_code == 400
    small_client, _, _ = make_client(max_audio_bytes=4)
    large = small_client.post(
        "/v1/erase",
        files={"image": ("photo.png", b"0123456789", "image/png")},
    )
    assert large.status_code == 413


def test_express_gaze_and_omni_return_honest_503_without_modules() -> None:
    client, _, _ = make_client(settings_overrides={"express_backend": "none", "gaze_backend": "none", "omni_backend": "none"})
    health = client.get("/health").json()
    assert health["capabilities"]["express"] is False
    assert health["capabilities"]["gaze"] is False
    assert health["capabilities"]["omni"] is False
    assert health["models"]["express"]["state"] == "not_loaded"
    assert health["models"]["gaze"]["state"] == "not_loaded"
    assert health["models"]["omni"]["state"] == "not_loaded"

    express = client.post(
        "/v1/express",
        files={"media": ("clip.mp4", b"fake-mp4", "video/mp4")},
    )
    assert express.status_code == 503
    express_detail = express.json()["detail"].lower()
    assert "needs local expression/emo-style worker" in express_detail
    assert "no fake expression clip" in express_detail
    assert (
        client.post(
            "/v1/express",
            files={"media": ("notes.txt", b"hello", "text/plain")},
        ).status_code
        == 415
    )
    assert (
        client.post(
            "/v1/express",
            files={"media": ("clip.png", b"", "image/png")},
        ).status_code
        == 400
    )
    small_client, _, _ = make_client(max_audio_bytes=4)
    assert (
        small_client.post(
            "/v1/express",
            files={"media": ("clip.png", b"0123456789", "image/png")},
        ).status_code
        == 413
    )

    gaze = client.post(
        "/v1/gaze",
        files={"media": ("clip.png", b"fake-png", "image/png")},
    )
    assert gaze.status_code == 503
    gaze_detail = gaze.json()["detail"].lower()
    assert "needs local gaze/deepvog-style worker" in gaze_detail
    assert "no fake gaze-corrected clip" in gaze_detail
    assert (
        client.post(
            "/v1/gaze",
            files={"media": ("notes.txt", b"hello", "text/plain")},
        ).status_code
        == 415
    )
    assert (
        client.post(
            "/v1/gaze",
            files={"media": ("clip.png", b"", "image/png")},
        ).status_code
        == 400
    )

    omni_text = client.post("/v1/omni", data={"text": "Hello there"})
    assert omni_text.status_code == 503
    omni_detail = omni_text.json()["detail"].lower()
    assert "needs local omni worker" in omni_detail
    assert "no fake full-duplex audio" in omni_detail
    omni_audio = client.post(
        "/v1/omni",
        files={"audio": ("turn.wav", b"RIFFaudio", "audio/wav")},
    )
    assert omni_audio.status_code == 503
    assert client.post("/v1/omni", data={"text": "  "}).status_code == 422
    assert (
        client.post(
            "/v1/omni",
            files={"audio": ("notes.txt", b"hello", "text/plain")},
        ).status_code
        == 415
    )
    assert (
        client.post(
            "/v1/omni",
            files={"audio": ("turn.wav", b"", "audio/wav")},
        ).status_code
        == 400
    )


def test_gesture_returns_honest_503_without_gesture_module() -> None:
    client, _, _ = make_client(settings_overrides={"gesture_backend": "none"})
    health = client.get("/health").json()
    assert health["capabilities"]["gesture"] is False
    response = client.post(
        "/v1/gesture",
        files={"photo": ("person.png", b"fake-png", "image/png")},
    )
    assert response.status_code == 503
    detail = response.json()["detail"].lower()
    assert "needs local gesture worker" in detail
    assert "no fake body motion" in detail
    bad_type = client.post(
        "/v1/gesture",
        files={"photo": ("notes.txt", b"hello", "text/plain")},
    )
    assert bad_type.status_code == 415
    empty = client.post(
        "/v1/gesture",
        files={"photo": ("person.png", b"", "image/png")},
    )
    assert empty.status_code == 400


def test_interpreter_and_avatar3d_return_honest_503_without_modules() -> None:
    client, _, _ = make_client()
    health = client.get("/health").json()
    assert health["capabilities"]["interpreter"] is False
    assert health["capabilities"]["avatar3d"] is False
    assert health["models"]["interpreter"]["state"] == "not_loaded"
    assert health["models"]["avatar3d"]["state"] == "not_loaded"
    assert "interpreter module" in (health["models"]["interpreter"]["error"] or "")
    assert "avatar 3d animation is not installed" in (health["models"]["avatar3d"]["error"] or "").lower()

    interpreted = client.post(
        "/v1/interpreter",
        data={"text": "Hello", "source_language": "en", "target_language": "es"},
    )
    assert interpreted.status_code == 503
    detail = interpreted.json()["detail"].lower()
    assert "needs local streaming translation worker" in detail
    assert "no fake streaming translation" in detail
    with_audio = client.post(
        "/v1/interpreter",
        data={"source_language": "en", "target_language": "es"},
        files={"audio": ("speech.wav", b"RIFFaudio", "audio/wav")},
    )
    assert with_audio.status_code == 503
    assert client.post("/v1/interpreter", data={"text": "  ", "target_language": "es"}).status_code == 422
    assert client.post("/v1/interpreter", data={"text": "Hello"}).status_code == 422
    assert client.post("/v1/interpreter", data={"text": "a" * 4001, "target_language": "es"}).status_code == 422
    assert (
        client.post(
            "/v1/interpreter",
            data={"text": "Hello", "target_language": "es"},
            files={"audio": ("notes.txt", b"hello", "text/plain")},
        ).status_code
        == 415
    )
    assert (
        client.post(
            "/v1/interpreter",
            data={"text": "Hello", "target_language": "es"},
            files={"audio": ("speech.wav", b"", "audio/wav")},
        ).status_code
        == 400
    )
    small_client, _, _ = make_client(max_audio_bytes=4)
    assert (
        small_client.post(
            "/v1/interpreter",
            data={"target_language": "es"},
            files={"audio": ("speech.wav", b"0123456789", "audio/wav")},
        ).status_code
        == 413
    )

    avatar = client.post(
        "/v1/avatar3d",
        files={"image": ("portrait.png", b"fake-png", "image/png")},
    )
    assert avatar.status_code == 503
    avatar_detail = avatar.json()["detail"].lower()
    assert "needs local avatar-3d worker" in avatar_detail
    assert "no fake 3d avatar" in avatar_detail
    assert (
        client.post(
            "/v1/avatar3d",
            files={"image": ("notes.txt", b"hello", "text/plain")},
        ).status_code
        == 415
    )
    assert (
        client.post(
            "/v1/avatar3d",
            files={"image": ("portrait.png", b"", "image/png")},
        ).status_code
        == 400
    )
    small_client, _, _ = make_client(max_audio_bytes=4)
    assert (
        small_client.post(
            "/v1/avatar3d",
            files={"image": ("portrait.png", b"0123456789", "image/png")},
        ).status_code
        == 413
    )


def _disabled_heavy_backends() -> dict[str, str]:
    return {
        "ocr_backend": "none",
        "sketch_backend": "none",
        "sense_face_backend": "none",
        "sense_audio_backend": "none",
        "erase_backend": "none",
        "translate_backend": "none",
        "verify_backend": "none",
        "pronounce_backend": "none",
        "diarize_backend": "none",
        "restyle_backend": "none",
        "dress_backend": "none",
        "express_backend": "none",
        "gaze_backend": "none",
        "capture_backend": "none",
        "gesture_backend": "none",
    }


def test_heavy_endpoints_are_honest_503_when_backends_disabled() -> None:
    client, _, _ = make_client(settings_overrides=_disabled_heavy_backends())
    health = client.get("/health").json()
    for key in (
        "ocr",
        "sketch",
        "sense_face",
        "mirror",
        "sense_audio",
        "erase",
        "translate",
        "verify_image",
        "pronounce",
        "diarize",
        "restyle",
        "dress",
        "express",
        "gaze",
        "capture3d",
        "gesture",
    ):
        assert health["capabilities"][key] is False
        assert health["models"][key]["state"] == "not_loaded"

    ocr = client.post("/v1/ocr", files={"file": ("scan.png", b"fake-png", "image/png")})
    assert ocr.status_code == 503
    assert "ocr is not available" in ocr.json()["detail"].lower()

    sketch = client.post(
        "/v1/sketch",
        data={"prompt": "a cabin"},
        files={"sketch": ("drawing.png", b"fake-png", "image/png")},
    )
    assert sketch.status_code == 503
    assert "sketch generation is not available" in sketch.json()["detail"].lower()

    face = client.post("/v1/sense/face", files={"media": ("face.png", b"fake-png", "image/png")})
    assert face.status_code == 503
    assert "face signals are not available" in face.json()["detail"].lower()

    audio = client.post("/v1/sense/audio", files={"audio": ("voice.wav", b"RIFFfake", "audio/wav")})
    assert audio.status_code == 503
    assert "audio emotion is not available" in audio.json()["detail"].lower()

    translate = client.post("/v1/translate", data={"text": "Hello", "target_language": "ru", "source_language": "en"})
    assert translate.status_code == 503
    detail = translate.json()["detail"].lower()
    assert "local translation model" in detail
    assert "dub studio still works" in detail


def test_ocr_endpoint_recognizes_with_injected_engine() -> None:
    fake = FakeOcr()
    client, _, _ = make_client(ocr=fake)
    health = client.get("/health").json()
    assert health["capabilities"]["ocr"] is True
    assert health["models"]["ocr"]["state"] == "ready"
    response = client.post("/v1/ocr", files={"file": ("scan.png", b"fake-png", "image/png")})
    assert response.status_code == 200
    body = response.json()
    assert body["text"] == "Hello OCR 2026"
    assert body["source"] == "ocr"
    assert body["label"] == "Local OCR (RapidOCR)"
    pdf = client.post("/v1/ocr", files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")})
    assert pdf.status_code == 200
    assert pdf.json()["source"] == "pdf-ocr"
    assert [call[1] for call in fake.calls] == ["scan.png", "scan.pdf"]
    assert client.post("/v1/ocr", files={"file": ("notes.txt", b"hello", "text/plain")}).status_code == 415
    assert client.post("/v1/ocr", files={"file": ("scan.png", b"", "image/png")}).status_code == 400
    small_client, _, _ = make_client(ocr=FakeOcr(), max_audio_bytes=4)
    assert small_client.post("/v1/ocr", files={"file": ("scan.png", b"0123456789", "image/png")}).status_code == 413


def test_sketch_endpoint_generates_with_injected_engine() -> None:
    fake = FakeSketch()
    client, _, _ = make_client(sketch=fake)
    health = client.get("/health").json()
    assert health["capabilities"]["sketch"] is True
    assert health["models"]["sketch"]["state"] == "ready"
    response = client.post(
        "/v1/sketch",
        data={"prompt": "  a lantern cabin  ", "negative_prompt": "blurry", "steps": 12, "guidance": 7.5, "seed": 42},
        files={"sketch": ("drawing.png", b"fake-png", "image/png")},
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.content == b"\x89PNGfake-sketch-render"
    assert fake.calls == [
        {
            "sketch_bytes": b"fake-png",
            "prompt": "a lantern cabin",
            "negative_prompt": "blurry",
            "steps": 12,
            "guidance": 7.5,
            "seed": 42,
        }
    ]
    assert (
        client.post(
            "/v1/sketch",
            data={"prompt": "  "},
            files={"sketch": ("drawing.png", b"fake-png", "image/png")},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/sketch",
            data={"prompt": "a cabin"},
            files={"sketch": ("notes.txt", b"hello", "text/plain")},
        ).status_code
        == 415
    )
    assert (
        client.post(
            "/v1/sketch",
            data={"prompt": "a cabin"},
            files={"sketch": ("drawing.png", b"", "image/png")},
        ).status_code
        == 400
    )


def test_sense_face_and_audio_endpoints_with_injected_engines() -> None:
    face = FakeFaceSignals()
    audio = FakeAudioEmotion()
    client, _, _ = make_client(face_signals=face, audio_emotion=audio)
    health = client.get("/health").json()
    assert health["capabilities"]["sense_face"] is True
    assert health["capabilities"]["mirror"] is True
    assert health["capabilities"]["sense_audio"] is True
    assert health["models"]["sense_face"]["state"] == "ready"
    assert health["models"]["sense_audio"]["state"] == "ready"

    image = client.post("/v1/sense/face", files={"media": ("face.png", b"fake-png", "image/png")})
    assert image.status_code == 200
    body = image.json()
    assert body["face_detected"] is True
    assert body["source"] == "image"
    video = client.post("/v1/sense/face", files={"media": ("clip.mp4", b"fake-mp4", "video/mp4")})
    assert video.status_code == 200
    assert video.json()["source"] == "video"
    assert [call["is_video"] for call in face.calls] == [False, True]
    assert client.post("/v1/sense/face", files={"media": ("notes.txt", b"hello", "text/plain")}).status_code == 415
    assert client.post("/v1/sense/face", files={"media": ("face.png", b"", "image/png")}).status_code == 400

    clip = client.post("/v1/sense/audio", files={"audio": ("voice.wav", b"RIFFfake", "audio/wav")})
    assert clip.status_code == 200
    audio_body = clip.json()
    assert audio_body["emotion"]["top"] == "neutral"
    assert audio_body["prosody"]["pitch_hz"] == 120.0
    assert audio.calls[0]["suffix"] == ".wav"
    assert client.post("/v1/sense/audio", files={"audio": ("notes.txt", b"hello", "text/plain")}).status_code == 415
    assert client.post("/v1/sense/audio", files={"audio": ("voice.wav", b"", "audio/wav")}).status_code == 400


def test_erase_endpoint_works_with_injected_engine_and_requires_mask() -> None:
    fake = FakeErase()
    client, _, _ = make_client(erase=fake)
    health = client.get("/health").json()
    assert health["capabilities"]["erase"] is True
    assert health["models"]["erase"]["state"] == "ready"
    missing_mask = client.post("/v1/erase", files={"image": ("photo.png", b"fake-png", "image/png")})
    assert missing_mask.status_code == 422
    assert "mask image is required" in missing_mask.json()["detail"].lower()
    response = client.post(
        "/v1/erase",
        files={
            "image": ("photo.png", b"fake-png", "image/png"),
            "mask": ("mask.png", b"fake-mask", "image/png"),
        },
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.content == b"\x89PNGfake-erased-image"
    assert fake.calls == [{"image_bytes": b"fake-png", "mask_bytes": b"fake-mask"}]


def test_translate_endpoint_uses_injected_engine() -> None:
    fake = FakeTranslator()
    client, _, _ = make_client(translator=fake)
    health = client.get("/health").json()
    assert health["capabilities"]["translate"] is True
    assert health["models"]["translate"]["state"] == "ready"
    response = client.post("/v1/translate", data={"text": "Hello", "target_language": "ru", "source_language": "en"})
    assert response.status_code == 200
    body = response.json()
    assert body["text"] == "[ru] Hello"
    assert body["target_language"] == "ru"
    assert body["label"] == "AI-generated"
    assert fake.calls == [{"text": "Hello", "target_language": "ru", "source_language": "en"}]


def test_verify_image_pronounce_diarize_restyle_dress_endpoints() -> None:
    verify = FakeVerifyImage()
    pronounce = FakePronounce()
    diarize = FakeDiarize()
    restyle = FakeRestyle()
    dress = FakeDress()
    client, _, _ = make_client(
        verify_image=verify,
        pronounce=pronounce,
        diarize=diarize,
        restyle=restyle,
        dress=dress,
    )
    health = client.get("/health").json()
    for key in ("verify_image", "pronounce", "diarize", "restyle", "dress"):
        assert health["capabilities"][key] is True
        assert health["models"][key]["state"] == "ready"

    verified = client.post("/v1/verify/image", files={"image": ("photo.png", b"fake-png", "image/png")})
    assert verified.status_code == 200
    assert verified.json()["verdict"] == "likely_human_made"
    assert verify.calls == [b"fake-png"]
    assert client.post("/v1/verify/image", files={"image": ("notes.txt", b"hello", "text/plain")}).status_code == 415
    assert client.post("/v1/verify/image", files={"image": ("photo.png", b"", "image/png")}).status_code == 400
    verified_video = client.post("/v1/verify/video", files={"video": ("clip.mp4", b"fake-mp4", "video/mp4")})
    assert verified_video.status_code == 200
    assert verified_video.json()["frames_analyzed"] == 2
    assert verify.calls[-1] == b"fake-mp4"
    assert client.post("/v1/verify/video", files={"video": ("notes.txt", b"hello", "text/plain")}).status_code == 415

    scored = client.post(
        "/v1/pronounce",
        data={"expected_text": "  hello  "},
        files={"audio": ("speech.wav", b"RIFFfake", "audio/wav")},
    )
    assert scored.status_code == 200
    assert scored.json()["score"] == 75
    assert pronounce.calls == [{"audio_bytes": b"RIFFfake", "expected_text": "hello", "suffix": ".wav"}]
    assert client.post("/v1/pronounce", data={"expected_text": " "}, files={"audio": ("a.wav", b"RIFF", "audio/wav")}).status_code == 422
    assert client.post("/v1/pronounce", data={"expected_text": "hello"}, files={"audio": ("a.txt", b"x", "text/plain")}).status_code == 415

    diarized = client.post("/v1/diarize", files={"audio": ("meeting.wav", b"RIFFfake", "audio/wav")})
    assert diarized.status_code == 200
    assert diarized.json()["speaker_count"] == 2
    assert diarize.calls == [{"audio_bytes": b"RIFFfake", "suffix": ".wav"}]

    restyled = client.post(
        "/v1/restyle",
        data={"prompt": "  watercolor painting  ", "strength": 0.4, "seed": 7},
        files={"video": ("clip.mp4", b"fake-mp4", "video/mp4")},
    )
    assert restyled.status_code == 200
    assert restyled.content == b"fake-restyled-mp4"
    assert restyled.headers["content-type"] == "video/mp4"
    assert restyle.calls[0]["prompt"] == "watercolor painting"
    assert restyle.calls[0]["strength"] == 0.4
    assert restyle.calls[0]["seed"] == 7
    assert restyle.calls[0]["editor"] is not None
    assert client.post("/v1/restyle", data={"prompt": " "}, files={"video": ("clip.mp4", b"x", "video/mp4")}).status_code == 422
    assert client.post("/v1/restyle", data={"prompt": "x", "strength": 1.5}, files={"video": ("clip.mp4", b"x", "video/mp4")}).status_code == 422
    assert client.post("/v1/restyle", data={"prompt": "x"}, files={"video": ("notes.txt", b"x", "text/plain")}).status_code == 415

    dressed = client.post(
        "/v1/dress",
        files={
            "person": ("person.png", b"fake-person", "image/png"),
            "garment": ("shirt.png", b"fake-garment", "image/png"),
        },
    )
    assert dressed.status_code == 200
    assert dressed.content == b"\x89PNGfake-tryon"
    assert dress.calls == [(b"fake-person", b"fake-garment")]
    assert client.post("/v1/dress", files={"person": ("p.png", b"x", "image/png")}).status_code == 422


def test_express_and_gaze_endpoints_with_injected_engines() -> None:
    express = FakeExpress()
    gaze = FakeGaze()
    client, _, _ = make_client(express=express, gaze=gaze)
    health = client.get("/health").json()
    assert health["capabilities"]["express"] is True
    assert health["capabilities"]["gaze"] is True
    assert health["models"]["express"]["state"] == "ready"
    assert health["models"]["gaze"]["state"] == "ready"

    expressed = client.post(
        "/v1/express",
        data={"prompt": "  warm smile  "},
        files={
            "media": ("photo.png", b"fake-png", "image/png"),
            "audio": ("line.wav", b"RIFFaudio", "audio/wav"),
        },
    )
    assert expressed.status_code == 200
    assert expressed.content == b"fake-express-mp4"
    assert expressed.headers["content-type"] == "video/mp4"
    assert express.calls == [
        {
            "media_bytes": b"fake-png",
            "is_video": False,
            "prompt": "warm smile",
            "audio_bytes": b"RIFFaudio",
            "audio_suffix": ".wav",
        }
    ]
    video = client.post("/v1/express", files={"media": ("clip.mp4", b"fake-mp4", "video/mp4")})
    assert video.status_code == 200
    assert express.calls[-1]["is_video"] is True
    assert express.calls[-1]["audio_bytes"] is None
    assert client.post("/v1/express", files={"media": ("notes.txt", b"x", "text/plain")}).status_code == 415
    assert client.post("/v1/express", files={"media": ("clip.png", b"", "image/png")}).status_code == 400

    adjusted = client.post(
        "/v1/gaze",
        data={"direction": "camera"},
        files={"media": ("photo.png", b"fake-png", "image/png")},
    )
    assert adjusted.status_code == 200
    assert adjusted.content == b"fake-gaze-png"
    assert adjusted.headers["content-type"] == "image/png"
    assert gaze.calls[0] == {"media_bytes": b"fake-png", "is_video": False, "direction": "camera"}
    gaze_video = client.post(
        "/v1/gaze",
        data={"direction": "left"},
        files={"media": ("clip.mp4", b"fake-mp4", "video/mp4")},
    )
    assert gaze_video.status_code == 200
    assert gaze_video.headers["content-type"] == "video/mp4"
    assert gaze.calls[-1]["is_video"] is True
    assert gaze.calls[-1]["direction"] == "left"
    assert client.post("/v1/gaze", data={"direction": "sideways"}, files={"media": ("p.png", b"x", "image/png")}).status_code == 422
    assert client.post("/v1/gaze", files={"media": ("notes.txt", b"x", "text/plain")}).status_code == 415


def test_gesture_endpoint_with_injected_engine() -> None:
    gesture = FakeGesture()
    client, _, _ = make_client(gesture=gesture)
    health = client.get("/health").json()
    assert health["capabilities"]["gesture"] is True
    assert health["models"]["gesture"]["state"] == "ready"
    response = client.post(
        "/v1/gesture",
        files={
            "photo": ("person.png", b"fake-photo", "image/png"),
            "audio": ("line.wav", b"RIFFaudio", "audio/wav"),
        },
    )
    assert response.status_code == 200
    assert response.content == b"fake-gesture-mp4"
    assert response.headers["content-type"] == "video/mp4"
    assert gesture.calls == [{"photo_bytes": b"fake-photo", "audio_bytes": b"RIFFaudio", "audio_suffix": ".wav"}]
    no_audio = client.post("/v1/gesture", files={"photo": ("person.png", b"fake-photo", "image/png")})
    assert no_audio.status_code == 200
    assert gesture.calls[-1]["audio_bytes"] is None


def test_relight_endpoint_with_injected_engine() -> None:
    relight = FakeRelight()
    client, _, _ = make_client(relight=relight)
    health = client.get("/health").json()
    assert health["capabilities"]["relight"] is True
    assert health["models"]["relight"]["state"] == "ready"
    response = client.post(
        "/v1/relight",
        data={"preset": "golden", "prompt": "sunset rim light", "steps": 12, "strength": 0.4, "seed": 7},
        files={"image": ("room.png", b"fake-png", "image/png")},
    )
    assert response.status_code == 200
    assert response.content == b"\x89PNGfake-relit-image"
    assert response.headers["content-type"] == "image/png"
    assert response.headers["x-relight-method"] == "iclight"
    assert relight.calls[0]["preset"] == "golden"
    assert relight.calls[0]["prompt"] == "sunset rim light"
    assert relight.calls[0]["steps"] == 12
    assert relight.calls[0]["strength"] == 0.4
    assert relight.calls[0]["seed"] == 7
    bad = client.post("/v1/relight", files={"image": ("notes.txt", b"x", "text/plain")})
    assert bad.status_code == 415
    no_model = make_client(settings_overrides={"relight_backend": "none"})[0]
    assert no_model.get("/health").json()["capabilities"]["relight"] is False
    assert no_model.post("/v1/relight", files={"image": ("x.png", b"x", "image/png")}).status_code == 503


def test_omni_turn_based_endpoint_with_injected_engine() -> None:
    omni = FakeOmni()
    client, _, _ = make_client(omni=omni)
    health = client.get("/health").json()
    assert health["capabilities"]["omni"] is True
    assert health["models"]["omni"]["state"] == "ready"
    text_reply = client.post("/v1/omni", data={"text": "  Hello Omni  ", "system_prompt": "Be kind"})
    assert text_reply.status_code == 200
    body = text_reply.json()
    assert body["reply"] == "omni reply to Hello Omni"
    assert body["mode"] == "turn-based-omni"
    assert body["streaming"] is False
    assert "not full-duplex streaming" in body["note"].lower()
    assert omni.calls[0] == {"text": "Hello Omni", "audio_bytes": None, "audio_suffix": ".wav", "system_prompt": "Be kind"}
    audio_reply = client.post("/v1/omni", files={"audio": ("turn.wav", b"RIFFaudio", "audio/wav")})
    assert audio_reply.status_code == 200
    assert audio_reply.json()["reply"] == "omni reply to audio"
    assert omni.calls[1]["audio_bytes"] == b"RIFFaudio"
    assert omni.calls[1]["audio_suffix"] == ".wav"


def test_erase_video_avatar3d_animation_and_capture_reconstruction() -> None:
    erase = FakeErase()
    avatar = FakeAvatar3D()
    capture = FakeCapture()
    client, _, _ = make_client(erase=erase, avatar3d=avatar, capture=capture)
    health = client.get("/health").json()
    assert health["capabilities"]["erase"] is True
    assert health["capabilities"]["avatar3d"] is True
    assert health["capabilities"]["capture3d"] is True
    assert health["models"]["avatar3d"]["state"] == "ready"
    assert health["models"]["capture3d"]["state"] == "ready"

    erased = client.post(
        "/v1/erase/video",
        files={
            "video": ("clip.mp4", b"fake-mp4", "video/mp4"),
            "mask": ("mask.png", b"fake-mask", "image/png"),
        },
    )
    assert erased.status_code == 200
    assert erased.content == b"fake-erased-video-mp4"
    assert erased.headers["content-type"] == "video/mp4"
    assert erased.headers["x-erase-method"] == "propainter"
    assert erase.calls == [{"video_bytes": b"fake-mp4", "mask_bytes": b"fake-mask"}]
    no_mask = client.post("/v1/erase/video", files={"video": ("clip.mp4", b"fake-mp4", "video/mp4")})
    assert no_mask.status_code == 422
    assert "mask image is required" in no_mask.json()["detail"].lower()

    animated = client.post(
        "/v1/avatar3d",
        data={"prompt": "gentle nod"},
        files={"image": ("portrait.png", b"fake-png", "image/png")},
    )
    assert animated.status_code == 200
    assert animated.content == b"fake-avatar3d-mp4"
    assert animated.headers["content-type"] == "video/mp4"
    assert avatar.calls == [{"image_bytes": b"fake-png", "prompt": "gentle nod"}]

    reconstructed = client.post(
        "/v1/capture/reconstruct",
        files=[
            ("photos", ("one.png", b"fake-one", "image/png")),
            ("photos", ("two.png", b"fake-two", "image/png")),
        ],
    )
    assert reconstructed.status_code == 200
    assert reconstructed.content == b"glTFfake-capture-point-cloud"
    assert reconstructed.headers["content-type"] == "model/gltf-binary"
    assert reconstructed.headers["x-capture-points"] == "512"
    assert reconstructed.headers["x-capture-views"] == "2"
    assert reconstructed.headers["x-capture-method"] == "depth-cloud"
    assert capture.calls == [[b"fake-one", b"fake-two"]]


def test_voice_convert_pipeline_uses_local_stt_and_cloned_tts() -> None:
    from avatar_worker.app import create_app
    from avatar_worker.config import WorkerSettings
    from avatar_worker.service import WorkerService

    settings = WorkerSettings(device="cpu", _env_file=None)
    stt = FakeSTT()
    tts = FakeTTS()
    service = WorkerService(settings, stt_engine=stt, tts_engine=tts)
    client = TestClient(create_app(settings, service=service))
    health = client.get("/health").json()
    assert health["capabilities"]["voice_convert"] is True
    assert health["models"]["voice_convert"]["state"] == "ready"

    response = client.post(
        "/v1/voice/convert",
        data={"voice_id": "default"},
        files={
            "audio": ("source.wav", b"RIFFsource", "audio/wav"),
            "reference": ("ref.wav", b"RIFFreference", "audio/wav"),
        },
    )
    assert response.status_code == 200
    assert response.content == b"RIFFfake-wav-bytes"
    assert len(stt.calls) == 1
    assert len(tts.calls) == 1
    text, language, voice_id, reference_path, reference_text, instruct = tts.calls[0]
    assert text == "hello from fake stt"
    assert language == "en"
    assert voice_id == "default"
    assert reference_path is not None
    assert reference_text == ""
    assert instruct == ""

    no_reference = client.post(
        "/v1/voice/convert",
        files={"audio": ("source.wav", b"RIFFsource", "audio/wav")},
    )
    assert no_reference.status_code == 200
    assert tts.calls[-1][3] is None
