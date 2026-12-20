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


def test_live_show_scribe_labels_segments_and_notes(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        empty = client.post("/api/live-show/projects", json={"title": "Empty show"}).json()
        assert client.post(f"/api/live-show/projects/{empty['id']}/scribe").status_code == 422
        assert client.post("/api/live-show/projects/lvs-missing/scribe").status_code == 404

        project = client.post(
            "/api/live-show/projects",
            json={"title": "Friday Workshop", "host": "Mara", "intro": ""},
        ).json()
        client.post(
            f"/api/live-show/projects/{project['id']}/cues",
            json={
                "title": "Opening",
                "offset_seconds": 0,
                "duration_seconds": 120,
                "kind": "intro",
                "notes": "Mara: Welcome to the show.",
            },
        )
        client.post(
            f"/api/live-show/projects/{project['id']}/cues",
            json={
                "title": "Interview",
                "offset_seconds": 120,
                "duration_seconds": 300,
                "kind": "interview",
                "notes": "Tom: Glad to be here.",
            },
        )
        scribed = client.post(f"/api/live-show/projects/{project['id']}/scribe")
        assert scribed.status_code == 200, scribed.text
        scribe = scribed.json()["scribe"]
        assert scribe["speakers"] == ["Mara", "Tom"]
        assert len(scribe["chapters"]) >= 1
        assert scribe["label"] == "Local speaker labels"
        stored = client.get(f"/api/live-show/projects/{project['id']}").json()
        assert stored["scribe"]["speakers"] == ["Mara", "Tom"]


def test_access_project_scribe_from_source_text(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        empty = client.post(
            "/api/access/projects", json={"title": "Empty page", "source_text": ""}
        ).json()
        assert client.post(f"/api/access/projects/{empty['id']}/scribe").status_code == 422
        assert client.post("/api/access/projects/acc-missing/scribe").status_code == 404

        project = client.post(
            "/api/access/projects",
            json={
                "title": "Opening hours",
                "source_text": (
                    "Mara: The library opens at nine.\nTom: It closes at six on weekdays."
                ),
            },
        ).json()
        scribed = client.post(f"/api/access/projects/{project['id']}/scribe")
        assert scribed.status_code == 200, scribed.text
        body = scribed.json()
        assert body["scribe"]["speakers"] == ["Mara", "Tom"]
        assert body["scribe"]["speaker_count"] == 2
        assert len(body["scribe"]["chapters"]) >= 1
        stored = client.get(f"/api/access/projects/{project['id']}").json()
        assert stored["scribe"]["speakers"] == ["Mara", "Tom"]

        updated = client.put(
            f"/api/access/projects/{project['id']}",
            json={"source_text": "The library opens at nine every day."},
        )
        assert updated.status_code == 200
        assert updated.json()["scribe"] is None


def test_venue_project_scans_document_into_intro(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/venue/projects",
            json={"title": "Lantern Hall", "place": "Ground floor", "intro": ""},
        ).json()
        assert (
            client.post(
                "/api/venue/projects/ven-missing/scan",
                files={"file": ("guide.txt", b"Welcome to the hall.", "text/plain")},
            ).status_code
            == 404
        )
        scanned = client.post(
            f"/api/venue/projects/{project['id']}/scan",
            files={
                "file": (
                    "guide.txt",
                    b"Welcome to the hall. The main gallery is on the east side.",
                    "text/plain",
                )
            },
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert body["intro"].startswith("Welcome to the hall.")
        assert body["scan"]["filename"] == "guide.txt"
        assert body["scan"]["chars"] > 0
        assert body["scan"]["words"] >= 8
        assert "text" in body["scan"]

        kept = client.post(
            f"/api/venue/projects/{project['id']}/scan",
            files={"file": ("other.md", b"Other text should not replace intro.", "text/markdown")},
        )
        assert kept.status_code == 200
        assert kept.json()["intro"].startswith("Welcome to the hall.")
        assert kept.json()["scan"]["filename"] == "other.md"

        replaced = client.post(
            f"/api/venue/projects/{project['id']}/scan",
            data={"replace": "true"},
            files={"file": ("new.txt", b"New visitor entrance text.", "text/plain")},
        )
        assert replaced.status_code == 200
        assert replaced.json()["intro"] == "New visitor entrance text."
        assert replaced.json()["scan"]["filename"] == "new.txt"

        bad = client.post(
            f"/api/venue/projects/{project['id']}/scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]


def test_documentary_project_scans_document_into_source(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/documentary/projects", json={"title": "Lantern Makers"}
        ).json()
        assert (
            client.post(
                "/api/documentary/projects/doc-missing/scan",
                files={"file": ("notes.txt", b"hello", "text/plain")},
            ).status_code
            == 404
        )
        scanned = client.post(
            f"/api/documentary/projects/{project['id']}/scan",
            files={
                "file": (
                    "notes.txt",
                    b"Mara: We folded lanterns every winter.\nTom: Families passed it down.",
                    "text/plain",
                )
            },
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert len(body["sources"]) == 1
        source = body["sources"][0]
        assert source["title"] == "notes"
        assert source["kind"] == "note"
        assert "Mara: We folded lanterns" in source["transcript"]
        assert body["scan"]["filename"] == "notes.txt"
        assert body["scan"]["source_id"] == source["id"]
        assert body["scan"]["replaced"] is False

        second = client.post(
            f"/api/documentary/projects/{project['id']}/scan",
            files={"file": ("archive.txt", b"Elder: The craft stayed in families.", "text/plain")},
        )
        assert second.status_code == 200
        second_body = second.json()
        assert len(second_body["sources"]) == 2
        second_id = second_body["scan"]["source_id"]

        replaced = client.post(
            f"/api/documentary/projects/{project['id']}/scan",
            data={"replace": "true"},
            files={"file": ("archive.txt", b"Elder: Updated archive transcript.", "text/plain")},
        )
        assert replaced.status_code == 200, replaced.text
        replaced_body = replaced.json()
        assert len(replaced_body["sources"]) == 2
        assert replaced_body["scan"]["source_id"] == second_id
        assert replaced_body["scan"]["replaced"] is True
        updated_source = next(
            item for item in replaced_body["sources"] if item["id"] == second_id
        )
        assert updated_source["transcript"] == "Elder: Updated archive transcript."
        assert "Mara: We folded lanterns" in replaced_body["sources"][0]["transcript"]

        bad = client.post(
            f"/api/documentary/projects/{project['id']}/scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]


def test_visual_novel_scribe_joins_scene_speakers(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/visual-novel/projects", json={"title": "The Lantern Road"}
        ).json()
        assert client.post(f"/api/visual-novel/projects/{project['id']}/scribe").status_code == 422
        assert client.post("/api/visual-novel/projects/vn-missing/scribe").status_code == 404

        client.post(
            f"/api/visual-novel/projects/{project['id']}/scenes",
            json={"title": "Gate", "speaker": "Mara", "text": "The gate is open."},
        )
        client.post(
            f"/api/visual-novel/projects/{project['id']}/scenes",
            json={"title": "Path", "speaker": "Tom", "text": "Let us go in."},
        )
        scribed = client.post(f"/api/visual-novel/projects/{project['id']}/scribe")
        assert scribed.status_code == 200, scribed.text
        body = scribed.json()
        assert body["scribe"]["speakers"] == ["Mara", "Tom"]
        assert body["scribe"]["speaker_count"] == 2
        assert len(body["scribe"]["chapters"]) >= 1
        stored = client.get(f"/api/visual-novel/projects/{project['id']}").json()
        assert stored["scribe"]["speakers"] == ["Mara", "Tom"]


def test_puppet_scribe_uses_cast_names(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/puppet/projects", json={"title": "The Lost Lantern", "cast": ["fox", "owl"]}
        ).json()
        assert client.post(f"/api/puppet/projects/{project['id']}/scribe").status_code == 422
        assert client.post("/api/puppet/projects/ppt-missing/scribe").status_code == 404

        client.post(
            f"/api/puppet/projects/{project['id']}/scenes",
            json={"title": "Opening", "speaker_id": "fox", "text": "Where is the lantern?"},
        )
        client.post(
            f"/api/puppet/projects/{project['id']}/scenes",
            json={"title": "Reply", "speaker_id": "owl", "text": "Let us look together."},
        )
        scribed = client.post(f"/api/puppet/projects/{project['id']}/scribe")
        assert scribed.status_code == 200, scribed.text
        body = scribed.json()
        assert body["scribe"]["speakers"] == ["Rusty the Fox", "Olive the Owl"]
        assert body["scribe"]["speaker_count"] == 2
        assert len(body["scribe"]["chapters"]) >= 1
        stored = client.get(f"/api/puppet/projects/{project['id']}").json()
        assert stored["scribe"]["speakers"] == ["Rusty the Fox", "Olive the Owl"]


def test_language_pronunciation_check_is_text_comparison(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        deck = client.post(
            "/api/language/decks",
            json={"title": "Travel Spanish", "language": "es", "level": "beginner"},
        ).json()
        phrase = client.post(
            f"/api/language/decks/{deck['id']}/phrases",
            json={"source": "Good morning", "target": "Buenos dias", "note": "greeting"},
        ).json()

        exact = client.post(
            f"/api/language/decks/{deck['id']}/phrases/{phrase['id']}/pronunciation",
            json={"spoken_text": "  Buenos Dias! "},
        )
        assert exact.status_code == 200, exact.text
        result = exact.json()
        assert result["score"] == 100
        assert result["matched"] is True
        assert "Excellent match" in result["feedback"]
        assert result["method"] == "normalized-text-similarity"
        assert result["label"] == "Local text comparison"
        assert "no audio is recorded or analysed" in result["note"]
        assert "Real pronunciation scoring needs a local speech/phoneme model." in result["note"]
        assert result["phrase_id"] == phrase["id"]

        partial = client.post(
            f"/api/language/decks/{deck['id']}/phrases/{phrase['id']}/pronunciation",
            json={"text": "Buenos noches"},
        )
        assert partial.status_code == 200, partial.text
        partial_body = partial.json()
        assert 0 <= partial_body["score"] < 100
        assert partial_body["spoken_text"] == "Buenos noches"
        assert partial_body["feedback"]

        stored = client.get(f"/api/language/decks/{deck['id']}").json()
        assert stored["phrases"][0]["pronunciation"]["score"] == partial_body["score"]
        assert stored["phrases"][0]["pronunciation"]["spoken_text"] == "Buenos noches"

        assert (
            client.post(
                f"/api/language/decks/{deck['id']}/phrases/{phrase['id']}/pronunciation",
                json={"spoken_text": "   "},
            ).status_code
            == 422
        )
        assert (
            client.post(
                f"/api/language/decks/{deck['id']}/phrases/lnp-missing/pronunciation",
                json={"spoken_text": "hola"},
            ).status_code
            == 404
        )
        assert (
            client.post(
                "/api/language/decks/lng-missing/phrases/lnp-missing/pronunciation",
                json={"spoken_text": "hola"},
            ).status_code
            == 404
        )


def test_choreo_scribe_analyzes_moves(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/choreo/projects", json={"title": "Lantern Shuffle", "bpm": 100}
        ).json()
        assert client.post(f"/api/choreo/projects/{project['id']}/scribe").status_code == 422
        assert client.post("/api/choreo/projects/cho-missing/scribe").status_code == 404

        client.post(
            f"/api/choreo/projects/{project['id']}/moves",
            json={
                "name": "Step touch",
                "counts": 8,
                "instruction": "Step right and clap twice.",
                "formation": "Two lines",
            },
        )
        client.post(
            f"/api/choreo/projects/{project['id']}/moves",
            json={
                "name": "Turn",
                "counts": 4,
                "instruction": "Turn to the left.",
                "formation": "Circle",
            },
        )
        scribed = client.post(f"/api/choreo/projects/{project['id']}/scribe")
        assert scribed.status_code == 200, scribed.text
        body = scribed.json()
        assert len(body["scribe"]["turns"]) == 2
        assert body["scribe"]["speaker_count"] >= 1
        assert len(body["scribe"]["chapters"]) >= 1
        assert body["scribe"]["label"] == "Local speaker labels"
        assert "Step touch" in body["scribe"]["turns"][0]["text"]
        stored = client.get(f"/api/choreo/projects/{project['id']}").json()
        assert stored["scribe"]["turns"][0]["text"].startswith("Step touch")


def test_provenance_scan_suggests_fields_without_creating_record(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        assert client.get("/api/provenance/records").json()["records"] == []
        scanned = client.post(
            "/api/provenance/scan",
            files={
                "file": (
                    "market-notes.txt",
                    b"Mara: Field recording notes for the market scene.\nLicence: CC BY 4.0.",
                    "text/plain",
                )
            },
        )
        assert scanned.status_code == 200, scanned.text
        body = scanned.json()
        assert body["title"] == "market-notes"
        assert body["source"] == "market-notes.txt"
        assert "Field recording notes" in body["notes"]
        assert "Field recording notes" in body["excerpt"]
        assert body["scan"]["filename"] == "market-notes.txt"
        assert body["scan"]["words"] >= 10
        assert "text" in body["scan"]
        assert body["created"] is False
        assert "no ledger record was created" in body["note"]
        assert client.get("/api/provenance/records").json()["records"] == []

        bad = client.post(
            "/api/provenance/scan",
            files={"file": ("scan.pdf", b"%PDF-fake", "application/pdf")},
        )
        assert bad.status_code == 422
        assert "OCR" in bad.json()["detail"]
        empty = client.post(
            "/api/provenance/scan",
            files={"file": ("empty.txt", b"", "text/plain")},
        )
        assert empty.status_code == 422
