"""Opt-in OpenTelemetry-shaped turn spans with local viewer and OTLP JSON (G9)."""

# ruff: noqa: E501

from __future__ import annotations

import hashlib
import html
import json
import os
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

CANONICAL_STAGES: tuple[str, ...] = (
    "capture",
    "vad",
    "asr",
    "llm",
    "tts",
    "first_frame",
    "audio_out",
)
DEFAULT_SETTINGS: dict[str, Any] = {"enabled": False}
MAX_TURNS = 200
MAX_SPAN_MS = 600000.0


def _root(settings: Settings) -> Path:
    return settings.home / "traces"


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


def get_settings(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "settings.json", DEFAULT_SETTINGS)
    return {"enabled": bool(stored.get("enabled", False))}


def update_settings(settings: Settings, enabled: bool) -> dict[str, Any]:
    current = {"enabled": bool(enabled)}
    _write_json(_root(settings) / "settings.json", current)
    return current


def _percentile(values: list[float], fraction: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    position = fraction * (len(ordered) - 1)
    low = int(position)
    high = min(len(ordered) - 1, low + 1)
    weight = position - low
    return round(ordered[low] * (1 - weight) + ordered[high] * weight, 2)


def normalize_turn(
    spans: list[dict[str, Any]],
    *,
    turn_id: str | None = None,
    session_id: str | None = None,
) -> dict[str, Any]:
    """Validate and normalize one turn trace across the canonical pipeline stages."""
    if not spans:
        raise ValueError("At least one span is required")
    cleaned: list[dict[str, Any]] = []
    previous_start = -1.0
    for raw in spans:
        stage = str(raw.get("stage", "")).strip().lower()
        if stage not in CANONICAL_STAGES:
            raise ValueError(f"Unknown stage: {stage or '(empty)'}")
        start_raw = raw.get("start_ms")
        end_raw = raw.get("end_ms")
        if (
            isinstance(start_raw, bool)
            or isinstance(end_raw, bool)
            or not isinstance(start_raw, (int, float))
            or not isinstance(end_raw, (int, float))
        ):
            raise ValueError("start_ms and end_ms must be numbers")
        start_ms = float(start_raw)
        end_ms = float(end_raw)
        if start_ms < 0 or end_ms < 0:
            raise ValueError("Span times cannot be negative")
        if end_ms < start_ms:
            raise ValueError(f"Span {stage} ends before it starts")
        if end_ms > MAX_SPAN_MS:
            raise ValueError("Span times are unrealistically large")
        if start_ms < previous_start:
            raise ValueError("Spans must be ordered by start_ms")
        previous_start = start_ms
        attrs = raw.get("attrs")
        safe_attrs: dict[str, Any] = {}
        if isinstance(attrs, dict):
            for key, value in list(attrs.items())[:20]:
                if isinstance(value, (str, int, float, bool)):
                    safe_attrs[str(key)[:60]] = value
        cleaned.append(
            {
                "stage": stage,
                "start_ms": round(start_ms, 2),
                "end_ms": round(end_ms, 2),
                "duration_ms": round(end_ms - start_ms, 2),
                "attrs": safe_attrs,
            }
        )
    origin = min(span["start_ms"] for span in cleaned)
    total_ms = round(max(span["end_ms"] for span in cleaned) - origin, 2)
    stage_durations: dict[str, float] = {}
    gaps: list[dict[str, float]] = []
    for index, span in enumerate(cleaned):
        stage_durations[span["stage"]] = round(
            stage_durations.get(span["stage"], 0.0) + span["duration_ms"], 2
        )
        if index > 0:
            gap = round(span["start_ms"] - cleaned[index - 1]["end_ms"], 2)
            if gap > 0:
                gaps.append(
                    {
                        "after": cleaned[index - 1]["stage"],
                        "before": span["stage"],
                        "gap_ms": gap,
                    }
                )
    first_frame = next((span for span in cleaned if span["stage"] == "first_frame"), None)
    audio_out = next((span for span in cleaned if span["stage"] == "audio_out"), None)
    now = datetime.now(UTC)
    stages_present = {span["stage"] for span in cleaned}
    return {
        "id": f"turn-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:8]}",
        "turn_id": (turn_id or "").strip()[:100] or None,
        "session_id": (session_id or "").strip()[:100] or None,
        "recorded_at": now.isoformat(timespec="seconds"),
        "spans": cleaned,
        "total_ms": total_ms,
        "first_frame_ms": (
            round(first_frame["start_ms"] - origin, 2) if first_frame is not None else None
        ),
        "first_frame_duration_ms": first_frame["duration_ms"] if first_frame is not None else None,
        "audio_out_end_ms": (
            round(audio_out["end_ms"] - origin, 2) if audio_out is not None else None
        ),
        "stage_durations_ms": stage_durations,
        "gaps": gaps,
        "gap_total_ms": round(sum(item["gap_ms"] for item in gaps), 2),
        "complete": set(CANONICAL_STAGES) <= stages_present,
    }


def record_turn(
    settings: Settings,
    spans: list[dict[str, Any]],
    *,
    turn_id: str | None = None,
    session_id: str | None = None,
) -> dict[str, Any]:
    if not get_settings(settings)["enabled"]:
        raise PermissionError("Turn traces are opt-in; enable them in settings first")
    record = normalize_turn(spans, turn_id=turn_id, session_id=session_id)
    path = _root(settings) / "turns.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    existing = path.read_text(encoding="utf-8").splitlines() if path.is_file() else []
    existing.append(json.dumps(record, ensure_ascii=False))
    trimmed = existing[-MAX_TURNS:]
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text("\n".join(trimmed) + "\n", encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)
    return record


def list_turns(settings: Settings, limit: int = 50) -> list[dict[str, Any]]:
    path = _root(settings) / "turns.jsonl"
    if not path.is_file():
        return []
    records: list[dict[str, Any]] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            item = json.loads(line)
        except ValueError:
            continue
        if isinstance(item, dict):
            records.append(item)
    bounded = max(1, min(MAX_TURNS, int(limit)))
    return list(reversed(records[-bounded:]))


def clear_turns(settings: Settings) -> int:
    path = _root(settings) / "turns.jsonl"
    if not path.is_file():
        return 0
    count = len([line for line in path.read_text(encoding="utf-8").splitlines() if line.strip()])
    path.unlink(missing_ok=True)
    return count


def stats(settings: Settings) -> dict[str, Any]:
    turns = list_turns(settings, limit=MAX_TURNS)
    totals = [float(turn.get("total_ms", 0)) for turn in turns]
    first_frames = [
        float(turn["first_frame_ms"])
        for turn in turns
        if isinstance(turn.get("first_frame_ms"), (int, float))
    ]
    stage_values: dict[str, list[float]] = {stage: [] for stage in CANONICAL_STAGES}
    for turn in turns:
        for stage, value in (turn.get("stage_durations_ms") or {}).items():
            if stage in stage_values and isinstance(value, (int, float)):
                stage_values[stage].append(float(value))
    stage_stats = {}
    for stage, values in stage_values.items():
        if not values:
            continue
        stage_stats[stage] = {
            "count": len(values),
            "avg_ms": round(sum(values) / len(values), 2),
            "p50_ms": _percentile(values, 0.50),
            "p95_ms": _percentile(values, 0.95),
        }
    return {
        "turns": len(turns),
        "complete_turns": sum(1 for turn in turns if turn.get("complete")),
        "avg_total_ms": round(sum(totals) / len(totals), 2) if totals else 0.0,
        "p50_total_ms": _percentile(totals, 0.50),
        "p95_total_ms": _percentile(totals, 0.95),
        "first_frame": {
            "count": len(first_frames),
            "p50_ms": _percentile(first_frames, 0.50),
            "p95_ms": _percentile(first_frames, 0.95),
        },
        "stages": stage_stats,
    }


def _hex_id(value: str, length: int) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()[:length]


def otlp_export(settings: Settings) -> dict[str, Any]:
    """Export recorded turns as OTLP/JSON resourceSpans (local only, no network sink)."""
    turns = list(reversed(list_turns(settings, limit=MAX_TURNS)))
    spans: list[dict[str, Any]] = []
    for turn in turns:
        recorded = str(turn.get("recorded_at") or "")
        try:
            base = datetime.fromisoformat(recorded.replace("Z", "+00:00"))
        except ValueError:
            base = datetime.now(UTC)
        if base.tzinfo is None:
            base = base.replace(tzinfo=UTC)
        base_ns = int(base.timestamp() * 1_000_000_000)
        trace_id = _hex_id(str(turn.get("id", "")), 32)
        for index, span in enumerate(turn.get("spans", [])):
            start_ns = base_ns + int(float(span.get("start_ms", 0)) * 1_000_000)
            end_ns = base_ns + int(float(span.get("end_ms", 0)) * 1_000_000)
            attributes = [
                {"key": "stage", "value": {"stringValue": span.get("stage", "")}},
                {"key": "duration_ms", "value": {"doubleValue": span.get("duration_ms", 0)}},
            ]
            if turn.get("turn_id"):
                attributes.append(
                    {"key": "turn.id", "value": {"stringValue": str(turn["turn_id"])}}
                )
            spans.append(
                {
                    "traceId": trace_id,
                    "spanId": _hex_id(f"{turn.get('id', '')}:{index}", 16),
                    "parentSpanId": _hex_id(str(turn.get("id", "")), 16),
                    "name": f"avatar.turn.{span.get('stage', 'span')}",
                    "kind": 1,
                    "startTimeUnixNano": str(start_ns),
                    "endTimeUnixNano": str(end_ns),
                    "attributes": attributes,
                    "status": {"code": 1},
                }
            )
    return {
        "resourceSpans": [
            {
                "resource": {
                    "attributes": [
                        {"key": "service.name", "value": {"stringValue": "avatar"}},
                        {"key": "service.version", "value": {"stringValue": "0.1.0"}},
                    ]
                },
                "scopeSpans": [
                    {
                        "scope": {"name": "avatar.turn_spans", "version": "1"},
                        "spans": spans,
                    }
                ],
            }
        ]
    }


def traces_html() -> str:
    """Local opt-in turn span viewer page."""
    return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Avatar turn traces</title>
<style>
  body{margin:0;background:#0c0b10;color:#f5f3f7;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
  main{max-width:1080px;margin:0 auto;padding:28px 18px 60px}
  h1{font-size:22px;margin:0 0 6px}.sub{color:#9a96a8;font-size:13px;margin-bottom:18px}
  .bar{display:flex;gap:10px;align-items:center;margin-bottom:16px}
  button{background:#ff5d8f;color:#1a0910;border:0;border-radius:10px;padding:8px 12px;font-weight:700;cursor:pointer}
  .card{background:#17151f;border:1px solid #2c2838;border-radius:14px;padding:14px 16px;margin-bottom:12px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:16px}
  .metric{background:#17151f;border:1px solid #2c2838;border-radius:12px;padding:12px}
  .metric b{display:block;font-size:20px;margin-top:4px}.muted{color:#9a96a8;font-size:12px}
  table{width:100%;border-collapse:collapse;font-size:13px}td,th{text-align:left;padding:6px 8px;border-bottom:1px solid #2c2838}
  .stage{display:inline-block;padding:2px 8px;border-radius:999px;background:#2a2440;color:#ffd6e2;margin-right:6px;font-size:12px}
  .empty{color:#9a96a8;padding:24px;text-align:center}
</style>
</head>
<body>
<main>
  <h1>Avatar turn traces</h1>
  <div class="sub">Local opt-in viewer: capture &rarr; VAD &rarr; ASR &rarr; LLM &rarr; TTS &rarr; first frame &rarr; audio out. Nothing leaves this machine.</div>
  <div class="bar"><button id="refresh" type="button">Refresh</button><span class="muted" id="status"></span></div>
  <div class="grid" id="metrics"></div>
  <div id="turns"></div>
</main>
<script>
(function () {
  var turnsNode = document.getElementById('turns');
  var metricsNode = document.getElementById('metrics');
  var statusNode = document.getElementById('status');
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function metric(label, value) { var c = el('div', 'metric'); c.appendChild(el('span', 'muted', label)); c.appendChild(el('b', '', value)); metricsNode.appendChild(c); }
  function render(data) {
    metricsNode.textContent = '';
    turnsNode.textContent = '';
    var turns = data.turns || [];
    var stats = data.stats || {};
    metric('Turns', String(turns.length));
    metric('Avg total ms', String(stats.avg_total_ms || 0));
    metric('p95 total ms', String(stats.p95_total_ms || 0));
    metric('First frame p50 ms', String((stats.first_frame || {}).p50_ms || 0));
    statusNode.textContent = data.enabled ? 'Recording enabled' : 'Opt-in recording is off';
    if (!turns.length) { turnsNode.appendChild(el('div', 'empty', 'No turn traces yet. Enable recording in settings and send a turn.')); return; }
    turns.forEach(function (turn) {
      var card = el('div', 'card');
      card.appendChild(el('div', '', (turn.id || 'turn') + ' - ' + turn.total_ms + ' ms' + (turn.complete ? ' (complete)' : '')));
      var table = document.createElement('table');
      var head = document.createElement('tr');
      ['Stage', 'Start ms', 'End ms', 'Duration ms'].forEach(function (h) { head.appendChild(el('th', '', h)); });
      table.appendChild(head);
      (turn.spans || []).forEach(function (span) {
        var row = document.createElement('tr');
        var stageCell = document.createElement('td');
        stageCell.appendChild(el('span', 'stage', span.stage));
        row.appendChild(stageCell);
        row.appendChild(el('td', '', String(span.start_ms)));
        row.appendChild(el('td', '', String(span.end_ms)));
        row.appendChild(el('td', '', String(span.duration_ms)));
        table.appendChild(row);
      });
      card.appendChild(table);
      turnsNode.appendChild(card);
    });
  }
  function load() {
    fetch('/api/traces/turns?limit=50', { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(render)
      .catch(function (e) { statusNode.textContent = 'Could not load traces: ' + e.message; });
  }
  document.getElementById('refresh').addEventListener('click', load);
  load();
})();
</script>
</body>
</html>
"""


def _escape(value: Any) -> str:
    return html.escape(str(value))
