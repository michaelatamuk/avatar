"""Curator Docent Pack: approved corpus, citations, visitor questions and transparency (P1)."""

from __future__ import annotations

import json
import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar.config import Settings

FICTIONAL_LABEL = "Fictional AI docent - not real staff or a real person"
AI_DISCLOSURE = "Answers come only from a curator-approved corpus and always show their sources."
DEFAULT_PACK: dict[str, Any] = {
    "id": "main",
    "title": "Curator Docent Pack",
    "venue": "Local venue",
    "curator_name": "",
    "fictional_label": FICTIONAL_LABEL,
}
STOPWORDS = {
    "the",
    "and",
    "for",
    "with",
    "that",
    "this",
    "what",
    "when",
    "where",
    "which",
    "who",
    "how",
    "why",
    "are",
    "was",
    "were",
    "does",
    "did",
    "from",
    "about",
    "into",
    "your",
    "you",
    "can",
    "could",
    "would",
    "please",
    "tell",
    "me",
}


def _root(settings: Settings) -> Path:
    return settings.home / "docent"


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


def get_pack(settings: Settings) -> dict[str, Any]:
    stored = _read_json(_root(settings) / "pack.json", DEFAULT_PACK)
    pack = json.loads(json.dumps(DEFAULT_PACK))
    for key in ("title", "venue", "curator_name"):
        if isinstance(stored.get(key), str) and stored[key].strip():
            pack[key] = " ".join(stored[key].split())[:160]
    pack["fictional_label"] = FICTIONAL_LABEL
    pack["ai_disclosure"] = AI_DISCLOSURE
    pack["offline_lan"] = True
    return pack


def update_pack(settings: Settings, changes: dict[str, Any]) -> dict[str, Any]:
    current = get_pack(settings)
    for key, limit in (("title", 120), ("venue", 120), ("curator_name", 120)):
        if changes.get(key) is not None:
            cleaned = " ".join(str(changes[key]).split())[:limit]
            if not cleaned:
                raise ValueError(f"{key} cannot be empty")
            current[key] = cleaned
    _write_json(_root(settings) / "pack.json", current)
    return get_pack(settings)


def _load_items(settings: Settings) -> list[dict[str, Any]]:
    payload = _read_json(_root(settings) / "corpus.json", {"items": []})
    items = payload.get("items")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save_items(settings: Settings, items: list[dict[str, Any]]) -> None:
    _write_json(_root(settings) / "corpus.json", {"items": items})


def _clean(value: str, field: str, limit: int) -> str:
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValueError(f"{field} cannot be empty")
    if len(cleaned) > limit:
        raise ValueError(f"{field} cannot exceed {limit} characters")
    return cleaned


