from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _client(tmp_path: Path) -> tuple[TestClient, Settings]:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    return TestClient(create_app(settings)), settings


def test_readiness_probe_reports_database_home_and_disk(tmp_path: Path) -> None:
    client, settings = _client(tmp_path)
    with client:
        response = client.get("/api/health/ready")
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "ready"
        assert body["app"] == "Avatar"
        checks = body["checks"]
        assert checks["database"] is True
        assert checks["home_writable"] is True
        assert isinstance(checks["worker_configured"], bool)
        assert isinstance(checks["disk_free_mb"], float) and checks["disk_free_mb"] > 0
        assert isinstance(checks["disk_total_mb"], float) and checks["disk_total_mb"] >= 0
        assert not list(settings.home.glob(".ready-*.tmp"))

        # A non-writable home path flips the probe to 503 without leaking a temp file.
        blocker = tmp_path / "not-a-directory"
        blocker.write_text("file", encoding="utf-8")
        settings.home = blocker
        failed = client.get("/api/health/ready")
        assert failed.status_code == 503
        failed_body = failed.json()
        assert failed_body["status"] == "not_ready"
        assert failed_body["checks"]["database"] is True
        assert failed_body["checks"]["home_writable"] is False
