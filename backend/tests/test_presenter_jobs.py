from __future__ import annotations

import time
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


class FakeVideoVoice:
    def __init__(self) -> None:
        self.calls: list[str] = []
        self.lipsync_kwargs: list[dict[str, object]] = []

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.calls.append(text)
        return b"RIFFwav"

    def lipsync(self, *args: object, **kwargs: object) -> bytes:
        self.lipsync_kwargs.append(dict(kwargs))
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


def test_presenter_jobs_forward_aspect_ratio_and_record_it_in_manifest(tmp_path: Path) -> None:
    from avatar.services.provenance import extract_manifest_from_mp4

    client, voice = _client(tmp_path)
    try:
        persona_id = _persona_with_photo(client)
        created = client.post(
            "/api/presenter/jobs",
            json={
                "persona_id": persona_id,
                "title": "Vertical clip",
                "script": "Hello in vertical video.",
                "language": "en",
                "aspect": "9:16",
            },
        )
        assert created.status_code == 201
        job = created.json()
        assert job["aspect"] == "9:16"
        deadline = time.time() + 5
        current = job
        while current["status"] in {"queued", "rendering"} and time.time() < deadline:
            time.sleep(0.05)
            current = client.get(f"/api/presenter/jobs/{job['id']}").json()
        assert current["status"] == "ready"
        assert current["aspect"] == "9:16"
        assert voice.lipsync_kwargs[-1].get("aspect") == "9:16"
        video = client.get(current["video_url"])
        extracted = extract_manifest_from_mp4(video.content)
        assert extracted is not None
        manifest = extracted[0]
        assert manifest["render"]["aspect"] == "9:16"
        assert manifest["content"]["aspect"] == "9:16"

        # Default original framing does not send an aspect kwarg to the worker.
        default = client.post(
            "/api/presenter/jobs",
            json={"persona_id": persona_id, "script": "Hello default framing."},
        ).json()
        assert default["aspect"] == "original"
        deadline = time.time() + 5
        while time.time() < deadline:
            if client.get(f"/api/presenter/jobs/{default['id']}").json()["status"] == "ready":
                break
            time.sleep(0.05)
        assert "aspect" not in voice.lipsync_kwargs[-1]

        # Batch items can mix aspect ratios.
        batch = client.post(
            "/api/presenter/jobs/batch",
            json={
                "persona_id": persona_id,
                "items": [
                    {"title": "Wide", "script": "Wide batch clip.", "aspect": "16:9"},
                    {"title": "Square", "script": "Original batch clip.", "aspect": "original"},
                ],
            },
        )
        assert batch.status_code == 201
        batch_ids = [item["id"] for item in batch.json()]
        deadline = time.time() + 5
        statuses: list[str] = []
        while time.time() < deadline:
            statuses = [
                client.get(f"/api/presenter/jobs/{job_id}").json()["status"] for job_id in batch_ids
            ]
            if all(status == "ready" for status in statuses):
                break
            time.sleep(0.05)
        assert statuses == ["ready", "ready"]
        recent_aspects = [kwargs.get("aspect") for kwargs in voice.lipsync_kwargs[-2:]]
        assert recent_aspects == ["16:9", None]
        wide_video = client.get(f"/api/presenter/jobs/{batch_ids[0]}/video")
        wide_manifest = extract_manifest_from_mp4(wide_video.content)
        assert wide_manifest is not None and wide_manifest[0]["render"]["aspect"] == "16:9"

        invalid = client.post(
            "/api/presenter/jobs",
            json={"persona_id": persona_id, "script": "Bad aspect.", "aspect": "4:3"},
        )
        assert invalid.status_code == 422

        # Chat video replies accept an aspect too and record it in the manifest.
        reply = client.post(
            f"/api/personas/{persona_id}/video",
            json={"text": "Hello vertical reply.", "language": "en", "aspect": "16:9"},
        )
        assert reply.status_code == 200
        assert voice.lipsync_kwargs[-1].get("aspect") == "16:9"
        reply_manifest = extract_manifest_from_mp4(reply.content)
        assert reply_manifest is not None
        assert reply_manifest[0]["content"]["aspect"] == "16:9"
        bad_reply = client.post(
            f"/api/personas/{persona_id}/video",
            json={"text": "Hello.", "language": "en", "aspect": "21:9"},
        )
        assert bad_reply.status_code == 422
    finally:
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]
        client.close()


