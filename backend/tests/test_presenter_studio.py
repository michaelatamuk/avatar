from __future__ import annotations

import time
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.models import PresenterScript, RenderJob


class FlakyVoice:
    def __init__(self) -> None:
        self.fail = True
        self.synth_calls: list[str] = []

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.synth_calls.append(text)
        return b"RIFFwav"

    def lipsync(self, *args: object) -> bytes:
        if self.fail:
            raise RuntimeError("gpu worker exploded")
        return b"\x00\x00\x00\x18ftypmp42video"


def _settings(tmp_path: Path) -> Settings:
    return Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=False,
        _env_file=None,  # type: ignore[call-arg]
    )


def _client(tmp_path: Path) -> tuple[TestClient, FlakyVoice]:
    voice = FlakyVoice()
    app = create_app(_settings(tmp_path), voice=voice)  # type: ignore[arg-type]
    return TestClient(app), voice


def _persona(client: TestClient, name: str = "Lyra") -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == name))


def _upload_photo(client: TestClient, persona_id: str) -> None:
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
    response = client.post(
        f"/api/personas/{persona_id}/photo",
        files={"photo": ("face.png", png, "image/png")},
    )
    assert response.status_code == 200


def _wait_job(client: TestClient, job_id: str, timeout: float = 5.0) -> dict[str, object]:
    deadline = time.time() + timeout
    current: dict[str, object] = {}
    while time.time() < deadline:
        current = client.get(f"/api/presenter/jobs/{job_id}").json()
        if current["status"] not in {"queued", "rendering"}:
            return current
        time.sleep(0.05)
    return current


def test_saved_script_library_crud_validation_and_audit(tmp_path: Path) -> None:
    client, _voice = _client(tmp_path)
    try:
        lyra = _persona(client, "Lyra")
        nova = _persona(client, "Nova")
        created = client.post(
            "/api/presenter/scripts",
            json={
                "persona_id": lyra,
                "title": "  Launch intro  ",
                "script": "  Hello everyone, today we launch the new solar dashboard.  ",
                "style": "Warm",
                "language": "en",
                "voice_id": "aiden",
            },
        )
        assert created.status_code == 201
        first = created.json()
        assert first["title"] == "Launch intro"
        assert first["script"] == "Hello everyone, today we launch the new solar dashboard."
        assert first["style"] == "warm"
        assert first["language"] == "en"
        assert first["voice_id"] == "aiden"

        untitled = client.post(
            "/api/presenter/scripts",
            json={
                "persona_id": lyra,
                "script": "One two three four five six seven eight nine ten",
                "style": "concise",
            },
        )
        assert untitled.status_code == 201
        assert untitled.json()["title"] == "One two three four five six seven eight"
        assert untitled.json()["language"] == "auto"
        assert untitled.json()["voice_id"] == "default"

        other = client.post(
            "/api/presenter/scripts",
            json={"persona_id": nova, "title": "Nova note", "script": "A note for Nova."},
        ).json()

        listed = client.get(f"/api/presenter/scripts?persona_id={lyra}").json()
        assert [item["title"] for item in listed] == [
            "One two three four five six seven eight",
            "Launch intro",
        ]
        all_scripts = client.get("/api/presenter/scripts").json()
        assert {item["id"] for item in all_scripts} == {
            first["id"],
            untitled.json()["id"],
            other["id"],
        }

        blank = client.post("/api/presenter/scripts", json={"persona_id": lyra, "script": "   "})
        assert blank.status_code == 422
        too_long = client.post(
            "/api/presenter/scripts", json={"persona_id": lyra, "script": "x" * 8001}
        )
        assert too_long.status_code == 422
        missing_persona = client.post(
            "/api/presenter/scripts", json={"persona_id": "missing", "script": "Hello"}
        )
        assert missing_persona.status_code == 404

        assert client.delete(f"/api/presenter/scripts/{first['id']}").status_code == 204
        assert client.delete(f"/api/presenter/scripts/{first['id']}").status_code == 404
        remaining = client.get(f"/api/presenter/scripts?persona_id={lyra}").json()
        assert len(remaining) == 1

        audit = client.get("/api/audit").json()
        events = [entry["event"] for entry in audit]
        assert "presenter_script_saved" in events
        assert "presenter_script_deleted" in events
        saved_event = next(
            entry
            for entry in audit
            if entry["event"] == "presenter_script_saved" and entry.get("script_id") == first["id"]
        )
        assert saved_event["characters"] == len(first["script"])
        assert "solar dashboard" not in str(audit)

        # Deleting a persona removes its saved scripts too.
        temp = client.post("/api/personas", json={"name": "Script temp", "mode": "presenter"})
        assert temp.status_code == 201
        temp_id = temp.json()["id"]
        assert (
            client.post(
                "/api/presenter/scripts",
                json={"persona_id": temp_id, "script": "Temporary saved script."},
            ).status_code
            == 201
        )
        assert client.delete(f"/api/personas/{temp_id}").status_code == 204
        assert client.get(f"/api/presenter/scripts?persona_id={temp_id}").json() == []
        session_factory = client.app.state.session_factory  # type: ignore[attr-defined]
        with session_factory() as db:
            assert (
                db.query(PresenterScript).filter(PresenterScript.persona_id == temp_id).count() == 0
            )
    finally:
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]
        client.close()


