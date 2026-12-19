from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from avatar.services.channel_limits import (
    ChannelLimiter,
    client_ip_allowed,
    normalize_cidrs,
)


def _persona_id(client: TestClient) -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"))


def _channel(client: TestClient, persona_id: str | None = None, **extra: object) -> dict:
    payload: dict[str, object] = {
        "persona_id": persona_id or _persona_id(client),
        "name": "Hardened chat",
    }
    payload.update(extra)
    response = client.post("/api/channels", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def test_cidr_normalization_and_client_ip_matching() -> None:
    assert normalize_cidrs("") == ""
    assert normalize_cidrs(" 192.168.1.5, 10.0.0.0/8; 10.0.0.0/8 ") == "192.168.1.5, 10.0.0.0/8"
    assert normalize_cidrs("2001:db8::1") == "2001:db8::1"
    with pytest.raises(ValueError, match="Invalid IP"):
        normalize_cidrs("not-an-ip")
    with pytest.raises(ValueError, match="Invalid IP"):
        normalize_cidrs("999.1.1.1/24")
    with pytest.raises(ValueError, match="At most"):
        normalize_cidrs(" ".join(f"10.0.0.{index}" for index in range(51)))

    assert client_ip_allowed("", None) is True
    assert client_ip_allowed("203.0.113.0/24", "203.0.113.9") is True
    assert client_ip_allowed("203.0.113.0/24", "198.51.100.1") is False
    assert client_ip_allowed("203.0.113.0/24", None) is False
    assert client_ip_allowed("203.0.113.0/24", "testclient") is False
    assert client_ip_allowed("2001:db8::/32", "2001:db8:1::5") is True
    assert client_ip_allowed("2001:db8::/32", "203.0.113.9") is False

    now = [100.0]
    limiter = ChannelLimiter(clock=lambda: now[0])
    assert limiter.allow_request("ch-1", "203.0.113.9", 2, 60.0) is True
    assert limiter.allow_request("ch-1", "203.0.113.9", 2, 60.0) is True
    assert limiter.allow_request("ch-1", "203.0.113.9", 2, 60.0) is False
    assert limiter.allow_request("ch-1", "203.0.113.10", 2, 60.0) is True
    now[0] += 61.0
    assert limiter.allow_request("ch-1", "203.0.113.9", 2, 60.0) is True
    assert limiter.allow_request("ch-1", "203.0.113.9", 0, 60.0) is True

    assert limiter.acquire("ch-1", 1) is True
    assert limiter.acquire("ch-1", 1) is False
    assert limiter.active_count("ch-1") == 1
    limiter.release("ch-1")
    assert limiter.active_count("ch-1") == 0
    assert limiter.acquire("ch-1", 1) is True
    assert limiter.acquire("ch-1", 0) is True


def test_channel_validation_normalization_and_update(client: TestClient) -> None:
    persona_id = _persona_id(client)
    created = client.post("/api/channels", json={"persona_id": persona_id}).json()
    assert created["allowed_cidrs"] == ""
    assert created["rate_limit_per_minute"] == 0
    assert created["max_concurrent"] == 0

    for bad in (
        {"allowed_cidrs": "bad-cidr"},
        {"rate_limit_per_minute": 601},
        {"rate_limit_per_minute": -1},
        {"max_concurrent": 51},
        {"max_concurrent": -1},
    ):
        response = client.post("/api/channels", json={"persona_id": persona_id, **bad})
        assert response.status_code == 422, bad

    hardened = _channel(
        client,
        persona_id,
        allowed_cidrs="192.168.1.5, 10.0.0.0/8",
        rate_limit_per_minute=5,
        max_concurrent=2,
    )
    assert hardened["allowed_cidrs"] == "192.168.1.5, 10.0.0.0/8"
    assert hardened["rate_limit_per_minute"] == 5
    assert hardened["max_concurrent"] == 2

    invalid_update = client.patch(
        f"/api/channels/{hardened['id']}", json={"allowed_cidrs": "300.1.2.3"}
    )
    assert invalid_update.status_code == 422
    assert (
        client.patch(
            f"/api/channels/{hardened['id']}", json={"rate_limit_per_minute": 1000}
        ).status_code
        == 422
    )

    updated = client.patch(
        f"/api/channels/{hardened['id']}",
        json={
            "allowed_cidrs": "203.0.113.0/24",
            "rate_limit_per_minute": 12,
            "max_concurrent": 3,
        },
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["allowed_cidrs"] == "203.0.113.0/24"
    assert body["rate_limit_per_minute"] == 12
    assert body["max_concurrent"] == 3

    cleared = client.patch(f"/api/channels/{hardened['id']}", json={"allowed_cidrs": ""})
    assert cleared.status_code == 200
    assert cleared.json()["allowed_cidrs"] == ""


def test_channel_cidr_allowlist_blocks_config_chat_and_speech(client: TestClient) -> None:
    channel = _channel(
        client,
        allowed_cidrs="203.0.113.0/24",
        voice_enabled=True,
    )
    token = channel["token"]

    assert client.get(f"/api/embed/{token}/config").status_code == 403
    assert (
        client.get(
            f"/api/embed/{token}/config", headers={"x-forwarded-for": "198.51.100.5"}
        ).status_code
        == 403
    )
    allowed = client.get(
        f"/api/embed/{token}/config",
        headers={"x-forwarded-for": "203.0.113.7, 10.0.0.1"},
    )
    assert allowed.status_code == 200
    assert allowed.json()["persona"]["name"] == "Nova"

    blocked_chat = client.post(
        f"/api/embed/{token}/chat",
        json={"message": "Hello"},
        headers={"x-forwarded-for": "198.51.100.5"},
    )
    assert blocked_chat.status_code == 403
    assert "network" in blocked_chat.json()["detail"].lower()
    ok_chat = client.post(
        f"/api/embed/{token}/chat",
        json={"message": "Hello"},
        headers={"x-forwarded-for": "203.0.113.7"},
    )
    assert ok_chat.status_code == 200
    assert ok_chat.json()["reply"]

    blocked_speech = client.post(
        f"/api/embed/{token}/speech",
        json={"text": "Hello there"},
        headers={"x-forwarded-for": "198.51.100.5"},
    )
    assert blocked_speech.status_code == 403
    # Matching IP passes the allowlist and reaches voice handling (unavailable in tests).
    passing_speech = client.post(
        f"/api/embed/{token}/speech",
        json={"text": "Hello there"},
        headers={"x-forwarded-for": "203.0.113.7"},
    )
    assert passing_speech.status_code == 503

    open_channel = _channel(client)
    assert (
        client.get(
            f"/api/embed/{open_channel['token']}/config",
            headers={"x-forwarded-for": "198.51.100.5"},
        ).status_code
        == 200
    )


def test_channel_rate_limit_per_ip_window_and_reset(client: TestClient) -> None:
    channel = _channel(client, rate_limit_per_minute=2)
    token = channel["token"]
    now = [1000.0]
    client.app.state.channel_limiter = ChannelLimiter(clock=lambda: now[0])  # type: ignore[attr-defined]

    statuses: list[int] = []
    for _ in range(3):
        response = client.post(
            f"/api/embed/{token}/chat",
            json={"message": "Hi"},
            headers={"x-forwarded-for": "198.51.100.9"},
        )
        statuses.append(response.status_code)
    assert statuses == [200, 200, 429]
    assert "too many" in response.json()["detail"].lower()
    assert response.headers["retry-after"] == "60"

    other_ip = client.post(
        f"/api/embed/{token}/chat",
        json={"message": "Hi"},
        headers={"x-forwarded-for": "198.51.100.10"},
    )
    assert other_ip.status_code == 200

    now[0] += 61.0
    after_window = client.post(
        f"/api/embed/{token}/chat",
        json={"message": "Hi again"},
        headers={"x-forwarded-for": "198.51.100.9"},
    )
    assert after_window.status_code == 200

    speech_channel = _channel(client, voice_enabled=True, rate_limit_per_minute=1)
    speech_token = speech_channel["token"]
    first = client.post(
        f"/api/embed/{speech_token}/speech",
        json={"text": "Hello"},
        headers={"x-forwarded-for": "198.51.100.11"},
    )
    second = client.post(
        f"/api/embed/{speech_token}/speech",
        json={"text": "Hello"},
        headers={"x-forwarded-for": "198.51.100.11"},
    )
    assert first.status_code == 503
    assert second.status_code == 429
    assert second.headers["retry-after"] == "60"


def test_channel_concurrency_cap_returns_busy_and_releases(client: TestClient) -> None:
    channel = _channel(client, max_concurrent=1)
    token = channel["token"]
    limiter = ChannelLimiter()
    client.app.state.channel_limiter = limiter  # type: ignore[attr-defined]

    assert limiter.acquire(channel["id"], 1) is True
    busy = client.post(f"/api/embed/{token}/chat", json={"message": "Hello"})
    assert busy.status_code == 429
    assert "busy" in busy.json()["detail"].lower()
    assert limiter.active_count(channel["id"]) == 1

    limiter.release(channel["id"])
    ok = client.post(f"/api/embed/{token}/chat", json={"message": "Hello"})
    assert ok.status_code == 200
    assert limiter.active_count(channel["id"]) == 0

    open_channel = _channel(client)
    assert (
        client.post(
            f"/api/embed/{open_channel['token']}/chat", json={"message": "Hello"}
        ).status_code
        == 200
    )


def test_channel_token_rotation_invalidates_old_token_and_audits(
    client: TestClient,
) -> None:
    channel = _channel(client)
    old_token = channel["token"]
    assert client.get(f"/api/embed/{old_token}/config").status_code == 200

    rotated = client.post(f"/api/channels/{channel['id']}/rotate")
    assert rotated.status_code == 200
    body = rotated.json()
    new_token = body["token"]
    assert new_token and new_token != old_token
    assert body["id"] == channel["id"]

    assert client.get(f"/api/embed/{old_token}/config").status_code == 404
    assert client.post(f"/api/embed/{old_token}/chat", json={"message": "Hello"}).status_code == 404
    assert client.get(f"/api/embed/{new_token}/config").status_code == 200
    assert client.post(f"/api/embed/{new_token}/chat", json={"message": "Hello"}).status_code == 200
    assert client.post("/api/channels/missing/rotate").status_code == 404

    listed = client.get(f"/api/channels?persona_id={channel['persona_id']}").json()
    assert next(item for item in listed if item["id"] == channel["id"])["token"] == new_token

    audit = client.get("/api/audit").json()
    events = [
        entry
        for entry in audit
        if entry["event"] == "channel_token_rotated" and entry.get("channel_id") == channel["id"]
    ]
    assert events