def _safe_url(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        return ""
    if not re.match(r"^https?://", cleaned, re.I) or len(cleaned) > 500:
        raise ValueError("source_url must be an http(s) URL under 500 characters")
    return cleaned


def add_item(
    settings: Settings,
    *,
    question: str,
    answer: str,
    source_title: str,
    curator_name: str,
    source_url: str = "",
    approved: bool = False,
) -> dict[str, Any]:
    q = _clean(question, "question", 300)
    a = _clean(answer, "answer", 2000)
    source = _clean(source_title, "source_title", 200)
    curator = _clean(curator_name, "curator_name", 120)
    url = _safe_url(source_url)
    now = datetime.now(UTC)
    item: dict[str, Any] = {
        "id": f"docent-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}",
        "question": q,
        "answer": a,
        "source_title": source,
        "source_url": url,
        "curator_name": curator,
        "approved": bool(approved),
        "approved_by": curator if approved else None,
        "approved_at": now.isoformat(timespec="seconds") if approved else None,
        "created_at": now.isoformat(timespec="seconds"),
    }
    items = _load_items(settings)
    items.append(item)
    _save_items(settings, items)
    return item


def update_item(
    settings: Settings,
    item_id: str,
    *,
    question: str | None = None,
    answer: str | None = None,
    source_title: str | None = None,
    source_url: str | None = None,
) -> dict[str, Any] | None:
    """Edit a corpus item; edits send it back to the curator queue for re-approval."""
    items = _load_items(settings)
    item = next((entry for entry in items if entry.get("id") == item_id), None)
    if item is None:
        return None
    if question is not None:
        item["question"] = _clean(question, "question", 300)
    if answer is not None:
        item["answer"] = _clean(answer, "answer", 2000)
    if source_title is not None:
        item["source_title"] = _clean(source_title, "source_title", 200)
    if source_url is not None:
        item["source_url"] = _safe_url(source_url)
    if any(value is not None for value in (question, answer, source_title, source_url)):
        item["approved"] = False
        item["approved_by"] = None
        item["approved_at"] = None
        item["edited_at"] = datetime.now(UTC).isoformat(timespec="seconds")
    _save_items(settings, items)
    return item


def approve_item(settings: Settings, item_id: str, curator_name: str) -> dict[str, Any] | None:
    curator = _clean(curator_name, "curator_name", 120)
    items = _load_items(settings)
    target = next((item for item in items if item.get("id") == item_id), None)
    if target is None:
        return None
    target["approved"] = True
    target["approved_by"] = curator
    target["approved_at"] = datetime.now(UTC).isoformat(timespec="seconds")
    _save_items(settings, items)
    return target


def delete_item(settings: Settings, item_id: str) -> bool:
    items = _load_items(settings)
    remaining = [item for item in items if item.get("id") != item_id]
    if len(remaining) == len(items):
        return False
    _save_items(settings, remaining)
    return True


def list_items(settings: Settings, *, approved_only: bool = False) -> list[dict[str, Any]]:
    items = _load_items(settings)
    if approved_only:
        items = [item for item in items if item.get("approved")]
    return sorted(items, key=lambda item: str(item.get("created_at", "")), reverse=True)


def _tokens(value: str) -> set[str]:
    words = re.findall(r"[^\W_]+", value.lower(), flags=re.UNICODE)
    return {word for word in words if len(word) > 1 and word not in STOPWORDS}


def _normalize_question(value: str) -> str:
    cleaned = " ".join(re.findall(r"[^\W_]+", value.lower(), flags=re.UNICODE))
    return cleaned[:200]


def _load_stats(settings: Settings) -> dict[str, Any]:
    payload = _read_json(_root(settings) / "stats.json", {})
    questions = payload.get("questions")
    return {
        "total_questions": int(payload.get("total_questions", 0)),
        "unanswered": int(payload.get("unanswered", 0)),
        "questions": questions if isinstance(questions, dict) else {},
    }


def _save_stats(settings: Settings, stats: dict[str, Any]) -> None:
    questions = stats.get("questions", {})
    if len(questions) > 500:
        ordered = sorted(
            questions.items(), key=lambda pair: int(pair[1].get("count", 0)), reverse=True
        )[:500]
        stats["questions"] = dict(ordered)
    _write_json(_root(settings) / "stats.json", stats)


def ask(settings: Settings, *, question: str) -> dict[str, Any]:
    """Answer only from curator-approved items with staff-visible citations."""
    prompt = _clean(question, "question", 300)
    pack = get_pack(settings)
    approved = list_items(settings, approved_only=True)
    prompt_tokens = _tokens(prompt)
    lower_prompt = prompt.lower()
    best: dict[str, Any] | None = None
    best_score = 0.0
    for item in approved:
        q_tokens = _tokens(str(item.get("question", "")))
        a_tokens = _tokens(str(item.get("answer", "")))
        overlap_q = len(prompt_tokens & q_tokens)
        overlap_a = len(prompt_tokens & a_tokens)
        score = overlap_q * 2.0 + overlap_a * 0.5
        if (
            str(item.get("question", "")).lower() in lower_prompt
            or lower_prompt in str(item.get("question", "")).lower()
        ):
            score += 3.0
        if score > best_score:
            best_score = score
            best = item
    answered = best is not None and best_score >= 1.0
    stats = _load_stats(settings)
    stats["total_questions"] += 1
    if not answered:
        stats["unanswered"] += 1
    normalized = _normalize_question(prompt)
    entry = stats["questions"].get(normalized, {"count": 0, "answered": 0})
    entry["count"] = int(entry.get("count", 0)) + 1
    if answered:
        entry["answered"] = int(entry.get("answered", 0)) + 1
    stats["questions"][normalized] = entry
    _save_stats(settings, stats)
    label = {
        "fictional_character_label": FICTIONAL_LABEL,
        "ai_disclosure": AI_DISCLOSURE,
        "ai_label": "AI-generated",
    }
    if not answered:
        return {
            "pack_id": pack["id"],
            "question": prompt,
            "answered": False,
            "answer": (
                "I do not have a curator-approved answer for that yet. "
                "Please ask a member of staff."
            ),
            "citations": [],
            **label,
        }
    assert best is not None
    return {
        "pack_id": pack["id"],
        "question": prompt,
        "answered": True,
        "answer": best["answer"],
        "citations": [
            {
                "item_id": best["id"],
                "source_title": best["source_title"],
                "source_url": best["source_url"],
                "approved_by": best["approved_by"],
                "question": best["question"],
            }
        ],
        **label,
    }


def report(settings: Settings, *, top: int = 20) -> dict[str, Any]:
    stats = _load_stats(settings)
    items = _list_all = _load_items(settings)
    approved_count = sum(1 for item in items if item.get("approved"))
    ranked = sorted(
        (
            {
                "question": question,
                "count": int(data.get("count", 0)),
                "answered": int(data.get("answered", 0)),
            }
            for question, data in stats["questions"].items()
            if isinstance(data, dict)
        ),
        key=lambda entry: (-entry["count"], entry["question"]),
    )[: max(1, min(50, top))]
    unanswered_ranked = sorted(
        (
            {
                "question": entry["question"],
                "count": entry["count"] - entry["answered"],
            }
            for entry in ranked
            if entry["count"] - entry["answered"] > 0
        ),
        key=lambda entry: (-entry["count"], entry["question"]),
    )
    total = stats["total_questions"]
    answered_total = total - stats["unanswered"]
    return {
        "pack_id": get_pack(settings)["id"],
        "total_questions": total,
        "unanswered": stats["unanswered"],
        "answered": answered_total,
        "coverage_percent": round(100.0 * answered_total / total, 1) if total else 0.0,
        "approved_items": approved_count,
        "total_items": len(_list_all),
        "top_questions": ranked,
        "top_unanswered": unanswered_ranked[: max(1, min(50, top))],
    }


def transparency_record(settings: Settings) -> dict[str, Any]:
    pack = get_pack(settings)
    items = _load_items(settings)
    approved = [item for item in items if item.get("approved")]
    sources: dict[str, dict[str, Any]] = {}
    for item in approved:
        key = str(item.get("source_title", ""))
        source = sources.setdefault(
            key,
            {
                "source_title": key,
                "source_url": item.get("source_url", ""),
                "items": 0,
                "questions": [],
            },
        )
        source["items"] += 1
        source["questions"].append(item.get("question", ""))
    return {
        "format": "avatar-docent-transparency-v1",
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "pack": {
            "id": pack["id"],
            "title": pack["title"],
            "venue": pack["venue"],
            "curator_name": pack["curator_name"],
        },
        "fictional_character": True,
        "fictional_character_label": FICTIONAL_LABEL,
        "never_real_staff_or_real_people": True,
        "ai_disclosure": AI_DISCLOSURE,
        "ai_label": "AI-generated",
        "curator_review": {
            "required": True,
            "approved_items": len(approved),
            "pending_items": len(items) - len(approved),
        },
        "staff_visible_citations": True,
        "offline_lan": True,
        "data_leaves_site": False,
        "sources": list(sources.values()),
        "top_questions": report(settings)["top_questions"],
    }
