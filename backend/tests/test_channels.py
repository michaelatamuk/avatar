from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _persona(client: TestClient, name: str = "Nova") -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == name))


def test_channel_crud_and_embed_config(client: TestClient) -> None:
    persona_id = _persona(client)
    created = client.post(
        "/api/channels",
        json={
            "persona_id": persona_id,
            "name": "Docs site",
            "allowed_origins": "https://example.com, *.docs.example.com",
        },
    )
    assert created.status_code == 201
    channel = created.json()
    assert channel["persona_id"] == persona_id
    assert channel["name"] == "Docs site"
    assert channel["title"] == "Chat with Nova"
    assert "Hi! I'm Nova" in channel["welcome"]
    assert channel["embed_path"] == "/embed.js"
    assert channel["active"] is True
    assert len(channel["token"]) >= 24

    listed = client.get(f"/api/channels?persona_id={persona_id}").json()
    assert listed[0]["id"] == channel["id"]

    # Public config exposes only safe fields — never the system prompt or keys.
    config = client.get(f"/api/embed/{channel['token']}/config")
    assert config.status_code == 200
    body = config.json()
    assert body["channel"]["title"] == "Chat with Nova"
    assert body["persona"]["name"] == "Nova"
    assert body["label"] == "AI-generated content"
    assert body["features"] == {"voice": False, "attachments": False, "tools": False}
    assert "system_prompt" not in str(body).lower()
    assert "llm_api_key" not in str(body).lower()

    updated = client.patch(
        f"/api/channels/{channel['id']}",
        json={"title": "Ask Nova", "welcome": "Welcome!", "active": False},
    )
    assert updated.status_code == 200
    assert updated.json()["title"] == "Ask Nova"
    assert updated.json()["active"] is False
    assert client.get(f"/api/embed/{channel['token']}/config").status_code == 404

    client.patch(f"/api/channels/{channel['id']}", json={"active": True})
    deleted = client.delete(f"/api/channels/{channel['id']}")
    assert deleted.status_code == 204
    assert client.get(f"/api/embed/{channel['token']}/config").status_code == 404
    assert client.get(f"/api/channels?persona_id={persona_id}").json() == []
    assert client.get("/api/embed/unknown/config").status_code == 404


