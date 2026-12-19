from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_audit_event_counts(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        nova = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        for index in range(2):
            client.post(f"/api/personas/{nova['id']}/memories", json={"content": f"Count {index}"})
        client.put("/api/wellbeing/settings", json={"daily_minutes": 15})
        body = client.get("/api/audit/events").json()
        assert body["total"] >= 3
        by_event = {item["event"]: item["count"] for item in body["events"]}
        assert by_event["memory_added"] == 2
        assert by_event["wellbeing_settings_updated"] >= 1
        assert body["total"] == sum(by_event.values())
        counts = [item["count"] for item in body["events"]]
        assert counts == sorted(counts, reverse=True)
