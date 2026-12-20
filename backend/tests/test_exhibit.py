from __future__ import annotations

import array
import io
import wave
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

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


def _png_bytes(size: tuple[int, int] = (80, 60), color: tuple[int, int, int] = (90, 140, 110)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


class FakeVoice:
    configured = True

    def synthesize(self, text: str, language: str = "en", voice_id: str = "default") -> bytes:
        assert text
        samples = array.array("h", (1500 for _ in range(1600)))
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as writer:
            writer.setnchannels(1)
            writer.setsampwidth(2)
            writer.setframerate(16000)
            writer.writeframes(samples.tobytes())
        return buffer.getvalue()


def test_exhibit_project_objects_approval_and_page(tmp_path: Path) -> None:
    from avatar.api import get_voice

    app = create_app(_settings(tmp_path))
    app.dependency_overrides[get_voice] = lambda: FakeVoice()
    with TestClient(app) as client:
        info = client.get("/api/exhibit/info")
        assert info.status_code == 200
        assert info.json()["local_only"] is True
        assert info.json()["viewer_available"] is False
        assert "not applied" in info.json()["note"]

        created = client.post(
            "/api/exhibit/projects",
            json={"title": "Lantern Hall", "intro": "A small village exhibit.", "guide_name": "Mara"},
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project["label"] == "Curator-approved exhibit"
        assert project["objects"] == []

        first = client.post(
            f"/api/exhibit/projects/{project_id}/objects",
            data={
                "title": "Paper lantern",
                "caption": "Held in the window",
                "facts": "Lanterns were folded from rice paper.",
                "source": "Village archive, box 2",
            },
            files={"image": ("lantern.png", _png_bytes(), "image/png")},
        )
        assert first.status_code == 201
        obj = first.json()
        assert obj["id"].startswith("exo-")
        assert obj["approved"] is False
        assert obj["label"] == "Synthetic narration"
        assert client.get(obj["image_url"]).status_code == 200

        second = client.post(
            f"/api/exhibit/projects/{project_id}/objects",
            data={"title": "Old gate", "facts": "The gate was rebuilt in 1921."},
            files={"image": ("gate.png", _png_bytes((60, 40)), "image/png")},
        )
        assert second.status_code == 201
        second_obj = second.json()

        # Unapproved page shows the honest empty state and no unpublished facts
        draft_page = client.get(project["page_url"]).text
        assert "No approved objects yet" in draft_page
        assert "Paper lantern" not in draft_page

        approved = client.put(
            f"/api/exhibit/projects/{project_id}/objects/{obj['id']}",
            json={"approved": True, "source": "Village archive, box 2 (verified)"},
        )
        assert approved.status_code == 200
        assert approved.json()["approved"] is True

        empty_narr = client.post(
            f"/api/exhibit/projects/{project_id}/objects/{second_obj['id']}/narration",
            json={},
        )
        assert empty_narr.status_code == 200  # second object has facts
        narrated = client.post(
            f"/api/exhibit/projects/{project_id}/objects/{obj['id']}/narration",
            json={"language": "en", "voice_id": "default"},
        )
        assert narrated.status_code == 200
        narrated_obj = narrated.json()
        assert narrated_obj["narration_ready"] is True
        assert narrated_obj["narration_url"].endswith("/narration")
        assert "Synthetic narration" in narrated_obj["narration_note"]
        audio = client.get(narrated_obj["narration_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"] == "audio/wav"

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "Lantern Hall" in document
        assert "Paper lantern" in document
        assert "Village archive, box 2 (verified)" in document
        assert "Old gate" not in document
        assert "data:image/png;base64," in document
        assert "data:audio/wav;base64," in document
        assert "Synthetic narration" in document

        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        pdf = client.get(f"/api/exhibit/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/exhibit/projects/{project_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == project_id
        assert len(json_body["objects"]) == 2
        csv_export = client.get(f"/api/exhibit/projects/{project_id}/export?format=csv")
        assert csv_export.status_code == 200
        assert csv_export.headers["content-type"].startswith("text/csv")
        assert "attachment" in csv_export.headers["content-disposition"]
        csv_lines = csv_export.text.strip().splitlines()
        assert csv_lines[0] == "order,title,caption,facts,source,approved,narration_ready"
        assert len(csv_lines) == 3
        assert (
            client.get(f"/api/exhibit/projects/{project_id}/export?format=docx").status_code
            == 422
        )

        meta_only = client.put(
            f"/api/exhibit/projects/{project_id}/objects/{obj['id']}",
            json={"title": "Paper lantern (window)", "caption": "Held in the east window"},
        )
        assert meta_only.status_code == 200
        assert meta_only.json()["title"] == "Paper lantern (window)"
        assert meta_only.json()["caption"] == "Held in the east window"
        assert meta_only.json()["narration_ready"] is True
        facts_edit = client.put(
            f"/api/exhibit/projects/{project_id}/objects/{obj['id']}",
            json={"facts": "Lanterns were folded from rice paper and bamboo."},
        )
        assert facts_edit.status_code == 200
        facts_body = facts_edit.json()
        assert facts_body["facts"] == "Lanterns were folded from rice paper and bamboo."
        assert facts_body["narration_ready"] is False
        assert facts_body["narration_url"] == ""
        assert client.get(narrated_obj["narration_url"]).status_code == 404

        bad_type = client.post(
            f"/api/exhibit/projects/{project_id}/objects",
            data={"title": "Bad"},
            files={"image": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 422
        assert (
            client.put(
                f"/api/exhibit/projects/{project_id}/objects/{obj['id']}",
                json={"title": "   "},
            ).status_code
            == 422
        )
        assert (
            client.delete(
                f"/api/exhibit/projects/{project_id}/objects/{obj['id']}"
            ).status_code
            == 204
        )
        after = client.get(f"/api/exhibit/projects/{project_id}").json()
        assert [item["order"] for item in after["objects"]] == [1]
        assert client.get(obj["image_url"]).status_code == 404
        assert client.delete(f"/api/exhibit/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404
        assert client.get("/api/exhibit/projects/exh-missing").status_code == 404
        assert (
            client.post(
                "/api/exhibit/projects/exh-missing/objects",
                data={"title": "X"},
                files={"image": ("x.png", _png_bytes(), "image/png")},
            ).status_code
            == 404
        )
    app.dependency_overrides.clear()


def test_exhibit_facts_required_for_narration_and_validation(tmp_path: Path) -> None:
    from avatar.api import get_voice

    app = create_app(_settings(tmp_path))
    app.dependency_overrides[get_voice] = lambda: FakeVoice()
    with TestClient(app) as client:
        project = client.post("/api/exhibit/projects", json={"title": "Quiet Room"}).json()
        obj = client.post(
            f"/api/exhibit/projects/{project['id']}/objects",
            data={"title": "Empty label"},
            files={"image": ("item.png", _png_bytes(), "image/png")},
        ).json()
        missing_facts = client.post(
            f"/api/exhibit/projects/{project['id']}/objects/{obj['id']}/narration",
            json={},
        )
        assert missing_facts.status_code == 422
        assert "facts" in missing_facts.json()["detail"].lower()
        assert client.post("/api/exhibit/projects", json={"title": "  "}).status_code == 422
    app.dependency_overrides.clear()
