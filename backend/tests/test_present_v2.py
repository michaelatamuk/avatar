from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _client(tmp_path: Path) -> TestClient:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=False,
        _env_file=None,  # type: ignore[call-arg]
    )
    return TestClient(create_app(settings))


def _lyra(client: TestClient) -> str:
    persona_id = str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Lyra"))
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
    uploaded = client.post(
        f"/api/personas/{persona_id}/photo",
        files={"photo": ("face.png", png, "image/png")},
    )
    assert uploaded.status_code == 200, uploaded.text
    return persona_id


def _job(client: TestClient, persona_id: str, script: str = "Hello from the studio.") -> dict:
    created = client.post(
        "/api/presenter/jobs",
        json={
            "persona_id": persona_id,
            "title": "Episode clip",
            "script": script,
            "language": "en",
            "aspect": "16:9",
            "captions": "burned",
        },
    )
    assert created.status_code == 201, created.text
    return created.json()


def test_presenter_project_lifecycle_ordering_and_remove(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        persona_id = _lyra(client)
        first = _job(client, persona_id)
        second = _job(client, persona_id, "Second clip script.")
        created = client.post(
            "/api/presenter/projects",
            json={
                "persona_id": persona_id,
                "name": "Course launch",
                "settings": {"aspect": "16:9", "captions": "burned"},
                "job_ids": [first["id"]],
            },
        )
        assert created.status_code == 201, created.text
        project = created.json()
        project_id = project["id"]
        assert project["name"] == "Course launch"
        assert project["settings"]["aspect"] == "16:9"
        assert [clip["job_id"] for clip in project["clips"]] == [first["id"]]
        assert project["clips"][0]["order_index"] == 0
        assert project["clips"][0]["job"]["title"] == "Episode clip"

        added = client.post(
            f"/api/presenter/projects/{project_id}/clips", json={"job_id": second["id"]}
        )
        assert added.status_code == 201
        clips = added.json()["clips"]
        assert [clip["job_id"] for clip in clips] == [first["id"], second["id"]]
        assert [clip["order_index"] for clip in clips] == [0, 1]

        # Adding a duplicate is idempotent.
        duplicate = client.post(
            f"/api/presenter/projects/{project_id}/clips", json={"job_id": second["id"]}
        )
        assert len(duplicate.json()["clips"]) == 2

        renamed = client.patch(
            f"/api/presenter/projects/{project_id}",
            json={"name": "Launch series", "settings": {"aspect": "9:16"}},
        )
        assert renamed.status_code == 200
        assert renamed.json()["name"] == "Launch series"
        assert renamed.json()["settings"]["aspect"] == "9:16"

        listed = client.get(f"/api/presenter/projects?persona_id={persona_id}").json()
        assert any(item["id"] == project_id for item in listed)

        removed = client.delete(
            f"/api/presenter/projects/{project_id}/clips/{first['id']}"
        )
        assert removed.status_code == 200
        assert [clip["job_id"] for clip in removed.json()["clips"]] == [second["id"]]

        # A clip that does not exist (or belongs to another persona) cannot be added.
        mismatch = client.post(
            f"/api/presenter/projects/{project_id}/clips", json={"job_id": "missing-job"}
        )
        assert mismatch.status_code == 404

        assert client.delete(f"/api/presenter/projects/{project_id}").status_code == 204
        assert client.get(f"/api/presenter/projects/{project_id}").status_code == 404


def test_presenter_shows_crud_and_validation(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        persona_id = _lyra(client)
        created = client.post(
            "/api/presenter/shows",
            json={
                "persona_id": persona_id,
                "name": "Weekly watercolour tips",
                "template_id": "weekly-update",
                "voice_id": "default",
                "aspect": "9:16",
                "captions": "burned",
                "language": "en",
                "style": "neutral",
                "brand_enabled": True,
                "cadence_days": 7,
            },
        )
        assert created.status_code == 201, created.text
        show = created.json()
        assert show["name"] == "Weekly watercolour tips"
        assert show["template_id"] == "weekly-update"
        assert show["aspect"] == "9:16"
        assert show["cadence_days"] == 7
        assert show["brand_enabled"] is True

        patched = client.patch(
            f"/api/presenter/shows/{show['id']}",
            json={"name": "Weekly tips", "cadence_days": 14, "aspect": "16:9"},
        )
        assert patched.status_code == 200
        assert patched.json()["name"] == "Weekly tips"
        assert patched.json()["cadence_days"] == 14

        listed = client.get(f"/api/presenter/shows?persona_id={persona_id}").json()
        assert [item["id"] for item in listed] == [show["id"]]

        invalid = client.post(
            "/api/presenter/shows",
            json={"persona_id": persona_id, "name": "Bad cadence", "cadence_days": 90},
        )
        assert invalid.status_code == 422
        assert client.delete(f"/api/presenter/shows/{show['id']}").status_code == 204
        assert client.patch(f"/api/presenter/shows/{show['id']}", json={"name": "Gone"}).status_code == 404


def test_multi_aspect_variants_from_one_script(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        persona_id = _lyra(client)
        response = client.post(
            "/api/presenter/jobs/variants",
            json={
                "persona_id": persona_id,
                "title": "Launch note",
                "script": "One script, two frames.",
                "language": "en",
                "aspects": ["16:9", "9:16", "16:9"],
            },
        )
        assert response.status_code == 201, response.text
        jobs = response.json()
        assert len(jobs) == 2
        assert [job["aspect"] for job in jobs] == ["16:9", "9:16"]
        assert {job["script"] for job in jobs} == {"One script, two frames."}
        assert all("16:9" in job["title"] or "9:16" in job["title"] for job in jobs)

        invalid = client.post(
            "/api/presenter/jobs/variants",
            json={"persona_id": persona_id, "title": "Bad", "script": "Hi", "aspects": ["4:3"]},
        )
        assert invalid.status_code == 422
        empty = client.post(
            "/api/presenter/jobs/variants",
            json={"persona_id": persona_id, "title": "Bad", "script": "Hi", "aspects": []},
        )
        assert empty.status_code == 422
