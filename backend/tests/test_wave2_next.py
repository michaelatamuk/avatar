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


def _png_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (24, 24), (90, 140, 200)).save(buffer, format="PNG")
    return buffer.getvalue()


def test_briefing_scribe_and_document_scan(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        empty = client.post("/api/briefing/projects", json={"title": "Empty sync"}).json()
        assert client.post(f"/api/briefing/projects/{empty['id']}/scribe").status_code == 422
        assert client.post("/api/briefing/projects/brf-missing/scribe").status_code == 404

        project = client.post(
            "/api/briefing/projects",
            json={"title": "Scan sync", "transcript": ""},
        ).json()
        scanned = client.post(
            f"/api/briefing/projects/{project['id']}/scan",
            files={
                "file": (
                    "notes.txt",
                    b"Mara: We agreed to launch on Friday.\nTom: I will send the invite list.\nMara: Great, let us confirm.",
                    "text/plain",
                )
            },
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert "Mara: We agreed to launch on Friday." in body["transcript"]
        assert body["source_label"] == "notes"
        assert body["scan"]["filename"] == "notes.txt"
        assert body["scan"]["words"] >= 10
        assert "text" in body["scan"]

        scribed = client.post(f"/api/briefing/projects/{project['id']}/scribe")
        assert scribed.status_code == 200, scribed.text
        scribe = scribed.json()["scribe"]
        assert scribe["speakers"] == ["Mara", "Tom"]
        assert len(scribe["chapters"]) >= 1
        assert scribe["label"] == "Local speaker labels"

        replaced = client.post(
            f"/api/briefing/projects/{project['id']}/scan",
            data={"replace": "true"},
            files={"file": ("replace.md", b"# Replaced\nNew meeting line.", "text/markdown")},
        )
        assert replaced.status_code == 200
        assert "New meeting line." in replaced.json()["transcript"]
        assert replaced.json()["analysis"] is None
        assert replaced.json()["scribe"] is None

        kept = client.post(
            f"/api/briefing/projects/{project['id']}/scan",
            files={"file": ("other.txt", b"Should not replace current transcript.", "text/plain")},
        )
        assert kept.status_code == 200
        assert "New meeting line." in kept.json()["transcript"]
        assert kept.json()["scan"]["filename"] == "other.txt"

        bad = client.post(
            f"/api/briefing/projects/{project['id']}/scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]
        assert (
            client.post(
                "/api/briefing/projects/brf-missing/scan",
                files={"file": ("notes.txt", b"hello", "text/plain")},
            ).status_code
            == 404
        )


def test_shorts_scribe_chapters_and_speakers(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/shorts/projects",
            files={"media": ("talk.mp4", b"fake-mp4", "video/mp4")},
            data={"title": "Long talk"},
        ).json()
        assert client.post(f"/api/shorts/projects/{project['id']}/scribe").status_code == 422
        assert client.post("/api/shorts/projects/sh-missing/scribe").status_code == 404

        client.post(
            f"/api/shorts/projects/{project['id']}/clips",
            json={
                "title": "Opening",
                "start_seconds": 0,
                "end_seconds": 5,
                "caption": "Mara: We agreed to launch on Friday.",
            },
        )
        client.post(
            f"/api/shorts/projects/{project['id']}/clips",
            json={
                "title": "Reply",
                "start_seconds": 5,
                "end_seconds": 10,
                "caption": "Tom: I will send the invite list.",
            },
        )
        scribed = client.post(f"/api/shorts/projects/{project['id']}/scribe")
        assert scribed.status_code == 200, scribed.text
        body = scribed.json()
        assert body["speakers"] == ["Mara", "Tom"]
        assert len(body["chapters"]) >= 1
        assert body["chapters"][0]["title"]
        assert body["scribe"]["speaker_count"] == 2


def test_documentary_scribe_from_sources(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/documentary/projects",
            json={"title": "Lantern Makers", "subject": "Craft"},
        ).json()
        assert client.post(f"/api/documentary/projects/{project['id']}/scribe").status_code == 422
        assert client.post("/api/documentary/projects/doc-missing/scribe").status_code == 404

        client.post(
            f"/api/documentary/projects/{project['id']}/sources",
            json={
                "title": "Interview with Mara",
                "kind": "interview",
                "transcript": "Mara: We folded lanterns every winter.\nElder: Families passed the craft down.",
            },
        )
        scribed = client.post(f"/api/documentary/projects/{project['id']}/scribe")
        assert scribed.status_code == 200, scribed.text
        scribe = scribed.json()["scribe"]
        assert scribe["speakers"] == ["Mara", "Elder"]
        assert len(scribe["chapters"]) >= 1
        assert "Local speaker labels" in scribe["label"]


def test_access_project_scan_updates_source_text(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/access/projects", json={"title": "Opening hours", "source_text": ""}
        ).json()
        scanned = client.post(
            f"/api/access/projects/{project['id']}/scan",
            files={"file": ("hours.txt", b"The library opens at nine. It closes at six.", "text/plain")},
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert body["source_text"] == "The library opens at nine. It closes at six."
        assert body["scan"]["filename"] == "hours.txt"
        assert body["scan"]["chars"] > 0

        kept = client.post(
            f"/api/access/projects/{project['id']}/scan",
            files={"file": ("other.md", b"Other text should not replace.", "text/markdown")},
        )
        assert kept.status_code == 200
        assert kept.json()["source_text"].startswith("The library opens at nine.")

        replaced = client.post(
            f"/api/access/projects/{project['id']}/scan",
            data={"replace": "true"},
            files={"file": ("new.txt", b"New opening hours text.", "text/plain")},
        )
        assert replaced.status_code == 200
        assert replaced.json()["source_text"] == "New opening hours text."
        assert replaced.json()["scan"]["filename"] == "new.txt"

        assert (
            client.post(
                "/api/access/projects/acc-missing/scan",
                files={"file": ("a.txt", b"hello", "text/plain")},
            ).status_code
            == 404
        )
        assert (
            client.post(
                f"/api/access/projects/{project['id']}/scan",
                files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
            ).status_code
            == 422
        )


def test_provenance_verify_media_check_is_stored(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/provenance/records",
            data={
                "title": "Market photo",
                "creator": "Mara",
                "licence": "CC BY 4.0",
                "disclosure_status": "human-made",
            },
            files={"file": ("market.png", _png_bytes(), "image/png")},
        )
        assert created.status_code == 201, created.text
        record = created.json()

        verified = client.post(f"/api/provenance/records/{record['id']}/verify")
        assert verified.status_code == 200, verified.text
        body = verified.json()
        assert body["matches"] is True
        assert body["media_verify"] is not None
        check_ids = [check["id"] for check in body["media_verify"]["checks"]]
        assert "sha256" in check_ids
        assert "format" in check_ids
        assert "ai_markers" in check_ids
        assert body["media_verify"]["sha256"] == record["sha256"]
        assert "not a definitive authenticity verdict" in body["media_verify"]["note"]
        assert body["verified_at"]

        stored = client.get(f"/api/provenance/records/{record['id']}").json()
        assert stored["media_verify"]["sha256"] == record["sha256"]
        assert stored["verified_at"] == body["verified_at"]

        fake = client.post(
            "/api/provenance/records",
            files={"file": ("fake.jpg", b"not-really-an-image", "image/jpeg")},
        ).json()
        unreadable = client.post(f"/api/provenance/records/{fake['id']}/verify")
        assert unreadable.status_code == 200
        assert unreadable.json()["media_verify"] is None
        assert "not a readable image" in unreadable.json()["media_error"]
        assert client.post("/api/provenance/records/prv-missing/verify").status_code == 404


def test_wave2_scribe_text_tool_endpoint(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        result = client.post(
            "/api/scribe/analyze",
            json={"text": "Mara: Hello there.\nTom: Welcome to the show."},
        )
        assert result.status_code == 200, result.text
        body = result.json()
        assert body["speakers"] == ["Mara", "Tom"]
        assert len(body["chapters"]) >= 1
        assert client.post("/api/scribe/analyze", json={"text": " "}).status_code == 422