def test_voice_client_sends_aspect_only_when_not_original(tmp_path: Path) -> None:
    import httpx

    from avatar.services.voice import VoiceClient

    captured: list[bytes] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request.content)
        return httpx.Response(
            200, content=b"\x00\x00\x00\x18ftypmp42video", headers={"content-type": "video/mp4"}
        )

    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        worker_url="http://worker.test",
        _env_file=None,  # type: ignore[call-arg]
    )
    client = VoiceClient(settings, transport=httpx.MockTransport(handler))
    client.lipsync(
        b"png", "face.png", "image/png", b"wav", "speech.wav", "audio/wav", aspect="9:16"
    )
    assert b'name="aspect"' in captured[-1]
    assert b"9:16" in captured[-1]
    client.lipsync(b"png", "face.png", "image/png", b"wav", "speech.wav", "audio/wav")
    assert b'name="aspect"' not in captured[-1]


def test_presenter_jobs_burn_in_captions_and_record_in_manifest(tmp_path: Path) -> None:
    from avatar.services.provenance import extract_manifest_from_mp4

    client, voice = _client(tmp_path)
    try:
        persona_id = _persona_with_photo(client)
        script = (
            "Hello everyone. This clip has burned-in captions for accessibility. "
            "Each line is timed from the speech audio."
        )
        created = client.post(
            "/api/presenter/jobs",
            json={
                "persona_id": persona_id,
                "title": "Captioned clip",
                "script": script,
                "language": "en",
                "captions": "burned",
            },
        )
        assert created.status_code == 201
        job = created.json()
        assert job["captions"] == "burned"
        deadline = time.time() + 5
        current = job
        while current["status"] in {"queued", "rendering"} and time.time() < deadline:
            time.sleep(0.05)
            current = client.get(f"/api/presenter/jobs/{job['id']}").json()
        assert current["status"] == "ready"
        assert current["captions"] == "burned"
        cues = voice.lipsync_kwargs[-1].get("captions")
        assert isinstance(cues, list) and cues
        assert all(isinstance(cue, str) and len(cue) <= 44 for cue in cues)
        assert any("Hello everyone" in cue for cue in cues)
        video = client.get(current["video_url"])
        extracted = extract_manifest_from_mp4(video.content)
        assert extracted is not None
        manifest = extracted[0]
        assert manifest["render"]["captions"] == "burned"
        assert manifest["content"]["captions"] == "burned"

        default = client.post(
            "/api/presenter/jobs",
            json={"persona_id": persona_id, "script": "No captions here."},
        ).json()
        assert default["captions"] == "none"
        deadline = time.time() + 5
        while time.time() < deadline:
            if client.get(f"/api/presenter/jobs/{default['id']}").json()["status"] == "ready":
                break
            time.sleep(0.05)
        assert "captions" not in voice.lipsync_kwargs[-1]

        batch = client.post(
            "/api/presenter/jobs/batch",
            json={
                "persona_id": persona_id,
                "items": [
                    {
                        "title": "Captioned item",
                        "script": "First captioned line.",
                        "captions": "burned",
                    }
                ],
            },
        )
        assert batch.status_code == 201
        batch_id = batch.json()[0]["id"]
        deadline = time.time() + 5
        while time.time() < deadline:
            if client.get(f"/api/presenter/jobs/{batch_id}").json()["status"] == "ready":
                break
            time.sleep(0.05)
        assert isinstance(voice.lipsync_kwargs[-1].get("captions"), list)

        invalid = client.post(
            "/api/presenter/jobs",
            json={"persona_id": persona_id, "script": "Bad.", "captions": "sidecar"},
        )
        assert invalid.status_code == 422

        reply = client.post(
            f"/api/personas/{persona_id}/video",
            json={"text": "Hello captioned reply.", "language": "en", "captions": "burned"},
        )
        assert reply.status_code == 200
        assert isinstance(voice.lipsync_kwargs[-1].get("captions"), list)
        reply_manifest = extract_manifest_from_mp4(reply.content)
        assert reply_manifest is not None
        assert reply_manifest[0]["content"]["captions"] == "burned"
    finally:
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]
        client.close()


def test_voice_client_sends_captions_payload_only_when_present(tmp_path: Path) -> None:
    import httpx

    from avatar.services.voice import VoiceClient

    captured: list[bytes] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request.content)
        return httpx.Response(
            200, content=b"\x00\x00\x00\x18ftypmp42video", headers={"content-type": "video/mp4"}
        )

    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        worker_url="http://worker.test",
        _env_file=None,  # type: ignore[call-arg]
    )
    client = VoiceClient(settings, transport=httpx.MockTransport(handler))
    client.lipsync(
        b"png",
        "face.png",
        "image/png",
        b"wav",
        "speech.wav",
        "audio/wav",
        captions=["Hello", "World"],
    )
    assert b'name="captions"' in captured[-1]
    assert b"Hello" in captured[-1] and b"World" in captured[-1]
    client.lipsync(b"png", "face.png", "image/png", b"wav", "speech.wav", "audio/wav")
    assert b'name="captions"' not in captured[-1]
