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


def test_visual_novel_project_scenes_image_and_playable_export(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/visual-novel/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["branching_available"] is False
        assert "not applied" in body["note"]
        assert [item["id"] for item in body["styles"]] == [
            "watercolor",
            "cinematic",
            "neon",
            "poster",
            "portrait",
        ]

        created = client.post(
            "/api/visual-novel/projects",
            json={"title": "The Lantern Road", "premise": "A short illustrated journey.", "style": "watercolor"},
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project["id"].startswith("vn-")
        assert project["label"] == "Illustrated story"
        assert "branching choices are not applied" in project["note"].lower()
        assert project["scenes"] == []

        scene = client.post(
            f"/api/visual-novel/projects/{project_id}/scenes",
            json={
                "title": "The gate",
                "speaker": "Mara",
                "text": "The road is not safe tonight.",
                "prompt": "A foggy village gate at dawn",
            },
        )
        assert scene.status_code == 201
        scene_body = scene.json()
        assert scene_body["id"].startswith("vns-")
        assert scene_body["order"] == 1
        assert scene_body["style"] == "watercolor"
        second = client.post(
            f"/api/visual-novel/projects/{project_id}/scenes",
            json={"title": "The bell", "text": "A bell rang across the square."},
        )
        assert second.status_code == 201
        assert second.json()["order"] == 2

        updated = client.put(
            f"/api/visual-novel/projects/{project_id}/scenes/{scene_body['id']}",
            json={"text": "The fog hid the old gate.", "style": "neon"},
        )
        assert updated.status_code == 200
        assert updated.json()["text"] == "The fog hid the old gate."
        assert updated.json()["style"] == "neon"
        assert (
            client.put(
                f"/api/visual-novel/projects/{project_id}/scenes/{scene_body['id']}",
                json={"prompt": "  "},
            ).status_code
            == 422
        )

        generated = client.post(
            f"/api/visual-novel/projects/{project_id}/scenes/{scene_body['id']}/image"
        )
        assert generated.status_code == 200
        scene_body = generated.json()
        assert scene_body["image_id"].startswith("img-")
        assert scene_body["image_generator"] == "local-demo"
        assert scene_body["image_url"] == f"/api/imagine/images/{scene_body['image_id']}"
        assert client.get(scene_body["image_url"]).status_code == 200

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "The Lantern Road" in document
        assert "The fog hid the old gate." in document
        assert "data:image/png;base64," in document
        assert "const story =" in document
        assert "Next" in document
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        pdf = client.get(f"/api/visual-novel/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        assert (
            client.get(f"/api/visual-novel/projects/{project_id}/export?format=docx").status_code
            == 422
        )

        assert client.delete(f"/api/visual-novel/projects/{project_id}/scenes/{scene_body['id']}").status_code == 204
        after = client.get(f"/api/visual-novel/projects/{project_id}").json()
        assert [item["order"] for item in after["scenes"]] == [1]
        missing_scene = client.post(
            f"/api/visual-novel/projects/{project_id}/scenes/vns-missing/image"
        )
        assert missing_scene.status_code == 404
        assert client.delete(f"/api/visual-novel/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404
        assert client.get("/api/visual-novel/projects/vn-missing").status_code == 404
        assert client.post("/api/visual-novel/projects", json={"title": " "}).status_code == 422
        assert client.post("/api/visual-novel/projects", json={"title": "X", "style": "voxel"}).status_code == 422
