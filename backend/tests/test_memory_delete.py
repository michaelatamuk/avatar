from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_delete_single_memory_scoped_to_persona(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        nova = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        vera = next(p for p in client.get("/api/personas").json() if p["name"] == "Vera")
        first = client.post(
            f"/api/personas/{nova['id']}/memories", json={"content": "First memory"}
        ).json()
        second = client.post(
            f"/api/personas/{nova['id']}/memories", json={"content": "Second memory"}
        ).json()
        assert (
            client.delete(f"/api/personas/{vera['id']}/memories/{first['id']}").status_code == 404
        )
        assert (
            client.delete(f"/api/personas/{nova['id']}/memories/{first['id']}").status_code == 204
        )
        remaining = client.get(f"/api/personas/{nova['id']}/memories").json()
        assert [item["id"] for item in remaining] == [second["id"]]
        assert client.get(f"/api/personas/{nova['id']}/memories/{first['id']}").status_code == 404
        assert (
            client.delete(f"/api/personas/{nova['id']}/memories/{first['id']}").status_code == 404
        )
        audit = client.get("/api/audit?event=memory_deleted").json()
        assert audit and audit[0]["memory_id"] == first["id"]
        assert audit[0]["characters"] == len("First memory")
        assert "content" not in audit[0]
