from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.audit import AuditLog


def _client(tmp_path: Path) -> tuple[TestClient, Settings]:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    return TestClient(create_app(settings)), settings


def test_audit_verify_and_jsonl_export(tmp_path: Path) -> None:
    client, settings = _client(tmp_path)
    with client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        assert (
            client.post(
                f"/api/personas/{persona['id']}/memories",
                json={"content": "Audit trail memory."},
            ).status_code
            == 201
        )
        client.put("/api/wellbeing/settings", json={"daily_minutes": 30})

        verify = client.get("/api/audit/verify")
        assert verify.status_code == 200
        body = verify.json()
        assert body["format"] == "avatar-audit-log-v1"
        assert body["verified"] is True
        assert body["entries"] >= 2
        assert isinstance(body["tail_hash"], str) and len(body["tail_hash"]) == 64

        exported = client.get("/api/audit/export")
        assert exported.status_code == 200
        assert exported.headers["content-type"].startswith("application/x-ndjson")
        disposition = exported.headers["content-disposition"]
        assert disposition.startswith('attachment; filename="avatar-audit-')
        assert disposition.endswith('.jsonl"')
        lines = [line for line in exported.text.splitlines() if line.strip()]
        assert len(lines) == body["entries"]
        parsed = [json.loads(line) for line in lines]
        events = [entry["event"] for entry in parsed]
        assert "memory_added" in events
        assert "wellbeing_settings_updated" in events
        assert parsed[-1]["hash"] == body["tail_hash"]
        # Exporting is read-only and does not append new audit entries.
        assert client.get("/api/audit/verify").json()["entries"] == len(lines)

        # Tampering with the log is detected.
        audit_path = settings.home / "audit.jsonl"
        with audit_path.open("a", encoding="utf-8") as handle:
            handle.write('{"event":"tampered","hash":"0"}\n')
        broken = client.get("/api/audit/verify").json()
        assert broken["verified"] is False
        assert broken["entries"] == len(lines) + 1
    client.close()

    empty_client, empty_settings = _client(tmp_path / "empty")
    with empty_client:
        summary = empty_client.get("/api/audit/verify").json()
        assert summary == {
            "format": "avatar-audit-log-v1",
            "verified": True,
            "entries": 0,
            "tail_hash": None,
        }
        empty_export = empty_client.get("/api/audit/export")
        assert empty_export.status_code == 200
        assert empty_export.text == ""
        assert AuditLog(empty_settings.home).summary()["entries"] == 0
