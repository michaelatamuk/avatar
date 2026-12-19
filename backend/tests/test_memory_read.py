from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_get_single_memory_with_provenance(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        nova = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        other = next(p for p in client.get("/api/personas").json() if p["name"] == "Vera")
        created = client.post(
            f"/api/personas/{nova['id']}/memories",
            json={"content": "Prefers jasmine tea.", "source_quote": "I love jasmine tea"},
        )
        assert created.status_code == 201
        memory_id = created.json()["id"]
        response = client.get(f"/api/personas/{nova['id']}/memories/{memory_id}")
        assert response.status_code == 200
        body = response.json()
        assert body["id"] == memory_id
        assert body["content"] == "Prefers jasmine tea."
        assert body["source_type"] == "manual"
        assert body["source_quote"] == "I love jasmine tea"
        assert client.get(f"/api/personas/{nova['id']}/memories/missing").status_code == 404
        assert client.get(f"/api/personas/{other['id']}/memories/{memory_id}").status_code == 404
