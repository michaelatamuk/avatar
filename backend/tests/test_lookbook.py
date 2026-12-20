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


def test_lookbook_project_looks_images_and_export(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/lookbook/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["try_on_available"] is False
        assert "try-on" in body["note"].lower()

        created = client.post(
            "/api/lookbook/projects",
            json={
                "title": "Autumn Notes",
                "season": "FW 2026",
                "intro": "A quiet editorial lookbook.",
                "style": "cinematic",
            },
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project_id.startswith("lb-")
        assert project["label"] == "Local lookbook"
        assert "try-on" in project["note"].lower()
        assert project["looks"] == []

        look = client.post(
            f"/api/lookbook/projects/{project_id}/looks",
            json={
                "title": "Coat and scarf",
                "caption": "Layered wool for a cold morning.",
                "pieces": "wool coat, cashmere scarf, leather boots",
                "prompt": "Editorial photo of a model in a long wool coat and scarf on a foggy street",
            },
        )
        assert look.status_code == 201
        look_body = look.json()
        assert look_body["id"].startswith("lbl-")
        assert look_body["order"] == 1
        assert look_body["pieces"].startswith("wool coat")
        second = client.post(
            f"/api/lookbook/projects/{project_id}/looks",
            json={"title": "Evening knit"},
        )
        assert second.status_code == 201
        assert second.json()["order"] == 2
        assert (
            client.post(
                f"/api/lookbook/projects/{project_id}/looks", json={"title": " "}
            ).status_code
            == 422
        )

        generated = client.post(
            f"/api/lookbook/projects/{project_id}/looks/{look_body['id']}/image"
        )
        assert generated.status_code == 200
        look_body = generated.json()
        assert look_body["image_id"].startswith("img-")
        assert look_body["image_generator"] == "local-demo"
        assert look_body["image_url"] == f"/api/imagine/images/{look_body['image_id']}"
        assert client.get(look_body["image_url"]).status_code == 200

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "Autumn Notes" in document
        assert "FW 2026" in document
        assert "Coat and scarf" in document
        assert "AI-generated illustration" in document
        assert "data:image/png;base64," in document
        assert "Garment try-on is not applied yet" in document
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        pdf = client.get(f"/api/lookbook/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/lookbook/projects/{project_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == project_id
        assert len(json_body["looks"]) == 2
        assert (
            client.get(f"/api/lookbook/projects/{project_id}/export?format=docx").status_code
            == 422
        )

        edited_book = client.put(
            f"/api/lookbook/projects/{project_id}",
            json={
                "title": "Autumn Lanterns",
                "season": "Autumn/Winter",
                "intro": "An evening capsule.",
                "style": "neon",
            },
        )
        assert edited_book.status_code == 200
        edited_body = edited_book.json()
        assert edited_body["title"] == "Autumn Lanterns"
        assert edited_body["season"] == "Autumn/Winter"
        assert edited_body["intro"] == "An evening capsule."
        assert edited_body["style"] == "neon"
        assert len(edited_body["looks"]) == 2
        assert "Autumn Lanterns" in client.get(project["page_url"]).text
        assert client.put(f"/api/lookbook/projects/{project_id}", json={"title": " "}).status_code == 422
        assert (
            client.put(f"/api/lookbook/projects/{project_id}", json={"style": "voxel"}).status_code
            == 422
        )
        assert client.put("/api/lookbook/projects/lb-missing", json={"title": "X"}).status_code == 404

        edited_look = client.put(
            f"/api/lookbook/projects/{project_id}/looks/{look_body['id']}",
            json={
                "title": "Coat and hat",
                "caption": "Evening fit",
                "pieces": "wool coat, felt hat",
                "prompt": "Editorial photo of a wool coat and felt hat",
            },
        )
        assert edited_look.status_code == 200
        look_json = edited_look.json()
        assert look_json["title"] == "Coat and hat"
        assert look_json["caption"] == "Evening fit"
        assert look_json["pieces"] == "wool coat, felt hat"
        assert look_json["prompt"] == "Editorial photo of a wool coat and felt hat"
        assert (
            client.put(
                f"/api/lookbook/projects/{project_id}/looks/{look_body['id']}",
                json={"title": " "},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/lookbook/projects/{project_id}/looks/{look_body['id']}",
                json={"prompt": "  "},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/lookbook/projects/{project_id}/looks/lbl-missing",
                json={"title": "X"},
            ).status_code
            == 404
        )

        listed = client.get("/api/lookbook/projects")
        assert [item["id"] for item in listed.json()["projects"]] == [project_id]
        assert client.get("/api/lookbook/projects/lb-missing").status_code == 404
        assert client.post("/api/lookbook/projects", json={"title": " "}).status_code == 422
        assert (
            client.post("/api/lookbook/projects", json={"title": "X", "style": "voxel"}).status_code
            == 422
        )
        assert (
            client.delete(
                f"/api/lookbook/projects/{project_id}/looks/{look_body['id']}"
            ).status_code
            == 204
        )
        after = client.get(f"/api/lookbook/projects/{project_id}").json()
        assert [item["order"] for item in after["looks"]] == [1]
        assert client.delete(f"/api/lookbook/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404
