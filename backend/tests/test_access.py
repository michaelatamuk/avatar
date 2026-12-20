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


def test_access_easy_read_draft_editing_and_export(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/access/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["llm_used"] is False
        assert "not an llm" in body["note"].lower()

        created = client.post(
            "/api/access/projects",
            json={
                "title": "Opening hours",
                "source_text": (
                    "The library is open from Monday to Friday, and it closes at six in the evening.\n"
                    "Saturday hours are shorter, because fewer staff work at the weekend.\n"
                    "You can borrow up to five books at a time."
                ),
            },
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project_id.startswith("acc-")
        assert project["label"] == "Easy-read draft"
        assert "not an llm" in project["note"].lower()
        lines = project["lines"]
        assert len(lines) == 3
        assert all(len(line["text"]) <= 90 for line in lines)
        assert lines[0]["id"].startswith("acl-")
        assert lines[0]["order"] == 1
        assert "six" in lines[0]["text"].lower()

        added = client.post(
            f"/api/access/projects/{project_id}/lines",
            json={"text": "Bring your card to borrow books."},
        )
        assert added.status_code == 201
        assert added.json()["order"] == 4
        updated = client.put(
            f"/api/access/projects/{project_id}/lines/{lines[0]['id']}",
            json={"text": "The library is open Monday to Friday."},
        )
        assert updated.status_code == 200
        assert updated.json()["text"] == "The library is open Monday to Friday."
        assert (
            client.put(
                f"/api/access/projects/{project_id}/lines/{lines[0]['id']}",
                json={"text": "   "},
            ).status_code
            == 422
        )
        assert (
            client.post(
                f"/api/access/projects/{project_id}/lines", json={"text": " "}
            ).status_code
            == 422
        )

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "Opening hours" in document
        assert "The library is open Monday to Friday." in document
        assert "Bring your card to borrow books." in document
        assert "font-size: 24px" in document
        assert "review before publishing" in document.lower()
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        pdf = client.get(f"/api/access/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/access/projects/{project_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == project_id
        assert len(json_body["lines"]) == 4
        assert (
            client.get(f"/api/access/projects/{project_id}/export?format=docx").status_code
            == 422
        )

        edited = client.put(
            f"/api/access/projects/{project_id}",
            json={
                "title": "Lantern Hall - easy read (evening)",
                "source_text": "Evening opening hours are 18:00 to 22:00.",
            },
        )
        assert edited.status_code == 200
        edited_body = edited.json()
        assert edited_body["title"] == "Lantern Hall - easy read (evening)"
        assert edited_body["source_text"] == "Evening opening hours are 18:00 to 22:00."
        assert len(edited_body["lines"]) == 4
        edited_page = client.get(project["page_url"]).text
        assert "Lantern Hall - easy read (evening)" in edited_page
        assert client.put(f"/api/access/projects/{project_id}", json={"title": " "}).status_code == 422
        assert client.put("/api/access/projects/acc-missing", json={"title": "X"}).status_code == 404

        listed = client.get("/api/access/projects")
        assert [item["id"] for item in listed.json()["projects"]] == [project_id]
        assert client.get("/api/access/projects/acc-missing").status_code == 404
        assert client.post("/api/access/projects", json={"title": " "}).status_code == 422
        assert (
            client.delete(f"/api/access/projects/{project_id}/lines/{lines[0]['id']}").status_code
            == 204
        )
        after = client.get(f"/api/access/projects/{project_id}").json()
        assert [item["order"] for item in after["lines"]] == [1, 2, 3]
        assert client.delete(f"/api/access/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404
