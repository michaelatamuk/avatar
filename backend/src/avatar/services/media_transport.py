"""Pluggable WebRTC media-engine option behind the transport interface (A11).

Tracks the optional native media engine (beta) and its OpenH264 download/patent
caveat, keeps the Python aiortc fallback as default, and scores jitter-buffer /
pacing quality samples. No native engine binary is bundled.
"""

from __future__ import annotations

import importlib.util
import json
import os
import uuid
from pathlib import Path
from typing import Any

from avatar.config import Settings

BACKENDS: dict[str, dict[str, Any]] = {
    "aiortc-fallback": {
        "id": "aiortc-fallback",
        "kind": "python-fallback",
        "bundled": False,
        "python_package": "aiortc",
        "beta": False,
        "caveats": ["Python fallback; verify package installation before media use"],
    },
    "wrtc-option": {
        "id": "wrtc-option",
        "kind": "native-beta",
        "bundled": False,
        "env": "AVATAR_WRTC_BINARY",
        "beta": True,
        "caveats": [
            "Beta native media engine option; not bundled with Avatar",
            "OpenH264 binary download and patent licensing caveat",
            "Validate jitter-buffer and pacing quality on target hardware",
        ],
    },
}
TRANSPORT_METHODS = [
    "create_offer",
    "set_remote_answer",
    "add_ice_candidate",
    "send_audio",
    "send_video",
    "close",
]
DEFAULT_SETTINGS: dict[str, Any] = {
    "selected": "aiortc-fallback",
    "jitter_buffer_ms": 60,
    "pacing_ms": 20,
}
ENGINE_UNAVAILABLE_NOTE = (
    "No native media process is launched by this module; it exposes the engine choice "
    "and quality diagnostics behind the shared transport interface."
)


def _root(settings: Settings) -> Path:
    return settings.home / "media_engine"


def _read_json(path: Path, default: dict[str, Any]) -> dict[str, Any]:
    if not path.is_file():
        return json.loads(json.dumps(default))
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return json.loads(json.dumps(default))
    return loaded if isinstance(loaded, dict) else json.loads(json.dumps(default))


def _write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _wrtc_binary() -> str:
    return os.environ.get("AVATAR_WRTC_BINARY", "").strip()


def _available(backend: str) -> bool:
    if backend == "aiortc-fallback":
        return importlib.util.find_spec("aiortc") is not None
    if backend == "wrtc-option":
        binary = _wrtc_binary()
        return bool(binary) and Path(binary).is_file()
    return False


def get_settings(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "settings.json", DEFAULT_SETTINGS)
    selected = str(stored.get("selected") or "aiortc-fallback")
    if selected not in BACKENDS:
        selected = "aiortc-fallback"
    jitter_raw = stored.get("jitter_buffer_ms", 60)
    pacing_raw = stored.get("pacing_ms", 20)
    jitter = int(jitter_raw) if isinstance(jitter_raw, (int, float)) else 60
    pacing = int(pacing_raw) if isinstance(pacing_raw, (int, float)) else 20
    return {
        "selected": selected,
        "jitter_buffer_ms": max(20, min(500, jitter)),
        "pacing_ms": max(5, min(100, pacing)),
    }


def update_settings(
    settings: Settings,
    *,
    selected: str,
    jitter_buffer_ms: int | None = None,
    pacing_ms: int | None = None,
) -> dict[str, Any]:
    clean = selected.strip().lower()
    if clean not in BACKENDS:
        raise ValueError(f"selected must be one of {', '.join(sorted(BACKENDS))}")
    if clean == "wrtc-option" and not _available("wrtc-option"):
        raise ValueError(
            "Native beta media engine is not configured "
            "(set AVATAR_WRTC_BINARY to the engine binary)"
        )
    current = get_settings(settings)
    if jitter_buffer_ms is not None:
        if jitter_buffer_ms < 20 or jitter_buffer_ms > 500:
            raise ValueError("jitter_buffer_ms must be between 20 and 500")
        current["jitter_buffer_ms"] = int(jitter_buffer_ms)
    if pacing_ms is not None:
        if pacing_ms < 5 or pacing_ms > 100:
            raise ValueError("pacing_ms must be between 5 and 100")
        current["pacing_ms"] = int(pacing_ms)
    current["selected"] = clean
    _write_json(_root(settings) / "settings.json", current)
    return current


