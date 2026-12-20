from __future__ import annotations

import hashlib
import json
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


def test_provenance_record_hash_update_and_disclosure_page(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/provenance/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["c2pa_signed"] is False
        assert "not a c2pa" in body["note"].lower()
        assert [item["id"] for item in body["statuses"]] == [
            "unknown",
            "human-made",
            "ai-generated",
            "ai-assisted",
        ]

        payload = b"fake-media-bytes-for-hash"
        created = client.post(
            "/api/provenance/records",
            data={
                "title": "Winter market photo",
                "creator": "Mara",
                "source": "Local camera card",
                "licence": "CC BY 4.0",
                "disclosure_status": "human-made",
                "notes": "Taken at the winter market.",
            },
            files={"file": ("market.jpg", payload, "image/jpeg")},
        )
        assert created.status_code == 201
        record = created.json()
        record_id = record["id"]
        assert record_id.startswith("prv-")
        assert record["sha256"] == hashlib.sha256(payload).hexdigest()
        assert record["bytes"] == len(payload)
        assert record["disclosure_status"] == "human-made"
        assert record["disclosure_title"] == "Human-made"
        assert record["label"] == "Local media ledger"
        assert "not c2pa" in record["note"].lower() or "not a c2pa" in record["note"].lower()

        stored = client.get(record["file_url"])
        assert stored.status_code == 200
        assert stored.headers["content-type"].startswith("image/jpeg")
        assert stored.content == payload

        updated = client.put(
            f"/api/provenance/records/{record_id}",
            json={"title": "Winter market photo (edited)", "disclosure_status": "ai-assisted"},
        )
        assert updated.status_code == 200
        assert updated.json()["title"] == "Winter market photo (edited)"
        assert updated.json()["disclosure_title"] == "AI-assisted"
        details = client.put(
            f"/api/provenance/records/{record_id}",
            json={
                "creator": "Mara Chen",
                "source": "Local camera card",
                "licence": "CC BY-SA 4.0",
                "notes": "Edited ledger notes.",
            },
        )
        assert details.status_code == 200
        assert details.json()["creator"] == "Mara Chen"
        assert details.json()["source"] == "Local camera card"
        assert details.json()["licence"] == "CC BY-SA 4.0"
        assert details.json()["notes"] == "Edited ledger notes."
        assert details.json()["sha256"] == record["sha256"]
        assert (
            client.put(f"/api/provenance/records/{record_id}", json={"title": "   "}).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/provenance/records/{record_id}", json={"disclosure_status": "rumour"}
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/provenance/records",
                data={"title": "Bad"},
                files={"file": ("x.bin", payload, "application/octet-stream")},
            ).status_code
            == 201
        )
        assert (
            client.post(
                "/api/provenance/records",
                data={"title": "Bad status", "disclosure_status": "rumour"},
                files={"file": ("x.bin", payload, "application/octet-stream")},
            ).status_code
            == 422
        )
        empty = client.post(
            "/api/provenance/records",
            files={"file": ("empty.bin", b"", "application/octet-stream")},
        )
        assert empty.status_code == 400

        page = client.get(record["page_url"])
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        document = page.text
        assert "Winter market photo (edited)" in document
        assert record["sha256"] in document
        assert "AI-assisted" in document
        assert "Mara Chen" in document
        assert "CC BY-SA 4.0" in document
        assert "not a C2PA signature" in document
        exported = client.get(record["export_url"])
        assert exported.status_code == 200
        assert "attachment" in exported.headers["content-disposition"]
        json_export = client.get(f"/api/provenance/records/{record_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == record_id
        assert json_body["title"] == "Winter market photo (edited)"
        assert json_body["creator"] == "Mara Chen"
        assert json_body["sha256"] == record["sha256"]
        assert (
            client.get("/api/provenance/records/prv-missing/export?format=json").status_code
            == 404
        )
        pdf = client.get(f"/api/provenance/records/{record_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 1500
        assert (
            client.get(f"/api/provenance/records/{record_id}/export?format=docx").status_code
            == 422
        )

        ledger = client.get("/api/provenance/ledger.csv")
        assert ledger.status_code == 200
        assert ledger.headers["content-type"].startswith("text/csv")
        assert "attachment" in ledger.headers["content-disposition"]
        csv_text = ledger.text
        assert csv_text.splitlines()[0].startswith("id,title,creator,source,licence")
        assert record_id in csv_text
        assert "Winter market photo (edited)" in csv_text
        assert record["sha256"] in csv_text
        assert "ai-assisted" in csv_text

        verified = client.post(f"/api/provenance/records/{record_id}/verify")
        assert verified.status_code == 200
        verdict = verified.json()
        assert verdict["record_id"] == record_id
        assert verdict["file_present"] is True
        assert verdict["matches"] is True
        assert verdict["expected_sha256"] == record["sha256"]
        assert verdict["actual_sha256"] == record["sha256"]
        assert "matches" in verdict["note"]
        files_dir = tmp_path / "home" / "provenance" / "files"
        records_data = json.loads(
            (tmp_path / "home" / "provenance" / "records.json").read_text(encoding="utf-8")
        )
        stored_name = next(
            item["stored_filename"]
            for item in records_data["records"]
            if item["id"] == record_id
        )
        stored_copy = files_dir / stored_name
        assert stored_copy.read_bytes() == payload
        stored_copy.write_bytes(b"tampered-media-bytes-for-hash")
        mismatch = client.post(f"/api/provenance/records/{record_id}/verify")
        assert mismatch.status_code == 200
        mismatch_body = mismatch.json()
        assert mismatch_body["file_present"] is True
        assert mismatch_body["matches"] is False
        assert mismatch_body["actual_sha256"] != record["sha256"]
        assert "differs" in mismatch_body["note"]
        assert client.post("/api/provenance/records/prv-missing/verify").status_code == 404

        listed = client.get("/api/provenance/records")
        assert listed.status_code == 200
        assert record_id in [item["id"] for item in listed.json()["records"]]
        assert client.get("/api/provenance/records/prv-missing").status_code == 404
        assert client.delete(f"/api/provenance/records/{record_id}").status_code == 204
        assert client.get(record["file_url"]).status_code == 404
        assert client.get(record["page_url"]).status_code == 404
        assert client.delete(f"/api/provenance/records/{record_id}").status_code == 404
