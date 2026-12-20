from __future__ import annotations

import hashlib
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
    Image.new("RGB", (16, 16), (240, 230, 210)).save(buffer, format="PNG")
    return buffer.getvalue()


def test_tabletop_campaign_scribe_labels_notes_and_log(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        campaign = client.post(
            "/api/tabletop/campaigns",
            json={"name": "The Lantern Road", "npcs": ["innkeeper", "guard-captain"]},
        ).json()
        assert client.post(f"/api/tabletop/campaigns/{campaign['id']}/scribe").status_code == 422
        assert client.post("/api/tabletop/campaigns/campaign-missing/scribe").status_code == 404

        client.post(
            f"/api/tabletop/campaigns/{campaign['id']}/notes",
            json={"title": "", "text": "Mara: We found the lantern."},
        )
        client.post(
            f"/api/tabletop/campaigns/{campaign['id']}/notes",
            json={"title": "", "text": "Tom: Let us head north."},
        )
        scribed = client.post(f"/api/tabletop/campaigns/{campaign['id']}/scribe")
        assert scribed.status_code == 200, scribed.text
        body = scribed.json()
        assert body["scribe"]["speakers"] == ["Mara", "Tom"]
        assert body["scribe"]["speaker_count"] == 2
        assert len(body["scribe"]["chapters"]) >= 1
        assert body["scribe"]["label"] == "Local speaker labels"
        stored = client.get(f"/api/tabletop/campaigns/{campaign['id']}").json()
        assert stored["scribe"]["speakers"] == ["Mara", "Tom"]

        log_campaign = client.post(
            "/api/tabletop/campaigns",
            json={"name": "Log only", "npcs": ["innkeeper"]},
        ).json()
        client.post(
            f"/api/tabletop/campaigns/{log_campaign['id']}/turn",
            json={"action": "I ask about the road", "npc_id": "innkeeper"},
        )
        log_scribed = client.post(f"/api/tabletop/campaigns/{log_campaign['id']}/scribe")
        assert log_scribed.status_code == 200, log_scribed.text
        assert log_scribed.json()["scribe"]["speakers"] == ["Mara the Innkeeper"]


def test_live_show_scan_updates_intro_when_empty_or_replace(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/live-show/projects",
            json={"title": "Friday Workshop", "host": "Mara", "intro": ""},
        ).json()
        assert (
            client.post(
                "/api/live-show/projects/lvs-missing/scan",
                files={"file": ("notes.txt", b"Welcome.", "text/plain")},
            ).status_code
            == 404
        )
        scanned = client.post(
            f"/api/live-show/projects/{project['id']}/scan",
            files={
                "file": (
                    "rundown.txt",
                    b"Welcome to the hall. The show starts at eight.",
                    "text/plain",
                )
            },
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert body["intro"].startswith("Welcome to the hall.")
        assert body["scan"]["filename"] == "rundown.txt"
        assert body["scan"]["updated_intro"] is True
        assert body["scan"]["words"] >= 6
        assert "text" in body["scan"]

        kept = client.post(
            f"/api/live-show/projects/{project['id']}/scan",
            files={"file": ("other.md", b"Other text should not replace intro.", "text/markdown")},
        )
        assert kept.status_code == 200
        assert kept.json()["intro"].startswith("Welcome to the hall.")
        assert kept.json()["scan"]["filename"] == "other.md"
        assert kept.json()["scan"]["updated_intro"] is False

        replaced = client.post(
            f"/api/live-show/projects/{project['id']}/scan",
            data={"replace": "true"},
            files={"file": ("new.txt", b"New run of show.", "text/plain")},
        )
        assert replaced.status_code == 200
        assert replaced.json()["intro"] == "New run of show."
        assert replaced.json()["scan"]["updated_intro"] is True
        stored = client.get(f"/api/live-show/projects/{project['id']}").json()
        assert stored["scan"]["filename"] == "new.txt"

        bad = client.post(
            f"/api/live-show/projects/{project['id']}/scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]


def test_choreo_scan_fills_project_notes(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/choreo/projects", json={"title": "Lantern Shuffle", "bpm": 100}
        ).json()
        assert (
            client.post(
                "/api/choreo/projects/cho-missing/scan",
                files={"file": ("notes.txt", b"hello", "text/plain")},
            ).status_code
            == 404
        )
        scanned = client.post(
            f"/api/choreo/projects/{project['id']}/scan",
            files={"file": ("notes.txt", b"Count 1-8: step touch. Count 9-16: turn.", "text/plain")},
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert body["notes"] == "Count 1-8: step touch. Count 9-16: turn."
        assert body["scan"]["filename"] == "notes.txt"
        assert body["scan"]["updated_notes"] is True

        kept = client.post(
            f"/api/choreo/projects/{project['id']}/scan",
            files={"file": ("other.txt", b"Other move notes.", "text/plain")},
        )
        assert kept.status_code == 200
        assert kept.json()["notes"] == "Count 1-8: step touch. Count 9-16: turn."
        assert kept.json()["scan"]["updated_notes"] is False

        replaced = client.post(
            f"/api/choreo/projects/{project['id']}/scan",
            data={"replace": "true"},
            files={"file": ("new.txt", b"New routine notes.", "text/plain")},
        )
        assert replaced.status_code == 200
        assert replaced.json()["notes"] == "New routine notes."
        assert replaced.json()["scan"]["updated_notes"] is True
        stored = client.get(f"/api/choreo/projects/{project['id']}").json()
        assert stored["notes"] == "New routine notes."

        bad = client.post(
            f"/api/choreo/projects/{project['id']}/scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]


def test_puppet_scan_fills_project_notes(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/puppet/projects", json={"title": "The Lost Lantern", "cast": ["fox", "owl"]}
        ).json()
        assert (
            client.post(
                "/api/puppet/projects/ppt-missing/scan",
                files={"file": ("notes.txt", b"hello", "text/plain")},
            ).status_code
            == 404
        )
        scanned = client.post(
            f"/api/puppet/projects/{project['id']}/scan",
            files={"file": ("script.txt", b"Fox: Where is the lantern?", "text/plain")},
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert body["notes"] == "Fox: Where is the lantern?"
        assert body["scan"]["filename"] == "script.txt"
        assert body["scan"]["updated_notes"] is True

        kept = client.post(
            f"/api/puppet/projects/{project['id']}/scan",
            files={"file": ("other.txt", b"Owl: Let us look together.", "text/plain")},
        )
        assert kept.status_code == 200
        assert kept.json()["notes"] == "Fox: Where is the lantern?"
        assert kept.json()["scan"]["updated_notes"] is False

        replaced = client.post(
            f"/api/puppet/projects/{project['id']}/scan",
            data={"replace": "true"},
            files={"file": ("new.txt", b"Owl: New play notes.", "text/plain")},
        )
        assert replaced.status_code == 200
        assert replaced.json()["notes"] == "Owl: New play notes."
        assert replaced.json()["scan"]["updated_notes"] is True

        bad = client.post(
            f"/api/puppet/projects/{project['id']}/scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]


def test_visual_novel_scan_fills_project_notes(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/visual-novel/projects", json={"title": "The Lantern Road"}
        ).json()
        assert (
            client.post(
                "/api/visual-novel/projects/vn-missing/scan",
                files={"file": ("notes.txt", b"hello", "text/plain")},
            ).status_code
            == 404
        )
        scanned = client.post(
            f"/api/visual-novel/projects/{project['id']}/scan",
            files={"file": ("outline.txt", b"Mara: The gate is open.", "text/plain")},
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert body["notes"] == "Mara: The gate is open."
        assert body["scan"]["filename"] == "outline.txt"
        assert body["scan"]["updated_notes"] is True

        kept = client.post(
            f"/api/visual-novel/projects/{project['id']}/scan",
            files={"file": ("other.txt", b"Tom: Let us go in.", "text/plain")},
        )
        assert kept.status_code == 200
        assert kept.json()["notes"] == "Mara: The gate is open."
        assert kept.json()["scan"]["updated_notes"] is False

        replaced = client.post(
            f"/api/visual-novel/projects/{project['id']}/scan",
            data={"replace": "true"},
            files={"file": ("new.txt", b"Tom: New story notes.", "text/plain")},
        )
        assert replaced.status_code == 200
        assert replaced.json()["notes"] == "Tom: New story notes."
        assert replaced.json()["scan"]["updated_notes"] is True

        bad = client.post(
            f"/api/visual-novel/projects/{project['id']}/scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]


def test_campaign_scan_fills_brief_key_message(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/campaign/projects",
            json={"title": "Spring launch", "product": "Lantern Notes", "key_message": ""},
        ).json()
        assert (
            client.post(
                "/api/campaign/projects/cmp-missing/scan",
                files={"file": ("notes.txt", b"hello", "text/plain")},
            ).status_code
            == 404
        )
        scanned = client.post(
            f"/api/campaign/projects/{project['id']}/scan",
            files={"file": ("brief.txt", b"A calmer way to plan the week.", "text/plain")},
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert body["key_message"] == "A calmer way to plan the week."
        assert body["scan"]["filename"] == "brief.txt"
        assert body["scan"]["updated_key_message"] is True

        kept = client.post(
            f"/api/campaign/projects/{project['id']}/scan",
            files={"file": ("other.txt", b"Other message should not replace.", "text/plain")},
        )
        assert kept.status_code == 200
        assert kept.json()["key_message"] == "A calmer way to plan the week."
        assert kept.json()["scan"]["updated_key_message"] is False

        replaced = client.post(
            f"/api/campaign/projects/{project['id']}/scan",
            data={"replace": "true"},
            files={"file": ("new.txt", b"Launch week is here.", "text/plain")},
        )
        assert replaced.status_code == 200
        assert replaced.json()["key_message"] == "Launch week is here."
        assert replaced.json()["scan"]["updated_key_message"] is True

        bad = client.post(
            f"/api/campaign/projects/{project['id']}/scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]


def test_lookbook_scan_and_look_cutout(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/lookbook/projects",
            json={"title": "Autumn Notes", "season": "FW 2026", "intro": ""},
        ).json()
        assert (
            client.post(
                "/api/lookbook/projects/lb-missing/scan",
                files={"file": ("notes.txt", b"hello", "text/plain")},
            ).status_code
            == 404
        )
        scanned = client.post(
            f"/api/lookbook/projects/{project['id']}/scan",
            files={"file": ("notes.txt", b"Quiet tailoring in warm wool.", "text/plain")},
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert body["intro"] == "Quiet tailoring in warm wool."
        assert body["scan"]["filename"] == "notes.txt"
        assert body["scan"]["updated_intro"] is True

        kept = client.post(
            f"/api/lookbook/projects/{project['id']}/scan",
            files={"file": ("other.txt", b"Other intro text.", "text/plain")},
        )
        assert kept.status_code == 200
        assert kept.json()["intro"] == "Quiet tailoring in warm wool."
        assert kept.json()["scan"]["updated_intro"] is False

        replaced = client.post(
            f"/api/lookbook/projects/{project['id']}/scan",
            data={"replace": "true"},
            files={"file": ("new.txt", b"New collection statement.", "text/plain")},
        )
        assert replaced.status_code == 200
        assert replaced.json()["intro"] == "New collection statement."
        assert replaced.json()["scan"]["updated_intro"] is True
        bad = client.post(
            f"/api/lookbook/projects/{project['id']}/scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]

        look = client.post(
            f"/api/lookbook/projects/{project['id']}/looks",
            json={"title": "Coat and scarf"},
        ).json()
        no_image = client.post(
            f"/api/lookbook/projects/{project['id']}/looks/{look['id']}/cutout"
        )
        assert no_image.status_code == 422
        assert "Cutout" in no_image.json()["detail"]
        assert (
            client.post(
                f"/api/lookbook/projects/{project['id']}/looks/lbl-missing/cutout"
            ).status_code
            == 404
        )

        generated = client.post(
            f"/api/lookbook/projects/{project['id']}/looks/{look['id']}/image"
        )
        assert generated.status_code == 200, generated.text
        cutout = client.post(
            f"/api/lookbook/projects/{project['id']}/looks/{look['id']}/cutout"
        )
        assert cutout.status_code == 200, cutout.text
        cutout_body = cutout.json()
        assert cutout_body["cutout_id"].startswith("cut-")
        assert cutout_body["cutout_url"] == f"/api/cutout/images/{cutout_body['cutout_id']}"
        assert cutout_body["cutout_label"]
        assert cutout_body["cutout_source"] == "look image"
        assert cutout_body["cutout_note"]
        image = client.get(cutout_body["cutout_url"])
        assert image.status_code == 200
        assert image.headers["content-type"].startswith("image/png")
        assert image.content.startswith(b"\x89PNG")

        stored = client.get(f"/api/lookbook/projects/{project['id']}").json()
        stored_look = stored["looks"][0]
        assert stored_look["cutout_url"] == cutout_body["cutout_url"]
        assert stored_look["cutout_label"] == cutout_body["cutout_label"]

        uploaded = client.post(
            f"/api/lookbook/projects/{project['id']}/looks/{look['id']}/cutout",
            files={"file": ("look-photo.png", _png_bytes(), "image/png")},
        )
        assert uploaded.status_code == 200, uploaded.text
        uploaded_body = uploaded.json()
        assert uploaded_body["cutout_source"] == "uploaded photo"
        assert uploaded_body["cutout_url"].startswith("/api/cutout/images/cut-")
        invalid = client.post(
            f"/api/lookbook/projects/{project['id']}/looks/{look['id']}/cutout",
            files={"file": ("bad.png", b"not-an-image", "image/png")},
        )
        assert invalid.status_code == 422


def test_provenance_create_record_from_scan(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        assert client.get("/api/provenance/records").json()["records"] == []
        payload = b"Mara: Field recording notes for the market scene.\nLicence: CC BY 4.0."
        created = client.post(
            "/api/provenance/records/from-scan",
            files={"file": ("market-notes.txt", payload, "text/plain")},
        )
        assert created.status_code == 201, created.text
        record = created.json()
        assert record["id"].startswith("prv-")
        assert record["title"] == "market-notes"
        assert record["source"] == "scanned document"
        assert record["creator"] == ""
        assert record["licence"] == ""
        assert record["disclosure_status"] == "unknown"
        assert record["disclosure_title"] == "Unknown / not stated"
        assert "Field recording notes" in record["notes"]
        assert "Field recording notes" in record["excerpt"]
        assert record["scan"]["filename"] == "market-notes.txt"
        assert record["scan"]["words"] >= 10
        assert record["sha256"] == hashlib.sha256(payload).hexdigest()
        assert record["bytes"] == len(payload)
        stored_file = client.get(record["file_url"])
        assert stored_file.status_code == 200
        assert stored_file.content == payload

        records = client.get("/api/provenance/records").json()["records"]
        assert [item["id"] for item in records] == [record["id"]]
        assert records[0]["title"] == "market-notes"
        assert records[0]["source"] == "scanned document"

        bad = client.post(
            "/api/provenance/records/from-scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]
        empty = client.post(
            "/api/provenance/records/from-scan",
            files={"file": ("empty.txt", b"", "text/plain")},
        )
        assert empty.status_code == 422
        assert len(client.get("/api/provenance/records").json()["records"]) == 1


def test_audio_description_scan_stores_scan_and_notes(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/audio-description/projects",
            data={"title": "Garden film"},
            files={"video": ("garden.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        assert created.status_code == 201, created.text
        project = created.json()
        assert (
            client.post(
                "/api/audio-description/projects/ad-missing/scan",
                files={"file": ("notes.txt", b"hello", "text/plain")},
            ).status_code
            == 404
        )
        scanned = client.post(
            f"/api/audio-description/projects/{project['id']}/scan",
            files={"file": ("notes.txt", b"Morning light over the garden.", "text/plain")},
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert body["title"] == "Garden film"
        assert body["notes"] == "Morning light over the garden."
        assert body["scan"]["filename"] == "notes.txt"
        assert body["scan"]["updated_notes"] is True
        assert body["scan"]["updated_title"] is False

        kept = client.post(
            f"/api/audio-description/projects/{project['id']}/scan",
            files={"file": ("other.txt", b"Other notes should not replace.", "text/plain")},
        )
        assert kept.status_code == 200
        assert kept.json()["notes"] == "Morning light over the garden."
        assert kept.json()["scan"]["updated_notes"] is False

        replaced = client.post(
            f"/api/audio-description/projects/{project['id']}/scan",
            data={"replace": "true"},
            files={"file": ("new.txt", b"New project notes.", "text/plain")},
        )
        assert replaced.status_code == 200
        assert replaced.json()["notes"] == "New project notes."
        assert replaced.json()["scan"]["updated_notes"] is True

        bad = client.post(
            f"/api/audio-description/projects/{project['id']}/scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]

        untitled = client.post(
            "/api/audio-description/projects",
            files={"video": ("Video.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        assert untitled.status_code == 201, untitled.text
        untitled_body = untitled.json()
        assert untitled_body["title"] == "Video"
        retitled = client.post(
            f"/api/audio-description/projects/{untitled_body['id']}/scan",
            files={"file": ("film-notes.txt", b"Opening scene notes.", "text/plain")},
        )
        assert retitled.status_code == 200, retitled.text
        assert retitled.json()["title"] == "film-notes"
        assert retitled.json()["scan"]["updated_title"] is True
        stored = client.get(f"/api/audio-description/projects/{untitled_body['id']}").json()
        assert stored["notes"] == "Opening scene notes."
        assert stored["scan"]["filename"] == "film-notes.txt"
