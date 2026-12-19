from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_get_single_share_link_and_missing(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        conversation = client.post("/api/conversations", json={"persona_id": persona["id"]}).json()
        created = client.post(
            "/api/shares",
            json={
                "resource_type": "conversation",
                "resource_id": conversation["id"],
                "password": "secret-pass",
                "max_views": 5,
            },
        )
        assert created.status_code == 201
        share_id = created.json()["id"]
        response = client.get(f"/api/shares/{share_id}")
        assert response.status_code == 200
        body = response.json()
        assert body["id"] == share_id
        assert body["resource_type"] == "conversation"
        assert body["protected"] is True
        assert body["max_views"] == 5
        assert body["token"] == created.json()["token"]
        assert "password_hash" not in body and "secret-pass" not in response.text
        assert client.get("/api/shares/missing").status_code == 404
