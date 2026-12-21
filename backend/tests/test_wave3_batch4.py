from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from avatar.api import get_llm
from avatar.app import create_app
from avatar.config import Settings
from avatar.services import avatar3d as avatar3d_service
from avatar.services import interpreter as interpreter_service
from avatar.services.llm import ChatMessage, LLMError


def _settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def _png_bytes(color: tuple[int, int, int] = (225, 198, 170), size: tuple[int, int] = (64, 48)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


class FakeLLM:
    name = "fake-llm"
    model = "fake-translator"
    is_mock = False

    def __init__(self, reply: str = "Hola, amigo") -> None:
        self.reply = reply
        self.calls: list[list[ChatMessage]] = []

    def complete(self, messages: list[ChatMessage]) -> str:
        self.calls.append(list(messages))
        return self.reply


class FailingLLM:
    name = "failing"
    model = "failing"
    is_mock = False

    def complete(self, messages: list[ChatMessage]) -> str:
        raise LLMError("provider down")


# ---------------------------------------------------------------- Wave 3 registry batch 4


def test_wave3_registry_includes_batch4_capabilities(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        response = client.get("/api/wave3/info")
        assert response.status_code == 200, response.text
        body = response.json()
    capabilities = {item["id"]: item for item in body["capabilities"]}
    assert {"interpreter", "avatar3d"}.issubset(set(capabilities))
    interpreter = capabilities["interpreter"]
    assert interpreter["worker_required"] is True
    assert interpreter["available"] is False
    assert interpreter["fallback_available"] is True
    assert "streaming" in interpreter["note"].lower()
    assert "phrase/echo" in interpreter["note"].lower()
    assert "POST /api/interpreter/sessions/{id}/translate" in interpreter["endpoints"]
    assert interpreter["missing_worker_note"]
    avatar3d = capabilities["avatar3d"]
    assert avatar3d["worker_required"] is True
    assert avatar3d["available"] is False
    assert avatar3d["fallback_available"] is False
    assert avatar3d["sculpt_available"] is False
    assert avatar3d["rigged_avatar_available"] is False
    assert "triposr sculpt worker" in avatar3d["missing_worker_note"].lower()
    assert "avatar-3d worker" in avatar3d["missing_worker_note"].lower()
    assert "GET /api/avatar-3d/info" in avatar3d["endpoints"]
    assert "POST /api/avatar-3d/models" in avatar3d["endpoints"]
    for item in capabilities.values():
        assert item["local_only"] is True


# ---------------------------------------------------------------- Interpreter


def test_interpreter_info_reports_streaming_gate_and_fallback(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/interpreter/info")
        assert info.status_code == 200, info.text
        body = info.json()
        assert body["local_only"] is True
        assert body["worker_required"] is True
        assert body["available"] is True
        assert body["fallback_available"] is True
        assert body["streaming_worker_available"] is False
        assert body["needs_local_streaming_worker"] is True
        assert body["mode"] == "text-fallback"
        assert "streaming" in body["note"].lower()
        assert "non-mock llm" in body["note"].lower()
        assert "phrase/echo" in body["note"].lower()
        assert "no fake streaming audio" in body["streaming_note"].lower()
        assert "dub pipeline" in body["fallback_note"].lower()
        assert "stt + llm + tts" in body["fallback_note"].lower()
        assert "POST /api/interpreter/sessions/{id}/translate" in body["endpoints"]
        codes = {item["code"] for item in body["languages"]}
        assert {"en", "es", "fr", "de", "zh"}.issubset(codes)

        monkeypatch.setattr(
            interpreter_service,
            "worker_status",
            lambda _settings: {
                "worker_configured": True,
                "worker_local": True,
                "worker_interpreter_available": True,
                "worker_model": "fake-streaming",
                "worker_error": None,
            },
        )
        advertised = client.get("/api/interpreter/info").json()
        assert advertised["streaming_worker_available"] is True
        assert advertised["needs_local_streaming_worker"] is False
        assert advertised["mode"] == "streaming"
        assert "not configured" in advertised["note"].lower()


def test_interpreter_sessions_validation_and_listing(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        created = client.post(
            "/api/interpreter/sessions",
            json={"source_language": "English", "target_language": "es", "title": "  Cafe chat  "},
        )
        assert created.status_code == 201, created.text
        session = created.json()
        session_id = session["id"]
        assert session_id.startswith("it-")
        assert session["source_language"] == "en"
        assert session["target_language"] == "es"
        assert session["source_language_title"] == "English"
        assert session["target_language_title"] == "Spanish"
        assert session["title"] == "Cafe chat"
        assert session["turn_count"] == 0
        assert session["local_only"] is True
        assert session["label"] == interpreter_service.LABEL
        assert "streaming" in session["note"].lower()
        assert (settings.home / "interpreter" / f"{session_id}.json").is_file()

        second = client.post("/api/interpreter/sessions", json={"source_language": "fr", "target_language": "de"})
        assert second.status_code == 201, second.text
        assert second.json()["source_language"] == "fr"
        assert second.json()["title"] == "French to German"

        listed = client.get("/api/interpreter/sessions")
        assert listed.status_code == 200, listed.text
        listed_body = listed.json()
        assert listed_body["local_only"] is True
        assert listed_body["label"] == interpreter_service.LABEL
        assert len(listed_body["sessions"]) == 2
        assert {item["id"] for item in listed_body["sessions"]} == {session_id, second.json()["id"]}

        fetched = client.get(f"/api/interpreter/sessions/{session_id}")
        assert fetched.status_code == 200
        assert fetched.json()["id"] == session_id
        assert client.get("/api/interpreter/sessions/it-000000000000").status_code == 404
        assert client.get("/api/interpreter/sessions/not-a-session").status_code == 404

        bad_source = client.post("/api/interpreter/sessions", json={"source_language": "klingon", "target_language": "es"})
        assert bad_source.status_code == 422
        assert "unsupported language" in bad_source.json()["detail"].lower()
        bad_target = client.post("/api/interpreter/sessions", json={"source_language": "en", "target_language": ""})
        assert bad_target.status_code == 422


def test_interpreter_translate_uses_mock_fallback_label_and_caps_turns(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        session_id = client.post("/api/interpreter/sessions", json={"source_language": "en", "target_language": "es"}).json()["id"]

        phrase = client.post(f"/api/interpreter/sessions/{session_id}/translate", json={"text": "  Hello  "})
        assert phrase.status_code == 200, phrase.text
        result = phrase.json()
        assert result["session_id"] == session_id
        assert result["turn_id"].startswith("tr-")
        assert result["text"] == "Hello"
        assert result["translation"] == "Hola"
        assert result["translated_text"] == "Hola"
        assert result["provider"] == "local-phrase"
        assert result["provider_label"] == "Local phrasebook fallback"
        assert result["fallback"] is True
        assert result["fallback_kind"] == "phrase"
        assert result["local_only"] is True
        assert "phrasebook fallback" in result["note"].lower()
        assert "not a full translator" in result["note"].lower()
        assert "offline mock" in result["note"].lower()
        assert "streaming" in result["note"].lower()
        assert result["streaming_worker_available"] is False
        assert result["turn_count"] == 1
        assert result["mode"] == "text-fallback"

        echo = client.post(
            f"/api/interpreter/sessions/{session_id}/translate",
            json={"text": "Where is the train station?"},
        )
        assert echo.status_code == 200, echo.text
        echo_body = echo.json()
        assert echo_body["translation"] == "[es] Where is the train station?"
        assert echo_body["provider"] == "local-echo"
        assert echo_body["fallback_kind"] == "echo"
        assert "not a real translation" in echo_body["note"].lower()
        assert echo_body["turn_count"] == 2

        saved = client.get(f"/api/interpreter/sessions/{session_id}").json()
        assert saved["turn_count"] == 2
        assert [item["text"] for item in saved["turns"]] == ["Hello", "Where is the train station?"]
        assert saved["turns"][0]["translation"] == "Hola"

        empty = client.post(f"/api/interpreter/sessions/{session_id}/translate", json={"text": "   "})
        assert empty.status_code == 422
        too_long = client.post(f"/api/interpreter/sessions/{session_id}/translate", json={"text": "a" * 4001})
        assert too_long.status_code == 422
        missing = client.post("/api/interpreter/sessions/it-000000000000/translate", json={"text": "Hello"})
        assert missing.status_code == 404
        bad_id = client.post("/api/interpreter/sessions/nope/translate", json={"text": "Hello"})
        assert bad_id.status_code == 404

        for index in range(interpreter_service.MAX_TURNS + 1):
            response = client.post(f"/api/interpreter/sessions/{session_id}/translate", json={"text": f"Hello {index}"})
            assert response.status_code == 200, response.text
        capped = client.get(f"/api/interpreter/sessions/{session_id}").json()
        assert capped["turn_count"] == interpreter_service.MAX_TURNS
        assert capped["turns"][0]["text"] == "Hello 1"
        assert capped["turns"][-1]["text"] == f"Hello {interpreter_service.MAX_TURNS}"


def test_interpreter_translate_uses_configured_llm_and_falls_back_honestly(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    fake = FakeLLM("Hola, amigo")
    app = create_app(settings)
    app.dependency_overrides[get_llm] = lambda: fake
    with TestClient(app) as client:
        session_id = client.post("/api/interpreter/sessions", json={"source_language": "en", "target_language": "es"}).json()["id"]
        response = client.post(f"/api/interpreter/sessions/{session_id}/translate", json={"text": "Hello friend"})
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["translation"] == "Hola, amigo"
        assert body["provider"] == "llm"
        assert body["provider_label"] == "Configured LLM translation"
        assert body["fallback"] is False
        assert body["fallback_kind"] == ""
        assert "configured non-mock llm" in body["note"].lower()
        assert fake.calls and fake.calls[0][0].role == "system"
        assert "Spanish" in fake.calls[0][0].content
        assert fake.calls[0][1].content == "Hello friend"

    failing_app = create_app(settings)
    failing_app.dependency_overrides[get_llm] = lambda: FailingLLM()
    with TestClient(failing_app) as client:
        session_id = client.post("/api/interpreter/sessions", json={"source_language": "en", "target_language": "es"}).json()["id"]
        response = client.post(f"/api/interpreter/sessions/{session_id}/translate", json={"text": "Hello friend"})
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["provider"] == "local-echo"
        assert body["translation"] == "[es] Hello friend"
        assert body["fallback"] is True
        assert "configured llm failed" in body["note"].lower()
        assert "provider down" in body["note"].lower()
        assert "not a real translation" in body["note"].lower()


# ---------------------------------------------------------------- Avatar 3D


def test_avatar3d_info_and_honest_422_without_sculpt_worker(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/avatar-3d/info")
        assert info.status_code == 200, info.text
        body = info.json()
        assert body["local_only"] is True
        assert body["worker_required"] is True
        assert body["available"] is False
        assert body["sculpt_available"] is False
        assert body["rigged_avatar_available"] is False
        assert body["needs_local_sculpt_worker"] is True
        assert body["needs_local_avatar3d_worker"] is True
        assert "triposr sculpt worker" in body["note"].lower()
        assert "viewer" in body["viewer_note"].lower()
        assert "rigged" in body["viewer_note"].lower()
        assert "no fake rig" in body["rigged_note"].lower()
        assert "GET /api/avatar-3d/models" in body["endpoints"]
        assert body["worker"]["sculpt"]["worker_sculpt_available"] is False
        assert body["worker"]["avatar3d"]["worker_avatar3d_available"] is False

        models = client.get("/api/avatar-3d/models")
        assert models.status_code == 200
        assert models.json()["models"] == []
        assert "rigged 3D" in models.json()["note"]

        portrait = client.post(
            "/api/avatar-3d/models",
            files={"image": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert portrait.status_code == 422
        detail = portrait.json()["detail"]
        assert "needs local TripoSR sculpt worker" in detail
        assert "no fake 3D model" in detail
        assert not (settings.home / "avatar-3d").exists()
        assert not (settings.home / "sculpt" / "gallery.json").exists()

        invalid = client.post(
            "/api/avatar-3d/models",
            files={"image": ("notes.txt", b"not an image", "image/png")},
        )
        assert invalid.status_code == 422
        assert "not a valid image" in invalid.json()["detail"].lower()
        empty = client.post(
            "/api/avatar-3d/models",
            files={"image": ("empty.png", b"", "image/png")},
        )
        assert empty.status_code == 422
        assert "upload a portrait photo" in empty.json()["detail"].lower()

        monkeypatch.setattr(
            avatar3d_service,
            "rigged_worker_status",
            lambda _settings: {
                "worker_configured": True,
                "worker_local": True,
                "worker_avatar3d_available": True,
                "worker_model": "fake-avatar3d",
                "worker_error": None,
            },
        )
        advertised = client.get("/api/avatar-3d/info").json()
        assert advertised["available"] is True
        assert advertised["rigged_avatar_available"] is True
        assert advertised["needs_local_avatar3d_worker"] is False
        assert "2.5d avatar animation heuristic" in advertised["note"].lower()
        assert "heuristic" in advertised["rigged_note"].lower()


def test_avatar3d_create_model_uses_sculpt_worker_and_stores_record(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    sculpt_record = {
        "id": "scl-20260115-100000-abc123",
        "mode": "model",
        "mode_title": "3D model (GLB)",
        "format": "glb",
        "media_type": "model/gltf-binary",
        "filename": "scl-20260115-100000-abc123.glb",
        "bytes": 4096,
        "width": 64,
        "height": 48,
        "frames": 1,
        "generator": "worker-model",
        "model": "triposr",
        "label": "AI-generated 3D",
        "note": "3D model generated locally by the worker sculpt model (TripoSR).",
        "created_at": "2026-01-15T10:00:00+00:00",
        "download_url": "/api/sculpt/models/scl-20260115-100000-abc123/file",
        "original_url": "/api/sculpt/models/scl-20260115-100000-abc123/original",
    }
    calls: list[dict[str, object]] = []

    def fake_sculpt_create(settings_arg: Settings, *, image_bytes: bytes, mode: str = "turntable") -> dict[str, object]:
        calls.append({"settings": settings_arg, "image_bytes": image_bytes, "mode": mode})
        return sculpt_record

    monkeypatch.setattr(
        avatar3d_service,
        "sculpt_worker_status",
        lambda _settings: {
            "worker_configured": True,
            "worker_local": True,
            "worker_sculpt_available": True,
            "worker_model": "triposr",
            "worker_error": None,
        },
    )
    monkeypatch.setattr(avatar3d_service.sculpt_service, "create_model", fake_sculpt_create)

    with TestClient(create_app(settings)) as client:
        info = client.get("/api/avatar-3d/info").json()
        assert info["sculpt_available"] is True
        assert info["static_glb_available"] is True
        assert info["fallback_available"] is True
        assert info["needs_local_sculpt_worker"] is False
        assert info["rigged_avatar_available"] is False

        created = client.post(
            "/api/avatar-3d/models",
            files={"image": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201, created.text
        record = created.json()
        assert record["id"].startswith("av3d-")
        assert record["format"] == "glb"
        assert record["label"] == "AI-generated 3D"
        assert record["local_only"] is True
        assert record["glb_url"] == sculpt_record["download_url"]
        assert record["download_url"] == sculpt_record["download_url"]
        assert record["preview_url"] == sculpt_record["original_url"]
        assert record["original_url"] == sculpt_record["original_url"]
        assert record["sculpt_model_id"] == sculpt_record["id"]
        assert record["rigged"] is False
        assert record["rigged_available"] is False
        assert "needs local avatar-3d worker" in record["rigged_note"].lower()
        assert "static 3d avatar glb" in record["note"].lower()
        assert calls and calls[0]["mode"] == "model"
        assert isinstance(calls[0]["image_bytes"], bytes) and calls[0]["image_bytes"][:8] == b"\x89PNG\r\n\x1a\n"
        stored_path = settings.home / "avatar-3d" / "models.json"
        assert stored_path.is_file()

        listed = client.get("/api/avatar-3d/models")
        assert listed.status_code == 200
        listed_body = listed.json()
        assert [item["id"] for item in listed_body["models"]] == [record["id"]]
        assert listed_body["local_only"] is True
        fetched = client.get(f"/api/avatar-3d/models/{record['id']}")
        assert fetched.status_code == 200
        assert fetched.json()["id"] == record["id"]
        assert client.get("/api/avatar-3d/models/av3d-000000000000").status_code == 404
        assert client.get("/api/avatar-3d/models/not-an-id").status_code == 404

        monkeypatch.setattr(
            avatar3d_service.sculpt_service,
            "create_model",
            lambda *_args, **_kwargs: {**sculpt_record, "format": "gif", "media_type": "image/gif"},
        )
        bad_worker = client.post(
            "/api/avatar-3d/models",
            files={"image": ("portrait.png", _png_bytes(), "image/png")},
        )
        assert bad_worker.status_code == 422
        assert "did not return a valid glb" in bad_worker.json()["detail"].lower()
        assert len(client.get("/api/avatar-3d/models").json()["models"]) == 1
