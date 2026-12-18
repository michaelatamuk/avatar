from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.services.audit import AuditLog


def test_audit_log_hash_chain_and_tamper_detection(tmp_path: Path) -> None:
    log = AuditLog(tmp_path)
    first = log.record("approval_requested", conversation_id="c1", tool_name="save_note")
    second = log.record("approval_resolved", conversation_id="c1", approved=True)
    third = log.record("tool_executed", tool="save_note", file="note-1.md")
    assert first["prev_hash"] == "0" * 64
    assert second["prev_hash"] == first["hash"]
    assert third["prev_hash"] == second["hash"]
    assert log.verify() is True
    recent = log.recent(2)
    assert [entry["event"] for entry in recent] == ["tool_executed", "approval_resolved"]

    lines = log.path.read_text(encoding="utf-8").splitlines()
    lines[1] = lines[1].replace('"approved": true', '"approved": false')
    log.path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    assert log.verify() is False


def test_audit_endpoint_lists_entries(client: TestClient) -> None:
    settings = client.app.state.settings  # type: ignore[attr-defined]
    log = AuditLog(settings.home)
    log.record("approval_requested", conversation_id="c1", tool_name="save_note")
    response = client.get("/api/audit?limit=10")
    assert response.status_code == 200
    body = response.json()
    assert len(body) == 1
    assert body[0]["event"] == "approval_requested"
    assert body[0]["tool_name"] == "save_note"
