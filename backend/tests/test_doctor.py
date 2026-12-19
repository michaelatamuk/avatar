from __future__ import annotations

import json
from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.cli import main
from avatar.config import Settings
from avatar.services.doctor import format_report, run_doctor


def _settings(tmp_path: Path, **extra: object) -> Settings:
    data: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    data.update(extra)
    return Settings(**data)  # type: ignore[arg-type]


def _by_id(report: dict[str, object]) -> dict[str, dict[str, str]]:
    return {item["id"]: item for item in report["checks"]}  # type: ignore[index]


def test_doctor_local_mock_reports_warnings_not_failures(tmp_path: Path) -> None:
    report = run_doctor(_settings(tmp_path), probe=False, include_gpu=False)
    checks = _by_id(report)
    assert checks["runtime"]["status"] == "ok"
    assert checks["storage"]["status"] == "ok"
    assert checks["database"]["status"] == "ok"
    assert checks["llm"]["status"] == "warn"
    assert "Mock provider" in checks["llm"]["detail"]
    assert checks["auth"]["status"] == "ok"
    assert checks["rate_limit"]["status"] == "skip"
    assert checks["worker"]["status"] == "skip"
    assert checks["swarm"]["status"] == "skip"
    assert report["status"] == "warn"
    assert report["vram_guide"]["voice_and_lipsync_mb"] == 17000
    text = format_report(report)
    assert "overall: WARN" in text
    assert "[warn] Language model:" in text


def test_doctor_ok_with_worker_health_and_configured_llm(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/health"
        assert request.headers.get("X-Avatar-Token") == "wk"
        return httpx.Response(
            200,
            json={
                "status": "ok",
                "device": "cuda",
                "capabilities": {
                    "stt": True,
                    "tts": True,
                    "lipsync": True,
                    "voice_clone": True,
                },
                "models": {
                    "tts": {"state": "ready", "backend": "qwen3"},
                    "stt": {"state": "ready", "backend": "faster_whisper"},
                },
            },
        )

    settings = _settings(
        tmp_path,
        llm_provider="openai",
        llm_base_url="https://api.example.com/v1",
        llm_model="model-x",
        llm_api_key="key",
        worker_url="http://worker.local:8793",
        worker_token="wk",
    )
    report = run_doctor(
        settings, probe=True, transport=httpx.MockTransport(handler), include_gpu=False
    )
    checks = _by_id(report)
    assert checks["worker"]["status"] == "ok"
    assert "lipsync=True" in checks["worker"]["detail"]
    assert "tts ready (qwen3)" in checks["worker"]["detail"]
    assert checks["llm"]["status"] == "ok"
    assert "api.example.com" in checks["llm"]["detail"]
    assert report["status"] == "ok"


def test_doctor_worker_unreachable_lipsync_missing_and_egress_blocked(tmp_path: Path) -> None:
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    settings = _settings(tmp_path, worker_url="http://worker.local:8793")
    report = run_doctor(
        settings, probe=True, transport=httpx.MockTransport(down), include_gpu=False
    )
    checks = _by_id(report)
    assert checks["worker"]["status"] == "fail"
    assert "Unreachable" in checks["worker"]["detail"]
    assert report["status"] == "fail"

    def no_lipsync(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "device": "cuda",
                "capabilities": {"stt": True, "tts": True, "lipsync": False},
                "models": {"tts": {"state": "ready", "backend": "qwen3"}},
            },
        )

    voice_only = _settings(tmp_path / "v", worker_url="http://worker.local:8793")
    report2 = run_doctor(
        voice_only, probe=True, transport=httpx.MockTransport(no_lipsync), include_gpu=False
    )
    checks2 = _by_id(report2)
    assert checks2["worker"]["status"] == "warn"
    assert "lip-sync is not available" in checks2["worker"]["detail"]

    blocked = _settings(
        tmp_path / "b",
        llm_provider="openai",
        llm_base_url="https://api.example.com/v1",
        llm_model="model-x",
        llm_api_key="key",
        egress_allowlist="other.example.com",
    )
    report3 = run_doctor(blocked, probe=False, include_gpu=False)
    assert _by_id(report3)["llm"]["status"] == "fail"
    assert "AVATAR_EGRESS_ALLOWLIST" in _by_id(report3)["llm"]["detail"]
    assert report3["status"] == "fail"


def test_doctor_accounts_mode_warns_without_owner(tmp_path: Path) -> None:
    settings = _settings(tmp_path, auth_mode="accounts", rate_limit_requests=0)
    report = run_doctor(settings, probe=False, include_gpu=False)
    checks = _by_id(report)
    assert checks["auth"]["status"] == "warn"
    assert "no owner" in checks["auth"]["detail"]
    assert checks["rate_limit"]["status"] == "warn"
    # With rate limiting enabled the rate-limit check becomes ok.
    settings2 = settings.model_copy(update={"rate_limit_requests": 60})
    report2 = run_doctor(settings2, probe=False, include_gpu=False)
    assert _by_id(report2)["rate_limit"]["status"] == "ok"


def test_doctor_endpoint_and_cli(tmp_path: Path, monkeypatch: object, capsys: object) -> None:
    app = create_app(_settings(tmp_path))
    with TestClient(app) as client:
        response = client.get("/api/doctor?probe=false")
        assert response.status_code == 200
        body = response.json()
        assert body["app"]["name"] == "Avatar"
        assert body["status"] in {"ok", "warn"}
        assert any(check["id"] == "runtime" for check in body["checks"])

    import pytest

    assert isinstance(monkeypatch, pytest.MonkeyPatch)
    monkeypatch.setenv("AVATAR_HOME", str(tmp_path / "cli-home"))
    monkeypatch.setenv("AVATAR_LLM_PROVIDER", "mock")
    monkeypatch.delenv("AVATAR_WORKER_URL", raising=False)
    monkeypatch.delenv("AVATAR_SWARM_URL", raising=False)
    code = main(["doctor", "--json", "--no-probe"])
    assert code == 0
    captured = capsys.readouterr()  # type: ignore[attr-defined]
    payload = json.loads(captured.out)
    assert payload["app"]["version"] == "0.1.0"
    assert any(check["id"] == "storage" for check in payload["checks"])
