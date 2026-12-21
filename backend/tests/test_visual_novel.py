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
        assert body["branching_available"] is True
        assert "not applied" in body["note"]
        assert "choices" in body["note"].lower()
        assert [item["id"] for item in body["styles"]] == [
            "watercolor",
            "cinematic",
            "neon",
            "poster",
            "portrait",
        ]

        created = client.post(
            "/api/visual-novel/projects",
            json={
                "title": "The Lantern Road",
                "premise": "A short illustrated journey.",
                "style": "watercolor",
            },
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project["id"].startswith("vn-")
        assert project["label"] == "Illustrated story"
        assert "add choices" in project["note"].lower()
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
        second_id = second.json()["id"]
        assert scene_body["choices"] == []
        assert second.json()["choices"] == []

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

        branched = client.put(
            f"/api/visual-novel/projects/{project_id}/scenes/{scene_body['id']}",
            json={
                "choices": [
                    {"label": "Ring the bell", "target_scene_id": second_id},
                ]
            },
        )
        assert branched.status_code == 200
        choices = branched.json()["choices"]
        assert len(choices) == 1
        assert choices[0]["id"].startswith("vnc-")
        assert choices[0]["label"] == "Ring the bell"
        assert choices[0]["target_scene_id"] == second_id
        for bad_choices in (
            [{"label": "Loop", "target_scene_id": scene_body["id"]}],
            [{"label": "Missing", "target_scene_id": "vns-missing"}],
            [{"label": " ", "target_scene_id": second_id}],
            [
                {"label": "Same", "target_scene_id": second_id},
                {"label": "Same", "target_scene_id": second_id},
            ],
        ):
            assert (
                client.put(
                    f"/api/visual-novel/projects/{project_id}/scenes/{scene_body['id']}",
                    json={"choices": bad_choices},
                ).status_code
                == 422
            )

        generated = client.post(f"/api/visual-novel/projects/{project_id}/scenes/{scene_body['id']}/image")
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
        assert '"choices": [{"label": "Ring the bell", "target": 1}]' in document
        assert "scene.choices" in document
        assert "choose a path" in document
        assert "document.addEventListener('keydown'" in document
        assert "event.key === 'ArrowRight'" in document
        assert "/^[1-6]$/.test(event.key)" in document
        assert "number keys 1-6 pick a choice" in document
        assert "Branch flags and inventory are applied in this reader; synthetic voice acting can be generated locally with TTS and embedded here." in document
        assert "choiceAvailable" in document
        assert "renderStatus" in document
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        pdf = client.get(f"/api/visual-novel/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/visual-novel/projects/{project_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == project_id
        assert len(json_body["scenes"]) == 2
        assert json_body["scenes"][0]["choices"][0]["label"] == "Ring the bell"
        assert client.get(f"/api/visual-novel/projects/{project_id}/export?format=docx").status_code == 422

        back_to_gate = client.put(
            f"/api/visual-novel/projects/{project_id}/scenes/{second_id}",
            json={"choices": [{"label": "Back to gate", "target_scene_id": scene_body["id"]}]},
        )
        assert back_to_gate.status_code == 200
        assert len(back_to_gate.json()["choices"]) == 1
        assert client.delete(f"/api/visual-novel/projects/{project_id}/scenes/{scene_body['id']}").status_code == 204
        after = client.get(f"/api/visual-novel/projects/{project_id}").json()
        assert [item["order"] for item in after["scenes"]] == [1]
        assert after["scenes"][0]["id"] == second_id
        assert after["scenes"][0]["choices"] == []
        missing_scene = client.post(f"/api/visual-novel/projects/{project_id}/scenes/vns-missing/image")
        assert missing_scene.status_code == 404
        assert client.delete(f"/api/visual-novel/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404
        assert client.get("/api/visual-novel/projects/vn-missing").status_code == 404
        assert client.post("/api/visual-novel/projects", json={"title": " "}).status_code == 422
        assert client.post("/api/visual-novel/projects", json={"title": "X", "style": "voxel"}).status_code == 422
