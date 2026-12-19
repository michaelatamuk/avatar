"""Outcome metrics for learning/coaching: pre/post skill, next-item, time-to-competency,
retention, rater reliability and unaided transfer (D10)."""

from __future__ import annotations

import json
import os
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

KINDS = {
    "pre_assessment",
    "post_assessment",
    "next_item",
    "time_to_competency",
    "retention",
    "transfer",
    "rater",
}


def _root(settings: Settings) -> Path:
    return settings.home / "outcomes"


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


def _load(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_root(settings) / "records.json", {"records": []})
    items = payload.get("records")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save(settings: Settings, records: list[dict[str, Any]]) -> None:
    _write_json(_root(settings) / "records.json", {"records": records[-5000:]})


def _clean(value: str, field: str, limit: int, *, required: bool = True) -> str:
    cleaned = " ".join(str(value).split())
    if required and not cleaned:
        raise ValueError(f"{field} cannot be empty")
    if len(cleaned) > limit:
        raise ValueError(f"{field} cannot exceed {limit} characters")
    return cleaned


def record_outcome(
    settings: Settings,
    *,
    persona_id: str,
    learner_id: str,
    skill: str,
    kind: str,
    score: float | None = None,
    max_score: float = 100.0,
    minutes: float | None = None,
    correct: bool | None = None,
    aided: bool = False,
    rater_id: str = "",
    target_id: str = "",
) -> dict[str, Any]:
    """Record one validated outcome datapoint."""
    clean_kind = kind.strip().lower()
    if clean_kind not in KINDS:
        raise ValueError(f"kind must be one of {', '.join(sorted(KINDS))}")
    persona = _clean(persona_id, "persona_id", 80)
    learner = _clean(learner_id, "learner_id", 80)
    clean_skill = _clean(skill, "skill", 120)
    if max_score <= 0 or max_score > 10000:
        raise ValueError("max_score must be between 0 and 10000")
    percent: float | None = None
    if score is not None:
        if score < 0 or score > max_score:
            raise ValueError("score must be between 0 and max_score")
        percent = round(100.0 * score / max_score, 2)
    if (
        clean_kind in {"pre_assessment", "post_assessment", "retention", "rater"}
        and percent is None
    ):
        raise ValueError("score is required for this kind")
    if clean_kind == "next_item" and correct is None and percent is None:
        raise ValueError("next_item requires correct or score")
    if clean_kind == "time_to_competency" and (minutes is None or minutes < 0 or minutes > 100000):
        raise ValueError("time_to_competency requires minutes between 0 and 100000")
    if clean_kind == "transfer" and minutes is not None:
        raise ValueError("transfer does not take minutes")
    if clean_kind == "rater":
        rater = _clean(rater_id, "rater_id", 80)
    else:
        rater = _clean(rater_id, "rater_id", 80, required=False)
    record: dict[str, Any] = {
        "id": f"outcome-{uuid.uuid4().hex[:10]}",
        "persona_id": persona,
        "learner_id": learner,
        "skill": clean_skill,
        "kind": clean_kind,
        "score": round(float(score), 2) if score is not None else None,
        "max_score": round(float(max_score), 2),
        "percent": percent,
        "minutes": round(float(minutes), 2) if minutes is not None else None,
        "correct": correct,
        "aided": bool(aided),
        "rater_id": rater,
        "target_id": _clean(target_id, "target_id", 80, required=False),
        "recorded_at": datetime.now(UTC).isoformat(timespec="seconds"),
    }
    records = _load(settings)
    records.append(record)
    _save(settings, records)
    return record


def list_outcomes(
    settings: Settings,
    *,
    persona_id: str | None = None,
    learner_id: str | None = None,
    kind: str | None = None,
) -> list[dict[str, Any]]:
    records = _load(settings)
    if persona_id:
        records = [item for item in records if item.get("persona_id") == persona_id]
    if learner_id:
        records = [item for item in records if item.get("learner_id") == learner_id]
    if kind:
        records = [item for item in records if item.get("kind") == kind]
    return records


def _avg(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 2) if values else None


