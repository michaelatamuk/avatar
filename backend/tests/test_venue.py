from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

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


def test_venue_project_spots_images_and_walkthrough_export(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/venue/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["viewer_360_available"] is False
        assert "not applied" in body["note"]

        created = client.post(
            "/api/venue/projects",
            json={
                "title": "Lantern Hall",
                "place": "Ground floor gallery",
                "intro": "A short guided walkthrough.",
                "access_note": "Step-free entrance on the east side.",
                "style": "cinematic",
            },
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project_id.startswith("ven-")
        assert project["label"] == "Local venue walkthrough"
        assert "not applied" in project["note"]
        assert project["spots"] == []

        spot = client.post(
            f"/api/venue/projects/{project_id}/spots",
            json={
                "title": "Entrance",
                "caption": "Paper lanterns hang above the doorway.",
                "prompt": "Wide view of a gallery entrance with paper lanterns",
            },
        )
        assert spot.status_code == 201
        spot_body = spot.json()
        assert spot_body["id"].startswith("vsp-")
        assert spot_body["order"] == 1
        second = client.post(
            f"/api/venue/projects/{project_id}/spots",
            json={"title": "Main room", "caption": "A long wooden table."},
        )
        assert second.status_code == 201
        assert second.json()["order"] == 2
        assert (
            client.post(
                f"/api/venue/projects/{project_id}/spots", json={"title": " "}
            ).status_code
            == 422
        )

        generated = client.post(
            f"/api/venue/projects/{project_id}/spots/{spot_body['id']}/image"
        )
        assert generated.status_code == 200
        spot_body = generated.json()
        assert spot_body["image_id"].startswith("img-")
        assert spot_body["image_generator"] == "local-demo"
        assert spot_body["image_url"] == f"/api/imagine/images/{spot_body['image_id']}"
        assert client.get(spot_body["image_url"]).status_code == 200

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "Lantern Hall" in document
        assert "Step-free entrance on the east side." in document
        assert "data:image/png;base64," in document
        assert "const spots =" in document
        assert "Accessible text version" in document
        assert "VR viewer are not applied yet" in document
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        assert client.get(f"/api/venue/projects/{project_id}/export?format=pdf").status_code == 422

        listed = client.get("/api/venue/projects")
        assert [item["id"] for item in listed.json()["projects"]] == [project_id]
        assert client.get("/api/venue/projects/ven-missing").status_code == 404
        assert client.post("/api/venue/projects", json={"title": " "}).status_code == 422
        assert (
            client.post("/api/venue/projects", json={"title": "X", "style": "voxel"}).status_code
            == 422
        )
        assert (
            client.delete(
                f"/api/venue/projects/{project_id}/spots/{spot_body['id']}"
            ).status_code
            == 204
        )
        after = client.get(f"/api/venue/projects/{project_id}").json()
        assert [item["order"] for item in after["spots"]] == [1]
        assert client.delete(f"/api/venue/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404
