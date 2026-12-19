from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_get_single_channel_and_missing(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        created = client.post(
            "/api/channels",
            json={
                "persona_id": persona["id"],
                "name": "Single read channel",
                "allowed_cidrs": "203.0.113.0/24",
                "rate_limit_per_minute": 4,
            },
        )
        assert created.status_code == 201
        channel_id = created.json()["id"]
        response = client.get(f"/api/channels/{channel_id}")
        assert response.status_code == 200
        body = response.json()
        assert body["id"] == channel_id
        assert body["name"] == "Single read channel"
        assert body["allowed_cidrs"] == "203.0.113.0/24"
        assert body["rate_limit_per_minute"] == 4
        assert body["token"] == created.json()["token"]
        assert client.get("/api/channels/missing").status_code == 404
