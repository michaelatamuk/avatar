from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.llm import ChatMessage, LLMError


def _persona_id(client: TestClient) -> str:
    return client.get("/api/personas").json()[0]["id"]


def test_presenter_draft_uses_persona_and_llm(client: TestClient) -> None:
    persona_id = _persona_id(client)
    response = client.post(
        "/api/presenter/draft",
        json={"persona_id": persona_id, "brief": "Introduce our new coffee shop."},
    )
    assert response.status_code == 200
    script = response.json()["script"]
    assert isinstance(script, str)
    assert "coffee shop" in script.lower()
    assert len(script) <= 2000


def test_presenter_draft_validation_and_unknown_persona(client: TestClient) -> None:
    persona_id = _persona_id(client)
    blank = client.post("/api/presenter/draft", json={"persona_id": persona_id, "brief": "   "})
    assert blank.status_code == 422
    missing = client.post("/api/presenter/draft", json={"persona_id": "missing", "brief": "Hello"})
    assert missing.status_code == 404


def test_presenter_draft_reports_provider_errors_without_leaking_details(
    tmp_path: Path,
) -> None:
    class BrokenLLM:
        name = "broken"
        model = "broken"
        is_mock = False

        def complete(self, messages: list[ChatMessage]) -> str:
            raise LLMError("provider rejected secret-key")

    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        _env_file=None,  # type: ignore[call-arg]
    )
    app = create_app(settings)
    app.state.llm = BrokenLLM()
    with TestClient(app) as client:
        persona_id = _persona_id(client)
        response = client.post(
            "/api/presenter/draft", json={"persona_id": persona_id, "brief": "Hello"}
        )
        assert response.status_code == 502
        assert response.json()["detail"] == "Presenter drafting failed"
        assert "secret-key" not in response.text
