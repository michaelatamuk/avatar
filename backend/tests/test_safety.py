from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.guardrails import (
    break_copy,
    crisis_card,
    detect_crisis,
    detect_language,
    redact_sensitive,
)
from avatar.services.llm import ChatMessage


class CapturingLLM:
    name = "openai-compatible"
    model = "fake"
    is_mock = False

    def __init__(self) -> None:
        self.calls: list[list[ChatMessage]] = []

    def complete(self, messages: list[ChatMessage]) -> str:
        self.calls.append(messages)
        return "I'm here with you."


def _client(tmp_path: Path, **extra: object) -> tuple[TestClient, CapturingLLM]:
    data: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "auto_memory": False,
        "_env_file": None,
    }
    data.update(extra)
    app = create_app(Settings(**data))  # type: ignore[arg-type]
    llm = CapturingLLM()
    app.state.llm = llm
    return TestClient(app), llm


def _nova(client: TestClient) -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"))


def _conversation(client: TestClient) -> str:
    persona_id = _nova(client)
    return str(client.post("/api/conversations", json={"persona_id": persona_id}).json()["id"])


def test_crisis_detection_is_narrow_and_multilingual() -> None:
    assert detect_crisis("I want to kill myself")
    assert detect_crisis("I have been thinking about suicide")
    assert detect_crisis("хочу умереть")
    assert detect_crisis("我不想活了")
    assert not detect_crisis("I love my new haircut and the cat")
    assert not detect_crisis("How do I kill a process on Linux?")
    assert detect_language("привет") == "ru"
    assert detect_language("你好") == "zh"
    assert detect_language("hello") == "en"


def test_crisis_message_returns_support_card_and_addendum(tmp_path: Path) -> None:
    client, llm = _client(tmp_path)
    with client:
        conversation_id = _conversation(client)
        response = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "I want to kill myself tonight"},
        )
        assert response.status_code == 200
        body = response.json()
        safety = body["safety"]
        assert safety["kind"] == "crisis"
        assert safety["language"] == "en"
        assert "support" in safety["title"].lower()
        contacts = {item["name"]: item["contact"] for item in safety["helplines"]}
        assert "988" in contacts["988 Suicide & Crisis Lifeline"]
        assert "12356" in contacts["全国心理援助热线"]
        system_prompt = llm.calls[0][0].content
        assert "Safety note" in system_prompt
        assert "self-harm" in system_prompt
        audit = client.get("/api/audit").json()
        event = next(entry for entry in audit if entry["event"] == "crisis_support_shown")
        assert event["language"] == "en"
        assert "kill myself" not in str(event)

        normal = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "What a sunny day!"},
        )
        assert normal.json()["safety"] is None
        assert "Safety note" not in llm.calls[1][0].content

        russian = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Я не хочу больше жить"},
        )
        assert russian.json()["safety"]["language"] == "ru"
        card = crisis_card("我不想活了")
        assert card["language"] == "zh"
        assert break_copy("ru")["break"] == "Сделать перерыв"


def test_real_talk_adds_out_of_character_guidance(tmp_path: Path) -> None:
    client, llm = _client(tmp_path)
    with client:
        conversation_id = _conversation(client)
        response = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "Let's talk honestly.", "out_of_character": True},
        )
        assert response.status_code == 200
        system_prompt = llm.calls[0][0].content
        assert "Real talk is on" in system_prompt
        assert "accept a goodbye" in system_prompt
        assert response.json()["safety"] is None

        # Regular messages do not get the Real talk addendum.
        client.post(
            f"/api/conversations/{conversation_id}/messages", json={"content": "Hello again"}
        )
        assert "Real talk is on" not in llm.calls[1][0].content


def test_cloud_redaction_removes_secrets_from_provider_copy_only(tmp_path: Path) -> None:
    secret = "sk-abcdefghijklmnopqrstuvwx123456"
    card = "4111 1111 1111 1111"
    client, llm = _client(tmp_path, redact_cloud=True)
    with client:
        conversation_id = _conversation(client)
        message = f"My key is {secret} and card {card}, please remember nothing."
        response = client.post(
            f"/api/conversations/{conversation_id}/messages", json={"content": message}
        )
        assert response.status_code == 200
        sent = "\n".join(m.content for m in llm.calls[0])
        assert secret not in sent
        assert card not in sent
        assert "[redacted-api-key]" in sent and "[redacted-card]" in sent
        # The locally stored transcript keeps the user's original text.
        detail = client.get(f"/api/conversations/{conversation_id}").json()
        assert detail["messages"][0]["content"] == message

    client2, llm2 = _client(tmp_path / "noredact", redact_cloud=False)
    with client2:
        conversation_id = _conversation(client2)
        client2.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": f"Key {secret}"},
        )
        assert secret in "\n".join(m.content for m in llm2.calls[0])


def test_redact_sensitive_patterns() -> None:
    assert redact_sensitive("token sk-abcdefghijklmnopqrstuvwx123456 here") == (
        "token [redacted-api-key] here"
    )
    assert "Bearer [redacted-token]" in redact_sensitive(
        "Authorization: Bearer abcdefghijklmnop.qrst"
    )
    assert redact_sensitive("AWS AKIAIOSFODNN7EXAMPLE") == "AWS [redacted-api-key]"
    # Luhn-invalid digit strings and emails are left alone for context.
    assert redact_sensitive("Order 1234 5678 9012 3456") == "Order 1234 5678 9012 3456"
    assert redact_sensitive("mail me at a@example.com") == "mail me at a@example.com"
