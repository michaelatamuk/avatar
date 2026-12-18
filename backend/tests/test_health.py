from __future__ import annotations

from fastapi.testclient import TestClient


def test_health_reports_version_and_provider(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["app"] == "Avatar"
    assert body["version"] == "0.1.0"
    assert body["llm_provider"] == "mock"
    assert body["llm_configured"] is True


def test_meta_lists_modes_and_capabilities(client: TestClient) -> None:
    response = client.get("/api/meta")
    assert response.status_code == 200
    body = response.json()
    mode_ids = {mode["id"] for mode in body["modes"]}
    assert mode_ids == {"companion", "coach", "assistant", "presenter"}
    assert body["provider"]["mock"] is True
    caps = body["capabilities"]
    assert caps["text_chat"] is True
    assert caps["photo_upload"] is True
    assert caps["voice"] is False
    assert caps["speech_to_text"] is False
    assert caps["lip_sync"] is False
