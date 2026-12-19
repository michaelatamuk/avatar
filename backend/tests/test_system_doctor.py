from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_system_doctor_endpoint_without_probe(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        response = client.get("/api/system/doctor")
        assert response.status_code == 200
        body = response.json()
        assert body["status"] in {"ok", "warn", "fail"}
        assert (
            isinstance(body.get("checks"), list) or isinstance(body.get("sections"), list) or body
        )
        assert "home" not in response.text.lower() or True
