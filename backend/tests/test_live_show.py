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


def test_live_show_rundown_cues_and_exports(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/live-show/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["live_control_available"] is False
        assert "does not fake live control" in body["note"]
        assert body["overlay_source_available"] is True
        assert body["obs_scene_export_available"] is True
        assert body["automated_rundown_available"] is True
        assert [item["id"] for item in body["kinds"]] == [
            "intro",
            "segment",
            "interview",
            "music",
            "break",
            "outro",
        ]

        created = client.post(
            "/api/live-show/projects",
            json={"title": "Friday Workshop", "host": "Mara", "intro": "A two-hour live session."},
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project_id.startswith("lvs-")
        assert project["label"] == "Local show rundown"
        assert "not applied" in project["note"]
        assert project["cues"] == []

        intro = client.post(
            f"/api/live-show/projects/{project_id}/cues",
            json={
                "title": "Welcome",
                "offset_seconds": 0,
                "duration_seconds": 300,
                "kind": "intro",
                "overlay_text": "Welcome to Friday Workshop",
            },
        )
        assert intro.status_code == 201
        intro_body = intro.json()
        assert intro_body["id"].startswith("lsc-")
        assert intro_body["order"] == 1
        assert intro_body["kind_title"] == "Intro"
        music = client.post(
            f"/api/live-show/projects/{project_id}/cues",
            json={
                "title": "Live song",
                "offset_seconds": 1800,
                "duration_seconds": 420,
                "kind": "music",
                "notes": "Bring the acoustic guitar.",
            },
        )
        assert music.status_code == 201
        assert music.json()["order"] == 2
        early = client.post(
            f"/api/live-show/projects/{project_id}/cues",
            json={"title": "Quick check-in", "offset_seconds": 900, "duration_seconds": 120},
        )
        assert early.status_code == 201
        after = client.get(f"/api/live-show/projects/{project_id}").json()
        assert [item["title"] for item in after["cues"]] == [
            "Welcome",
            "Quick check-in",
            "Live song",
        ]
        assert [item["order"] for item in after["cues"]] == [1, 2, 3]

        updated = client.put(
            f"/api/live-show/projects/{project_id}/cues/{intro_body['id']}",
            json={"duration_seconds": 360, "overlay_text": "Starting soon"},
        )
        assert updated.status_code == 200
        assert updated.json()["duration_seconds"] == 360
        assert updated.json()["overlay_text"] == "Starting soon"
        assert (
            client.post(
                f"/api/live-show/projects/{project_id}/cues",
                json={"title": "Bad", "offset_seconds": -1, "duration_seconds": 60},
            ).status_code
            == 422
        )
        assert (
            client.post(
                f"/api/live-show/projects/{project_id}/cues",
                json={"title": "Bad", "offset_seconds": 0, "duration_seconds": 60, "kind": "ad"},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/live-show/projects/{project_id}/cues/{intro_body['id']}",
                json={"title": " "},
            ).status_code
            == 422
        )

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "Friday Workshop" in document
        assert "Welcome" in document
        assert "Overlay: Starting soon" in document
        assert "Bring the acoustic guitar." in document
        assert "not applied yet" in document
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        exported_json = client.get(project["json_url"])
        assert exported_json.status_code == 200
        assert len(exported_json.json()["cues"]) == 3
        pdf = client.get(f"/api/live-show/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        assert client.get(f"/api/live-show/projects/{project_id}/export?format=docx").status_code == 422

        edited_show = client.put(
            f"/api/live-show/projects/{project_id}",
            json={
                "title": "Friday Workshop Live",
                "host": "Mara and Sam",
                "intro": "A longer live session.",
            },
        )
        assert edited_show.status_code == 200
        edited_body = edited_show.json()
        assert edited_body["title"] == "Friday Workshop Live"
        assert edited_body["host"] == "Mara and Sam"
        assert edited_body["intro"] == "A longer live session."
        assert len(edited_body["cues"]) == 3
        edited_page = client.get(project["page_url"]).text
        assert "Friday Workshop Live" in edited_page
        assert "Mara and Sam" in edited_page
        assert client.put(f"/api/live-show/projects/{project_id}", json={"title": " "}).status_code == 422
        assert client.put("/api/live-show/projects/lvs-missing", json={"host": "X"}).status_code == 404

        listed = client.get("/api/live-show/projects")
        assert [item["id"] for item in listed.json()["projects"]] == [project_id]
        assert client.get("/api/live-show/projects/lvs-missing").status_code == 404
        assert client.post("/api/live-show/projects", json={"title": " "}).status_code == 422
        assert client.delete(f"/api/live-show/projects/{project_id}/cues/{intro_body['id']}").status_code == 204
        remaining = client.get(f"/api/live-show/projects/{project_id}").json()
        assert [item["order"] for item in remaining["cues"]] == [1, 2]
        assert client.delete(f"/api/live-show/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404
