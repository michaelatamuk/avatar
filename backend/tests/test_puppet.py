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


def test_puppet_play_cast_scenes_and_reader_export(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/puppet/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["voice_acting_available"] is False
        assert "no child" in body["note"].lower()
        assert [item["id"] for item in body["puppets"]] == [
            "fox",
            "owl",
            "turtle",
            "rabbit",
            "star",
        ]

        created = client.post(
            "/api/puppet/projects",
            json={
                "title": "The Lost Lantern",
                "moral": "Asking for help is brave.",
                "cast": ["fox", "owl"],
            },
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project_id.startswith("ppt-")
        assert project["label"] == "Illustrated puppet play"
        assert "no child voice or face cloning" in project["note"].lower()
        assert [item["id"] for item in project["cast"]] == ["fox", "owl"]
        assert project["cast"][0]["name"] == "Rusty the Fox"

        scene = client.post(
            f"/api/puppet/projects/{project_id}/scenes",
            json={
                "title": "The dark path",
                "speaker_id": "fox",
                "text": "Oh no, my lantern went out!",
                "sound_effect": "soft wind",
            },
        )
        assert scene.status_code == 201
        scene_body = scene.json()
        assert scene_body["id"].startswith("pps-")
        assert scene_body["order"] == 1
        assert scene_body["speaker_id"] == "fox"
        second = client.post(
            f"/api/puppet/projects/{project_id}/scenes",
            json={
                "title": "A helpful friend",
                "speaker_id": "owl",
                "text": "I can help you find the way home.",
            },
        )
        assert second.status_code == 201
        assert second.json()["order"] == 2
        assert (
            client.post(
                f"/api/puppet/projects/{project_id}/scenes",
                json={"title": "Bad", "speaker_id": "dragon", "text": "Hello"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                f"/api/puppet/projects/{project_id}/scenes",
                json={"title": "Bad", "text": "   "},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/puppet/projects",
                json={"title": "Bad cast", "cast": ["dragon"]},
            ).status_code
            == 422
        )
        assert client.post("/api/puppet/projects", json={"title": " "}).status_code == 422

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "The Lost Lantern" in document
        assert "Asking for help is brave." in document
        assert "Rusty the Fox" in document
        assert "Olive the Owl" in document
        assert "const story =" in document
        assert "Oh no, my lantern went out!" in document
        assert "Sound: soft wind" not in document  # rendered dynamically in JS from payload
        assert "soft wind" in document
        assert "no child voice or face cloning" in document.lower()
        assert "not applied yet" in document
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        assert client.get(f"/api/puppet/projects/{project_id}/export?format=pdf").status_code == 422

        listed = client.get("/api/puppet/projects")
        assert [item["id"] for item in listed.json()["projects"]] == [project_id]
        assert client.get("/api/puppet/projects/ppt-missing").status_code == 404
        assert (
            client.delete(
                f"/api/puppet/projects/{project_id}/scenes/{scene_body['id']}"
            ).status_code
            == 204
        )
        after = client.get(f"/api/puppet/projects/{project_id}").json()
        assert [item["order"] for item in after["scenes"]] == [1]
        assert client.delete(f"/api/puppet/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404
