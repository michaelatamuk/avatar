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


def test_venue_project_spots_images_and_walkthrough_export(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/venue/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["viewer_360_available"] is False
        assert "not applied" in body["note"]

        created = client.post(
            "/api/venue/projects",
            json={
                "title": "Lantern Hall",
                "place": "Ground floor gallery",
                "intro": "A short guided walkthrough.",
                "access_note": "Step-free entrance on the east side.",
                "style": "cinematic",
            },
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project_id.startswith("ven-")
        assert project["label"] == "Local venue walkthrough"
        assert "not applied" in project["note"]
        assert project["spots"] == []

        spot = client.post(
            f"/api/venue/projects/{project_id}/spots",
            json={
                "title": "Entrance",
                "caption": "Paper lanterns hang above the doorway.",
                "prompt": "Wide view of a gallery entrance with paper lanterns",
            },
        )
        assert spot.status_code == 201
        spot_body = spot.json()
        assert spot_body["id"].startswith("vsp-")
        assert spot_body["order"] == 1
        second = client.post(
            f"/api/venue/projects/{project_id}/spots",
            json={"title": "Main room", "caption": "A long wooden table."},
        )
        assert second.status_code == 201
        assert second.json()["order"] == 2
        assert (
            client.post(
                f"/api/venue/projects/{project_id}/spots", json={"title": " "}
            ).status_code
            == 422
        )

        generated = client.post(
            f"/api/venue/projects/{project_id}/spots/{spot_body['id']}/image"
        )
        assert generated.status_code == 200
        spot_body = generated.json()
        assert spot_body["image_id"].startswith("img-")
        assert spot_body["image_generator"] == "local-demo"
        assert spot_body["image_url"] == f"/api/imagine/images/{spot_body['image_id']}"
        assert client.get(spot_body["image_url"]).status_code == 200

        page = client.get(project["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "Lantern Hall" in document
        assert "Step-free entrance on the east side." in document
        assert "data:image/png;base64," in document
        assert "const spots =" in document
        assert "document.addEventListener('keydown'" in document
        assert "event.key === 'ArrowRight'" in document
        assert "Left/Right arrow keys" in document
        assert "Accessible text version" in document
        assert "VR viewer are not applied yet" in document
        exported = client.get(project["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        pdf = client.get(f"/api/venue/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/venue/projects/{project_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == project_id
        assert len(json_body["spots"]) == 2
        csv_export = client.get(f"/api/venue/projects/{project_id}/export?format=csv")
        assert csv_export.status_code == 200
        assert csv_export.headers["content-type"].startswith("text/csv")
        assert "attachment" in csv_export.headers["content-disposition"]
        csv_lines = csv_export.text.strip().splitlines()
        assert csv_lines[0] == "order,title,caption,prompt,narration_ready,narration_label"
        assert len(csv_lines) == 3
        assert csv_lines[1].startswith("1,")
        assert (
            client.get(f"/api/venue/projects/{project_id}/export?format=docx").status_code == 422
        )

        edited = client.put(
            f"/api/venue/projects/{project_id}",
            json={
                "title": "Lantern Hall Evening",
                "place": "East wing",
                "intro": "An evening route.",
                "access_note": "Lift available at the north door.",
                "style": "neon",
            },
        )
        assert edited.status_code == 200
        edited_body = edited.json()
        assert edited_body["title"] == "Lantern Hall Evening"
        assert edited_body["place"] == "East wing"
        assert edited_body["intro"] == "An evening route."
        assert edited_body["access_note"] == "Lift available at the north door."
        assert edited_body["style"] == "neon"
        assert len(edited_body["spots"]) == 2
        edited_page = client.get(project["page_url"]).text
        assert "Lantern Hall Evening" in edited_page
        assert "Lift available at the north door." in edited_page
        assert client.put(f"/api/venue/projects/{project_id}", json={"title": " "}).status_code == 422
        assert (
            client.put(f"/api/venue/projects/{project_id}", json={"style": "voxel"}).status_code
            == 422
        )
        assert client.put("/api/venue/projects/ven-missing", json={"title": "X"}).status_code == 404

        edited_spot = client.put(
            f"/api/venue/projects/{project_id}/spots/{spot_body['id']}",
            json={
                "title": "East entrance",
                "caption": "Lanterns glow above the east door.",
                "prompt": "Wide shot of the east entrance with glowing lanterns",
            },
        )
        assert edited_spot.status_code == 200
        spot_json = edited_spot.json()
        assert spot_json["title"] == "East entrance"
        assert spot_json["caption"] == "Lanterns glow above the east door."
        assert spot_json["prompt"] == "Wide shot of the east entrance with glowing lanterns"
        assert (
            client.put(
                f"/api/venue/projects/{project_id}/spots/{spot_body['id']}",
                json={"title": " "},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/venue/projects/{project_id}/spots/{spot_body['id']}",
                json={"prompt": "  "},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/venue/projects/{project_id}/spots/vsp-missing",
                json={"title": "X"},
            ).status_code
            == 404
        )

        listed = client.get("/api/venue/projects")
        assert [item["id"] for item in listed.json()["projects"]] == [project_id]
        assert client.get("/api/venue/projects/ven-missing").status_code == 404
        assert client.post("/api/venue/projects", json={"title": " "}).status_code == 422
        assert (
            client.post("/api/venue/projects", json={"title": "X", "style": "voxel"}).status_code
            == 422
        )
        assert (
            client.delete(
                f"/api/venue/projects/{project_id}/spots/{spot_body['id']}"
            ).status_code
            == 204
        )
        after = client.get(f"/api/venue/projects/{project_id}").json()
        assert [item["order"] for item in after["spots"]] == [1]
        assert client.delete(f"/api/venue/projects/{project_id}").status_code == 204
        assert client.get(project["page_url"]).status_code == 404


def test_venue_spot_synthetic_narration_is_embedded_and_labelled(tmp_path: Path) -> None:
    import array
    import io
    import wave

    from avatar.api import get_voice

    class FakeVoice:
        configured = True

        def __init__(self) -> None:
            self.calls: list[tuple[str, str, str]] = []

        def synthesize(self, text: str, language: str = "en", voice_id: str = "default") -> bytes:
            self.calls.append((text, language, voice_id))
            samples = array.array("h", (1800 for _ in range(1600)))
            buffer = io.BytesIO()
            with wave.open(buffer, "wb") as writer:
                writer.setnchannels(1)
                writer.setsampwidth(2)
                writer.setframerate(16000)
                writer.writeframes(samples.tobytes())
            return buffer.getvalue()

    voice = FakeVoice()
    app = create_app(_settings(tmp_path))
    app.dependency_overrides[get_voice] = lambda: voice
    with TestClient(app) as client:
        project = client.post(
            "/api/venue/projects",
            json={"title": "Narration Hall", "place": "Room A"},
        ).json()
        spot = client.post(
            f"/api/venue/projects/{project['id']}/spots",
            json={"title": "Entrance", "caption": "Paper lanterns hang above the doorway."},
        ).json()
        assert spot["narration_ready"] is False
        assert (
            client.get(f"/api/venue/projects/{project['id']}/spots/{spot['id']}/narration").status_code
            == 404
        )
        narrated = client.post(
            f"/api/venue/projects/{project['id']}/spots/{spot['id']}/narration",
            json={"language": "en", "voice_id": "default"},
        )
        assert narrated.status_code == 200
        body = narrated.json()
        assert body["narration_ready"] is True
        assert body["narration_label"] == "Synthetic narration"
        assert body["narration_bytes"] > 1000
        assert body["narration_duration_seconds"] == 0.1
        assert body["narration_url"].endswith(f"/spots/{spot['id']}/narration")
        assert "synthetic" in body["narration_note"].lower()
        assert "not applied" not in body["narration_note"].lower()
        assert voice.calls == [
            ("Entrance. Paper lanterns hang above the doorway.", "en", "default")
        ]

        audio = client.get(body["narration_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"] == "audio/wav"
        assert audio.content[:4] == b"RIFF"

        page = client.get(project["page_url"])
        assert page.status_code == 200
        document = page.text
        assert "data:audio/wav;base64," in document
        assert "Synthetic narration (local TTS)" in document
        assert '"audio":' in document

        prompt_only = client.put(
            f"/api/venue/projects/{project['id']}/spots/{spot['id']}",
            json={"prompt": "A new wide shot of the entrance"},
        )
        assert prompt_only.status_code == 200
        assert prompt_only.json()["narration_ready"] is True
        edited_spot = client.put(
            f"/api/venue/projects/{project['id']}/spots/{spot['id']}",
            json={"title": "New entrance", "caption": "The lanterns moved inside."},
        )
        assert edited_spot.status_code == 200
        edited_spot_body = edited_spot.json()
        assert edited_spot_body["title"] == "New entrance"
        assert edited_spot_body["caption"] == "The lanterns moved inside."
        assert edited_spot_body["narration_ready"] is False
        assert edited_spot_body["narration_url"] == ""
        assert (
            client.get(
                f"/api/venue/projects/{project['id']}/spots/{spot['id']}/narration"
            ).status_code
            == 404
        )

        assert (
            client.delete(
                f"/api/venue/projects/{project['id']}/spots/{spot['id']}"
            ).status_code
            == 204
        )
        assert client.get(body["narration_url"]).status_code == 404
    app.dependency_overrides.clear()
