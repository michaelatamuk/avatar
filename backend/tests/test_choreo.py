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


def test_choreo_routine_moves_timing_and_exports(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/choreo/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["motion_transfer_available"] is False
        assert "not applied" in body["note"]

        created = client.post(
            "/api/choreo/projects",
            json={
                "title": "Lantern Shuffle",
                "song_title": "Paper Lanterns",
                "bpm": 120,
                "style": "beginner",
            },
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project_id.startswith("cho-")
        assert project["label"] == "Local routine sheet"
        assert "not applied" in project["note"]
        assert project["moves"] == []

        first = client.post(
            f"/api/choreo/projects/{project_id}/moves",
            json={
                "name": "Step touch",
                "counts": 8,
                "instruction": "Right then left, arms swing.",
                "formation": "Two lines",
            },
        )
        assert first.status_code == 201
        first_body = first.json()
        assert first_body["id"].startswith("chm-")
        assert first_body["order"] == 1
        second = client.post(
            f"/api/choreo/projects/{project_id}/moves",
            json={"name": "Turn and clap", "counts": 8},
        )
        assert second.status_code == 201
        assert second.json()["order"] == 2

        detail = client.get(f"/api/choreo/projects/{project_id}").json()
        timeline = detail["timeline"]
        assert [row["name"] for row in timeline] == ["Step touch", "Turn and clap"]
        assert timeline[0]["start_count"] == 0
        assert timeline[0]["end_count"] == 8
        assert timeline[0]["end_seconds"] == 4.0
        assert timeline[1]["start_seconds"] == 4.0
        assert timeline[1]["end_seconds"] == 8.0

        assert (
            client.post(
                f"/api/choreo/projects/{project_id}/moves",
                json={"name": "Bad", "counts": 999},
            ).status_code
            == 422
        )
        assert (
            client.post(
                f"/api/choreo/projects/{project_id}/moves",
                json={"name": " ", "counts": 8},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/choreo/projects",
                json={"title": "Bad", "bpm": 300},
            ).status_code
            == 422
        )
        assert client.post("/api/choreo/projects", json={"title": " "}).status_code == 422

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "Lantern Shuffle" in document
        assert "Paper Lanterns" in document
        assert "120 BPM" in document
        assert "16 counts" in document
        assert "~8.0s" in document
        assert "Step touch" in document
        assert "Formation: Two lines" in document
        assert "not applied yet" in document
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        exported_json = client.get(project["json_url"])
        assert exported_json.status_code == 200
        assert len(exported_json.json()["timeline"]) == 2
        pdf = client.get(f"/api/choreo/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        assert (
            client.get(f"/api/choreo/projects/{project_id}/export?format=docx").status_code
            == 422
        )

        edited = client.put(
            f"/api/choreo/projects/{project_id}",
            json={"title": "Lantern routine v2", "song_title": "Paper Lanterns", "bpm": 124, "style": "stage"},
        )
        assert edited.status_code == 200
        edited_body = edited.json()
        assert edited_body["title"] == "Lantern routine v2"
        assert edited_body["song_title"] == "Paper Lanterns"
        assert edited_body["bpm"] == 124
        assert edited_body["style"] == "stage"
        assert len(edited_body["moves"]) == 2
        assert (
            client.put(f"/api/choreo/projects/{project_id}", json={"title": "  "}).status_code
            == 422
        )
        assert (
            client.put(f"/api/choreo/projects/{project_id}", json={"bpm": 400}).status_code
            == 422
        )
        assert client.put("/api/choreo/projects/cho-missing", json={"bpm": 100}).status_code == 404

        edited_move = client.put(
            f"/api/choreo/projects/{project_id}/moves/{first_body['id']}",
            json={
                "name": "Step touch 2",
                "counts": 4,
                "instruction": "Four count step",
                "formation": "Two lines",
            },
        )
        assert edited_move.status_code == 200
        move_json = edited_move.json()
        assert move_json["name"] == "Step touch 2"
        assert move_json["counts"] == 4
        assert move_json["instruction"] == "Four count step"
        assert move_json["formation"] == "Two lines"
        assert (
            client.put(
                f"/api/choreo/projects/{project_id}/moves/{first_body['id']}",
                json={"name": " "},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/choreo/projects/{project_id}/moves/{first_body['id']}",
                json={"counts": 0},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/choreo/projects/{project_id}/moves/chm-missing",
                json={"name": "X"},
            ).status_code
            == 404
        )

        listed = client.get("/api/choreo/projects")
        assert [item["id"] for item in listed.json()["projects"]] == [project_id]
        assert client.get("/api/choreo/projects/cho-missing").status_code == 404
        assert (
            client.delete(
                f"/api/choreo/projects/{project_id}/moves/{first_body['id']}"
            ).status_code
            == 204
        )
        after = client.get(f"/api/choreo/projects/{project_id}").json()
        assert [item["order"] for item in after["moves"]] == [1]
        assert client.delete(f"/api/choreo/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404
