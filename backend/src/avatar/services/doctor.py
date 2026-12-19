"""Self-hosting diagnostics for ``avatar doctor`` and ``GET /api/doctor`` (plan G1)."""

from __future__ import annotations

import platform
import shutil
import sqlite3
import subprocess
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import func, select

from avatar import APP_NAME, __version__
from avatar.config import Settings
from avatar.services.egress import egress_allowed, url_host
from avatar.services.swarm_bridge import SwarmBridge

VRAM_GUIDE = {
    "mock_or_text_only_mb": 0,
    "voice_only_mb": 10000,
    "voice_and_lipsync_mb": 17000,
    "notes": (
        "Rough guidance: TTS + STT + lip-sync share one GPU. ~10 GB covers preset TTS + STT; "
        "~17 GB covers adding MuseTalk 1.5 lip-sync with headroom. CPU/mock text chat needs no GPU."
    ),
}


def _check(identifier: str, label: str, status: str, detail: str) -> dict[str, str]:
    return {"id": identifier, "label": label, "status": status, "detail": detail}


def _overall(checks: list[dict[str, str]]) -> str:
    statuses = {check["status"] for check in checks}
    if "fail" in statuses:
        return "fail"
    if "warn" in statuses:
        return "warn"
    return "ok"


def _probe_worker(
    settings: Settings, transport: httpx.BaseTransport | None
) -> dict[str, Any] | None:
    headers = {"X-Avatar-Token": settings.worker_token} if settings.worker_token else {}
    try:
        with httpx.Client(timeout=5.0, transport=transport) as client:
            response = client.get(f"{settings.worker_url.rstrip('/')}/health", headers=headers)
    except httpx.HTTPError:
        return None
    if response.status_code != 200:
        return None
    try:
        body = response.json()
    except ValueError:
        return None
    return body if isinstance(body, dict) else None


def _worker_detail(body: dict[str, Any]) -> str:
    raw_capabilities = body.get("capabilities")
    capabilities: dict[str, Any] = raw_capabilities if isinstance(raw_capabilities, dict) else {}
    raw_models = body.get("models")
    models: dict[str, Any] = raw_models if isinstance(raw_models, dict) else {}
    bits = [f"device {body.get('device', 'unknown')}"]
    for name in ("tts", "stt"):
        raw_model = models.get(name)
        model: dict[str, Any] = raw_model if isinstance(raw_model, dict) else {}
        if model:
            bits.append(f"{name} {model.get('state', '?')} ({model.get('backend', '?')})")
    bits.append(f"tts={bool(capabilities.get('tts'))} stt={bool(capabilities.get('stt'))}")
    bits.append(f"lipsync={bool(capabilities.get('lipsync'))}")
    bits.append(f"voice_clone={bool(capabilities.get('voice_clone'))}")
    return " · ".join(bits)


