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


def test_briefing_analysis_and_exports(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/briefing/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["llm_used"] is False
        assert "rule-based" in body["note"]

        created = client.post(
            "/api/briefing/projects",
            json={
                "title": "Launch sync",
                "source_label": "Weekly meeting",
                "transcript": (
                    "We agreed to launch the beta on Friday.\n"
                    "Mara will update the landing page by Thursday.\n"
                    "Action: Tom needs to send the invite list.\n"
                    "Who will own support during launch?\n"
                    "The team approved the new pricing."
                ),
            },
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project["id"].startswith("brf-")
        assert project["label"] == "Local briefing"
        assert project["analysis"] is None

        analyzed = client.post(f"/api/briefing/projects/{project_id}/analyze")
        assert analyzed.status_code == 200
        analysis = analyzed.json()["analysis"]
        assert analysis["method"] == "rule-based-local"
        assert analysis["label"] == "Basic local extractor"
        assert analysis["line_count"] == 5
        assert any("launch the beta" in line for line in analysis["decisions"])
        assert any("new pricing" in line for line in analysis["decisions"])
        assert any("Mara will update" in line for line in analysis["actions"])
        assert any("Tom needs to send" in line for line in analysis["actions"])
        assert analysis["questions"] == ["Who will own support during launch?"]
        assert len(analysis["summary"]) >= 1

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        text = page.text
        assert "Launch sync" in text
        assert "Basic local extractor" in text
        assert "Decisions" in text
        assert "Action items" in text
        assert "Who will own support during launch?" in text
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        exported_json = client.get(project["json_url"])
        assert exported_json.status_code == 200
        assert exported_json.json()["analysis"]["method"] == "rule-based-local"
        pdf = client.get(f"/api/briefing/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        assert (
            client.get(f"/api/briefing/projects/{project_id}/export?format=docx").status_code
            == 422
        )

        empty = client.post("/api/briefing/projects", json={"title": "Empty meeting"}).json()
        no_transcript = client.post(f"/api/briefing/projects/{empty['id']}/analyze")
        assert no_transcript.status_code == 422
        assert "transcript" in no_transcript.json()["detail"].lower()
        assert client.post("/api/briefing/projects", json={"title": " "}).status_code == 422
        assert client.get("/api/briefing/projects/brf-missing").status_code == 404
        assert client.delete(f"/api/briefing/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404
