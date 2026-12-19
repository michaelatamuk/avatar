from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


class FakeVoice:
    def synthesize(self, text: str, **kwargs: object) -> bytes:
        return b"RIFFwav"

    def lipsync(self, *args: object) -> bytes:
        return b"\x00\x00\x00\x18ftypmp42video"


def _conversation(client: TestClient) -> str:
    persona = client.get("/api/personas").json()[0]
    conversation = client.post("/api/conversations", json={"persona_id": persona["id"]}).json()
    sent = client.post(
        f"/api/conversations/{conversation['id']}/messages", json={"content": "Hello there"}
    )
    assert sent.status_code == 200
    return str(conversation["id"])


def test_conversation_share_link_lifecycle(client: TestClient) -> None:
    conversation_id = _conversation(client)
    created = client.post(
        "/api/shares",
        json={
            "resource_type": "conversation",
            "resource_id": conversation_id,
            "label": "Demo chat",
        },
    )
    assert created.status_code == 201
    share = created.json()
    assert share["url"] == f"/share/{share['token']}"
    assert share["protected"] is False

    read = client.get(f"/api/share/{share['token']}")
    assert read.status_code == 200
    body = read.json()
    assert body["kind"] == "conversation"
    assert body["label"] == "AI-generated content"
    assert body["label"]
    assert body["messages"][0]["content"] == "Hello there"
    assert len(body["messages"]) == 2

    listed = client.get(f"/api/shares?resource_id={conversation_id}").json()
    assert listed[0]["views"] == 1

    revoked = client.delete(f"/api/shares/{share['id']}")
    assert revoked.status_code == 204
    assert client.get(f"/api/share/{share['token']}").status_code == 404


def test_protected_share_with_expiry_and_view_limit(client: TestClient) -> None:
    conversation_id = _conversation(client)
    share = client.post(
        "/api/shares",
        json={
            "resource_type": "conversation",
            "resource_id": conversation_id,
            "password": "secret",
            "expires_hours": 24,
            "max_views": 2,
        },
    ).json()
    assert share["protected"] is True
    assert share["expires_at"]
    assert client.get(f"/api/share/{share['token']}").status_code == 401
    assert client.get(f"/api/share/{share['token']}?password=wrong").status_code == 403
    assert client.get(f"/api/share/{share['token']}?password=secret").status_code == 200
    assert client.get(f"/api/share/{share['token']}?password=secret").status_code == 200
    assert client.get(f"/api/share/{share['token']}?password=secret").status_code == 410

    unknown = client.post(
        "/api/shares", json={"resource_type": "conversation", "resource_id": "missing"}
    )
    assert unknown.status_code == 404


def test_render_share_serves_video(tmp_path: Path) -> None:
    import time

    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    app = create_app(settings, voice=FakeVoice())  # type: ignore[arg-type]
    with TestClient(app) as client:
        persona = client.get("/api/personas").json()[0]
        png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
        assert (
            client.post(
                f"/api/personas/{persona['id']}/photo",
                files={"photo": ("face.png", png, "image/png")},
            ).status_code
            == 200
        )
        job = client.post(
            "/api/presenter/jobs",
            json={"persona_id": persona["id"], "title": "Clip", "script": "Hello"},
        ).json()
        deadline = time.time() + 5
        while time.time() < deadline:
            if client.get(f"/api/presenter/jobs/{job['id']}").json()["status"] == "ready":
                break
            time.sleep(0.05)
        share = client.post(
            "/api/shares",
            json={"resource_type": "render", "resource_id": job["id"], "password": "pw"},
        ).json()
        assert client.get(f"/api/share/{share['token']}").status_code == 401
        meta = client.get(f"/api/share/{share['token']}?password=pw").json()
        assert meta["kind"] == "render"
        assert meta["video_url"] == f"/api/share/{share['token']}/video?password=pw"
        video = client.get(meta["video_url"])
        assert video.status_code == 200
        assert video.content.startswith(b"\x00\x00\x00\x18ftypmp42video")
        assert client.get(f"/api/share/{share['token']}/video").status_code == 401
        app.state.render_queue.stop()  # type: ignore[attr-defined]
