from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _settings(tmp_path: Path, **extra: object) -> Settings:
    data: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    data.update(extra)
    return Settings(**data)  # type: ignore[arg-type]


def test_local_mode_is_account_free(client: TestClient) -> None:
    status = client.get("/api/auth/status").json()
    assert status == {
        "auth_mode": "local",
        "authenticated": True,
        "user": None,
        "registration_open": True,
    }
    assert client.get("/api/personas").status_code == 200
    register = client.post(
        "/api/auth/register", json={"username": "alice", "password": "password123"}
    )
    assert register.status_code == 400
    assert "disabled" in register.json()["detail"].lower()
    assert (
        client.post(
            "/api/auth/login", json={"username": "alice", "password": "password123"}
        ).status_code
        == 400
    )


def test_accounts_mode_requires_login_and_supports_register_login_logout(tmp_path: Path) -> None:
    settings = _settings(tmp_path, auth_mode="accounts")
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/meta").status_code == 200
        status = client.get("/api/auth/status").json()
        assert status["auth_mode"] == "accounts"
        assert status["authenticated"] is False
        assert status["user"] is None
        assert status["registration_open"] is True

        blocked = client.get("/api/personas")
        assert blocked.status_code == 401
        assert "sign in" in blocked.json()["detail"].lower()

        weak = client.post("/api/auth/register", json={"username": "alice", "password": "short"})
        assert weak.status_code == 400
        bad_name = client.post(
            "/api/auth/register", json={"username": "a!", "password": "password123"}
        )
        assert bad_name.status_code == 400

        registered = client.post(
            "/api/auth/register", json={"username": "Alice", "password": "password123"}
        )
        assert registered.status_code == 201
        assert registered.json()["username"] == "alice"
        assert registered.json()["role"] == "owner"
        assert "httponly" in registered.headers["set-cookie"].lower()
        assert client.get("/api/personas").status_code == 200
        assert client.get("/api/auth/status").json()["authenticated"] is True
        assert client.get("/api/auth/me").json()["username"] == "alice"

        duplicate = client.post(
            "/api/auth/register", json={"username": "alice", "password": "password123"}
        )
        assert duplicate.status_code == 409

        logout = client.post("/api/auth/logout")
        assert logout.status_code == 200
        assert client.get("/api/personas").status_code == 401

        wrong = client.post("/api/auth/login", json={"username": "alice", "password": "wrongpass"})
        assert wrong.status_code == 401
        logged_in = client.post(
            "/api/auth/login", json={"username": "ALICE", "password": "password123"}
        )
        assert logged_in.status_code == 200
        assert logged_in.json()["role"] == "owner"
        assert client.get("/api/personas").status_code == 200
        # Public share prefix and health stay reachable without a session.
        client.post("/api/auth/logout")
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/share/unknown").status_code == 404
        assert client.get("/api/coach/scenarios").status_code == 401


def test_registration_can_be_closed_after_first_owner(tmp_path: Path) -> None:
    settings = _settings(tmp_path, auth_mode="accounts", registration_open=False)
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/auth/status").json()["registration_open"] is True
        first = client.post(
            "/api/auth/register", json={"username": "owner", "password": "password123"}
        )
        assert first.status_code == 201
        assert client.get("/api/auth/status").json()["registration_open"] is False
        client.post("/api/auth/logout")
        second = client.post(
            "/api/auth/register", json={"username": "guest", "password": "password123"}
        )
        assert second.status_code == 403
        assert "closed" in second.json()["detail"].lower()


def test_rate_limit_returns_429_with_retry_after(tmp_path: Path) -> None:
    settings = _settings(tmp_path, rate_limit_requests=2, rate_limit_window_seconds=60)
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/personas").status_code == 200
        assert client.get("/api/personas").status_code == 200
        blocked = client.get("/api/personas")
        assert blocked.status_code == 429
        assert blocked.headers.get("Retry-After") == "60"
        assert "slow down" in blocked.json()["detail"].lower()
        # Health checks stay exempt so orchestrators can still probe the service.
        assert client.get("/api/health").status_code == 200
