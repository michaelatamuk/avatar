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


def test_storyboard_info_and_project_crud(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/storyboard/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["label"] == "AI-generated"
        assert [item["id"] for item in body["styles"]] == [
            "cinematic",
            "neon",
            "poster",
            "portrait",
            "watercolor",
        ]
        assert body["durations"] == [2, 3, 4, 5, 6, 8, 10, 12]

        created = client.post(
            "/api/storyboard/projects",
            json={
                "title": "The Lantern Road",
                "script": (
                    "Mara: The road is not safe tonight.\n"
                    "Wide shot of the foggy gate.\n"
                    "Captain Orin: Then we leave at dawn."
                ),
                "style": "neon",
            },
        )
        assert created.status_code == 201
        project = created.json()
        assert project["id"].startswith("sb-")
        assert project["title"] == "The Lantern Road"
        assert project["style"] == "neon"
        assert project["status"] == "draft"
        assert project["label"] == "AI-generated"
        assert "not applied" in project["note"].lower()
        panels = project["panels"]
        assert len(panels) == 3
        assert panels[0]["order"] == 1
        assert panels[0]["speaker"] == "Mara"
        assert panels[0]["dialogue"] == "The road is not safe tonight."
        assert panels[0]["prompt"].startswith("The Lantern Road:")
        assert panels[1]["speaker"] == ""
        assert panels[2]["speaker"] == "Captain Orin"
        assert all(panel["duration"] == 3 for panel in panels)

        listed = client.get("/api/storyboard/projects")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()["projects"]] == [project["id"]]
        fetched = client.get(f"/api/storyboard/projects/{project['id']}")
        assert fetched.status_code == 200
        assert fetched.json()["panels"][0]["id"] == panels[0]["id"]

        updated = client.put(
            f"/api/storyboard/projects/{project['id']}",
            json={"title": "The Lantern Road (cut)", "style": "watercolor"},
        )
        assert updated.status_code == 200
        assert updated.json()["title"] == "The Lantern Road (cut)"
        assert updated.json()["style"] == "watercolor"

        assert (
            client.put(
                f"/api/storyboard/projects/{project['id']}", json={"style": "voxel"}
            ).status_code
            == 422
        )
        assert client.post("/api/storyboard/projects", json={"title": "  "}).status_code == 422
        assert client.get("/api/storyboard/projects/sb-missing").status_code == 404
        assert client.delete(f"/api/storyboard/projects/{project['id']}").status_code == 204
        assert client.get(f"/api/storyboard/projects/{project['id']}").status_code == 404


def test_storyboard_panels_images_and_exports(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/storyboard/projects",
            json={
                "title": "Foggy Morning",
                "script": "A quiet street at dawn.\nA bell rings across the square.",
                "style": "poster",
            },
        )
        project = created.json()
        project_id = project["id"]
        first_panel = project["panels"][0]

        updated = client.put(
            f"/api/storyboard/projects/{project_id}/panels/{first_panel['id']}",
            json={
                "prompt": "A quiet street at dawn, soft fog",
                "speaker": "Narrator",
                "dialogue": "Nothing moved yet.",
                "duration": 5,
            },
        )
        assert updated.status_code == 200
        panel = updated.json()
        assert panel["prompt"] == "A quiet street at dawn, soft fog"
        assert panel["speaker"] == "Narrator"
        assert panel["dialogue"] == "Nothing moved yet."
        assert panel["duration"] == 5

        assert (
            client.put(
                f"/api/storyboard/projects/{project_id}/panels/{first_panel['id']}",
                json={"prompt": "   "},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/storyboard/projects/{project_id}/panels/{first_panel['id']}",
                json={"duration": 99},
            ).status_code
            == 422
        )

        generated = client.post(
            f"/api/storyboard/projects/{project_id}/panels/{first_panel['id']}/image"
        )
        assert generated.status_code == 200
        panel = generated.json()
        assert panel["image_id"].startswith("img-")
        assert panel["image_generator"] == "local-demo"
        assert panel["image_url"] == f"/api/imagine/images/{panel['image_id']}"
        assert client.get(panel["image_url"]).status_code == 200

        added = client.post(
            f"/api/storyboard/projects/{project_id}/panels",
            json={"prompt": "Close-up of the bell tower", "duration": 4},
        )
        assert added.status_code == 201
        assert added.json()["order"] == 3

        html = client.get(f"/api/storyboard/projects/{project_id}/export?format=html")
        assert html.status_code == 200
        assert html.headers["content-type"].startswith("text/html")
        assert "attachment" in html.headers["content-disposition"]
        document = html.text
        assert "<title>Foggy Morning - Storyboard</title>" in document
        assert "data:image/png;base64," in document
        assert "Narrator:" in document
        assert "AI-generated" in document
        assert "Close-up of the bell tower" in document

        pdf = client.get(f"/api/storyboard/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000

        json_export = client.get(f"/api/storyboard/projects/{project_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == project_id
        assert len(json_body["panels"]) >= 1
        csv_export = client.get(f"/api/storyboard/projects/{project_id}/export?format=csv")
        assert csv_export.status_code == 200
        assert csv_export.headers["content-type"].startswith("text/csv")
        assert "attachment" in csv_export.headers["content-disposition"]
        csv_lines = csv_export.text.strip().splitlines()
        assert csv_lines[0] == "order,duration,speaker,dialogue,prompt,image_generator"
        assert len(csv_lines) == len(json_body["panels"]) + 1
        assert csv_lines[1].startswith("1,")

        bad_format = client.get(f"/api/storyboard/projects/{project_id}/export?format=docx")
        assert bad_format.status_code == 422
        missing = client.get("/api/storyboard/projects/sb-missing/export")
        assert missing.status_code == 404

        assert (
            client.delete(
                f"/api/storyboard/projects/{project_id}/panels/{first_panel['id']}"
            ).status_code
            == 204
        )
        after = client.get(f"/api/storyboard/projects/{project_id}").json()
        assert [item["order"] for item in after["panels"]] == [1, 2]
        assert (
            client.delete(
                f"/api/storyboard/projects/{project_id}/panels/sbp-missing"
            ).status_code
            == 404
        )