def media_engine_status(settings: Settings) -> dict[str, Any]:
    prefs = get_settings(settings)
    selected = prefs["selected"]
    configured = _available(selected)
    effective = selected if configured else "aiortc-fallback"
    backends = []
    for backend_id, descriptor in BACKENDS.items():
        item = dict(descriptor)
        item["available"] = _available(backend_id)
        item["selected"] = backend_id == selected
        item["effective"] = backend_id == effective
        backends.append(item)
    return {
        **prefs,
        "configured": configured,
        "effective": effective,
        "fallback_active": effective != selected,
        "honest_fallback": True,
        "transport_interface": TRANSPORT_METHODS,
        "backends": backends,
        "wrtc_binary_configured": bool(_wrtc_binary()),
        "wrtc_beta_status": "beta",
        "openh264_caveat": "OpenH264 binaries require separate download and patent-licence review",
        "engine_binary_bundled": False,
        "note": ENGINE_UNAVAILABLE_NOTE,
    }


def _sample_number(
    sample: dict[str, Any], key: str, index: int, default: float | None = None
) -> float:
    value = sample.get(key, default)
    if value is None and default is not None:
        value = default
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"Sample {index} has invalid numeric fields")
    return float(value)


def evaluate_pacing_quality(samples: list[dict[str, Any]]) -> dict[str, Any]:
    """Score jitter-buffer and pacing samples for media quality checks."""
    if not samples:
        raise ValueError("At least one quality sample is required")
    if len(samples) > 500:
        raise ValueError("At most 500 samples are accepted")
    parsed: list[dict[str, float]] = []
    for index, sample in enumerate(samples):
        if not isinstance(sample, dict):
            raise ValueError(f"Sample {index} must be an object")
        packets = _sample_number(sample, "packets", index)
        lost = _sample_number(sample, "lost_packets", index, 0.0)
        jitter = _sample_number(sample, "jitter_ms", index)
        buffer_ms = _sample_number(sample, "buffer_ms", index)
        pacing = _sample_number(sample, "pacing_interval_ms", index)
        if packets <= 0 or packets > 100000:
            raise ValueError(f"Sample {index} packets must be between 1 and 100000")
        if lost < 0 or lost > packets:
            raise ValueError(f"Sample {index} lost_packets must be between 0 and packets")
        if jitter < 0 or buffer_ms < 0 or pacing < 0:
            raise ValueError(f"Sample {index} timing values cannot be negative")
        if jitter > 5000 or buffer_ms > 5000 or pacing > 1000:
            raise ValueError(f"Sample {index} timing values are unrealistically large")
        parsed.append(
            {
                "packets": packets,
                "lost": lost,
                "jitter": jitter,
                "buffer": buffer_ms,
                "pacing": pacing,
            }
        )
    total_packets = sum(item["packets"] for item in parsed)
    total_lost = sum(item["lost"] for item in parsed)
    loss_ratio = total_lost / total_packets
    avg_jitter = sum(item["jitter"] for item in parsed) / len(parsed)
    avg_buffer = sum(item["buffer"] for item in parsed) / len(parsed)
    avg_pacing = sum(item["pacing"] for item in parsed) / len(parsed)
    score = (
        100.0
        - loss_ratio * 200.0
        - max(0.0, avg_jitter - 30.0) * 0.5
        - max(0.0, abs(avg_pacing - 20.0) - 5.0) * 1.0
        - max(0.0, avg_buffer - 100.0) * 0.2
    )
    score = round(max(0.0, min(100.0, score)), 2)
    if score >= 85:
        grade = "excellent"
    elif score >= 70:
        grade = "good"
    elif score >= 50:
        grade = "fair"
    else:
        grade = "poor"
    issues: list[str] = []
    if loss_ratio > 0.01:
        issues.append("packet_loss_above_1_percent")
    if avg_jitter > 50:
        issues.append("jitter_above_50ms")
    if avg_pacing < 15 or avg_pacing > 30:
        issues.append("pacing_outside_15_30ms")
    if avg_buffer > 150:
        issues.append("buffer_above_150ms")
    recommended_buffer = int(round(max(40.0, min(300.0, 60.0 + avg_jitter * 2.0))))
    return {
        "samples": len(parsed),
        "packets": int(total_packets),
        "loss_ratio": round(loss_ratio, 4),
        "avg_jitter_ms": round(avg_jitter, 2),
        "avg_buffer_ms": round(avg_buffer, 2),
        "avg_pacing_interval_ms": round(avg_pacing, 2),
        "recommended_buffer_ms": recommended_buffer,
        "score": score,
        "grade": grade,
        "within_target": loss_ratio < 0.01 and avg_jitter <= 50 and 15 <= avg_pacing <= 30,
        "issues": issues,
    }
