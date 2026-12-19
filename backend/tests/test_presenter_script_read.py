from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_get_single_presenter_script_and_missing(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        created = client.post(
            "/api/presenter/scripts",
            json={
                "persona_id": persona["id"],
                "title": "Read one script",
                "script": "Hello from one saved script.",
                "style": "warm",
                "language": "en",
            },
        )
        assert created.status_code == 201
        script_id = created.json()["id"]
        response = client.get(f"/api/presenter/scripts/{script_id}")
        assert response.status_code == 200
        body = response.json()
        assert body["id"] == script_id
        assert body["title"] == "Read one script"
        assert body["script"] == "Hello from one saved script."
        assert body["style"] == "warm"
        assert client.get("/api/presenter/scripts/missing").status_code == 404
