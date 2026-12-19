from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.llm import ChatMessage, LLMError


class TranslateFakeLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(
        self, reply: str = "  Привет!   Добро пожаловать в студию.  ", fail: bool = False
    ) -> None:
        self.reply = reply
        self.fail = fail
        self.calls: list[list[ChatMessage]] = []

    def complete(self, messages: list[ChatMessage]) -> str:
        self.calls.append(messages)
        if self.fail:
            raise LLMError("provider down")
        return self.reply


def _client(tmp_path: Path, llm: TranslateFakeLLM) -> TestClient:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=False,
        _env_file=None,  # type: ignore[call-arg]
    )
    app = create_app(settings)
    app.state.llm = llm
    return TestClient(app)


def _persona(client: TestClient, name: str = "Lyra") -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == name))


def test_translate_presenter_script_with_glossary_and_audit(tmp_path: Path) -> None:
    llm = TranslateFakeLLM()
    with _client(tmp_path, llm) as client:
        persona_id = _persona(client)
        response = client.post(
            "/api/presenter/translate",
            json={
                "persona_id": persona_id,
                "text": "Hello! Welcome to Avatar studio.",
                "target_language": "ru",
                "glossary": "Avatar = Аватар\nstudio = студия",
            },
        )
        assert response.status_code == 200
        body = response.json()
        assert body["text"] == "Привет! Добро пожаловать в студию."
        assert body["target_language"] == "ru"
        system = llm.calls[0][0].content
        assert "Russian" in system
        assert "polished presenter" in system.lower()  # built-in Lyra guidance is included
        user = llm.calls[0][1].content
        assert "Glossary (use these exact translations):" in user
        assert "Avatar = Аватар" in user and "studio = студия" in user
        assert "Hello! Welcome to Avatar studio." in user
        audit = client.get("/api/audit").json()
        event = audit[0]
        assert event["event"] == "presenter_translated"
        assert event["target_language"] == "ru"
        assert "Привет" not in str(event)

    # Persona guidance is included; semicolon-separated glossary entries also work.
    llm2 = TranslateFakeLLM(reply="Hola, bienvenidos.")
    with _client(tmp_path / "second", llm2) as client:
        persona_id = _persona(client)
        client.patch(f"/api/personas/{persona_id}", json={"system_prompt": "Warm and brief."})
        response = client.post(
            "/api/presenter/translate",
            json={
                "persona_id": persona_id,
                "text": "Hello everyone.",
                "target_language": "es-MX",
                "glossary": "Avatar=Avatar; studio=estudio",
            },
        )
        assert response.status_code == 200
        assert response.json()["text"] == "Hola, bienvenidos."
        system = llm2.calls[0][0].content
        assert "Spanish" in system
        assert "Warm and brief." in system
        assert "studio=estudio" in llm2.calls[0][1].content


def test_translate_validation_and_provider_errors(tmp_path: Path) -> None:
    llm = TranslateFakeLLM()
    with _client(tmp_path, llm) as client:
        persona_id = _persona(client)
        bad_lang = client.post(
            "/api/presenter/translate",
            json={"persona_id": persona_id, "text": "Hello", "target_language": "../../etc"},
        )
        assert bad_lang.status_code == 422
        too_long = client.post(
            "/api/presenter/translate",
            json={"persona_id": persona_id, "text": "x" * 2001, "target_language": "ru"},
        )
        assert too_long.status_code == 422
        missing = client.post(
            "/api/presenter/translate",
            json={"persona_id": "missing", "text": "Hello", "target_language": "ru"},
        )
        assert missing.status_code == 404
        assert llm.calls == []

    failing = TranslateFakeLLM(fail=True)
    with _client(tmp_path / "fail", failing) as client:
        persona_id = _persona(client)
        error = client.post(
            "/api/presenter/translate",
            json={"persona_id": persona_id, "text": "Hello", "target_language": "ru"},
        )
        assert error.status_code == 502
        assert "translation failed" in error.json()["detail"].lower()

    empty = TranslateFakeLLM(reply="   ")
    with _client(tmp_path / "empty", empty) as client:
        persona_id = _persona(client)
        response = client.post(
            "/api/presenter/translate",
            json={"persona_id": persona_id, "text": "Hello", "target_language": "en"},
        )
        assert response.status_code == 502
        assert "empty" in response.json()["detail"].lower()
