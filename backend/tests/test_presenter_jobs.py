from __future__ import annotations

import time
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


class FakeVideoVoice:
    def __init__(self) -> None:
        self.calls: list[str] = []

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.calls.append(text)
        return b"RIFFwav"

    def lipsync(self, *args: object) -> bytes:
        return b"\x00\x00\x00\x18ftypmp42video"


def _client(tmp_path: Path) -> tuple[TestClient, FakeVideoVoice]:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    voice = FakeVideoVoice()
    app = create_app(settings, voice=voice)  # type: ignore[arg-type]
    return TestClient(app), voice


def _persona_with_photo(client: TestClient) -> str:
    persona = client.get("/api/personas").json()[0]
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
    uploaded = client.post(
        f"/api/personas/{persona['id']}/photo",
        files={"photo": ("face.png", png, "image/png")},
    )
    assert uploaded.status_code == 200
    return str(persona["id"])


def test_presenter_styles_and_subtitles(client: TestClient) -> None:
    styles = client.get("/api/presenter/styles").json()["styles"]
    ids = {item["id"] for item in styles}
    assert {
        "neutral",
        "warm",
        "professional",
        "energetic",
        "storytelling",
        "explainer",
        "concise",
    } <= ids

    draft = client.post(
        "/api/presenter/draft",
        json={
            "persona_id": client.get("/api/personas").json()[0]["id"],
            "brief": "Hi",
            "style": "warm",
        },
    )
    assert draft.status_code == 200

    srt = client.post(
        "/api/presenter/subtitles",
        json={
            "script": "Hello there. This is a short demo! It has three sentences.",
            "format": "srt",
        },
    )
    assert srt.status_code == 200
    assert srt.headers["content-type"].startswith("application/x-subrip")
    assert "1\n00:00:00,000 --> " in srt.text
    assert "Hello there." in srt.text
    assert "three sentences." in srt.text
    assert "attachment" in srt.headers["content-disposition"]

    vtt = client.post(
        "/api/presenter/subtitles",
        json={"script": "Hello there. This is a short demo!", "format": "vtt"},
    )
    assert vtt.status_code == 200
    assert vtt.headers["content-type"].startswith("text/vtt")
    assert vtt.text.startswith("WEBVTT")
    assert "-->" in vtt.text and "," not in vtt.text.split("-->")[0]


def test_presenter_job_queue_renders_and_downloads(tmp_path: Path) -> None:
    client, voice = _client(tmp_path)
    try:
        persona_id = _persona_with_photo(client)
        created = client.post(
            "/api/presenter/jobs",
            json={
                "persona_id": persona_id,
                "title": "Launch clip",
                "script": "Hello from the queue.",
                "language": "en",
            },
        )
        assert created.status_code == 201
        job = created.json()
        assert job["status"] in {"queued", "rendering", "ready"}

        deadline = time.time() + 5
        current = job
        while current["status"] in {"queued", "rendering"} and time.time() < deadline:
            time.sleep(0.05)
            current = client.get(f"/api/presenter/jobs/{job['id']}").json()
        assert current["status"] == "ready", current
        assert current["video_url"] == f"/api/presenter/jobs/{job['id']}/video"
        assert voice.calls == ["Hello from the queue."]

        video = client.get(current["video_url"])
        assert video.status_code == 200
        assert video.headers["content-type"].startswith("video/mp4")
        assert video.content.startswith(b"\x00\x00\x00\x18ftypmp42video")

        listed = client.get(f"/api/presenter/jobs?persona_id={persona_id}").json()
        assert any(item["id"] == job["id"] for item in listed)

        deleted = client.delete(f"/api/presenter/jobs/{job['id']}")
        assert deleted.status_code == 204
        assert client.get(f"/api/presenter/jobs/{job['id']}").status_code == 404
        assert not (tmp_path / "home" / "renders" / f"{job['id']}.mp4").exists()
    finally:
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]
        client.close()


def test_presenter_batch_jobs(tmp_path: Path) -> None:
    client, voice = _client(tmp_path)
    try:
        persona_id = _persona_with_photo(client)
        batch = client.post(
            "/api/presenter/jobs/batch",
            json={
                "persona_id": persona_id,
                "items": [
                    {"title": "Intro", "script": "First clip."},
                    {"title": "Outro", "script": "Second clip."},
                ],
            },
        )
        assert batch.status_code == 201
        jobs = batch.json()
        assert len(jobs) == 2
        deadline = time.time() + 5
        statuses: list[str] = []
        while time.time() < deadline:
            statuses = [
                client.get(f"/api/presenter/jobs/{item['id']}").json()["status"] for item in jobs
            ]
            if all(status == "ready" for status in statuses):
                break
            time.sleep(0.05)
        assert statuses == ["ready", "ready"]
        assert voice.calls == ["First clip.", "Second clip."]

        too_many = client.post(
            "/api/presenter/jobs/batch",
            json={
                "persona_id": persona_id,
                "items": [{"title": "x", "script": "y"}] * 11,
            },
        )
        assert too_many.status_code == 422
    finally:
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]
        client.close()


def test_render_job_requires_photo(client: TestClient) -> None:
    persona = client.get("/api/personas").json()[0]
    response = client.post(
        "/api/presenter/jobs", json={"persona_id": persona["id"], "script": "Hello"}
    )
    assert response.status_code == 400
    assert "photo" in response.json()["detail"].lower()