def summarize_outcomes(
    settings: Settings,
    *,
    persona_id: str | None = None,
    learner_id: str | None = None,
) -> dict[str, Any]:
    """Aggregate the six outcome metric families from local records."""
    records = list_outcomes(settings, persona_id=persona_id, learner_id=learner_id)
    by_kind: dict[str, int] = {}
    for item in records:
        by_kind[str(item.get("kind"))] = by_kind.get(str(item.get("kind")), 0) + 1
    # Pre/post skill gains per learner+skill (latest pair).
    groups: dict[tuple[str, str], dict[str, list[float]]] = {}
    for item in records:
        kind = item.get("kind")
        percent = item.get("percent")
        if kind in {"pre_assessment", "post_assessment"} and isinstance(percent, (int, float)):
            gain_key = (str(item.get("learner_id")), str(item.get("skill")))
            bucket = groups.setdefault(gain_key, {"pre_assessment": [], "post_assessment": []})
            bucket[str(kind)].append(float(percent))
    gains: list[dict[str, Any]] = []
    for (learner, skill), bucket in sorted(groups.items()):
        if bucket["pre_assessment"] and bucket["post_assessment"]:
            pre = bucket["pre_assessment"][-1]
            post = bucket["post_assessment"][-1]
            gains.append(
                {
                    "learner_id": learner,
                    "skill": skill,
                    "pre_percent": pre,
                    "post_percent": post,
                    "gain": round(post - pre, 2),
                }
            )
    next_items = []
    for item in records:
        if item.get("kind") != "next_item":
            continue
        if item.get("correct") is not None:
            next_items.append(100.0 if item.get("correct") else 0.0)
        elif isinstance(item.get("percent"), (int, float)):
            next_items.append(float(item["percent"]))
    competency = [
        float(item["minutes"]) for item in records if item["kind"] == "time_to_competency"
    ]
    retention = [
        float(item["percent"])
        for item in records
        if item["kind"] == "retention" and isinstance(item.get("percent"), (int, float))
    ]
    transfer_unaided = [
        float(item["percent"])
        for item in records
        if item["kind"] == "transfer"
        and not item.get("aided")
        and isinstance(item.get("percent"), (int, float))
    ]
    transfer_aided = [
        float(item["percent"])
        for item in records
        if item["kind"] == "transfer"
        and item.get("aided")
        and isinstance(item.get("percent"), (int, float))
    ]
    # Inter-rater agreement: pairwise absolute differences on same learner/skill/target.
    rater_groups: dict[tuple[str, str, str], list[float]] = {}
    for item in records:
        if item.get("kind") == "rater" and isinstance(item.get("percent"), (int, float)):
            rater_key = (
                str(item.get("learner_id")),
                str(item.get("skill")),
                str(item.get("target_id") or "default"),
            )
            rater_groups.setdefault(rater_key, []).append(float(item["percent"]))
    pair_diffs: list[float] = []
    rated_items = 0
    for values in rater_groups.values():
        if len(values) < 2:
            continue
        rated_items += 1
        for left in range(len(values)):
            for right in range(left + 1, len(values)):
                pair_diffs.append(abs(values[left] - values[right]))
    mean_diff = _avg(pair_diffs)
    reliability = {
        "rated_items": rated_items,
        "pairs": len(pair_diffs),
        "mean_abs_diff": mean_diff,
        "agreement_percent": round(100.0 - mean_diff, 2) if mean_diff is not None else None,
        "sufficient": len(pair_diffs) >= 2,
    }
    return {
        "total_records": len(records),
        "by_kind": by_kind,
        "skill_gains": gains,
        "pre_post": {
            "count": len(gains),
            "average_gain": _avg([float(item["gain"]) for item in gains]),
        },
        "next_item_correctness": {
            "count": len(next_items),
            "average_percent": _avg(next_items),
        },
        "time_to_competency": {
            "count": len(competency),
            "average_minutes": _avg(competency),
            "min_minutes": min(competency) if competency else None,
            "max_minutes": max(competency) if competency else None,
        },
        "retention": {"count": len(retention), "average_percent": _avg(retention)},
        "rater_reliability": reliability,
        "unaided_transfer": {
            "count": len(transfer_unaided),
            "average_percent": _avg(transfer_unaided),
            "aided_average_percent": _avg(transfer_aided),
            "aided_minus_unaided_gap": (
                round((_avg(transfer_aided) or 0.0) - (_avg(transfer_unaided) or 0.0), 2)
                if transfer_unaided and transfer_aided
                else None
            ),
        },
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
    }
