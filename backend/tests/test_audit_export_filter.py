from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_audit_export_event_filter(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        for index in range(2):
            client.post(
                f"/api/personas/{persona['id']}/memories",
                json={"content": f"Filtered export {index}"},
            )
        client.put("/api/wellbeing/settings", json={"daily_minutes": 20})
        exported = client.get("/api/audit/export?event=memory_added")
        assert exported.status_code == 200
        assert exported.headers["content-disposition"].endswith('.jsonl"')
        lines = [line for line in exported.text.splitlines() if line.strip()]
        assert len(lines) == 2
        events = [json.loads(line) for line in lines]
        assert all(item["event"] == "memory_added" for item in events)
        none = client.get("/api/audit/export?event=no_such_event")
        assert none.status_code == 200 and none.text == ""
        full = client.get("/api/audit/export")
        assert len(full.text.splitlines()) >= 3
