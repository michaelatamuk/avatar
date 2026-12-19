from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_audit_event_filter_and_limit(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        for index in range(3):
            assert (
                client.post(
                    f"/api/personas/{persona['id']}/memories",
                    json={"content": f"Memory {index}"},
                ).status_code
                == 201
            )
        client.put("/api/wellbeing/settings", json={"daily_minutes": 30})
        filtered = client.get("/api/audit?event=memory_added&limit=2")
        assert filtered.status_code == 200
        items = filtered.json()
        assert len(items) == 2
        assert {item["event"] for item in items} == {"memory_added"}
        wellbeing = client.get("/api/audit?event=wellbeing_settings_updated").json()
        assert wellbeing and all(
            item["event"] == "wellbeing_settings_updated" for item in wellbeing
        )
        assert client.get("/api/audit?event=no_such_event").json() == []
        assert len(client.get("/api/audit?event=memory_added&limit=1").json()) == 1
        assert client.get("/api/audit?limit=0").status_code == 422