def _gpu_check(required_mb: int) -> dict[str, str]:
    executable = shutil.which("nvidia-smi")
    if executable is None:
        return _check(
            "gpu",
            "GPU preflight",
            "skip",
            "nvidia-smi not found on this machine (fine when the worker runs on another host)",
        )
    try:
        proc = subprocess.run(
            [
                executable,
                "--query-gpu=name,memory.total,memory.free",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return _check("gpu", "GPU preflight", "warn", "nvidia-smi could not be executed")
    lines = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    if proc.returncode != 0 or not lines:
        return _check("gpu", "GPU preflight", "warn", "nvidia-smi returned no GPU information")
    parts = [part.strip() for part in lines[0].split(",")]
    if len(parts) < 3:
        return _check("gpu", "GPU preflight", "warn", "Unexpected nvidia-smi output")
    name = parts[0]
    try:
        total = int(float(parts[1]))
        free = int(float(parts[2]))
    except ValueError:
        return _check("gpu", "GPU preflight", "warn", f"{name}: memory values could not be parsed")
    detail = f"{name}: {free} MiB free of {total} MiB"
    if required_mb and free < required_mb:
        return _check(
            "gpu",
            "GPU preflight",
            "warn",
            f"{detail}; recommended at least {required_mb} MiB free for the configured worker",
        )
    if required_mb:
        detail += f"; {required_mb} MiB recommended for the configured worker"
    else:
        detail += "; no GPU worker configured"
    return _check("gpu", "GPU preflight", "ok", detail)


def run_doctor(
    settings: Settings,
    *,
    probe: bool = True,
    transport: httpx.BaseTransport | None = None,
    include_gpu: bool = True,
) -> dict[str, Any]:
    """Run local configuration, storage, connectivity and GPU preflight checks."""
    checks: list[dict[str, str]] = []
    checks.append(
        _check(
            "runtime",
            "Runtime",
            "ok",
            f"{APP_NAME} {__version__} · Python {platform.python_version()} · {platform.system()}",
        )
    )

    # Storage: home writable, SQLite usable, free disk space.
    try:
        settings.home.mkdir(parents=True, exist_ok=True)
        probe_file = settings.home / ".doctor-write-test"
        probe_file.write_text("ok", encoding="utf-8")
        probe_file.unlink(missing_ok=True)
        storage_status = "ok"
        storage_detail = f"Home is writable: {settings.home}"
    except OSError as exc:
        storage_status = "fail"
        storage_detail = f"Home is not writable ({exc.__class__.__name__}): {settings.home}"
    checks.append(_check("storage", "Storage", storage_status, storage_detail))

    try:
        free_gb = shutil.disk_usage(settings.home).free / (1024**3)
        if free_gb < 1.0:
            checks.append(
                _check(
                    "disk",
                    "Disk space",
                    "warn",
                    f"Only {free_gb:.2f} GB free in {settings.home}; keep at least ~1 GB for media",
                )
            )
        else:
            checks.append(_check("disk", "Disk space", "ok", f"{free_gb:.1f} GB free"))
    except OSError:
        checks.append(_check("disk", "Disk space", "warn", "Could not read disk usage"))

    db_path = settings.db_path
    if db_path.is_file():
        try:
            connection = sqlite3.connect(f"file:{db_path.as_posix()}?mode=ro", uri=True, timeout=3)
            try:
                connection.execute("SELECT 1").fetchone()
            finally:
                connection.close()
            checks.append(_check("database", "Database", "ok", f"SQLite readable: {db_path.name}"))
        except sqlite3.Error as exc:
            checks.append(
                _check(
                    "database",
                    "Database",
                    "fail",
                    f"SQLite check failed ({exc.__class__.__name__}) at {db_path}",
                )
            )
    else:
        checks.append(
            _check(
                "database",
                "Database",
                "ok",
                f"No database yet at {db_path} — it will be created on first start",
            )
        )

    # LLM provider configuration and egress policy.
    provider = settings.llm_provider.strip().lower()
    if provider == "mock":
        checks.append(
            _check(
                "llm",
                "Language model",
                "warn",
                "Mock provider: text chat works offline. Set AVATAR_LLM_PROVIDER + "
                "AVATAR_LLM_BASE_URL/MODEL/API_KEY for real replies.",
            )
        )
    elif not settings.llm_configured:
        checks.append(
            _check(
                "llm",
                "Language model",
                "fail",
                f"Provider {settings.llm_provider!r} is missing base URL or model (AVATAR_LLM_*)",
            )
        )
    elif not egress_allowed(settings, settings.llm_base_url):
        checks.append(
            _check(
                "llm",
                "Language model",
                "fail",
                f"{url_host(settings.llm_base_url)} is blocked by AVATAR_EGRESS_ALLOWLIST",
            )
        )
    else:
        extra = " · cloud redaction on" if settings.redact_cloud else ""
        checks.append(
            _check(
                "llm",
                "Language model",
                "ok",
                f"{settings.llm_provider} · {settings.llm_model} @ "
                f"{url_host(settings.llm_base_url)}{extra}",
            )
        )

    # Hosted-mode auth / rate-limit configuration.
    if settings.auth_mode.strip().lower() == "accounts":
        from avatar.db import create_db_engine, create_session_factory
        from avatar.models import User

        users = 0
        try:
            engine = create_db_engine(settings.home)
            factory = create_session_factory(engine)
            with factory() as session:
                users = int(session.scalar(select(func.count()).select_from(User)) or 0)
            engine.dispose()
        except Exception:  # noqa: BLE001 - diagnostics should never crash
            users = 0
        if users == 0:
            checks.append(
                _check(
                    "auth",
                    "Accounts",
                    "warn",
                    "Accounts mode is on but no owner is registered yet — open the studio",
                )
            )
        else:
            checks.append(
                _check("auth", "Accounts", "ok", f"Accounts mode · {users} registered user(s)")
            )
        if settings.rate_limit_requests <= 0:
            checks.append(
                _check(
                    "rate_limit",
                    "Rate limiting",
                    "warn",
                    "Accounts mode with rate limiting disabled — set AVATAR_RATE_LIMIT_REQUESTS",
                )
            )
        else:
            checks.append(
                _check(
                    "rate_limit",
                    "Rate limiting",
                    "ok",
                    f"{settings.rate_limit_requests} req / "
                    f"{settings.rate_limit_window_seconds}s per IP",
                )
            )
    else:
        checks.append(_check("auth", "Accounts", "ok", "Local mode — account-free studio"))
        if settings.rate_limit_requests > 0:
            checks.append(
                _check(
                    "rate_limit",
                    "Rate limiting",
                    "ok",
                    f"{settings.rate_limit_requests} req / "
                    f"{settings.rate_limit_window_seconds}s per IP",
                )
            )
        else:
            checks.append(
                _check(
                    "rate_limit",
                    "Rate limiting",
                    "skip",
                    "Disabled (recommended for public instances)",
                )
            )

    # GPU worker.
    required_mb = 0
    if not settings.worker_configured:
        checks.append(
            _check(
                "worker",
                "GPU worker",
                "skip",
                "Not configured — text-only (set AVATAR_WORKER_URL for voice/lip-sync)",
            )
        )
    elif not probe:
        checks.append(_check("worker", "GPU worker", "skip", "Probe skipped (--no-probe)"))
    else:
        health = _probe_worker(settings, transport)
        if health is None:
            checks.append(
                _check(
                    "worker",
                    "GPU worker",
                    "fail",
                    f"Unreachable/unauthorized at {settings.worker_url} — check WORKER_URL/TOKEN",
                )
            )
        else:
            capabilities = health.get("capabilities") or {}
            detail = _worker_detail(health)
            if not capabilities.get("tts"):
                checks.append(_check("worker", "GPU worker", "warn", f"{detail} — TTS not ready"))
            elif not capabilities.get("lipsync"):
                checks.append(
                    _check(
                        "worker",
                        "GPU worker",
                        "warn",
                        f"{detail} — voice works; MuseTalk lip-sync is not available",
                    )
                )
            else:
                checks.append(_check("worker", "GPU worker", "ok", detail))
            required_mb = 10000 + (7000 if capabilities.get("lipsync") else 0)

    # Optional JiuwenSwarm service.
    bridge = SwarmBridge(settings, transport=transport)
    if not settings.swarm_url.strip():
        checks.append(
            _check(
                "swarm", "JiuwenSwarm bridge", "skip", "Disabled (set AVATAR_SWARM_URL to enable)"
            )
        )
    elif not probe:
        checks.append(_check("swarm", "JiuwenSwarm bridge", "skip", "Probe skipped (--no-probe)"))
    else:
        status = bridge.status()
        if status.get("reachable"):
            checks.append(
                _check("swarm", "JiuwenSwarm bridge", "ok", f"Reachable at {status.get('url')}")
            )
        elif not egress_allowed(settings, settings.swarm_url):
            checks.append(
                _check(
                    "swarm",
                    "JiuwenSwarm bridge",
                    "warn",
                    f"{url_host(settings.swarm_url)} is blocked by AVATAR_EGRESS_ALLOWLIST",
                )
            )
        else:
            checks.append(
                _check(
                    "swarm",
                    "JiuwenSwarm bridge",
                    "warn",
                    str(status.get("detail") or "JiuwenSwarm is not reachable"),
                )
            )

    if include_gpu:
        checks.append(_gpu_check(required_mb))

    return {
        "status": _overall(checks),
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "app": {"name": APP_NAME, "version": __version__},
        "checks": checks,
        "vram_guide": VRAM_GUIDE,
        "summary": {
            "ok": sum(1 for c in checks if c["status"] == "ok"),
            "warn": sum(1 for c in checks if c["status"] == "warn"),
            "fail": sum(1 for c in checks if c["status"] == "fail"),
            "skip": sum(1 for c in checks if c["status"] == "skip"),
        },
    }


def format_report(report: dict[str, Any]) -> str:
    overall = str(report.get("status", "?"))
    lines = [f"{APP_NAME} doctor — overall: {overall.upper()}"]
    symbols = {"ok": "[ok]  ", "warn": "[warn]", "fail": "[fail]", "skip": "[skip]"}
    for check in report.get("checks", []):
        symbol = symbols.get(check.get("status", ""), "[?]   ")
        lines.append(f"{symbol} {check.get('label')}: {check.get('detail')}")
    guide = report.get("vram_guide") or {}
    if guide:
        lines.append("")
        lines.append(
            "VRAM guide: text/mock "
            f"{guide.get('mock_or_text_only_mb', 0)} MB · voice "
            f"{guide.get('voice_only_mb', 0)} MB · voice + lip-sync "
            f"{guide.get('voice_and_lipsync_mb', 0)} MB"
        )
        if guide.get("notes"):
            lines.append(str(guide["notes"]))
    return "\n".join(lines)
