from __future__ import annotations

import io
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


def _png_bytes(
    size: tuple[int, int] = (80, 60), color: tuple[int, int, int] = (160, 120, 80)
) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


def test_archive_info_and_entry_lifecycle(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/archive/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["label"] == "Real photo"
        assert [item["id"] for item in body["modes"]] == [
            "restore",
            "upscale2",
            "upscale4",
            "colorize",
        ]
        assert "untouched" in body["note"]

        created = client.post(
            "/api/archive/entries",
            data={
                "caption": "Grandmother's garden",
                "date_label": "Summer 1968",
                "people": "Grandmother, Uncle Tom",
                "memory": "We picked berries behind the old fence.",
            },
            files={"image": ("garden.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201
        entry = created.json()
        assert entry["id"].startswith("arc-")
        assert entry["title"] == "Grandmother's garden"
        assert entry["date_label"] == "Summer 1968"
        assert entry["people"] == "Grandmother, Uncle Tom"
        assert entry["memory"] == "We picked berries behind the old fence."
        assert entry["width"] == 80
        assert entry["height"] == 60
        assert entry["restored"] is False
        assert entry["label"] == "Real photo"
        assert entry["restored_url"] == ""

        original = client.get(entry["original_url"])
        assert original.status_code == 200
        assert original.headers["content-type"] == "image/png"
        assert original.content == _png_bytes()
        restored_missing = entry["original_url"].replace("/original", "/restored")
        assert client.get(restored_missing).status_code == 404

        missing = client.post(
            "/api/archive/entries/arc-missing/restore", json={"mode": "restore"}
        )
        assert missing.status_code == 404
        bad_type = client.post(
            "/api/archive/entries",
            files={"image": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 422
        empty = client.post(
            "/api/archive/entries",
            files={"image": ("empty.png", b"", "image/png")},
        )
        assert empty.status_code == 400

        edited = client.put(
            f"/api/archive/entries/{entry['id']}",
            json={
                "caption": "Summer garden",
                "date_label": "Summer 1969",
                "people": "Grandmother",
                "memory": "We picked berries behind the new fence.",
            },
        )
        assert edited.status_code == 200
        edited_body = edited.json()
        assert edited_body["caption"] == "Summer garden"
        assert edited_body["title"] == "Summer garden"
        assert edited_body["date_label"] == "Summer 1969"
        assert edited_body["people"] == "Grandmother"
        assert edited_body["memory"] == "We picked berries behind the new fence."
        assert edited_body["original_url"] == entry["original_url"]
        assert (
            client.put(
                "/api/archive/entries/arc-missing",
                json={"caption": "Missing"},
            ).status_code
            == 404
        )

        json_export = client.get("/api/archive/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["label"] == "Family archive"
        assert [item["id"] for item in json_body["entries"]] == [entry["id"]]
        csv_export = client.get("/api/archive/export?format=csv")
        assert csv_export.status_code == 200
        assert csv_export.headers["content-type"].startswith("text/csv")
        assert "attachment" in csv_export.headers["content-disposition"]
        csv_lines = csv_export.text.strip().splitlines()
        assert csv_lines[0].startswith("id,title,caption,date_label,people,memory,restored")
        assert len(csv_lines) == 2
        assert entry["id"] in csv_lines[1]
        assert client.get("/api/archive/export?format=html").status_code == 422

        listed = client.get("/api/archive/entries")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()["entries"]] == [entry["id"]]
        assert client.get(f"/api/archive/entries/{entry['id']}").status_code == 200

        assert client.delete(f"/api/archive/entries/{entry['id']}").status_code == 204
        assert client.get(entry["original_url"]).status_code == 404
        assert client.get(f"/api/archive/entries/{entry['id']}").status_code == 404
        assert client.delete(f"/api/archive/entries/{entry['id']}").status_code == 404


def test_archive_restore_keeps_original_and_exports_slideshow(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/archive/entries",
            data={"caption": "Beach day", "date_label": "1975", "memory": "Salt in the air."},
            files={"image": ("beach.png", _png_bytes((60, 40)), "image/png")},
        )
        entry = created.json()
        original_before = client.get(entry["original_url"]).content

        restored = client.post(
            f"/api/archive/entries/{entry['id']}/restore", json={"mode": "upscale2"}
        )
        assert restored.status_code == 200
        body = restored.json()
        assert body["restored"] is True
        assert body["restored_mode"] == "upscale2"
        assert body["restored_mode_title"]
        assert "2" in body["restored_mode_title"]
        assert body["restored_width"] == 120
        assert body["restored_height"] == 80
        assert body["restored_generator"] == "local-demo"
        assert body["restored_label"] == "Local restore"
        assert body["restored_url"] == f"/api/archive/entries/{entry['id']}/restored"
        assert body["label"] == "Real photo"

        restored_file = client.get(body["restored_url"])
        assert restored_file.status_code == 200
        assert restored_file.headers["content-type"] == "image/png"
        with Image.open(io.BytesIO(restored_file.content)) as image:
            assert image.size == (120, 80)
        assert client.get(entry["original_url"]).content == original_before
        assert client.get("/api/enhance/images").json()["images"] == []

        bad_mode = client.post(
            f"/api/archive/entries/{entry['id']}/restore", json={"mode": "colorize"}
        )
        assert bad_mode.status_code == 422

        html = client.get("/api/archive/slideshow?format=html")
        assert html.status_code == 200
        assert html.headers["content-type"].startswith("text/html")
        assert "attachment" in html.headers["content-disposition"]
        document = html.text
        assert "Family Archive slideshow" in document
        assert "Grandmother" not in document
        assert "Beach day" in document
        assert "data:image/png;base64," in document
        assert "Local restore" in document
        assert "Salt in the air." in document

        pdf = client.get("/api/archive/slideshow?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        assert client.get("/api/archive/slideshow?format=zip").status_code == 422

        assert client.delete(f"/api/archive/entries/{entry['id']}").status_code == 204
        assert client.get(body["restored_url"]).status_code == 404