def test_embed_chat_session_persistence_and_origin_guard(client: TestClient) -> None:
    persona_id = _persona(client)
    channel = client.post(
        "/api/channels",
        json={
            "persona_id": persona_id,
            "name": "Docs",
            "allowed_origins": "https://example.com\nhttps://*.docs.example.com",
        },
    ).json()
    url = f"/api/embed/{channel['token']}/chat"

    blocked = client.post(
        url, json={"message": "Hello"}, headers={"Origin": "https://evil.example"}
    )
    assert blocked.status_code == 403
    assert "not allowed" in blocked.json()["detail"]

    # Cross-origin embeds get scoped CORS headers; preflight works only for allowed origins.
    preflight = client.options(
        url,
        headers={
            "Origin": "https://app.docs.example.com",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert preflight.status_code == 204
    assert preflight.headers["access-control-allow-origin"] == "https://app.docs.example.com"
    bad_preflight = client.options(
        url,
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert bad_preflight.status_code == 403
    config_cors = client.get(
        f"/api/embed/{channel['token']}/config", headers={"Origin": "https://app.docs.example.com"}
    )
    assert config_cors.headers["access-control-allow-origin"] == "https://app.docs.example.com"
    blocked_cors = client.get(
        f"/api/embed/{channel['token']}/config", headers={"Origin": "https://evil.example"}
    )
    assert "access-control-allow-origin" not in blocked_cors.headers
    assert (
        client.post(
            url, json={"message": "Hi"}, headers={"Origin": "https://example.com"}
        ).status_code
        == 200
    )
    assert (
        client.post(
            url, json={"message": "Hi"}, headers={"Origin": "https://app.docs.example.com"}
        ).status_code
        == 200
    )

    first = client.post(
        url, json={"message": "Hello there"}, headers={"Origin": "https://example.com"}
    )
    assert first.status_code == 200
    first_body = first.json()
    assert first_body["label"] == "AI-generated content"
    assert first_body["reply"]
    session_id = first_body["session_id"]

    second = client.post(
        url,
        json={"session_id": session_id, "message": "Second question"},
        headers={"Origin": "https://example.com"},
    )
    assert second.status_code == 200
    assert second.json()["session_id"] == session_id

    # Each visitor session maps to one visitor-titled conversation; session reuse appends messages.
    conversations = [
        c
        for c in client.get("/api/conversations").json()
        if c["persona_id"] == persona_id and c["title"].startswith("Visitor")
    ]
    details = [client.get(f"/api/conversations/{c['id']}").json() for c in conversations]
    matching = [
        detail
        for detail in details
        if detail["messages"] and detail["messages"][0]["content"] == "Hello there"
    ]
    assert len(matching) == 1
    detail = matching[0]
    assert len(detail["messages"]) == 4
    assert detail["messages"][0]["content"] == "Hello there"
    assert detail["messages"][2]["content"] == "Second question"

    expired = client.post(
        url,
        json={"session_id": "missing-session", "message": "Hi"},
        headers={"Origin": "https://example.com"},
    )
    assert expired.status_code == 404
    assert client.post(url, json={"message": "   "}).status_code == 422

    # Deleting the channel removes its visitor conversations too.
    assert client.delete(f"/api/channels/{channel['id']}").status_code == 204
    remaining = [
        c
        for c in client.get("/api/conversations").json()
        if c["persona_id"] == persona_id and c["title"].startswith("Visitor")
    ]
    assert remaining == []


def test_embed_voice_replies_are_opt_in(tmp_path: Path) -> None:
    class FakeVoice:
        def __init__(self) -> None:
            self.calls: list[dict[str, object]] = []

        def synthesize(self, text: str, **kwargs: object) -> bytes:
            self.calls.append({"text": text, **kwargs})
            return b"RIFFwav"

    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        _env_file=None,  # type: ignore[call-arg]
    )
    voice = FakeVoice()
    app = create_app(settings, voice=voice)  # type: ignore[arg-type]
    with TestClient(app) as client:
        persona_id = _persona(client)
        silent = client.post(
            "/api/channels", json={"persona_id": persona_id, "name": "Text only"}
        ).json()
        assert silent["voice_enabled"] is False
        silent_config = client.get(f"/api/embed/{silent['token']}/config").json()
        assert silent_config["features"]["voice"] is False
        blocked = client.post(f"/api/embed/{silent['token']}/speech", json={"text": "Hello there"})
        assert blocked.status_code == 403
        assert "not enabled" in blocked.json()["detail"]

        voiced = client.post(
            "/api/channels",
            json={
                "persona_id": persona_id,
                "name": "Talking site",
                "voice_enabled": True,
                "allowed_origins": "https://example.com",
            },
        ).json()
        assert voiced["voice_enabled"] is True
        config = client.get(f"/api/embed/{voiced['token']}/config").json()
        assert config["features"]["voice"] is True
        audio_request = client.post(
            f"/api/embed/{voiced['token']}/speech",
            json={"text": "Hello from the website"},
            headers={"Origin": "https://example.com"},
        )
        assert audio_request.status_code == 200
        assert audio_request.headers["content-type"].startswith("audio/wav")
        assert audio_request.content == b"RIFFwav"
        assert voice.calls[0]["text"] == "Hello from the website"
        assert voice.calls[0]["language"] == "en"
        assert voice.calls[0]["voice_id"] not in {"", "custom"}
        assert (
            client.post(
                f"/api/embed/{voiced['token']}/speech",
                json={"text": "Hello"},
                headers={"Origin": "https://evil.example"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/embed/{voiced['token']}/speech",
                json={"text": "x" * 1001},
                headers={"Origin": "https://example.com"},
            ).status_code
            == 422
        )
        toggled = client.patch(f"/api/channels/{voiced['id']}", json={"voice_enabled": False})
        assert toggled.json()["voice_enabled"] is False
        assert (
            client.post(
                f"/api/embed/{voiced['token']}/speech",
                json={"text": "Hello"},
                headers={"Origin": "https://example.com"},
            ).status_code
            == 403
        )
        assert client.delete(f"/api/channels/{voiced['id']}").status_code == 204


class AbilityLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self, reply: str) -> None:
        self.reply = reply
        self.calls: list[list[object]] = []

    def complete(self, messages: list[object]) -> str:
        self.calls.append(messages)
        return self.reply


def test_channel_abilities_validation_config_and_directive_parsing(tmp_path: Path) -> None:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=False,
        _env_file=None,  # type: ignore[call-arg]
    )
    app = create_app(settings)
    with TestClient(app) as client:
        persona_id = _persona(client)
        # Validation: name pattern, duplicates, count, description length.
        for bad in (
            [{"name": "Open Pricing", "description": "x"}],
            [{"name": "open_pricing", "description": ""}],
            [
                {"name": "open_pricing", "description": "a"},
                {"name": "open_pricing", "description": "b"},
            ],
            [{"name": f"ability_{i}", "description": "x"} for i in range(11)],
        ):
            response = client.post(
                "/api/channels", json={"persona_id": persona_id, "abilities": bad}
            )
            assert response.status_code == 422, bad

        channel = client.post(
            "/api/channels",
            json={
                "persona_id": persona_id,
                "name": "Abilities site",
                "abilities": [
                    {
                        "name": "open_pricing",
                        "description": "Open the pricing page",
                        "approval_required": True,
                    },
                    {
                        "name": "fill_contact_email",
                        "description": "Prefill the contact email field",
                        "approval_required": False,
                    },
                ],
            },
        ).json()
        assert [item["name"] for item in channel["abilities"]] == [
            "open_pricing",
            "fill_contact_email",
        ]
        config = client.get(f"/api/embed/{channel['token']}/config").json()
        assert config["abilities"] == [
            {
                "name": "open_pricing",
                "description": "Open the pricing page",
                "approval_required": True,
            },
            {
                "name": "fill_contact_email",
                "description": "Prefill the contact email field",
                "approval_required": False,
            },
        ]

        llm = AbilityLLM(
            'Opening it now. [[avatar_ability:{"name":"open_pricing","arguments":{"plan":"pro"}}]]'
        )
        app.state.llm = llm
        url = f"/api/embed/{channel['token']}/chat"
        first = client.post(url, json={"message": "Show me pricing"})
        assert first.status_code == 200
        body = first.json()
        assert body["reply"] == "Opening it now."
        assert body["ability_call"] == {"name": "open_pricing", "arguments": {"plan": "pro"}}
        system_prompt = str(llm.calls[0][0].content)  # type: ignore[attr-defined]
        assert "Page abilities available" in system_prompt
        assert "open_pricing — Open the pricing page" in system_prompt
        assert "[[avatar_ability:" in system_prompt
        # The stored transcript holds the cleaned reply, not the raw directive.
        visitor = next(
            c for c in client.get("/api/conversations").json() if c["title"].startswith("Visitor")
        )
        stored = client.get(f"/api/conversations/{visitor['id']}").json()["messages"]
        assert "avatar_ability" not in str(stored)
        assert stored[-1]["content"] == "Opening it now."

        # Unknown ability names are stripped and never returned as a call.
        llm.reply = 'Nope. [[avatar_ability:{"name":"delete_everything","arguments":{}}]]'
        second = client.post(url, json={"message": "Delete everything"}).json()
        assert second["reply"] == "Nope."
        assert second["ability_call"] is None

        # Malformed JSON / non-dict arguments are handled safely.
        llm.reply = 'Sure [[avatar_ability:{"name":"open_pricing","arguments":"bad"}]] done'
        third = client.post(url, json={"message": "Open pricing"}).json()
        assert third["reply"] == "Sure  done"
        assert third["ability_call"] == {"name": "open_pricing", "arguments": {}}

        llm.reply = "Just text with [[avatar_ability:{not json}]]"
        fourth = client.post(url, json={"message": "Hello"}).json()
        assert fourth["ability_call"] is None
        assert "avatar_ability" not in fourth["reply"]

        # Channel without abilities does not advertise the ability protocol.
        plain = client.post(
            "/api/channels", json={"persona_id": persona_id, "name": "Plain"}
        ).json()
        assert plain["abilities"] == []
        llm.reply = 'Hi! [[avatar_ability:{"name":"open_pricing"}]]'
        plain_reply = client.post(
            f"/api/embed/{plain['token']}/chat", json={"message": "Hello"}
        ).json()
        assert plain_reply["reply"] == "Hi!"
        assert plain_reply["ability_call"] is None
        assert "Page abilities" not in str(llm.calls[-1][0].content)  # type: ignore[attr-defined]


def test_channels_require_account_when_accounts_enabled(tmp_path: Path) -> None:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auth_mode="accounts",
        _env_file=None,  # type: ignore[call-arg]
    )
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/channels").status_code == 401
        register = client.post(
            "/api/auth/register", json={"username": "owner", "password": "password123"}
        )
        assert register.status_code == 201
        persona_id = _persona(client)
        channel = client.post(
            "/api/channels", json={"persona_id": persona_id, "name": "Public"}
        ).json()
        client.post("/api/auth/logout")
        # Management stays protected, but the visitor widget can still read config and chat.
        assert client.get("/api/channels").status_code == 401
        assert client.get(f"/api/embed/{channel['token']}/config").status_code == 200
        assert (
            client.post(f"/api/embed/{channel['token']}/chat", json={"message": "Hi"}).status_code
            == 200
        )
