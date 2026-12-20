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


def test_campaign_template_copy_and_exports(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/campaign/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["llm_used"] is False
        assert "not an llm" in body["note"].lower()
        assert [item["id"] for item in body["tones"]] == [
            "warm",
            "bold",
            "playful",
            "premium",
            "plain",
        ]
        assert [item["id"] for item in body["channels"]] == [
            "social",
            "email",
            "landing",
            "video",
        ]

        created = client.post(
            "/api/campaign/projects",
            json={
                "title": "Spring launch",
                "product": "Lantern Notes",
                "audience": "busy families",
                "key_message": "a calmer way to plan the week",
                "tone": "warm",
                "channels": ["social", "email", "landing"],
            },
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project_id.startswith("cmp-")
        assert project["label"] == "Template copy draft"
        assert "not an llm" in project["note"].lower()
        assert project["tone_title"] == "Warm"
        assert project["variants"] == []

        generated = client.post(f"/api/campaign/projects/{project_id}/generate")
        assert generated.status_code == 200
        variants = generated.json()["variants"]
        assert [item["channel"] for item in variants] == ["social", "email", "landing"]
        assert all(item["id"].startswith("cmv-") for item in variants)
        assert all(item["label"] == "Template copy draft" for item in variants)
        assert all("not an llm" in item["note"].lower() for item in variants)
        social = variants[0]
        assert "Lantern Notes" in social["headline"]
        assert "busy families" in social["body"]
        assert "calmer way to plan the week" in social["body"]
        assert social["cta"] == "Learn more"
        assert variants[1]["headline"] == "A note about Lantern Notes"
        assert variants[2]["cta"] == "Get started"

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "Spring launch" in document
        assert "Lantern Notes" in document
        assert "Template draft" in document
        assert "not an LLM" in document
        assert social["headline"] in document
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        exported_json = client.get(project["json_url"])
        assert exported_json.status_code == 200
        assert exported_json.json()["variants"][0]["channel"] == "social"
        pdf = client.get(f"/api/campaign/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        assert (
            client.get(f"/api/campaign/projects/{project_id}/export?format=docx").status_code
            == 422
        )

        edited_campaign = client.put(
            f"/api/campaign/projects/{project_id}",
            json={
                "title": "Autumn launch",
                "product": "Lantern Notes Pro",
                "audience": "busy teams",
                "key_message": "a calmer week for every team",
                "tone": "bold",
                "channels": ["video", "email"],
            },
        )
        assert edited_campaign.status_code == 200
        edited_body = edited_campaign.json()
        assert edited_body["title"] == "Autumn launch"
        assert edited_body["product"] == "Lantern Notes Pro"
        assert edited_body["audience"] == "busy teams"
        assert edited_body["key_message"] == "a calmer week for every team"
        assert edited_body["tone"] == "bold"
        assert edited_body["tone_title"] == "Bold"
        assert edited_body["channels"] == ["video", "email"]
        assert len(edited_body["variants"]) >= 1
        assert (
            client.put(
                f"/api/campaign/projects/{project_id}",
                json={"channels": ["billboard"]},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/campaign/projects/{project_id}",
                json={"channels": []},
            ).status_code
            == 422
        )
        assert (
            client.put(f"/api/campaign/projects/{project_id}", json={"title": " "}).status_code
            == 422
        )
        assert (
            client.put(f"/api/campaign/projects/{project_id}", json={"product": " "}).status_code
            == 422
        )
        assert (
            client.put(f"/api/campaign/projects/{project_id}", json={"tone": "loud"}).status_code
            == 422
        )
        assert (
            client.put("/api/campaign/projects/cmp-missing", json={"title": "X"}).status_code == 404
        )

        assert client.post("/api/campaign/projects", json={"title": " ", "product": "X"}).status_code == 422
        assert client.post("/api/campaign/projects", json={"title": "T", "product": " "}).status_code == 422
        assert (
            client.post(
                "/api/campaign/projects", json={"title": "T", "product": "P", "tone": "loud"}
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/campaign/projects",
                json={"title": "T", "product": "P", "channels": ["billboard"]},
            ).status_code
            == 422
        )
        assert client.get("/api/campaign/projects/cmp-missing").status_code == 404
        assert client.delete(f"/api/campaign/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404
