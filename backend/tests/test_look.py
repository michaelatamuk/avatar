from __future__ import annotations

import base64
import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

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


def _png_bytes(
    color: tuple[int, int, int] = (200, 40, 40), size: tuple[int, int] = (80, 60)
) -> bytes:
    image = Image.new("RGB", size, color)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_look_info_is_local_only(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.get("/api/look/info")
        assert response.status_code == 200
        body = response.json()
        assert body["local_only"] is True
        assert body["label"] == "AI-generated answer"
        assert body["worker"]["worker_configured"] is False
        assert body["worker"]["worker_vision_available"] is False
        assert body["local_endpoint"] is False
        assert "local" in body["note"].lower()


def test_look_asks_lists_serves_and_deletes_session(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/look/sessions",
            data={"question": "What colors stand out in this picture?"},
            files={"image": ("square.png", _png_bytes((210, 40, 40), (120, 80)), "image/png")},
        )
        assert created.status_code == 201
        session = created.json()
        assert session["id"].startswith("look-")
        assert session["question"] == "What colors stand out in this picture?"
        assert session["label"] == "AI-generated answer"
        assert session["source"] == "local-demo"
        assert session["model"] == "local-demo"
        assert "red" in session["answer"].lower()
        assert "landscape" in session["answer"].lower()
        assert session["width"] == 120
        assert session["height"] == 80
        assert session["image_url"] == f"/api/look/sessions/{session['id']}/image"

        listed = client.get("/api/look/sessions")
        assert listed.status_code == 200
        assert listed.json()["sessions"][0]["id"] == session["id"]

        image = client.get(session["image_url"])
        assert image.status_code == 200
        assert image.headers["content-type"] == "image/png"
        assert image.content.startswith(b"\x89PNG")

        read_answer = client.post(
            "/api/look/sessions",
            data={"question": "Can you read the text on the sign?"},
            files={"image": ("photo.png", _png_bytes((40, 90, 200), (64, 64)), "image/png")},
        )
        assert read_answer.status_code == 201
        assert "cannot read" in read_answer.json()["answer"].lower()
        assert "square" in read_answer.json()["answer"].lower()

        deleted = client.delete(f"/api/look/sessions/{session['id']}")
        assert deleted.status_code == 204
        assert client.get(session["image_url"]).status_code == 404
        assert client.delete(f"/api/look/sessions/{session['id']}").status_code == 404
        remaining = client.get("/api/look/sessions").json()["sessions"]
        assert all(item["id"] != session["id"] for item in remaining)


def test_look_uses_persona_photo_and_validates_inputs(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        persona = client.post("/api/personas", json={"name": "Nova", "mode": "companion"})
        assert persona.status_code == 201
        persona_id = persona.json()["id"]
        without_photo = client.post(
            "/api/look/sessions", data={"question": "What is this?", "persona_id": persona_id}
        )
        assert without_photo.status_code == 422

        photo = client.post(
            f"/api/personas/{persona_id}/photo",
            files={"photo": ("nova.png", _png_bytes((40, 170, 80), (70, 90)), "image/png")},
        )
        assert photo.status_code == 200

        with_persona = client.post(
            "/api/look/sessions",
            data={"question": "Describe this picture", "persona_id": persona_id},
        )
        assert with_persona.status_code == 201
        body = with_persona.json()
        assert body["persona_id"] == persona_id
        assert body["persona_name"] == "Nova"
        assert "portrait" in body["answer"].lower()
        assert "I'm Nova." in body["answer"]

        assert (
            client.post(
                "/api/look/sessions",
                data={"question": "   "},
                files={"image": ("p.png", _png_bytes(), "image/png")},
            ).status_code
            == 422
        )
        bad_type = client.post(
            "/api/look/sessions",
            data={"question": "What is this?"},
            files={"image": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 422
        bad_bytes = client.post(
            "/api/look/sessions",
            data={"question": "What is this?"},
            files={"image": ("broken.png", b"not-an-image", "image/png")},
        )
        assert bad_bytes.status_code == 422


def test_look_uses_local_loopback_vision_endpoint(tmp_path: Path, monkeypatch) -> None:
    captured: dict[str, object] = {}

    class FakeResponse:
        status_code = 200

        def json(self) -> dict[str, object]:
            return {
                "choices": [
                    {"message": {"content": "A small red square on a pale background."}}
                ]
            }

    class FakeClient:
        def __init__(self, *args: object, **kwargs: object) -> None:
            pass

        def __enter__(self) -> FakeClient:
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def post(self, url: str, json: dict[str, object], headers: dict[str, str]) -> FakeResponse:
            captured["url"] = url
            captured["json"] = json
            captured["headers"] = headers
            return FakeResponse()

    monkeypatch.setattr("avatar.services.local_worker.httpx.Client", FakeClient)
    monkeypatch.setattr("avatar.services.look.httpx.Client", FakeClient)
    settings = _settings(
        tmp_path,
        vision_model="qwen2.5vl:7b",
        vision_base_url="http://127.0.0.1:11434/v1",
    )
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/look/info")
        assert info.status_code == 200
        assert info.json()["local_endpoint"] is True
        assert info.json()["local_model"] == "qwen2.5vl:7b"

        persona = client.post(
            "/api/personas",
            json={
                "name": "Nova",
                "mode": "companion",
                "tagline": "Friendly companion",
                "role_label": "Companion",
                "purpose": "Keep the user company and notice fun details.",
            },
        )
        assert persona.status_code == 201
        persona_id = persona.json()["id"]

        created = client.post(
            "/api/look/sessions",
            data={"question": "What is in the picture?", "persona_id": persona_id},
            files={"image": ("red.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201
        body = created.json()
        assert body["source"] == "local-vision"
        assert body["model"] == "qwen2.5vl:7b"
        assert body["answer"] == "A small red square on a pale background."
        assert body["persona_id"] == persona_id
        assert body["persona_name"] == "Nova"
        assert captured["url"] == "http://127.0.0.1:11434/v1/chat/completions"
        payload = captured["json"]
        assert isinstance(payload, dict)
        messages = payload["messages"]
        assert isinstance(messages, list)
        assert "You are Nova" in messages[0]["content"]
        assert "Friendly companion" in messages[0]["content"]
        image_part = messages[1]["content"][1]
        assert image_part["image_url"]["url"].startswith("data:image/png;base64,")
        decoded = base64.b64decode(image_part["image_url"]["url"].split(",", 1)[1])
        assert decoded.startswith(b"\x89PNG")


def test_look_ignores_non_local_vision_endpoint(tmp_path: Path, monkeypatch) -> None:
    def no_network(*args: object, **kwargs: object) -> None:
        raise AssertionError("Look must not contact a non-local vision endpoint")

    monkeypatch.setattr("avatar.services.local_worker.httpx.Client", no_network)
    monkeypatch.setattr("avatar.services.look.httpx.Client", no_network)
    settings = _settings(
        tmp_path,
        vision_model="gpt-4o-mini",
        vision_base_url="https://api.example.com/v1",
        llm_base_url="https://api.example.com/v1",
    )
    with TestClient(create_app(settings)) as client:
        info = client.get("/api/look/info")
        assert info.status_code == 200
        assert info.json()["local_only"] is True
        assert info.json()["local_endpoint"] is False

        created = client.post(
            "/api/look/sessions",
            data={"question": "Describe this picture"},
            files={"image": ("photo.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201
        assert created.json()["source"] == "local-demo"


def test_look_separates_looking_persona_from_picture_source(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        nova = client.post("/api/personas", json={"name": "Nova", "mode": "companion"})
        assert nova.status_code == 201
        nova_id = nova.json()["id"]
        photo = client.post(
            f"/api/personas/{nova_id}/photo",
            files={"photo": ("nova.png", _png_bytes((40, 170, 80), (70, 90)), "image/png")},
        )
        assert photo.status_code == 200
        vera = client.post(
            "/api/personas",
            json={
                "name": "Vera",
                "mode": "coach",
                "tagline": "Speaking coach",
                "role_label": "Speaking coach",
                "purpose": "Help people prepare for hard conversations.",
            },
        )
        assert vera.status_code == 201
        vera_id = vera.json()["id"]

        created = client.post(
            "/api/look/sessions",
            data={
                "question": "What is this?",
                "persona_id": vera_id,
                "picture_persona_id": nova_id,
            },
        )
        assert created.status_code == 201
        body = created.json()
        assert body["persona_id"] == vera_id
        assert body["persona_name"] == "Vera"
        assert body["source"] == "local-demo"
        assert body["width"] == 70
        assert body["height"] == 90
        assert "I'm Vera." in body["answer"]
        assert "Let's look at this together." in body["answer"]


def test_look_video_sessions_sample_frames_and_serve_video(tmp_path: Path, monkeypatch) -> None:
    frames = [Image.new("RGB", (48, 32), (200, 60, 60)) for _ in range(3)]
    monkeypatch.setattr(
        "avatar.services.look._extract_video_frames", lambda *args, **kwargs: frames
    )
    with TestClient(create_app(_settings(tmp_path))) as client:
        persona = client.post(
            "/api/personas",
            json={"name": "Nova", "mode": "companion", "tagline": "Friendly companion"},
        )
        assert persona.status_code == 201
        created = client.post(
            "/api/look/videos",
            data={"question": "What is in this video?", "persona_id": persona.json()["id"]},
            files={"video": ("clip.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        assert created.status_code == 201
        body = created.json()
        assert body["kind"] == "video"
        assert body["source"] == "local-demo"
        assert body["persona_name"] == "Nova"
        assert "I'm Nova." in body["answer"]
        assert "sampled 3 frame(s)" in body["answer"]
        assert body["width"] == 48
        assert body["height"] == 32
        assert body["image_url"] == ""
        assert body["video_url"] == f"/api/look/sessions/{body['id']}/video"

        video = client.get(body["video_url"])
        assert video.status_code == 200
        assert video.headers["content-type"] == "video/mp4"
        assert video.content == b"fake-mp4-bytes"
        assert client.get("/api/look/sessions").json()["sessions"][0]["id"] == body["id"]

        bad_type = client.post(
            "/api/look/videos",
            data={"question": "What is this?"},
            files={"video": ("clip.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 422
        empty_question = client.post(
            "/api/look/videos",
            data={"question": "   "},
            files={"video": ("clip.mp4", b"fake", "video/mp4")},
        )
        assert empty_question.status_code == 422

        assert client.delete(f"/api/look/sessions/{body['id']}").status_code == 204
        assert client.get(body["video_url"]).status_code == 404


def test_look_video_without_frames_is_honest(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr("avatar.services.look._extract_video_frames", lambda *args, **kwargs: [])
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/look/videos",
            data={"question": "Describe the video"},
            files={"video": ("clip.webm", b"fake-webm", "video/webm")},
        )
        assert created.status_code == 201
        body = created.json()
        assert body["kind"] == "video"
        assert "cannot inspect video" in body["answer"]
        assert "ffmpeg" in body["note"]
