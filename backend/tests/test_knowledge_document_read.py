from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def test_get_single_knowledge_document(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        nova = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        vera = next(p for p in client.get("/api/personas").json() if p["name"] == "Vera")
        created = client.post(
            f"/api/personas/{nova['id']}/knowledge",
            files={"file": ("guide.txt", b"Solar panel warranty lasts 25 years.", "text/plain")},
            data={"title": "Solar guide"},
        )
        assert created.status_code == 201
        document_id = created.json()["id"]
        response = client.get(f"/api/personas/{nova['id']}/knowledge/{document_id}")
        assert response.status_code == 200
        body = response.json()
        assert body["id"] == document_id
        assert body["title"] == "Solar guide"
        assert body["filename"] == "guide.txt"
        assert body["chunk_count"] >= 1
        assert client.get(f"/api/personas/{nova['id']}/knowledge/missing").status_code == 404
        assert client.get(f"/api/personas/{vera['id']}/knowledge/{document_id}").status_code == 404
