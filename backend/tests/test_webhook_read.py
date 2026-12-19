from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_get_single_webhook_endpoint_and_missing(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        created = client.post(
            "/api/webhooks",
            json={"name": "Read hook", "url": "https://example.com/hook", "events": ["chat.reply"]},
        )
        assert created.status_code == 201, created.text
        endpoint_id = created.json()["id"]
        response = client.get(f"/api/webhooks/{endpoint_id}")
        assert response.status_code == 200
        body = response.json()
        assert body["id"] == endpoint_id
        assert body["name"] == "Read hook"
        assert body["url"] == "https://example.com/hook"
        assert body["events"] == ["chat.reply"]
        assert "secret" not in body
        assert client.get("/api/webhooks/missing").status_code == 404