def test_retry_failed_job_atomic_publish_and_queue_guards(tmp_path: Path) -> None:
    client, voice = _client(tmp_path)
    try:
        persona_id = _persona(client)
        _upload_photo(client, persona_id)
        created = client.post(
            "/api/presenter/jobs",
            json={
                "persona_id": persona_id,
                "title": "Retry clip",
                "script": "Hello from the retry test.",
                "language": "en",
            },
        )
        assert created.status_code == 201
        job_id = created.json()["id"]
        failed = _wait_job(client, job_id)
        assert failed["status"] == "failed"
        assert "gpu worker exploded" in str(failed["error"])
        renders = tmp_path / "home" / "renders"
        assert not (renders / f"{job_id}.mp4").exists()
        if renders.exists():
            assert not any(entry.name.endswith(".tmp") for entry in renders.iterdir())
        assert client.get(f"/api/presenter/jobs/{job_id}/video").status_code == 409

        voice.fail = False
        retried = client.post(f"/api/presenter/jobs/{job_id}/retry")
        assert retried.status_code == 200
        assert retried.json()["status"] in {"queued", "rendering", "ready"}
        assert retried.json()["id"] == job_id
        ready = _wait_job(client, job_id)
        assert ready["status"] == "ready", ready
        assert ready["error"] is None
        assert (renders / f"{job_id}.mp4").is_file()
        assert not any(entry.name.endswith(".tmp") for entry in renders.iterdir())
        video = client.get(f"/api/presenter/jobs/{job_id}/video")
        assert video.status_code == 200
        assert video.content.startswith(b"\x00\x00\x00\x18ftypmp42video")
        assert b"uuidavatar-prov-v1" in video.content
        assert len(voice.synth_calls) == 2

        # A ready job can be re-rendered with retry as well.
        rerun = client.post(f"/api/presenter/jobs/{job_id}/retry")
        assert rerun.status_code == 200
        assert _wait_job(client, job_id)["status"] == "ready"

        assert client.post("/api/presenter/jobs/missing/retry").status_code == 404

        session_factory = client.app.state.session_factory  # type: ignore[attr-defined]
        with session_factory() as db:
            row = db.get(RenderJob, job_id)
            assert row is not None
            row.status = "queued"
            db.commit()
        already_queued = client.post(f"/api/presenter/jobs/{job_id}/retry")
        assert already_queued.status_code == 409
        assert "already queued" in already_queued.json()["detail"].lower()
        with session_factory() as db:
            row = db.get(RenderJob, job_id)
            assert row is not None
            row.status = "rendering"
            db.commit()
        rendering = client.post(f"/api/presenter/jobs/{job_id}/retry")
        assert rendering.status_code == 409
        assert "rendering right now" in rendering.json()["detail"].lower()
        with session_factory() as db:
            row = db.get(RenderJob, job_id)
            assert row is not None
            row.status = "failed"
            db.commit()

        audit = client.get("/api/audit").json()
        retried_events = [entry for entry in audit if entry["event"] == "presenter_job_retried"]
        assert retried_events
        assert retried_events[0]["job_id"] == job_id
        assert "Retry clip" not in str(retried_events[0])
    finally:
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]
        client.close()
